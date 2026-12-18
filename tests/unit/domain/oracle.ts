import type { Stone } from '../../../src/domain/types';

/**
 * Independent full-board maximal-run oracle (TDD §12.1).
 * Scans every maximal contiguous segment across all 4 axes without reusing inspectLast.
 */
export function findExactFivesOracle(board: Uint8Array, stone: Stone): number[][] {
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];
  const found: number[][] = [];
  for (let y = 0; y < 15; y += 1) {
    for (let x = 0; x < 15; x += 1) {
      if (board[y * 15 + x] !== stone) continue;
      for (const [dx, dy] of dirs) {
        const px = x - dx;
        const py = y - dy;
        const hasPrev = px >= 0 && px < 15 && py >= 0 && py < 15 && board[py * 15 + px] === stone;
        if (hasPrev) continue;
        const run: number[] = [];
        let cx = x;
        let cy = y;
        while (cx >= 0 && cx < 15 && cy >= 0 && cy < 15 && board[cy * 15 + cx] === stone) {
          run.push(cy * 15 + cx);
          cx += dx;
          cy += dy;
        }
        if (run.length === 5) found.push(run);
      }
    }
  }
  return found;
}
