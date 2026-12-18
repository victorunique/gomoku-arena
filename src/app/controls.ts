import { CELL_COUNT } from '../domain/board';
import { inspectLast } from '../domain/rules';
import { computeUndoPrefix } from '../domain/undo';
import type { LivePhase, Position, RecordV1, Seat, Stone } from '../domain/types';

export type ControlState = {
  readonly isCpuTurn: boolean;
  readonly isGameOver: boolean;
  readonly canPlace: boolean;
  readonly canChooseColour: boolean;
  readonly canAddTwo: boolean;
  readonly canUndo: boolean;
  readonly canHint: boolean;
  readonly canOfferDraw: boolean;
  readonly canResign: boolean;
};

const EMPTY_CONTROLS: ControlState = {
  isCpuTurn: false,
  isGameOver: false,
  canPlace: false,
  canChooseColour: false,
  canAddTwo: false,
  canUndo: false,
  canHint: false,
  canOfferDraw: false,
  canResign: false,
};

export function isCpuSeat(record: RecordV1, seat: Seat): boolean {
  return record.mode === 'cpu' && seat === 'P2';
}

function isPlacePhase(phase: LivePhase): boolean {
  return phase === 'S1' || phase === 'S3' || phase === 'S5';
}

function isChoicePhase(phase: LivePhase): boolean {
  return phase === 'S2' || phase === 'S4';
}

function canOfferDrawNow(record: RecordV1, position: Position): boolean {
  const bothActed = record.openingRule === 'swap2' || position.count >= 2;
  return bothActed && !record.offeredAt.includes(record.events.length);
}

function deriveLiveControls(
  record: RecordV1,
  position: Position,
  phase: LivePhase,
  actor: Seat,
  isThinking: boolean,
  hasHint: boolean,
): ControlState {
  const cpuTurn = isCpuSeat(record, actor);
  const humanActive = !cpuTurn && !isThinking;
  const s5Human = humanActive && phase === 'S5';
  return {
    isCpuTurn: cpuTurn,
    isGameOver: false,
    canPlace: humanActive && isPlacePhase(phase),
    canChooseColour: humanActive && isChoicePhase(phase),
    canAddTwo: humanActive && phase === 'S2',
    canUndo: computeUndoPrefix(record, position) !== null,
    canHint: s5Human || (!cpuTurn && phase === 'S5' && hasHint),
    canOfferDraw: s5Human && canOfferDrawNow(record, position),
    canResign: s5Human,
  };
}

export function deriveControls(
  record: RecordV1 | null,
  position: Position | null,
  isThinking: boolean,
  hasHint: boolean,
): ControlState {
  if (record === null || position === null) return EMPTY_CONTROLS;
  const { turn } = position;
  if (turn.phase === 'END') return { ...EMPTY_CONTROLS, isGameOver: true };
  return deriveLiveControls(record, position, turn.phase, turn.actor, isThinking, hasHint);
}

function hasImmediateWin(board: Uint8Array, stone: Stone): boolean {
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (board[i] !== 0) continue;
    board[i] = stone;
    const { lines } = inspectLast(board, i);
    board[i] = 0;
    if (lines.length > 0) return true;
  }
  return false;
}

export function canCpuAcceptDraw(position: Position): boolean {
  const emptyCount = CELL_COUNT - position.count;
  if (emptyCount > 10) return false;
  const copy = new Uint8Array(position.board);
  return !hasImmediateWin(copy, 1) && !hasImmediateWin(copy, 2);
}
