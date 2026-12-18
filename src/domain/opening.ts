import type { Seat, Stone, Turn } from './types';

export function otherSeat(seat: Seat): Seat {
  return seat === 'P1' ? 'P2' : 'P1';
}

export function otherStone(stone: Stone): Stone {
  return stone === 1 ? 2 : 1;
}

export type ColourAssignment = {
  readonly black: Seat;
  readonly white: Seat;
  readonly turn: Turn;
};

export function assignColours(chooser: Seat, choice: Stone): ColourAssignment {
  const other = otherSeat(chooser);
  const black: Seat = choice === 1 ? chooser : other;
  const white: Seat = choice === 2 ? chooser : other;
  return {
    black,
    white,
    turn: { phase: 'S5', actor: white, stone: 2 },
  };
}

export function nextOpeningTurn(
  phase: 'S1' | 'S3',
  step: number,
  opener: Seat,
): Turn {
  const second = otherSeat(opener);
  if (phase === 'S1') {
    if (step === 1) return { phase: 'S1', actor: opener, stone: 2, step: 2 };
    if (step === 2) return { phase: 'S1', actor: opener, stone: 1, step: 3 };
    return { phase: 'S2', actor: second };
  }
  if (step === 1) return { phase: 'S3', actor: second, stone: 1, step: 2 };
  return { phase: 'S4', actor: opener };
}
