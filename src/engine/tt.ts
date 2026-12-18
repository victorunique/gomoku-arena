import { CELL_COUNT } from '../domain/board';
import type { Stone } from '../domain/types';

export const TT_SIZE = 16_384;
const TT_MASK = TT_SIZE - 1;
const PACKED_BYTES = 57;

export type BoundFlag = 0 | 1 | 2; // 0 = EXACT, 1 = LOWER, 2 = UPPER

export type TTEntry = {
  readonly packed: Uint8Array;
  readonly side: Stone;
  readonly depth: number;
  readonly score: number;
  readonly flag: BoundFlag;
  readonly bestMove: number;
};

export function packBoard(board: Uint8Array): Uint8Array {
  const packed = new Uint8Array(PACKED_BYTES);
  for (let i = 0; i < CELL_COUNT; i += 1) {
    const val = board[i] ?? 0;
    const byteIdx = i >> 2;
    const shift = (i & 3) << 1;
    packed[byteIdx] = (packed[byteIdx] ?? 0) | ((val & 3) << shift);
  }
  return packed;
}

function samePacked(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < PACKED_BYTES; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function hashPacked(packed: Uint8Array, side: Stone): number {
  let h = (0x811c9dc5 ^ side) >>> 0;
  for (let i = 0; i < PACKED_BYTES; i += 1) {
    h ^= packed[i] ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h & TT_MASK;
}

export class TranspositionTable {
  private readonly slots = new Array<TTEntry | undefined>(TT_SIZE);

  public get(board: Uint8Array, side: Stone): TTEntry | null {
    const packed = packBoard(board);
    const entry = this.slots[hashPacked(packed, side)];
    if (entry === undefined || entry.side !== side) return null;
    return samePacked(entry.packed, packed) ? entry : null;
  }

  public set(board: Uint8Array, side: Stone, depth: number, score: number, flag: BoundFlag, bestMove: number): void {
    const packed = packBoard(board);
    const idx = hashPacked(packed, side);
    const existing = this.slots[idx];
    if (existing !== undefined && existing.depth > depth) return;
    this.slots[idx] = { packed, side, depth, score, flag, bestMove };
  }
}
