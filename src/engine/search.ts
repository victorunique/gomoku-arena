import { CENTER_INDEX } from '../domain/board';
import { otherStone } from '../domain/opening';
import type { Level, Stone } from '../domain/types';
import type { HintReason } from './types';
import { generateCandidates, rankCandidates, type ScoredMove } from './moves';
import { evaluateBoard, findExactWins, PROVED_WIN_SCORE } from './patterns';
import { deriveSeed, mulberry32, type RandomSource } from './rng';
import { TranspositionTable, type BoundFlag } from './tt';
import { findVcfWin, type ClockFn } from './vcf';

export type SearchResult = {
  readonly at: number;
  readonly score: number;
  readonly depth: number;
};

export type HintResult = {
  readonly at: number;
  readonly reason: HintReason;
  readonly depth: number;
};

type SearchContext = {
  readonly deadline: number;
  readonly now: ClockFn;
  readonly tt: TranspositionTable | null;
  readonly maxBranch: number;
  aborted: boolean;
};

const EASY_WEIGHTS = [5, 4, 3, 2, 1] as const;

function pickWeighted(ranked: readonly ScoredMove[], rand: RandomSource): number {
  const slice = ranked.slice(0, EASY_WEIGHTS.length);
  let total = 0;
  for (let i = 0; i < slice.length; i += 1) total += EASY_WEIGHTS[i] ?? 1;
  let target = rand() * total;
  for (let i = 0; i < slice.length; i += 1) {
    target -= EASY_WEIGHTS[i] ?? 1;
    if (target <= 0) return slice[i]?.at ?? CENTER_INDEX;
  }
  return slice[0]?.at ?? CENTER_INDEX;
}

function chooseBestDefense(board: Uint8Array, stone: Stone, oppWins: readonly number[]): number {
  const opp = otherStone(stone);
  let bestAt = oppWins[0] ?? CENTER_INDEX;
  let bestRem = Number.POSITIVE_INFINITY;
  for (const at of oppWins) {
    board[at] = stone;
    const rem = findExactWins(board, opp).length;
    board[at] = 0;
    if (rem < bestRem) {
      bestRem = rem;
      bestAt = at;
    }
  }
  return bestAt;
}

function probeTT(ctx: SearchContext, board: Uint8Array, side: Stone, depth: number, alpha: number, beta: number): number | null {
  const cached = ctx.tt?.get(board, side) ?? null;
  if (cached === null || cached.depth < depth) return null;
  if (cached.flag === 0) return cached.score;
  if (cached.flag === 1 && cached.score >= beta) return cached.score;
  if (cached.flag === 2 && cached.score <= alpha) return cached.score;
  return null;
}

function getOrderedMoves(board: Uint8Array, side: Stone, oppWins: readonly number[], maxBranch: number): ScoredMove[] {
  const raw = oppWins.length > 0 ? oppWins : generateCandidates(board);
  if (raw.length === 0) return [];
  const limit = oppWins.length > 0 ? oppWins.length : maxBranch;
  return rankCandidates(board, side, raw).slice(0, limit);
}

function negamax(
  board: Uint8Array,
  side: Stone,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  if (ctx.aborted || ctx.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  if (findExactWins(board, side).length > 0) return PROVED_WIN_SCORE - ply;
  if (depth === 0) return evaluateBoard(board, side);
  const ttScore = probeTT(ctx, board, side, depth, alpha, beta);
  if (ttScore !== null) return ttScore;

  const opp = otherStone(side);
  const ranked = getOrderedMoves(board, side, findExactWins(board, opp), ctx.maxBranch);
  if (ranked.length === 0) return 0;

  return searchNegamaxChildren(board, side, opp, ranked, depth, alpha, beta, ply, ctx);
}

function evalChild(
  board: Uint8Array,
  at: number,
  side: Stone,
  opp: Stone,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  board[at] = side;
  try {
    return -negamax(board, opp, depth - 1, -beta, -alpha, ply + 1, ctx);
  } finally {
    board[at] = 0;
  }
}

function storeTT(
  tt: TranspositionTable | null,
  board: Uint8Array,
  side: Stone,
  depth: number,
  bestScore: number,
  origAlpha: number,
  beta: number,
  bestMove: number,
): void {
  if (tt === null) return;
  const flag: BoundFlag = bestScore <= origAlpha ? 2 : bestScore >= beta ? 1 : 0;
  tt.set(board, side, depth, bestScore, flag, bestMove);
}

function searchNegamaxChildren(
  board: Uint8Array,
  side: Stone,
  opp: Stone,
  ranked: readonly ScoredMove[],
  depth: number,
  origAlpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  let bestScore = -PROVED_WIN_SCORE - 10;
  let bestMove = ranked[0]?.at ?? CENTER_INDEX;
  let alpha = origAlpha;
  for (const item of ranked) {
    const val = evalChild(board, item.at, side, opp, depth, alpha, beta, ply, ctx);
    if (ctx.aborted) return 0;
    if (val > bestScore) {
      bestScore = val;
      bestMove = item.at;
    }
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  storeTT(ctx.tt, board, side, depth, bestScore, origAlpha, beta, bestMove);
  return bestScore;
}

function searchRootDepth(
  board: Uint8Array,
  side: Stone,
  rootMoves: readonly ScoredMove[],
  depth: number,
  ctx: SearchContext,
): { at: number; score: number } | null {
  const opp = otherStone(side);
  let bestAt = rootMoves[0]?.at ?? CENTER_INDEX;
  let bestScore = -PROVED_WIN_SCORE - 10;
  let alpha = -PROVED_WIN_SCORE - 10;

  for (const move of rootMoves) {
    board[move.at] = side;
    let val: number;
    try {
      val = -negamax(board, opp, depth - 1, -PROVED_WIN_SCORE - 10, -alpha, 1, ctx);
    } finally {
      board[move.at] = 0;
    }
    if (ctx.aborted) return null;
    if (val > bestScore) {
      bestScore = val;
      bestAt = move.at;
    }
    if (val > alpha) alpha = val;
  }
  return { at: bestAt, score: bestScore };
}

function runIterativeDeepening(
  board: Uint8Array,
  side: Stone,
  ranked: readonly ScoredMove[],
  targetDepth: number,
  maxBranch: number,
  deadline: number,
  now: ClockFn,
  useTT: boolean,
): SearchResult {
  const tt = useTT ? new TranspositionTable() : null;
  let bestAt = ranked[0]?.at ?? CENTER_INDEX;
  let bestScore = ranked[0]?.score ?? 0;
  let completedDepth = 0;
  const rootMoves = ranked.slice(0, maxBranch);

  for (let depth = 1; depth <= targetDepth; depth += 1) {
    const ctx: SearchContext = { deadline, now, tt, maxBranch, aborted: false };
    const depthRes = searchRootDepth(board, side, rootMoves, depth, ctx);
    if (depthRes === null) break;
    bestAt = depthRes.at;
    bestScore = depthRes.score;
    completedDepth = depth;
    if (bestScore >= PROVED_WIN_SCORE - 20) break;
  }
  return { at: bestAt, score: bestScore, depth: completedDepth };
}

function chooseEasyMove(
  board: Uint8Array,
  side: Stone,
  oppWins: readonly number[],
  ranked: readonly ScoredMove[],
  rand: RandomSource,
): SearchResult {
  if (oppWins.length === 1) {
    const single = oppWins[0] ?? CENTER_INDEX;
    if (rand() < 0.8) return { at: single, score: 0, depth: 0 };
    const alt = ranked.filter((m) => m.at !== single);
    return { at: alt.length > 0 ? pickWeighted(alt, rand) : single, score: 0, depth: 0 };
  }
  if (oppWins.length > 1) {
    return { at: chooseBestDefense(board, side, oppWins), score: 0, depth: 0 };
  }
  return { at: pickWeighted(ranked, rand), score: 0, depth: 0 };
}

function chooseMediumOrHard(
  board: Uint8Array,
  side: Stone,
  level: 'medium' | 'hard',
  oppWins: readonly number[],
  ranked: readonly ScoredMove[],
  budgetMs: number,
  deadline: number,
  now: ClockFn,
): SearchResult {
  if (oppWins.length === 1) return { at: oppWins[0] ?? CENTER_INDEX, score: 0, depth: 1 };
  if (oppWins.length > 1) return { at: chooseBestDefense(board, side, oppWins), score: 0, depth: 1 };
  if (level === 'hard') {
    const vcfMove = findVcfWin(board, side, 10, Math.floor(budgetMs * 0.25), now);
    if (vcfMove !== null) return { at: vcfMove, score: PROVED_WIN_SCORE - 5, depth: 6 };
    return runIterativeDeepening(board, side, ranked, 4, 14, deadline, now, true);
  }
  return runIterativeDeepening(board, side, ranked, 2, 12, deadline, now, false);
}

export function chooseMove(
  sourceBoard: Uint8Array,
  side: Stone,
  level: Level,
  budgetMs: number,
  seed: number,
  randOverride?: RandomSource,
  now: ClockFn = () => performance.now(),
): SearchResult {
  const board = new Uint8Array(sourceBoard);
  const deadline = now() + budgetMs;
  const ownWins = findExactWins(board, side);
  if (ownWins.length > 0) return { at: ownWins[0] ?? CENTER_INDEX, score: PROVED_WIN_SCORE, depth: 1 };

  const oppWins = findExactWins(board, otherStone(side));
  const ranked = rankCandidates(board, side, generateCandidates(board));
  if (ranked.length === 0) return { at: CENTER_INDEX, score: 0, depth: 0 };

  if (level === 'easy') {
    const rand = randOverride ?? mulberry32(deriveSeed(seed, 'S5', 0, 'easy'));
    return chooseEasyMove(board, side, oppWins, ranked, rand);
  }
  return chooseMediumOrHard(board, side, level, oppWins, ranked, budgetMs, deadline, now);
}

export function evaluatePositionAtDepth(
  sourceBoard: Uint8Array,
  sideToMove: Stone,
  depth: number,
  budgetMs: number,
  now: ClockFn = () => performance.now(),
): number {
  const board = new Uint8Array(sourceBoard);
  if (depth <= 0) return evaluateBoard(board, sideToMove);
  const ctx: SearchContext = { deadline: now() + budgetMs, now, tt: null, maxBranch: 10, aborted: false };
  const val = negamax(board, sideToMove, depth, -PROVED_WIN_SCORE - 10, PROVED_WIN_SCORE + 10, 0, ctx);
  return ctx.aborted ? evaluateBoard(board, sideToMove) : val;
}

export function computeHint(
  sourceBoard: Uint8Array,
  side: Stone,
  budgetMs: number,
  seed: number,
  now: ClockFn = () => performance.now(),
): HintResult {
  const board = new Uint8Array(sourceBoard);
  const ownWins = findExactWins(board, side);
  if (ownWins.length > 0) return { at: ownWins[0] ?? CENTER_INDEX, reason: 'WIN', depth: 1 };
  const oppWins = findExactWins(board, otherStone(side));
  if (oppWins.length > 0) return { at: chooseBestDefense(board, side, oppWins), reason: 'BLOCK', depth: 1 };
  const res = chooseMove(board, side, 'medium', budgetMs, seed, undefined, now);
  return { at: res.at, reason: 'BUILD', depth: res.depth };
}
