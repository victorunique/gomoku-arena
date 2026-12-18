import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  CELL_COUNT,
  CENTER_INDEX,
  cloneBoard,
  coordToIndex,
  createEmptyBoard,
  indexToCoord,
  isValidIndex,
} from '../../../src/domain/board';

describe('board coordinates and helpers', () => {
  it('maps corner and centre indices to coordinates accurately', () => {
    expect(BOARD_SIZE).toBe(15);
    expect(CELL_COUNT).toBe(225);
    expect(CENTER_INDEX).toBe(112);

    expect(indexToCoord(0)).toBe('A1');
    expect(indexToCoord(14)).toBe('O1');
    expect(indexToCoord(112)).toBe('H8');
    expect(indexToCoord(210)).toBe('A15');
    expect(indexToCoord(224)).toBe('O15');
  });

  it('maps coordinates back to zero-based indices', () => {
    expect(coordToIndex('A1')).toBe(0);
    expect(coordToIndex('O1')).toBe(14);
    expect(coordToIndex('H8')).toBe(112);
    expect(coordToIndex('a15')).toBe(210);
    expect(coordToIndex('O15')).toBe(224);
  });

  it('rejects out-of-range indices and malformed coordinates', () => {
    expect(isValidIndex(-1)).toBe(false);
    expect(isValidIndex(225)).toBe(false);
    expect(isValidIndex(1.5)).toBe(false);
    expect(isValidIndex(Number.NaN)).toBe(false);
    expect(isValidIndex(0)).toBe(true);
    expect(isValidIndex(224)).toBe(true);

    expect(() => indexToCoord(-1)).toThrow(RangeError);
    expect(() => indexToCoord(225)).toThrow(RangeError);

    expect(coordToIndex('')).toBeNull();
    expect(coordToIndex('P1')).toBeNull();
    expect(coordToIndex('A0')).toBeNull();
    expect(coordToIndex('A16')).toBeNull();
    expect(coordToIndex('H88')).toBeNull();
    expect(coordToIndex('11')).toBeNull();
  });

  it('creates and clones immutable-safe 225-byte boards', () => {
    const empty = createEmptyBoard();
    expect(empty.length).toBe(225);
    expect(empty.every((v) => v === 0)).toBe(true);

    empty[112] = 1;
    const copy = cloneBoard(empty);
    expect(copy[112]).toBe(1);
    copy[112] = 2;
    expect(empty[112]).toBe(1);
  });
});
