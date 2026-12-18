export type Seat = 'P1' | 'P2';
export type Stone = 1 | 2;
export type CellValue = 0 | Stone;
export type Level = 'easy' | 'medium' | 'hard';
export type OpeningRule = 'basic' | 'swap2';

export type Mode =
  | { readonly mode: 'cpu'; readonly difficulty: Level }
  | { readonly mode: 'local'; readonly difficulty: null };

export type LivePhase = 'S1' | 'S2' | 'S3' | 'S4' | 'S5';

export type PlaceEvent = {
  readonly type: 'PLACE';
  readonly phase: 'S1' | 'S3' | 'S5';
  readonly actor: Seat;
  readonly at: number;
  readonly stone: Stone;
};

export type AddTwoEvent = {
  readonly type: 'ADD_TWO';
  readonly phase: 'S2';
  readonly actor: Seat;
};

export type ChooseColourEvent = {
  readonly type: 'CHOOSE_COLOUR';
  readonly phase: 'S2' | 'S4';
  readonly actor: Seat;
  readonly stone: Stone;
};

export type MoveEvent = PlaceEvent | AddTwoEvent | ChooseColourEvent;

export type Outcome =
  | { readonly kind: 'five'; readonly winner: Seat; readonly lines: readonly (readonly number[])[] }
  | { readonly kind: 'resign'; readonly winner: Seat }
  | { readonly kind: 'full' | 'agreement' };

export type Turn =
  | { readonly phase: 'S1' | 'S3'; readonly actor: Seat; readonly stone: Stone; readonly step: number }
  | { readonly phase: 'S2' | 'S4'; readonly actor: Seat }
  | { readonly phase: 'S5'; readonly actor: Seat; readonly stone: Stone }
  | { readonly phase: 'END'; readonly outcome: Outcome };

export type RecordV1 = Mode & {
  readonly schemaVersion: 1;
  readonly gameId: string;
  readonly revision: number;
  readonly openingRule: OpeningRule;
  readonly opener: Seat;
  readonly seed: number;
  readonly events: readonly MoveEvent[];
  readonly offeredAt: readonly number[];
};

export type Position = {
  readonly board: Uint8Array;
  readonly count: number;
  readonly last: number | null;
  readonly black: Seat | null;
  readonly white: Seat | null;
  readonly turn: Turn;
  readonly overlineTriggered: boolean;
};

export type DomainErrorCode =
  | 'BAD_SCHEMA'
  | 'BAD_PHASE'
  | 'NOT_YOUR_TURN'
  | 'BAD_ACTION'
  | 'BAD_STONE'
  | 'OUT_OF_RANGE'
  | 'OCCUPIED'
  | 'GAME_ENDED'
  | 'CANNOT_UNDO';

export type ReplayResult =
  | { readonly ok: true; readonly position: Position }
  | { readonly ok: false; readonly code: DomainErrorCode; readonly message: string };

export type TransitionResult =
  | { readonly ok: true; readonly record: RecordV1; readonly position: Position }
  | { readonly ok: false; readonly code: DomainErrorCode; readonly message: string };
