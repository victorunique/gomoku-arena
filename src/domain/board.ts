export const BOARD_SIZE = 15;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const CENTER_INDEX = 7 * BOARD_SIZE + 7;

const COL_LABELS = 'ABCDEFGHIJKLMNO';

export function isValidIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < CELL_COUNT;
}

export function indexToXY(index: number): readonly [number, number] {
  if (!isValidIndex(index)) {
    throw new RangeError(`Invalid board index: ${String(index)}`);
  }
  return [index % BOARD_SIZE, Math.floor(index / BOARD_SIZE)];
}

export function xyToIndex(x: number, y: number): number | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE) return null;
  return y * BOARD_SIZE + x;
}

export function indexToCoord(index: number): string {
  const [x, y] = indexToXY(index);
  const col = COL_LABELS[x];
  if (col === undefined) {
    throw new RangeError(`Invalid column index: ${String(x)}`);
  }
  return `${col}${String(y + 1)}`;
}

export function coordToIndex(coord: string): number | null {
  const trimmed = coord.trim().toUpperCase();
  if (trimmed.length < 2 || trimmed.length > 3) return null;
  const colChar = trimmed[0];
  if (colChar === undefined) return null;
  const x = COL_LABELS.indexOf(colChar);
  if (x < 0) return null;
  const rowStr = trimmed.slice(1);
  if (!/^\d+$/.test(rowStr)) return null;
  const row = Number(rowStr);
  if (row < 1 || row > BOARD_SIZE) return null;
  return (row - 1) * BOARD_SIZE + x;
}

export function createEmptyBoard(): Uint8Array {
  return new Uint8Array(CELL_COUNT);
}

export function cloneBoard(board: Uint8Array): Uint8Array {
  const copy = new Uint8Array(CELL_COUNT);
  copy.set(board);
  return copy;
}
