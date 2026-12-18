import type { Level, OpeningRule, Seat } from '../domain/types';
import { WRITE_LOCK_NAME, type LockProvider } from './locks';

export const PREFS_KEY = 'gomoku-arena:preferences';

export type ThemePreference = 'system' | 'light' | 'dark';

export type PreferencesV1 = {
  readonly schemaVersion: 1;
  readonly theme: ThemePreference;
  readonly sound: boolean;
  readonly lastMode: 'cpu' | 'local';
  readonly lastLevel: Level;
  readonly lastOpening: OpeningRule;
  readonly lastFirstPlayer: Seat;
};

export const DEFAULT_PREFERENCES: PreferencesV1 = {
  schemaVersion: 1,
  theme: 'system',
  sound: false,
  lastMode: 'cpu',
  lastLevel: 'easy',
  lastOpening: 'basic',
  lastFirstPlayer: 'P1',
};

export type StorageReader = {
  getItem(key: string): string | null;
};

export type StorageLike = StorageReader & {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function parseTheme(raw: unknown): ThemePreference {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT_PREFERENCES.theme;
}

function parseMode(raw: unknown): 'cpu' | 'local' {
  return raw === 'local' ? 'local' : 'cpu';
}

function parseLevel(raw: unknown): Level {
  return raw === 'medium' || raw === 'hard' || raw === 'easy' ? raw : DEFAULT_PREFERENCES.lastLevel;
}

function parseOpening(raw: unknown): OpeningRule {
  return raw === 'swap2' ? 'swap2' : 'basic';
}

function parseFirstPlayer(raw: unknown): Seat {
  return raw === 'P2' ? 'P2' : 'P1';
}

export function loadPreferences(storage: StorageReader | null): { readonly ok: boolean; readonly prefs: PreferencesV1 } {
  if (storage === null) return { ok: false, prefs: DEFAULT_PREFERENCES };
  try {
    const raw = storage.getItem(PREFS_KEY);
    if (raw === null) return { ok: true, prefs: DEFAULT_PREFERENCES };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ok: true, prefs: DEFAULT_PREFERENCES };
    const rec = parsed as Record<string, unknown>;
    if (rec['schemaVersion'] !== 1) return { ok: true, prefs: DEFAULT_PREFERENCES };
    return {
      ok: true,
      prefs: {
        schemaVersion: 1,
        theme: parseTheme(rec['theme']),
        sound: typeof rec['sound'] === 'boolean' ? rec['sound'] : false,
        lastMode: parseMode(rec['lastMode']),
        lastLevel: parseLevel(rec['lastLevel']),
        lastOpening: parseOpening(rec['lastOpening']),
        lastFirstPlayer: parseFirstPlayer(rec['lastFirstPlayer']),
      },
    };
  } catch {
    return { ok: false, prefs: DEFAULT_PREFERENCES };
  }
}

export async function savePreferencesPatch(
  storage: StorageLike | null,
  locks: LockProvider | null,
  patch: Partial<Omit<PreferencesV1, 'schemaVersion'>>,
): Promise<{ readonly ok: boolean; readonly prefs: PreferencesV1 }> {
  if (storage === null || locks === null) {
    return { ok: false, prefs: { ...DEFAULT_PREFERENCES, ...patch } };
  }
  try {
    return await locks.request(WRITE_LOCK_NAME, () => {
      const current = loadPreferences(storage).prefs;
      const merged: PreferencesV1 = { ...current, ...patch, schemaVersion: 1 };
      storage.setItem(PREFS_KEY, JSON.stringify(merged));
      return { ok: true, prefs: merged };
    });
  } catch {
    return { ok: false, prefs: { ...DEFAULT_PREFERENCES, ...patch } };
  }
}
