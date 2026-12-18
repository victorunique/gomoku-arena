import { CENTER_INDEX } from '../domain/board';
import type { Level, Position, RecordV1, Stone } from '../domain/types';
import type { EngineProposal } from './types';
import { pickOpeningStone } from './book';
import { generateCandidates, rankCandidates } from './moves';
import { deriveSeed, mulberry32 } from './rng';
import { evaluatePositionAtDepth } from './search';
import type { ClockFn } from './vcf';

function evalBlackWithWhiteToMove(board: Uint8Array, depth: number, budgetMs: number, now: ClockFn): number {
  // Negamax returns score from White's perspective; negate for Black's perspective V.
  return -evaluatePositionAtDepth(board, 2, depth, budgetMs, now);
}

function depthForLevel(level: Level): number {
  if (level === 'easy') return 0;
  if (level === 'medium') return 1;
  return 2;
}

function pairLimitForLevel(level: Level): number {
  if (level === 'easy') return 4;
  if (level === 'medium') return 12;
  return 24;
}

function buildAddTwoPairs(board: Uint8Array, limit: number): Array<readonly [number, number]> {
  const wMoves = rankCandidates(board, 2, generateCandidates(board)).slice(0, 6);
  const pairs: Array<readonly [number, number]> = [];
  for (const w of wMoves) {
    board[w.at] = 2;
    const bMoves = rankCandidates(board, 1, generateCandidates(board)).slice(0, 4);
    board[w.at] = 0;
    for (const b of bMoves) {
      pairs.push([w.at, b.at]);
      if (pairs.length >= limit) return pairs;
    }
  }
  return pairs;
}

function evaluateBestPair(
  board: Uint8Array,
  pairs: ReadonlyArray<readonly [number, number]>,
  depth: number,
  deadline: number,
  now: ClockFn,
): { pair: readonly [number, number] | null; score: number } {
  let bestPair: readonly [number, number] | null = null;
  let bestVal = Number.NEGATIVE_INFINITY;
  for (const [w, b] of pairs) {
    if (now() >= deadline - 10) break;
    board[w] = 2;
    board[b] = 1;
    const vj = evalBlackWithWhiteToMove(board, depth, Math.max(10, Math.floor((deadline - now()) / 4)), now);
    board[b] = 0;
    board[w] = 0;
    const val = -Math.abs(vj);
    if (val > bestVal) {
      bestVal = val;
      bestPair = [w, b];
    }
  }
  return { pair: bestPair, score: bestVal };
}

function decideS2(
  record: RecordV1,
  position: Position,
  level: Level,
  budgetMs: number,
  now: ClockFn,
): EngineProposal {
  const board = new Uint8Array(position.board);
  const depth = depthForLevel(level);
  const deadline = now() + budgetMs;
  const vDirect = evalBlackWithWhiteToMove(board, depth, Math.max(20, Math.floor(budgetMs * 0.25)), now);
  const rand = mulberry32(deriveSeed(record.seed, 'S2', record.events.length, 'swap2'));
  const directStone: Stone = vDirect > 0 ? 1 : vDirect < 0 ? 2 : rand() < 0.5 ? 1 : 2;
  const pairs = buildAddTwoPairs(board, pairLimitForLevel(level));
  const best = evaluateBestPair(board, pairs, depth, deadline, now);
  const tolerance = level === 'easy' ? 500 : 100;
  if (best.pair !== null && Math.abs(vDirect) - best.score <= tolerance && rand() < 0.5) {
    return { type: 'ADD_TWO', plan: best.pair };
  }
  return { type: 'CHOOSE_COLOUR', stone: directStone };
}

function decideS3(
  position: Position,
  step: number,
  plan: readonly number[] | undefined,
): EngineProposal {
  const stone: Stone = step === 1 ? 2 : 1;
  const planned = plan?.[step - 1];
  if (planned !== undefined && position.board[planned] === 0) {
    return { type: 'PLACE', at: planned, stone };
  }
  const ranked = rankCandidates(position.board, stone, generateCandidates(position.board));
  const at = ranked[0]?.at ?? CENTER_INDEX;
  return { type: 'PLACE', at, stone };
}

export function decideOpening(
  record: RecordV1,
  position: Position,
  level: Level,
  budgetMs: number,
  plan?: readonly number[],
  now: ClockFn = () => performance.now(),
): EngineProposal {
  const { turn } = position;
  if (turn.phase === 'S1') {
    const at = pickOpeningStone(position.board, turn.step, record.seed);
    return { type: 'PLACE', at, stone: turn.stone };
  }
  if (turn.phase === 'S2') {
    return decideS2(record, position, level, budgetMs, now);
  }
  if (turn.phase === 'S3') {
    return decideS3(position, turn.step, plan);
  }
  const v = evalBlackWithWhiteToMove(new Uint8Array(position.board), depthForLevel(level), budgetMs, now);
  const rand = mulberry32(deriveSeed(record.seed, 'S4', record.events.length, 'swap2'));
  const stone: Stone = v > 0 ? 1 : v < 0 ? 2 : rand() < 0.5 ? 1 : 2;
  return { type: 'CHOOSE_COLOUR', stone };
}
