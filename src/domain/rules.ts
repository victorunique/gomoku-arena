import { BOARD_SIZE, CELL_COUNT, isValidIndex } from './board';
import type { Stone } from './types';

export type LastMoveInspection = {
  readonly lines: readonly (readonly number[])[];
  readonly overline: boolean;
};

const AXES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function collectAxisRun(
  board: Uint8Array,
  at: number,
  stone: Stone,
  dx: number,
  dy: number,
): number[] {
  const x = at % BOARD_SIZE;
  const y = Math.floor(at / BOARD_SIZE);
  const run: number[] = [at];
  for (const sign of [-1, 1] as const) {
    let u = x + sign * dx;
    let v = y + sign * dy;
    while (u >= 0 && u < BOARD_SIZE && v >= 0 && v < BOARD_SIZE && board[v * BOARD_SIZE + u] === stone) {
      const idx = v * BOARD_SIZE + u;
      if (sign < 0) run.unshift(idx);
      else run.push(idx);
      u += sign * dx;
      v += sign * dy;
    }
  }
  return run;
}

export function inspectLast(board: Uint8Array, at: number): LastMoveInspection {
  if (board.length !== CELL_COUNT || !isValidIndex(at)) {
    throw new RangeError('Invalid last move');
  }
  const stone = board[at];
  if (stone !== 1 && stone !== 2) {
    throw new RangeError('Invalid last move');
  }
  const lines: number[][] = [];
  let overline = false;
  for (const [dx, dy] of AXES) {
    const run = collectAxisRun(board, at, stone, dx, dy);
    if (run.length === 5) lines.push(run);
    if (run.length > 5) overline = true;
  }
  return { lines, overline };
}
