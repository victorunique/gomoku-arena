import { isValidIndex } from '../domain/board';
import { replayRecord } from '../domain/replay';
import type { Level, MoveEvent, OpeningRule, Position, RecordV1, Seat, Stone } from '../domain/types';
import { WRITE_LOCK_NAME, type LockProvider } from './locks';
import { PREFS_KEY, type StorageLike, type StorageReader } from './preferences';

export { PREFS_KEY, type StorageLike, type StorageReader };
export const GAME_KEY = 'gomoku-arena:game';
const MAX_RECORD_BYTES = 65_536;
const MAX_EVENTS = 227;

export type RecordToken = 'ABSENT' | `${string}:${number}`;

export type LoadGameResult =
  | { readonly status: 'ABSENT' }
  | { readonly status: 'OK'; readonly record: RecordV1; readonly position: Position; readonly token: RecordToken }
  | { readonly status: 'PROTECTED' }
  | { readonly status: 'UNAVAILABLE' };

export type CommitResult =
  | { readonly status: 'SAVED'; readonly token: RecordToken }
  | { readonly status: 'CONFLICT' }
  | { readonly status: 'PROTECTED' }
  | { readonly status: 'CANCELLED' }
  | { readonly status: 'UNAVAILABLE' };

export function recordToken(record: RecordV1): RecordToken {
  return `${record.gameId}:${record.revision}`;
}

function isSeat(val: unknown): val is Seat {
  return val === 'P1' || val === 'P2';
}

function isStone(val: unknown): val is Stone {
  return val === 1 || val === 2;
}

function isLevel(val: unknown): val is Level {
  return val === 'easy' || val === 'medium' || val === 'hard';
}

function isPlacePhase(val: unknown): val is 'S1' | 'S3' | 'S5' {
  return val === 'S1' || val === 'S3' || val === 'S5';
}

function parsePlaceEvent(e: Record<string, unknown>, actor: Seat): MoveEvent | null {
  if (!isPlacePhase(e['phase'])) return null;
  const at = e['at'];
  if (typeof at !== 'number' || !isValidIndex(at) || !isStone(e['stone'])) return null;
  return { type: 'PLACE', phase: e['phase'], actor, at, stone: e['stone'] };
}

function parseChooseEvent(e: Record<string, unknown>, actor: Seat): MoveEvent | null {
  if ((e['phase'] !== 'S2' && e['phase'] !== 'S4') || !isStone(e['stone'])) return null;
  return { type: 'CHOOSE_COLOUR', phase: e['phase'], actor, stone: e['stone'] };
}

function parseEvent(raw: unknown): MoveEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const e = raw as Record<string, unknown>;
  if (!isSeat(e['actor'])) return null;
  if (e['type'] === 'ADD_TWO' && e['phase'] === 'S2') {
    return { type: 'ADD_TWO', phase: 'S2', actor: e['actor'] };
  }
  if (e['type'] === 'CHOOSE_COLOUR') return parseChooseEvent(e, e['actor']);
  if (e['type'] === 'PLACE') return parsePlaceEvent(e, e['actor']);
  return null;
}

function parseEvents(raw: unknown): MoveEvent[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_EVENTS) return null;
  const events: MoveEvent[] = [];
  for (const item of raw) {
    const parsed = parseEvent(item);
    if (parsed === null) return null;
    events.push(parsed);
  }
  return events;
}

function parseOfferedAt(raw: unknown, maxLen: number): number[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item > maxLen || seen.has(item)) {
      return null;
    }
    seen.add(item);
    out.push(item);
  }
  return out;
}

function isValidId(val: unknown): val is string {
  return typeof val === 'string' && val.length > 0 && val.length <= 128;
}

function isValidUint32(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 0xffffffff;
}

function parseHeader(rec: Record<string, unknown>): { gameId: string; revision: number; seed: number; opener: Seat } | null {
  if (rec['schemaVersion'] !== 1) return null;
  const gameId = rec['gameId'];
  const rev = rec['revision'];
  const seed = rec['seed'];
  if (!isValidId(gameId) || !isValidUint32(seed) || !isSeat(rec['opener'])) return null;
  if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 0) return null;
  return { gameId, revision: rev, seed, opener: rec['opener'] };
}

function parseOpeningRule(val: unknown): OpeningRule | null {
  if (val === undefined || val === 'swap2') return 'swap2';
  if (val === 'basic') return 'basic';
  return null;
}

function parseRecordFields(rec: Record<string, unknown>): RecordV1 | null {
  const header = parseHeader(rec);
  if (header === null) return null;
  const openingRule = parseOpeningRule(rec['openingRule']);
  if (openingRule === null) return null;
  const events = parseEvents(rec['events']);
  if (events === null) return null;
  const offeredAt = parseOfferedAt(rec['offeredAt'], events.length);
  if (offeredAt === null) return null;

  const base = { schemaVersion: 1 as const, ...header, openingRule, events, offeredAt };
  if (rec['mode'] === 'cpu' && isLevel(rec['difficulty'])) {
    return { ...base, mode: 'cpu', difficulty: rec['difficulty'] };
  }
  if (rec['mode'] === 'local' && rec['difficulty'] === null) {
    return { ...base, mode: 'local', difficulty: null };
  }
  return null;
}

function parseJsonRecord(raw: string): RecordV1 | null {
  if (new TextEncoder().encode(raw).length > MAX_RECORD_BYTES) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return parseRecordFields(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function loadGameRecord(storage: StorageReader | null): LoadGameResult {
  if (storage === null) return { status: 'UNAVAILABLE' };
  let raw: string | null;
  try {
    raw = storage.getItem(GAME_KEY);
  } catch {
    return { status: 'UNAVAILABLE' };
  }
  if (raw === null) return { status: 'ABSENT' };
  const record = parseJsonRecord(raw);
  if (record === null) return { status: 'PROTECTED' };
  const replayed = replayRecord(record);
  if (!replayed.ok || replayed.position.turn.phase === 'END') return { status: 'PROTECTED' };
  return { status: 'OK', record, position: replayed.position, token: recordToken(record) };
}

export async function commitGameRecord(
  storage: StorageLike | null,
  locks: LockProvider | null,
  expected: RecordToken,
  next: RecordV1 | null,
  isGuardValid: () => boolean,
): Promise<CommitResult> {
  if (storage === null || locks === null) return { status: 'UNAVAILABLE' };
  try {
    return await locks.request(WRITE_LOCK_NAME, () => {
      if (!isGuardValid()) return { status: 'CANCELLED' };
      const current = loadGameRecord(storage);
      if (current.status === 'UNAVAILABLE' || current.status === 'PROTECTED') return { status: current.status };
      const curToken: RecordToken = current.status === 'ABSENT' ? 'ABSENT' : current.token;
      if (curToken !== expected) return { status: 'CONFLICT' };
      if (next === null) {
        storage.removeItem(GAME_KEY);
        return { status: 'SAVED', token: 'ABSENT' };
      }
      storage.setItem(GAME_KEY, JSON.stringify(next));
      return { status: 'SAVED', token: recordToken(next) };
    });
  } catch {
    return { status: 'UNAVAILABLE' };
  }
}

export async function clearLocalData(
  storage: StorageLike | null,
  locks: LockProvider | null,
): Promise<{ readonly ok: boolean; readonly failedKeys: readonly string[] }> {
  if (storage === null || locks === null) return { ok: false, failedKeys: [GAME_KEY, PREFS_KEY] };
  try {
    return await locks.request(WRITE_LOCK_NAME, () => {
      const failed: string[] = [];
      for (const key of [GAME_KEY, PREFS_KEY]) {
        try {
          storage.removeItem(key);
        } catch {
          failed.push(key);
        }
      }
      return { ok: failed.length === 0, failedKeys: failed };
    });
  } catch {
    return { ok: false, failedKeys: [GAME_KEY, PREFS_KEY] };
  }
}
