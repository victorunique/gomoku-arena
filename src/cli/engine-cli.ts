import { coordToIndex, indexToCoord } from '../domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../domain/replay';
import type { Level, Position, RecordV1, Stone } from '../domain/types';
import { chooseMove, computeHint } from '../engine/search';

function printHelp(): void {
  console.log([
    'Gomoku Arena Engine CLI',
    'Usage: npm run cli:engine -- [options]',
    'Options:',
    '  --level easy|medium|hard   Difficulty level (default: medium)',
    '  --moves "H8,I8,H9"         Comma-separated moves (first 3 are S1)',
    '  --choose black|white       S2 colour choice (default: black)',
    '  --seed 42                  PRNG seed (default: 42)',
    '  --hint                     Compute Hint instead of AI move',
    '  --help                     Show this help message',
  ].join('\n'));
}

function parseArg(args: readonly string[], flag: string): string | null {
  const i = args.indexOf(flag);
  return i >= 0 ? (args[i + 1] ?? null) : null;
}

function parseLevel(raw: string | null): Level {
  if (raw === 'easy' || raw === 'hard') return raw;
  return 'medium';
}

function applyChooseIfS2(
  state: { record: RecordV1; pos: Position },
  choose: Stone,
): { record: RecordV1; pos: Position } {
  if (state.pos.turn.phase !== 'S2') return state;
  const ch = applyEvent(state.record, state.pos, { type: 'CHOOSE_COLOUR', phase: 'S2', actor: state.pos.turn.actor, stone: choose });
  if (!ch.ok) throw new Error(ch.message);
  return { record: ch.record, pos: ch.position };
}

function replayCliMoves(level: Level, seed: number, moves: readonly string[], choose: Stone): Position {
  const initRec = createInitialRecord({ gameId: 'cli-eng', mode: 'cpu', difficulty: level, opener: 'P1', seed });
  const init = replayRecord(initRec);
  if (!init.ok) throw new Error(init.message);
  let state = { record: initRec, pos: init.position };
  for (let i = 0; i < moves.length; i += 1) {
    if (i === 3) state = applyChooseIfS2(state, choose);
    const at = coordToIndex(moves[i] ?? '');
    const { turn } = state.pos;
    if (at === null || (turn.phase !== 'S1' && turn.phase !== 'S5')) throw new Error(`Bad move ${moves[i] ?? ''}`);
    const step = applyEvent(state.record, state.pos, { type: 'PLACE', phase: turn.phase, actor: turn.actor, at, stone: turn.stone });
    if (!step.ok) throw new Error(step.message);
    state = { record: step.record, pos: step.position };
  }
  return applyChooseIfS2(state, choose).pos;
}

function runCliOutput(args: readonly string[], level: Level, seed: number, pos: Position): void {
  if (pos.turn.phase !== 'S5') throw new Error(`Expected S5, got ${pos.turn.phase}`);
  if (args.includes('--hint')) {
    const h = computeHint(pos.board, pos.turn.stone, 300, seed);
    console.log(JSON.stringify({ coord: indexToCoord(h.at), reason: h.reason, depth: h.depth }, null, 2));
    return;
  }
  const budget = level === 'easy' ? 80 : level === 'medium' ? 300 : 1000;
  const res = chooseMove(pos.board, pos.turn.stone, level, budget, seed);
  console.log(JSON.stringify({ level, coord: indexToCoord(res.at), score: res.score, depth: res.depth }, null, 2));
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    printHelp();
    return;
  }
  const level = parseLevel(parseArg(args, '--level'));
  const seed = Number(parseArg(args, '--seed') ?? '42') || 42;
  const moves = (parseArg(args, '--moves') ?? 'H8,I8,H9').split(',').map((s) => s.trim()).filter(Boolean);
  const choose: Stone = parseArg(args, '--choose')?.toLowerCase() === 'white' ? 2 : 1;
  runCliOutput(args, level, seed, replayCliMoves(level, seed, moves, choose));
}

main();
