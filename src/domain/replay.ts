import { CELL_COUNT, cloneBoard, createEmptyBoard, isValidIndex } from './board';
import { assignColours, nextOpeningTurn, otherSeat, otherStone } from './opening';
import { inspectLast } from './rules';
import type {
  DomainErrorCode,
  Mode,
  MoveEvent,
  OpeningRule,
  PlaceEvent,
  Position,
  RecordV1,
  ReplayResult,
  Seat,
  Stone,
  TransitionResult,
  Turn,
} from './types';

export type InitialRecordInput = Mode & {
  readonly gameId: string;
  readonly openingRule?: OpeningRule;
  readonly opener: Seat;
  readonly seed: number;
};

export function createInitialRecord(input: InitialRecordInput): RecordV1 {
  const base = {
    schemaVersion: 1 as const,
    gameId: input.gameId,
    revision: 0,
    openingRule: input.openingRule ?? 'swap2',
    opener: input.opener,
    seed: input.seed >>> 0,
    events: [] as readonly MoveEvent[],
    offeredAt: [] as readonly number[],
  };
  if (input.mode === 'cpu') {
    return { ...base, mode: 'cpu', difficulty: input.difficulty };
  }
  return { ...base, mode: 'local', difficulty: null };
}

export function createInitialPosition(opener: Seat, openingRule: OpeningRule = 'swap2'): Position {
  if (openingRule === 'basic') {
    return {
      board: createEmptyBoard(),
      count: 0,
      last: null,
      black: opener,
      white: otherSeat(opener),
      turn: { phase: 'S5', actor: opener, stone: 1 },
      overlineTriggered: false,
    };
  }
  return {
    board: createEmptyBoard(),
    count: 0,
    last: null,
    black: null,
    white: null,
    turn: { phase: 'S1', actor: opener, stone: 1, step: 1 },
    overlineTriggered: false,
  };
}

function fail(code: DomainErrorCode, message: string): ReplayResult {
  return { ok: false, code, message };
}

function seatForStone(position: Position, stone: Stone): Seat {
  const seat = stone === 1 ? position.black : position.white;
  if (seat === null) {
    throw new Error('Colour map missing in S5');
  }
  return seat;
}

function applyPlaceS5(
  board: Uint8Array,
  position: Position,
  event: PlaceEvent,
): Position {
  const count = position.count + 1;
  const { lines, overline } = inspectLast(board, event.at);
  let turn: Turn;
  if (lines.length > 0) {
    turn = { phase: 'END', outcome: { kind: 'five', winner: seatForStone(position, event.stone), lines } };
  } else if (count === CELL_COUNT) {
    turn = { phase: 'END', outcome: { kind: 'full' } };
  } else {
    const nextStone = otherStone(event.stone);
    turn = { phase: 'S5', actor: seatForStone(position, nextStone), stone: nextStone };
  }
  return {
    ...position,
    board,
    count,
    last: event.at,
    turn,
    overlineTriggered: position.overlineTriggered || (overline && lines.length === 0),
  };
}

function stepPlace(
  position: Position,
  opener: Seat,
  event: PlaceEvent,
): ReplayResult {
  const { turn } = position;
  if (turn.phase !== 'S1' && turn.phase !== 'S3' && turn.phase !== 'S5') {
    return fail('BAD_PHASE', 'Placement is not allowed in this phase.');
  }
  if (event.phase !== turn.phase) return fail('BAD_PHASE', 'Mismatched event phase.');
  if (event.actor !== turn.actor) return fail('NOT_YOUR_TURN', 'Wrong actor for move.');
  if (event.stone !== turn.stone) return fail('BAD_STONE', 'Wrong stone colour.');
  if (!isValidIndex(event.at)) return fail('OUT_OF_RANGE', 'Coordinate out of range.');
  if (position.board[event.at] !== 0) return fail('OCCUPIED', 'That spot is taken.');

  const board = cloneBoard(position.board);
  board[event.at] = event.stone;
  if (turn.phase === 'S5') {
    return { ok: true, position: applyPlaceS5(board, position, event) };
  }
  return {
    ok: true,
    position: {
      ...position,
      board,
      count: position.count + 1,
      last: event.at,
      turn: nextOpeningTurn(turn.phase, turn.step, opener),
    },
  };
}

function stepChoiceOrAdd(
  position: Position,
  opener: Seat,
  event: Exclude<MoveEvent, PlaceEvent>,
): ReplayResult {
  const { turn } = position;
  if (turn.phase !== 'S2' && turn.phase !== 'S4') {
    return fail('BAD_PHASE', 'Opening choice is not allowed in this phase.');
  }
  if (event.phase !== turn.phase) return fail('BAD_PHASE', 'Mismatched event phase.');
  if (event.actor !== turn.actor) return fail('NOT_YOUR_TURN', 'Wrong actor for choice.');

  if (event.type === 'ADD_TWO') {
    if (turn.phase !== 'S2') return fail('BAD_ACTION', 'Add two stones is only allowed in S2.');
    return {
      ok: true,
      position: { ...position, turn: { phase: 'S3', actor: otherSeat(opener), stone: 2, step: 1 } },
    };
  }
  const assigned = assignColours(event.actor, event.stone);
  return {
    ok: true,
    position: { ...position, black: assigned.black, white: assigned.white, turn: assigned.turn },
  };
}

export function stepPosition(
  position: Position,
  opener: Seat,
  event: MoveEvent,
): ReplayResult {
  if (position.turn.phase === 'END') {
    return fail('GAME_ENDED', 'The game has already ended.');
  }
  if (event.type === 'PLACE') {
    return stepPlace(position, opener, event);
  }
  return stepChoiceOrAdd(position, opener, event);
}

export function applyEvent(
  record: RecordV1,
  position: Position,
  event: MoveEvent,
): TransitionResult {
  const stepped = stepPosition(position, record.opener, event);
  if (!stepped.ok) return stepped;
  return {
    ok: true,
    record: {
      ...record,
      revision: record.revision + 1,
      events: [...record.events, event],
    },
    position: stepped.position,
  };
}

export function replayRecord(record: RecordV1): ReplayResult {
  let position = createInitialPosition(record.opener, record.openingRule);
  for (const event of record.events) {
    const stepped = stepPosition(position, record.opener, event);
    if (!stepped.ok) return stepped;
    position = stepped.position;
  }
  return { ok: true, position };
}
