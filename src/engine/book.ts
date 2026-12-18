import { BOARD_SIZE, CENTER_INDEX, coordToIndex } from '../domain/board';
import { deriveSeed, mulberry32 } from './rng';

export type OpeningTriplet = readonly [number, number, number];

function mustIdx(coord: string): number {
  const idx = coordToIndex(coord);
  if (idx === null) throw new Error(`Invalid opening coord: ${coord}`);
  return idx;
}

export const OPENING_BOOK: readonly OpeningTriplet[] = [
  [mustIdx('H8'), mustIdx('I8'), mustIdx('H9')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('I9')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('G9')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('G8')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('J8')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('J9')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('J10')],
  [mustIdx('H8'), mustIdx('I8'), mustIdx('G10')],
];

export function transformCenterSymmetry(index: number, sym: number): number {
  let x = (index % BOARD_SIZE) - 7;
  let y = Math.floor(index / BOARD_SIZE) - 7;
  const rot = sym & 3;
  for (let i = 0; i < rot; i += 1) {
    const nx = -y;
    const ny = x;
    x = nx;
    y = ny;
  }
  if ((sym & 4) !== 0) x = -x;
  return (y + 7) * BOARD_SIZE + (x + 7);
}

export function canonicalOpeningKey(b1: number, w: number, b2: number): string {
  let best = '';
  for (let sym = 0; sym < 8; sym += 1) {
    const tb1 = transformCenterSymmetry(b1, sym);
    const tw = transformCenterSymmetry(w, sym);
    const tb2 = transformCenterSymmetry(b2, sym);
    const lo = Math.min(tb1, tb2);
    const hi = Math.max(tb1, tb2);
    const key = `${String(tw).padStart(3, '0')}-${String(lo).padStart(3, '0')}-${String(hi).padStart(3, '0')}`;
    if (best === '' || key < best) best = key;
  }
  return best;
}

function selectBookTriplet(seed: number): OpeningTriplet {
  const rand = mulberry32(deriveSeed(seed, 'S1', 0, 'book'));
  const base = OPENING_BOOK[Math.floor(rand() * OPENING_BOOK.length)] ?? OPENING_BOOK[0];
  if (base === undefined) return [CENTER_INDEX, CENTER_INDEX + 1, CENTER_INDEX + BOARD_SIZE];
  const sym = Math.floor(rand() * 8);
  return [
    transformCenterSymmetry(base[0], sym),
    transformCenterSymmetry(base[1], sym),
    transformCenterSymmetry(base[2], sym),
  ];
}

export function pickOpeningStone(board: Uint8Array, step: number, seed: number): number {
  const triplet = selectBookTriplet(seed);
  const preferred = triplet[step - 1];
  if (preferred !== undefined && board[preferred] === 0) return preferred;
  for (const candidate of triplet) {
    if (board[candidate] === 0) return candidate;
  }
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === 0) return i;
  }
  return CENTER_INDEX;
}
