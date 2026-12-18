import { replayRecord } from './replay';
import type { Position, RecordV1, TransitionResult } from './types';

function findLastHumanS5Index(record: RecordV1): number | null {
  for (let i = record.events.length - 1; i >= 0; i -= 1) {
    const ev = record.events[i];
    if (ev !== undefined && ev.phase === 'S5' && ev.type === 'PLACE' && ev.actor === 'P1') {
      return i;
    }
  }
  return null;
}

function computeOpeningUndoPrefix(record: RecordV1, position: Position): number | null {
  const { turn } = position;
  if (turn.phase === 'S1') {
    if (record.mode === 'cpu' && turn.actor === 'P2') return null;
    return record.events.length > 0 ? record.events.length - 1 : null;
  }
  if (turn.phase === 'S3') {
    if (record.mode === 'cpu' && turn.actor === 'P2') return null;
    return record.events.length > 3 ? record.events.length - 1 : null;
  }
  return null;
}

export function computeUndoPrefix(record: RecordV1, position: Position): number | null {
  const { turn } = position;
  if (turn.phase === 'S2' || turn.phase === 'S4' || turn.phase === 'END') return null;
  if (turn.phase === 'S1' || turn.phase === 'S3') {
    return computeOpeningUndoPrefix(record, position);
  }
  if (record.mode === 'cpu') {
    return findLastHumanS5Index(record);
  }
  const last = record.events[record.events.length - 1];
  if (last === undefined || last.phase !== 'S5' || last.type !== 'PLACE') return null;
  return record.events.length - 1;
}

export function applyUndo(record: RecordV1, position: Position): TransitionResult {
  const prefixLen = computeUndoPrefix(record, position);
  if (prefixLen === null) {
    return { ok: false, code: 'CANNOT_UNDO', message: 'No move to undo yet.' };
  }
  const nextEvents = record.events.slice(0, prefixLen);
  const nextOfferedAt = record.offeredAt.filter((at) => at <= prefixLen);
  const nextRecord: RecordV1 = {
    ...record,
    revision: record.revision + 1,
    events: nextEvents,
    offeredAt: nextOfferedAt,
  };
  const replayed = replayRecord(nextRecord);
  if (!replayed.ok) return replayed;
  return { ok: true, record: nextRecord, position: replayed.position };
}
