import { describe, expect, it } from 'vitest';
import { coordToIndex } from '../../../src/domain/board';
import { createInitialRecord } from '../../../src/domain/replay';
import type { RecordV1 } from '../../../src/domain/types';
import { createInMemoryLocks } from '../../../src/platform/locks';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferencesPatch } from '../../../src/platform/preferences';
import {
  clearLocalData,
  commitGameRecord,
  GAME_KEY,
  loadGameRecord,
  PREFS_KEY,
  recordToken,
  type StorageLike,
} from '../../../src/platform/repository';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

describe('preferences and repository persistence', () => {
  it('loads default preferences and merges partial updates inside lock', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();

    expect(loadPreferences(storage)).toEqual({ ok: true, prefs: DEFAULT_PREFERENCES });

    const r1 = await savePreferencesPatch(storage, locks, { sound: true, lastLevel: 'hard' });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.prefs).toEqual({
        schemaVersion: 1,
        sound: true,
        lastMode: 'cpu',
        lastLevel: 'hard',
        lastOpening: 'basic',
        lastFirstPlayer: 'P1',
      });
    }

    const r2 = await savePreferencesPatch(storage, locks, { lastMode: 'local' });
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.prefs.sound).toBe(true);
      expect(r2.prefs.lastLevel).toBe('hard');
      expect(r2.prefs.lastMode).toBe('local');
    }

    // Legacy preferences containing removed `theme` field load cleanly
    storage.setItem(PREFS_KEY, JSON.stringify({ schemaVersion: 1, theme: 'dark', sound: true, lastMode: 'cpu', lastLevel: 'medium' }));
    const legacyPrefs = loadPreferences(storage);
    expect(legacyPrefs.ok).toBe(true);
    expect(legacyPrefs.prefs.sound).toBe(true);
    expect(legacyPrefs.prefs.lastLevel).toBe('medium');
  });

  it('commits, detects cross-tab token conflicts, and protects corrupt/future records', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    const rec0 = createInitialRecord({ gameId: 'g-1', mode: 'cpu', difficulty: 'hard', opener: 'P1', seed: 10 });

    const first = await commitGameRecord(storage, locks, 'ABSENT', rec0, () => true);
    expect(first.status).toBe('SAVED');

    const loaded = loadGameRecord(storage);
    expect(loaded.status).toBe('OK');
    if (loaded.status === 'OK') {
      expect(loaded.record.gameId).toBe('g-1');
    }

    // Tab A writes revision 1
    const rec1: RecordV1 = {
      ...rec0,
      revision: 1,
      events: [{ type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 }],
    };
    const saveA = await commitGameRecord(storage, locks, recordToken(rec0), rec1, () => true);
    expect(saveA.status).toBe('SAVED');

    // Tab B still holds token for revision 0 -> CONFLICT
    const recB: RecordV1 = {
      ...rec0,
      revision: 1,
      events: [{ type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 1 }],
    };
    const saveB = await commitGameRecord(storage, locks, recordToken(rec0), recB, () => true);
    expect(saveB.status).toBe('CONFLICT');

    // Legacy v1 record without openingRule defaults cleanly to swap2
    const legacyJson = JSON.stringify({
      schemaVersion: 1,
      gameId: 'legacy-1',
      revision: 0,
      mode: 'local',
      difficulty: null,
      opener: 'P1',
      seed: 1,
      events: [],
      offeredAt: [],
    });
    storage.setItem(GAME_KEY, legacyJson);
    const legacyLoaded = loadGameRecord(storage);
    expect(legacyLoaded.status).toBe('OK');
    if (legacyLoaded.status === 'OK') {
      expect(legacyLoaded.record.openingRule).toBe('swap2');
    }

    // Future schema version is PROTECTED and not overwritten
    storage.setItem(GAME_KEY, JSON.stringify({ schemaVersion: 99, future: true }));
    expect(loadGameRecord(storage).status).toBe('PROTECTED');
    const attempt = await commitGameRecord(storage, locks, 'ABSENT', rec0, () => true);
    expect(attempt.status).toBe('PROTECTED');
    expect(storage.getItem(GAME_KEY)).toContain('"schemaVersion":99');
  });

  it('clears only game and preferences keys', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    storage.setItem(GAME_KEY, '{"schemaVersion":1}');
    storage.setItem(PREFS_KEY, '{"schemaVersion":1}');
    storage.setItem('other-app-key', 'keep');

    const res = await clearLocalData(storage, locks);
    expect(res.ok).toBe(true);
    expect(storage.getItem(GAME_KEY)).toBeNull();
    expect(storage.getItem(PREFS_KEY)).toBeNull();
    expect(storage.getItem('other-app-key')).toBe('keep');
  });
});
