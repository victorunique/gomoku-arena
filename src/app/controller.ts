import { indexToCoord } from '../domain/board';
import { otherSeat } from '../domain/opening';
import { applyEvent, createInitialRecord, replayRecord } from '../domain/replay';
import type { Level, Mode, MoveEvent, OpeningRule, Position, RecordV1, Seat, Stone, Turn } from '../domain/types';
import { applyUndo } from '../domain/undo';
import type { LockProvider } from '../platform/locks';
import { loadPreferences, savePreferencesPatch, type PreferencesV1, type ThemePreference } from '../platform/preferences';
import { clearLocalData, commitGameRecord, loadGameRecord, type RecordToken, type StorageLike } from '../platform/repository';
import type { SoundPlayer } from '../platform/sound';
import { isMatchingStamp, PROTOCOL_VERSION, type EngineReply, type EngineRequest, type Proposal } from '../worker/protocol';
import { budgetForLevel, createInitialAppState, toMode, type AppState, type DialogState } from './commands';
import { canCpuAcceptDraw, deriveControls, isCpuSeat } from './controls';

export type EngineReplyCallback = (reply: EngineReply) => void;

export type EnginePort = {
  readonly onReply: (cb: EngineReplyCallback) => void;
  readonly submit: (req: EngineRequest) => void;
  readonly cancel: () => void;
  readonly retry?: () => void;
  readonly dispose: () => void;
};

export type ControllerDeps = {
  readonly storage: StorageLike | null;
  readonly locks: LockProvider | null;
  readonly engine: EnginePort;
  readonly sound: SoundPlayer;
  readonly idGen: () => string;
  readonly seedGen: () => number;
  readonly now: () => number;
  readonly minObserveMs?: number;
};

export type StateListener = (state: AppState) => void;

export type AppController = {
  readonly getState: () => AppState;
  readonly subscribe: (listener: StateListener) => () => void;
  readonly init: () => Promise<void>;
  readonly setSetupMode: (mode: 'cpu' | 'local') => void;
  readonly setSetupLevel: (level: Level) => void;
  readonly setSetupOpening: (opening: OpeningRule) => void;
  readonly setSetupFirstPlayer: (seat: Seat) => void;
  readonly startNewGame: (modeOverride?: Mode, openingOverride?: OpeningRule, openerOverride?: Seat) => Promise<void>;
  readonly resumeSavedGame: () => void;
  readonly placeStone: (at: number) => Promise<void>;
  readonly chooseColour: (stone: Stone) => Promise<void>;
  readonly addTwoStones: () => Promise<void>;
  readonly requestUndo: () => Promise<void>;
  readonly confirmLocalUndo: () => Promise<void>;
  readonly toggleHint: () => void;
  readonly offerDraw: () => Promise<void>;
  readonly respondDrawOffer: (accept: boolean) => Promise<void>;
  readonly confirmResign: () => Promise<void>;
  readonly playAgain: () => Promise<void>;
  readonly leaveToSetup: () => Promise<void>;
  readonly openDialog: (type: 'help' | 'more' | 'leave' | 'resign' | 'clear-data') => void;
  readonly closeDialog: () => void;
  readonly setTheme: (theme: ThemePreference) => Promise<void>;
  readonly toggleSound: () => Promise<void>;
  readonly confirmClearLocalData: () => Promise<void>;
  readonly reloadFromConflict: () => Promise<void>;
  readonly retryEngine: () => void;
  readonly handleHidden: () => void;
  readonly handleVisible: () => void;
  readonly handleStorageEvent: (key: string | null) => void;
  readonly setNotice: (msg: string | null) => void;
  readonly dispose: () => void;
};

function isChoicePhase(phase: string): phase is 'S2' | 'S4' {
  return phase === 'S2' || phase === 'S4';
}

function isPlacePhase(phase: string): phase is 'S1' | 'S3' | 'S5' {
  return phase === 'S1' || phase === 'S3' || phase === 'S5';
}

function proposalToEvent(proposal: Exclude<Proposal, { readonly type: 'HINT' }>, turn: Turn): MoveEvent | null {
  if (turn.phase === 'END') return null;
  if (proposal.type === 'ADD_TWO' && turn.phase === 'S2') {
    return { type: 'ADD_TWO', phase: 'S2', actor: turn.actor };
  }
  if (proposal.type === 'CHOOSE_COLOUR' && isChoicePhase(turn.phase)) {
    return { type: 'CHOOSE_COLOUR', phase: turn.phase, actor: turn.actor, stone: proposal.stone };
  }
  if (proposal.type === 'PLACE' && isPlacePhase(turn.phase)) {
    return { type: 'PLACE', phase: turn.phase, actor: turn.actor, at: proposal.at, stone: proposal.stone };
  }
  return null;
}

class GomokuController implements AppController {
  private readonly deps: ControllerDeps;
  private readonly minObserveMs: number;
  private readonly listeners = new Set<StateListener>();
  private state: AppState;
  private confirmedToken: RecordToken = 'ABSENT';
  private epoch = 0;
  private activeJob: EngineRequest | null = null;
  private activeJobStartedAt = 0;
  private observeTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingAddTwoPlan: readonly [number, number] | null = null;
  private hidden = false;
  private committing = false;

  public constructor(deps: ControllerDeps) {
    this.deps = deps;
    this.minObserveMs = deps.minObserveMs ?? 250;
    this.state = createInitialAppState(loadPreferences(deps.storage).prefs);
    deps.engine.onReply((reply) => this.handleEngineReply(reply));
  }

  public getState(): AppState {
    return this.state;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }

  private invalidateTasks(clearPlan = false): void {
    this.epoch += 1;
    this.activeJob = null;
    if (this.observeTimer !== null) {
      clearTimeout(this.observeTimer);
      this.observeTimer = null;
    }
    if (clearPlan) this.pendingAddTwoPlan = null;
    this.deps.engine.cancel();
    if (this.state.isThinking || this.state.isHintLoading) {
      this.emit({ isThinking: false, isHintLoading: false });
    }
  }

  private async persistRecord(next: RecordV1 | null): Promise<boolean> {
    if (this.state.storageUnavailable || this.state.protectedRecord) return true;
    const guardEpoch = this.epoch;
    const res = await commitGameRecord(
      this.deps.storage,
      this.deps.locks,
      this.confirmedToken,
      next,
      () => guardEpoch === this.epoch && !this.hidden && !this.state.conflict,
    );
    if (res.status === 'SAVED') {
      this.confirmedToken = res.token;
      return true;
    }
    if (res.status === 'CONFLICT') {
      this.invalidateTasks(true);
      this.emit({ conflict: true, dialog: null, notice: null });
      return false;
    }
    if (res.status === 'PROTECTED') this.emit({ protectedRecord: true });
    if (res.status === 'UNAVAILABLE') this.emit({ storageUnavailable: true });
    return res.status === 'PROTECTED' || res.status === 'UNAVAILABLE';
  }

  private buildCpuRequest(record: RecordV1, position: Position): EngineRequest | null {
    const { turn } = position;
    if (turn.phase === 'END' || !isCpuSeat(record, turn.actor) || record.mode !== 'cpu') return null;
    const base: EngineRequest = {
      protocol: PROTOCOL_VERSION,
      gameId: record.gameId,
      revision: record.revision,
      requestId: this.deps.idGen(),
      epoch: this.epoch,
      phase: turn.phase,
      actor: turn.actor,
      kind: turn.phase === 'S5' ? 'MOVE' : 'OPENING',
      record,
      level: record.difficulty,
      budgetMs: budgetForLevel(record.difficulty),
    };
    return this.pendingAddTwoPlan !== null && turn.phase === 'S3'
      ? { ...base, plan: this.pendingAddTwoPlan }
      : base;
  }

  private reconcileTasks(): void {
    if (this.hidden || this.state.conflict || this.state.dialog !== null || this.state.screen !== 'play') return;
    if (this.activeJob !== null || this.state.record === null || this.state.position === null) return;
    const req = this.buildCpuRequest(this.state.record, this.state.position);
    if (req === null) return;
    this.activeJob = req;
    this.activeJobStartedAt = this.deps.now();
    this.emit({ isThinking: true });
    this.deps.engine.submit(req);
  }

  private playTransitionSound(nextPosition: Position, playStoneSfx: boolean): void {
    const enabled = this.state.prefs.sound;
    if (nextPosition.turn.phase === 'END' && nextPosition.turn.outcome.kind === 'five') {
      this.deps.sound.playWin(enabled);
    } else if (playStoneSfx) {
      this.deps.sound.playStone(enabled);
    }
  }

  private async commitDomainTransition(
    nextRecord: RecordV1,
    nextPosition: Position,
    announcement: string,
    playStoneSfx: boolean,
  ): Promise<boolean> {
    if (this.committing) return false;
    this.committing = true;
    try {
      const ended = nextPosition.turn.phase === 'END';
      if (!(await this.persistRecord(ended ? null : nextRecord))) return false;
      this.invalidateTasks(nextPosition.turn.phase !== 'S3');
      const overlineNow = nextPosition.overlineTriggered && !(this.state.position?.overlineTriggered ?? false);
      this.emit({
        screen: 'play',
        record: nextRecord,
        position: nextPosition,
        savedSummary: ended ? null : { record: nextRecord, position: nextPosition },
        hint: null,
        notice: overlineNow ? 'Six in a row or more? Keep playing.' : null,
        announcement,
      });
      this.playTransitionSound(nextPosition, playStoneSfx);
      return true;
    } finally {
      this.committing = false;
      this.reconcileTasks();
    }
  }

  private canApplyProposal(expectedEpoch: number): boolean {
    return expectedEpoch === this.epoch && !this.hidden && !this.state.conflict && this.state.dialog === null;
  }

  private async applyProposal(proposal: Proposal, expectedEpoch: number): Promise<void> {
    if (!this.canApplyProposal(expectedEpoch)) return;
    const { record, position } = this.state;
    if (record === null || position === null || position.turn.phase === 'END') return;
    if (proposal.type === 'HINT') {
      this.emit({
        isHintLoading: false,
        hint: { at: proposal.at, reason: proposal.reason, revision: record.revision },
        announcement: `Suggested move at ${indexToCoord(proposal.at)}.`,
      });
      return;
    }
    if (proposal.type === 'ADD_TWO') this.pendingAddTwoPlan = proposal.plan;
    const event = proposalToEvent(proposal, position.turn);
    if (event === null) return;
    const res = applyEvent(record, position, event);
    if (!res.ok) return;
    const label = proposal.type === 'PLACE' ? `Computer played ${indexToCoord(proposal.at)}.` : 'Computer updated opening.';
    await this.commitDomainTransition(res.record, res.position, label, proposal.type === 'PLACE');
  }

  private handleEngineReply(reply: EngineReply): void {
    if (this.activeJob === null || !isMatchingStamp(this.activeJob, reply)) return;
    const job = this.activeJob;
    this.activeJob = null;
    if (reply.status !== 'ok') {
      this.emit({ isThinking: false, isHintLoading: false, degradedEngine: true });
      return;
    }
    const elapsed = Math.max(0, this.deps.now() - this.activeJobStartedAt);
    const delay = job.kind === 'HINT' ? 0 : Math.max(0, this.minObserveMs - elapsed);
    if (delay === 0) {
      void this.applyProposal(reply.proposal, job.epoch);
      return;
    }
    this.observeTimer = setTimeout(() => {
      this.observeTimer = null;
      void this.applyProposal(reply.proposal, job.epoch);
    }, delay);
  }

  public async init(): Promise<void> {
    const prefRes = loadPreferences(this.deps.storage);
    const loaded = loadGameRecord(this.deps.storage);
    const common = {
      prefs: prefRes.prefs,
      setupMode: prefRes.prefs.lastMode,
      setupLevel: prefRes.prefs.lastLevel,
      setupOpening: prefRes.prefs.lastOpening,
      setupFirstPlayer: prefRes.prefs.lastFirstPlayer,
    };
    if (loaded.status === 'OK') {
      this.confirmedToken = loaded.token;
      this.emit({ ...common, screen: 'resume', savedSummary: { record: loaded.record, position: loaded.position }, storageUnavailable: !prefRes.ok });
      return;
    }
    this.confirmedToken = 'ABSENT';
    this.emit({
      ...common,
      screen: 'setup',
      savedSummary: null,
      protectedRecord: loaded.status === 'PROTECTED',
      storageUnavailable: loaded.status === 'UNAVAILABLE' || !prefRes.ok,
    });
  }

  public setSetupMode(mode: 'cpu' | 'local'): void {
    this.emit({ setupMode: mode });
  }

  public setSetupLevel(level: Level): void {
    this.emit({ setupLevel: level });
  }

  public setSetupOpening(opening: OpeningRule): void {
    this.emit({ setupOpening: opening });
  }

  public setSetupFirstPlayer(seat: Seat): void {
    this.emit({ setupFirstPlayer: seat });
  }

  private startAnnouncement(chosen: Mode, openingRule: OpeningRule, opener: Seat): string {
    if (openingRule === 'swap2') return 'Game started. Opening 1 of 3.';
    if (chosen.mode === 'cpu' && opener === 'P2') return 'Game started. Computer plays first.';
    return 'Game started. Black plays first.';
  }

  private async launchGame(chosen: Mode, openingRule: OpeningRule, opener: Seat): Promise<void> {
    this.invalidateTasks(true);
    const record = createInitialRecord({ ...chosen, openingRule, gameId: this.deps.idGen(), opener, seed: this.deps.seedGen() });
    const replayed = replayRecord(record);
    if (!replayed.ok || !(await this.persistRecord(record))) return;
    const basePatch: Partial<Omit<PreferencesV1, 'schemaVersion'>> = {
      lastMode: chosen.mode,
      lastOpening: openingRule,
      lastFirstPlayer: chosen.mode === 'cpu' && openingRule === 'basic' ? opener : this.state.setupFirstPlayer,
    };
    const prefPatch = chosen.mode === 'cpu' ? { ...basePatch, lastLevel: chosen.difficulty } : basePatch;
    const updatedPrefs = await savePreferencesPatch(this.deps.storage, this.deps.locks, prefPatch);
    this.emit({
      screen: 'play',
      prefs: updatedPrefs.ok ? updatedPrefs.prefs : { ...this.state.prefs, ...prefPatch },
      record,
      position: replayed.position,
      savedSummary: { record, position: replayed.position },
      dialog: null,
      hint: null,
      notice: null,
      announcement: this.startAnnouncement(chosen, openingRule, opener),
    });
    this.reconcileTasks();
  }

  public startNewGame(modeOverride?: Mode, openingOverride?: OpeningRule, openerOverride?: Seat): Promise<void> {
    const chosen = modeOverride ?? toMode(this.state.setupMode, this.state.setupLevel);
    const openingRule = openingOverride ?? this.state.setupOpening;
    const defaultOpener: Seat = openingRule === 'basic' && chosen.mode === 'cpu' ? this.state.setupFirstPlayer : 'P1';
    return this.launchGame(chosen, openingRule, openerOverride ?? defaultOpener);
  }

  public resumeSavedGame(): void {
    if (this.state.savedSummary === null) return;
    this.emit({
      screen: 'play',
      record: this.state.savedSummary.record,
      position: this.state.savedSummary.position,
      dialog: null,
      hint: null,
      notice: null,
      announcement: 'Game resumed.',
    });
    this.reconcileTasks();
  }

  private isInteractivePlay(): boolean {
    return this.state.record !== null && this.state.position !== null && this.state.dialog === null && !this.state.conflict;
  }

  public async placeStone(at: number): Promise<void> {
    if (!this.isInteractivePlay() || this.state.record === null || this.state.position === null) return;
    const { record, position } = this.state;
    const controls = deriveControls(record, position, this.state.isThinking, this.state.hint !== null);
    if (!controls.canPlace) {
      if (controls.isCpuTurn) this.emit({ notice: 'Wait for the computer.' });
      return;
    }
    const { turn } = position;
    if (turn.phase !== 'S1' && turn.phase !== 'S3' && turn.phase !== 'S5') return;
    const res = applyEvent(record, position, { type: 'PLACE', phase: turn.phase, actor: turn.actor, at, stone: turn.stone });
    if (!res.ok) {
      this.emit({ notice: res.message });
      return;
    }
    await this.commitDomainTransition(res.record, res.position, `Placed at ${indexToCoord(at)}.`, true);
  }

  public async chooseColour(stone: Stone): Promise<void> {
    const { record, position, dialog, conflict } = this.state;
    if (record === null || position === null || dialog !== null || conflict) return;
    const { turn } = position;
    if ((turn.phase !== 'S2' && turn.phase !== 'S4') || isCpuSeat(record, turn.actor)) return;
    const res = applyEvent(record, position, { type: 'CHOOSE_COLOUR', phase: turn.phase, actor: turn.actor, stone });
    if (!res.ok) return;
    const colourWord = stone === 1 ? 'black' : 'white';
    await this.commitDomainTransition(res.record, res.position, `Chose ${colourWord}. White plays next.`, false);
  }

  public async addTwoStones(): Promise<void> {
    const { record, position, dialog, conflict } = this.state;
    if (record === null || position === null || dialog !== null || conflict) return;
    const { turn } = position;
    if (turn.phase !== 'S2' || isCpuSeat(record, turn.actor)) return;
    const res = applyEvent(record, position, { type: 'ADD_TWO', phase: 'S2', actor: turn.actor });
    if (!res.ok) return;
    await this.commitDomainTransition(res.record, res.position, 'Adding two stones. Place white, then black.', false);
  }

  public async confirmLocalUndo(): Promise<void> {
    if (this.state.record === null || this.state.position === null) return;
    this.invalidateTasks(true);
    const res = applyUndo(this.state.record, this.state.position);
    if (!res.ok) {
      this.emit({ notice: res.message });
      return;
    }
    this.emit({ dialog: null });
    await this.commitDomainTransition(res.record, res.position, 'Move undone.', false);
  }

  public async requestUndo(): Promise<void> {
    const { record, position, conflict } = this.state;
    if (record === null || position === null || conflict) return;
    if (record.mode === 'local' && position.turn.phase === 'S5') {
      const last = record.events[record.events.length - 1];
      if (last === undefined || last.phase !== 'S5' || last.type !== 'PLACE') {
        this.emit({ notice: 'No move to undo yet.' });
        return;
      }
      this.invalidateTasks(false);
      this.emit({ dialog: { type: 'undo', requester: last.actor, lastAt: last.at, lastActor: last.actor } });
      return;
    }
    await this.confirmLocalUndo();
  }

  public toggleHint(): void {
    const { record, position, dialog, conflict, hint } = this.state;
    if (record === null || position === null || dialog !== null || conflict) return;
    if (hint !== null) {
      this.emit({ hint: null });
      return;
    }
    const { turn } = position;
    if (turn.phase !== 'S5' || isCpuSeat(record, turn.actor) || this.activeJob !== null) return;
    const req: EngineRequest = {
      protocol: PROTOCOL_VERSION,
      gameId: record.gameId,
      revision: record.revision,
      requestId: this.deps.idGen(),
      epoch: this.epoch,
      phase: 'S5',
      actor: turn.actor,
      kind: 'HINT',
      record,
      level: 'medium',
      budgetMs: 300,
    };
    this.activeJob = req;
    this.activeJobStartedAt = this.deps.now();
    this.emit({ isHintLoading: true });
    this.deps.engine.submit(req);
  }

  private async finishWithOutcome(
    outcome: { readonly kind: 'agreement' } | { readonly kind: 'resign'; readonly winner: Seat },
    announcement: string,
  ): Promise<void> {
    if (this.state.record === null || this.state.position === null) return;
    this.invalidateTasks(true);
    const nextPos: Position = { ...this.state.position, turn: { phase: 'END', outcome } };
    if (!(await this.persistRecord(null))) return;
    this.emit({ position: nextPos, savedSummary: null, dialog: null, hint: null, notice: null, announcement });
  }

  public async offerDraw(): Promise<void> {
    const { record, position, conflict } = this.state;
    if (record === null || position === null || conflict || position.turn.phase !== 'S5') return;
    const controls = deriveControls(record, position, this.state.isThinking, this.state.hint !== null);
    if (!controls.canOfferDraw) return;
    const nextRecord: RecordV1 = {
      ...record,
      revision: record.revision + 1,
      offeredAt: [...record.offeredAt, record.events.length],
    };
    if (!(await this.persistRecord(nextRecord))) return;
    this.emit({ record: nextRecord, dialog: null });
    if (nextRecord.mode === 'cpu') {
      if (canCpuAcceptDraw(position)) await this.finishWithOutcome({ kind: 'agreement' }, "It's a draw. Both players agreed.");
      else this.emit({ notice: "Draw declined. It's still your turn." });
      return;
    }
    const requester = position.turn.actor;
    this.emit({ dialog: { type: 'draw-offer', requester, responder: otherSeat(requester) } });
  }

  public async respondDrawOffer(accept: boolean): Promise<void> {
    this.emit({ dialog: null });
    if (accept) await this.finishWithOutcome({ kind: 'agreement' }, "It's a draw. Both players agreed.");
    else this.emit({ notice: 'Draw declined.' });
  }

  public async confirmResign(): Promise<void> {
    if (this.state.position === null || this.state.position.turn.phase !== 'S5') return;
    const winner = otherSeat(this.state.position.turn.actor);
    await this.finishWithOutcome({ kind: 'resign', winner }, 'Game ended by resignation.');
  }

  public playAgain(): Promise<void> {
    const { record } = this.state;
    if (record === null) return Promise.resolve();
    const mode: Mode = record.mode === 'cpu' ? { mode: 'cpu', difficulty: record.difficulty } : { mode: 'local', difficulty: null };
    const nextOpener: Seat = record.openingRule === 'basic' ? record.opener : otherSeat(record.opener);
    return this.launchGame(mode, record.openingRule, nextOpener);
  }

  public async leaveToSetup(): Promise<void> {
    this.invalidateTasks(true);
    await this.persistRecord(null);
    this.emit({ screen: 'setup', record: null, position: null, savedSummary: null, dialog: null, hint: null, notice: null });
  }

  public openDialog(type: 'help' | 'more' | 'leave' | 'resign' | 'clear-data'): void {
    this.invalidateTasks(false);
    const dialog: DialogState = type === 'leave' ? { type: 'leave', target: 'setup' } : { type };
    this.emit({ dialog });
  }

  public closeDialog(): void {
    this.emit({ dialog: null });
    this.reconcileTasks();
  }

  public async setTheme(theme: ThemePreference): Promise<void> {
    const res = await savePreferencesPatch(this.deps.storage, this.deps.locks, { theme });
    this.emit({ prefs: res.ok ? res.prefs : { ...this.state.prefs, theme } });
  }

  public async toggleSound(): Promise<void> {
    const next = !this.state.prefs.sound;
    const res = await savePreferencesPatch(this.deps.storage, this.deps.locks, { sound: next });
    this.emit({ prefs: res.ok ? res.prefs : { ...this.state.prefs, sound: next } });
  }

  public async confirmClearLocalData(): Promise<void> {
    this.invalidateTasks(true);
    await clearLocalData(this.deps.storage, this.deps.locks);
    this.confirmedToken = 'ABSENT';
    this.emit({ ...createInitialAppState(loadPreferences(this.deps.storage).prefs), notice: 'Local data cleared.' });
  }

  public async reloadFromConflict(): Promise<void> {
    this.invalidateTasks(true);
    this.emit({ conflict: false });
    await this.init();
  }

  public retryEngine(): void {
    this.deps.engine.retry?.();
    this.emit({ degradedEngine: false });
    this.reconcileTasks();
  }

  private checkExternalChange(): void {
    if (this.state.storageUnavailable || this.state.protectedRecord || this.state.screen !== 'play') return;
    if (this.state.position?.turn.phase === 'END') return;
    const loaded = loadGameRecord(this.deps.storage);
    const latest: RecordToken = loaded.status === 'OK' ? loaded.token : 'ABSENT';
    if (latest !== this.confirmedToken) {
      this.invalidateTasks(true);
      this.emit({ conflict: true, dialog: null });
    }
  }

  public handleHidden(): void {
    this.hidden = true;
    this.invalidateTasks(false);
  }

  public handleVisible(): void {
    this.hidden = false;
    this.checkExternalChange();
    this.reconcileTasks();
  }

  public handleStorageEvent(key: string | null): void {
    if (key === null || key === 'gomoku-arena:game') this.checkExternalChange();
  }

  public setNotice(notice: string | null): void {
    this.emit({ notice });
  }

  public dispose(): void {
    this.invalidateTasks(true);
    this.deps.engine.dispose();
    this.listeners.clear();
  }
}

export function createAppController(deps: ControllerDeps): AppController {
  return new GomokuController(deps);
}
