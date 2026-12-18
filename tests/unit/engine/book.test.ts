import { describe, expect, it } from 'vitest';
import { isValidIndex } from '../../../src/domain/board';
import { canonicalOpeningKey, OPENING_BOOK, pickOpeningStone } from '../../../src/engine/book';
import { deriveSeed, mulberry32 } from '../../../src/engine/rng';

describe('seeded PRNG and Swap2 opening book', () => {
  it('produces deterministic sequences and distinct purpose streams', () => {
    const s1 = deriveSeed(20261218, 'S1', 0, 'book');
    const s2 = deriveSeed(20261218, 'S1', 0, 'book');
    const s3 = deriveSeed(20261218, 'S1', 0, 'tie');
    expect(s1).toBe(s2);
    expect(s1).not.toBe(s3);

    const rA = mulberry32(s1);
    const rB = mulberry32(s2);
    expect([rA(), rA(), rA()]).toEqual([rB(), rB(), rB()]);
  });

  it('contains at least 8 distinct canonical 3-stone layouts under D4 symmetry and black swap', () => {
    expect(OPENING_BOOK.length).toBeGreaterThanOrEqual(8);
    const keys = new Set<string>();
    for (const layout of OPENING_BOOK) {
      expect(layout.length).toBe(3);
      for (const idx of layout) expect(isValidIndex(idx)).toBe(true);
      expect(new Set(layout).size).toBe(3);
      keys.add(canonicalOpeningKey(layout[0], layout[1], layout[2]));
    }
    expect(keys.size).toBeGreaterThanOrEqual(8);
  });

  it('picks valid non-overlapping stones across S1 steps 1, 2, 3', () => {
    const board = new Uint8Array(225);
    const first = pickOpeningStone(board, 1, 42);
    expect(isValidIndex(first)).toBe(true);
    board[first] = 1;

    const second = pickOpeningStone(board, 2, 42);
    expect(isValidIndex(second)).toBe(true);
    expect(second).not.toBe(first);
    board[second] = 2;

    const third = pickOpeningStone(board, 3, 42);
    expect(isValidIndex(third)).toBe(true);
    expect(third).not.toBe(first);
    expect(third).not.toBe(second);
  });
});
