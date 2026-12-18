import type { Level, Mode, OpeningRule, Position, RecordV1, Seat } from '../domain/types';
import type { PreferencesV1 } from '../platform/preferences';
import type { HintReason } from '../worker/protocol';

export type { HintReason };

export type ScreenKind = 'setup' | 'resume' | 'play';

export type DialogState =
  | { readonly type: 'help' }
  | { readonly type: 'more' }
  | { readonly type: 'leave'; readonly target: 'setup' }
  | { readonly type: 'resign' }
  | { readonly type: 'clear-data' }
  | { readonly type: 'undo'; readonly requester: Seat; readonly lastAt: number; readonly lastActor: Seat }
  | { readonly type: 'draw-offer'; readonly requester: Seat; readonly responder: Seat };

export type HintState = {
  readonly at: number;
  readonly reason: HintReason;
  readonly revision: number;
};

export type SavedSummary = {
  readonly record: RecordV1;
  readonly position: Position;
};

export type AppState = {
  readonly screen: ScreenKind;
  readonly prefs: PreferencesV1;
  readonly setupMode: 'cpu' | 'local';
  readonly setupLevel: Level;
  readonly setupOpening: OpeningRule;
  readonly setupFirstPlayer: Seat;
  readonly record: RecordV1 | null;
  readonly position: Position | null;
  readonly savedSummary: SavedSummary | null;
  readonly dialog: DialogState | null;
  readonly hint: HintState | null;
  readonly isThinking: boolean;
  readonly isHintLoading: boolean;
  readonly notice: string | null;
  readonly storageUnavailable: boolean;
  readonly protectedRecord: boolean;
  readonly conflict: boolean;
  readonly degradedEngine: boolean;
  readonly announcement: string;
};

export function createInitialAppState(prefs: PreferencesV1): AppState {
  return {
    screen: 'setup',
    prefs,
    setupMode: prefs.lastMode,
    setupLevel: prefs.lastLevel,
    setupOpening: prefs.lastOpening,
    setupFirstPlayer: prefs.lastFirstPlayer,
    record: null,
    position: null,
    savedSummary: null,
    dialog: null,
    hint: null,
    isThinking: false,
    isHintLoading: false,
    notice: null,
    storageUnavailable: false,
    protectedRecord: false,
    conflict: false,
    degradedEngine: false,
    announcement: '',
  };
}

export function budgetForLevel(level: Level): number {
  if (level === 'easy') return 80;
  if (level === 'medium') return 300;
  return 1000;
}

export function toMode(mode: 'cpu' | 'local', level: Level): Mode {
  return mode === 'cpu' ? { mode: 'cpu', difficulty: level } : { mode: 'local', difficulty: null };
}
