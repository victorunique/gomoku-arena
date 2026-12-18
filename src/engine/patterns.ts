import { BOARD_SIZE, CELL_COUNT } from '../domain/board';
import { inspectLast } from '../domain/rules';
import type { Stone } from '../domain/types';

export const SCORE_OPEN_FOUR = 100_000;
export const SCORE_CLOSED_FOUR = 10_000;
export const SCORE_OPEN_THREE = 1_000;
export const SCORE_SLEEP_THREE = 100;
export const SCORE_OPEN_TWO = 10;
export const SCORE_DUAL_THREAT = 20_000;
export const MAX_STATIC_SCORE = 10_000_000;
export const PROVED_WIN_SCORE = 100_000_000;

const AXES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function buildLines(): readonly (readonly number[])[] {
  const lines: number[][] = [];
  const collect = (sx: number, sy: number, dx: number, dy: number): void => {
    const line: number[] = [];
    let x = sx;
    let y = sy;
    while (x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE) {
      line.push(y * BOARD_SIZE + x);
      x += dx;
      y += dy;
    }
    if (line.length >= 5) lines.push(line);
  };
  for (let i = 0; i < BOARD_SIZE; i += 1) {
    collect(0, i, 1, 0);
    collect(i, 0, 0, 1);
    collect(i, 0, 1, 1);
    collect(i, 0, -1, 1);
    if (i > 0) {
      collect(0, i, 1, 1);
      collect(BOARD_SIZE - 1, i, -1, 1);
    }
  }
  return lines;
}

export const BOARD_LINES: readonly (readonly number[])[] = buildLines();

export function findExactWins(board: Uint8Array, stone: Stone): number[] {
  const wins: number[] = [];
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (board[i] !== 0) continue;
    board[i] = stone;
    const { lines } = inspectLast(board, i);
    board[i] = 0;
    if (lines.length > 0) wins.push(i);
  }
  return wins;
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;
}

function scanRay(board: Uint8Array, sx: number, sy: number, dx: number, dy: number, stone: Stone): { count: number; open: number } {
  let count = 0;
  let u = sx + dx;
  let v = sy + dy;
  while (inBounds(u, v) && board[v * BOARD_SIZE + u] === stone) {
    count += 1;
    u += dx;
    v += dy;
  }
  const open = inBounds(u, v) && board[v * BOARD_SIZE + u] === 0 ? 1 : 0;
  return { count, open };
}

function scanDirection(
  board: Uint8Array,
  at: number,
  stone: Stone,
  dx: number,
  dy: number,
): { count: number; openEnds: number } {
  const x = at % BOARD_SIZE;
  const y = Math.floor(at / BOARD_SIZE);
  const a = scanRay(board, x, y, -dx, -dy, stone);
  const b = scanRay(board, x, y, dx, dy, stone);
  return { count: 1 + a.count + b.count, openEnds: a.open + b.open };
}

const RUN_SCORES: Readonly<Record<number, readonly [number, number, number]>> = {
  2: [0, 0, SCORE_OPEN_TWO],
  3: [0, SCORE_SLEEP_THREE, SCORE_OPEN_THREE],
  4: [0, SCORE_CLOSED_FOUR, SCORE_OPEN_FOUR],
};

function classifyRun(count: number, openEnds: number): number {
  if (count === 5) return PROVED_WIN_SCORE;
  const row = RUN_SCORES[count];
  if (row === undefined) return 0;
  return row[openEnds] ?? 0;
}

export function scorePointForStone(board: Uint8Array, at: number, stone: Stone): number {
  if (board[at] !== 0) return 0;
  board[at] = stone;
  let total = 0;
  let strongThreats = 0;
  for (const [dx, dy] of AXES) {
    const { count, openEnds } = scanDirection(board, at, stone, dx, dy);
    const s = classifyRun(count, openEnds);
    if (s >= PROVED_WIN_SCORE) {
      board[at] = 0;
      return PROVED_WIN_SCORE;
    }
    if (s >= SCORE_OPEN_THREE) strongThreats += 1;
    total += s;
  }
  board[at] = 0;
  if (strongThreats >= 2) total += SCORE_DUAL_THREAT;
  return total;
}

function isLineCellEmpty(board: Uint8Array, line: readonly number[], pos: number): boolean {
  if (pos < 0 || pos >= line.length) return false;
  const idx = line[pos];
  return idx !== undefined && board[idx] === 0;
}

function scoreLineForStone(board: Uint8Array, line: readonly number[], stone: Stone): number {
  let score = 0;
  let i = 0;
  while (i < line.length) {
    if (board[line[i] ?? -1] !== stone) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < line.length && board[line[i] ?? -1] === stone) i += 1;
    const openEnds = (isLineCellEmpty(board, line, start - 1) ? 1 : 0) + (isLineCellEmpty(board, line, i) ? 1 : 0);
    score += classifyRun(i - start, openEnds);
  }
  return score;
}

export function evaluateBoard(board: Uint8Array, perspective: Stone): number {
  const opp: Stone = perspective === 1 ? 2 : 1;
  let ownScore = 0;
  let oppScore = 0;
  for (const line of BOARD_LINES) {
    ownScore += scoreLineForStone(board, line, perspective);
    oppScore += scoreLineForStone(board, line, opp);
  }
  const diff = ownScore - oppScore;
  if (diff > MAX_STATIC_SCORE) return MAX_STATIC_SCORE;
  if (diff < -MAX_STATIC_SCORE) return -MAX_STATIC_SCORE;
  return diff;
}
