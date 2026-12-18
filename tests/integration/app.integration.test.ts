import { describe, expect, it } from 'vitest';
import { createAppController, type EnginePort, type EngineReplyCallback } from '../../src/app/controller';
import { deriveControls } from '../../src/app/controls';
import { coordToIndex } from '../../src/domain/board';
import { createInMemoryLocks } from '../../src/platform/locks';
import type { StorageLike } from '../../src/platform/repository';
import type { EngineReply, EngineRequest } from '../../src/worker/protocol';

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

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

class FakeEnginePort implements EnginePort {
  public readonly requests: EngineRequest[] = [];
  public cancelCount = 0;
  private listener: EngineReplyCallback | null = null;

  public onReply(cb: EngineReplyCallback): void {
    this.listener = cb;
  }

  public submit(req: EngineRequest): void {
    this.requests.push(req);
  }

  public cancel(): void {
    this.cancelCount += 1;
  }

  public dispose(): void {
    this.listener = null;
  }

  public emit(reply: EngineReply): void {
    this.listener?.(reply);
  }
}

describe('application controller integration', () => {
  it('handles CPU thinking -> Undo -> New Game -> Keep Playing and drops stale worker replies', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    const engine = new FakeEnginePort();
    let seq = 1;
    const ctrl = createAppController({
      storage,
      locks,
      engine,
      sound: { playStone: () => undefined, playWin: () => undefined },
      idGen: () => `id-${String(seq++)}`,
      seedGen: () => 42,
      now: () => 1000,
      minObserveMs: 0,
    });

    await ctrl.init();
    await ctrl.startNewGame({ mode: 'cpu', difficulty: 'hard' }, 'swap2');

    // P1 places 3 stones in S1
    await ctrl.placeStone(idx('H8'));
    await ctrl.placeStone(idx('I8'));
    await ctrl.placeStone(idx('H9'));

    // Now S2 · P2 (CPU) should have an OPENING request
    expect(engine.requests.length).toBe(1);
    const openReq = engine.requests[0];
    expect(openReq?.phase).toBe('S2');
    if (openReq) {
      engine.emit({
        protocol: 1,
        gameId: openReq.gameId,
        revision: openReq.revision,
        requestId: openReq.requestId,
        epoch: openReq.epoch,
        phase: 'S2',
        actor: 'P2',
        kind: 'OPENING',
        status: 'ok',
        proposal: { type: 'CHOOSE_COLOUR', stone: 1 }, // CPU picks Black -> P1 plays White move 4
        depth: 1,
        elapsedMs: 10,
      });
    }
    await flush();

    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 2 });

    // P1 places move 4 -> CPU starts thinking for move 5
    await ctrl.placeStone(idx('G7'));
    const moveReq = engine.requests[engine.requests.length - 1];
    expect(moveReq?.kind).toBe('MOVE');
    expect(moveReq?.phase).toBe('S5');

    // While CPU is thinking: Undo -> Open Leave dialog -> Keep Playing
    await ctrl.requestUndo();
    expect(ctrl.getState().position?.count).toBe(3);
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 2 });

    ctrl.openDialog('leave');
    ctrl.closeDialog(); // Keep Playing

    // Inject stale worker reply from before Undo
    if (moveReq) {
      engine.emit({
        protocol: 1,
        gameId: moveReq.gameId,
        revision: moveReq.revision,
        requestId: moveReq.requestId,
        epoch: moveReq.epoch,
        phase: 'S5',
        actor: 'P2',
        kind: 'MOVE',
        status: 'ok',
        proposal: { type: 'PLACE', at: idx('J9'), stone: 1 },
        depth: 4,
        elapsedMs: 120,
      });
    }
    await flush();

    // Board must remain at 3 stones, P1's turn!
    expect(ctrl.getState().position?.count).toBe(3);
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 2 });
  });

  it('derives controls accurately and handles two-player undo, draw offer, resign, and Play Again opener swap', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    const engine = new FakeEnginePort();
    let seq = 1;
    const ctrl = createAppController({
      storage,
      locks,
      engine,
      sound: { playStone: () => undefined, playWin: () => undefined },
      idGen: () => `id-${String(seq++)}`,
      seedGen: () => 99,
      now: () => 1000,
      minObserveMs: 0,
    });

    await ctrl.init();
    await ctrl.startNewGame({ mode: 'local', difficulty: null }, 'swap2');

    await ctrl.placeStone(idx('H8'));
    await ctrl.placeStone(idx('I8'));
    await ctrl.placeStone(idx('H9'));
    await ctrl.chooseColour(2); // P2 chooses White -> P2 plays move 4

    const s5State = ctrl.getState();
    const controlsBeforeMove = deriveControls(s5State.record, s5State.position, s5State.isThinking, s5State.hint !== null);
    expect(controlsBeforeMove.canHint).toBe(true);
    expect(controlsBeforeMove.canOfferDraw).toBe(true);
    expect(controlsBeforeMove.canResign).toBe(true);
    expect(controlsBeforeMove.canUndo).toBe(false);

    await ctrl.placeStone(idx('G7')); // move 4 by P2
    expect(ctrl.getState().position?.count).toBe(4);

    // Two-player undo opens approval dialog; decline keeps move, allow reverts
    await ctrl.requestUndo();
    expect(ctrl.getState().dialog?.type).toBe('undo');
    ctrl.closeDialog();
    expect(ctrl.getState().position?.count).toBe(4);

    await ctrl.requestUndo();
    await ctrl.confirmLocalUndo();
    expect(ctrl.getState().position?.count).toBe(3);
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P2', stone: 2 });

    // Resign ends game; Play Again swaps opener from P1 to P2
    await ctrl.confirmResign();
    expect(ctrl.getState().position?.turn.phase).toBe('END');
    await ctrl.playAgain();
    expect(ctrl.getState().record?.opener).toBe('P2');
  });

  it('covers Hint, Draw offer (local & CPU), theme/sound, resume, conflict reload, lifecycle, and clear data', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    const engine = new FakeEnginePort();
    let seq = 1;
    const ctrl = createAppController({
      storage,
      locks,
      engine,
      sound: { playStone: () => undefined, playWin: () => undefined },
      idGen: () => `id-${String(seq++)}`,
      seedGen: () => 55,
      now: () => 1000,
      minObserveMs: 0,
    });

    await ctrl.init();
    ctrl.setSetupMode('local');
    ctrl.setSetupLevel('medium');
    ctrl.setSetupOpening('swap2');
    await ctrl.startNewGame();
    await ctrl.placeStone(idx('H8'));
    await ctrl.placeStone(idx('I8'));
    await ctrl.placeStone(idx('H9'));
    await ctrl.addTwoStones();
    await ctrl.placeStone(idx('G7'));
    await ctrl.placeStone(idx('J9'));
    await ctrl.chooseColour(1); // P1 Black, P2 White -> P2 plays move 6

    // Toggle Hint on -> emit hint -> toggle Hint off
    ctrl.toggleHint();
    const hReq = engine.requests[engine.requests.length - 1];
    expect(hReq?.kind).toBe('HINT');
    if (hReq) {
      engine.emit({
        protocol: 1,
        gameId: hReq.gameId,
        revision: hReq.revision,
        requestId: hReq.requestId,
        epoch: hReq.epoch,
        phase: 'S5',
        actor: 'P2',
        kind: 'HINT',
        status: 'ok',
        proposal: { type: 'HINT', at: idx('F6'), reason: 'BUILD' },
        depth: 2,
        elapsedMs: 12,
      });
    }
    await flush();
    expect(ctrl.getState().hint?.at).toBe(idx('F6'));
    ctrl.toggleHint();
    expect(ctrl.getState().hint).toBeNull();

    // Offer draw in local mode -> decline -> cannot offer twice on same turn
    await ctrl.offerDraw();
    expect(ctrl.getState().dialog?.type).toBe('draw-offer');
    await ctrl.respondDrawOffer(false);
    expect(ctrl.getState().notice).toBe('Draw declined.');

    // Next move allows draw offer -> accept ends game
    await ctrl.placeStone(idx('F6'));
    await ctrl.offerDraw();
    await ctrl.respondDrawOffer(true);
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'END', outcome: { kind: 'agreement' } });

    // Theme, sound, lifecycle, retry, leave, resume, conflict reload, clear data
    await ctrl.setTheme('dark');
    expect(ctrl.getState().prefs.theme).toBe('dark');
    await ctrl.toggleSound();
    expect(ctrl.getState().prefs.sound).toBe(true);

    await ctrl.startNewGame({ mode: 'cpu', difficulty: 'easy' });
    await ctrl.placeStone(idx('H8'));

    // Simulate external tab conflict
    storage.removeItem('gomoku-arena:game');
    ctrl.handleStorageEvent('gomoku-arena:game');
    expect(ctrl.getState().conflict).toBe(true);
    await ctrl.reloadFromConflict();
    expect(ctrl.getState().conflict).toBe(false);
    expect(ctrl.getState().screen).toBe('setup');

    // Resume flow & visibility
    await ctrl.startNewGame({ mode: 'local', difficulty: null });
    await ctrl.placeStone(idx('H8'));
    await ctrl.init();
    expect(ctrl.getState().screen).toBe('resume');
    ctrl.resumeSavedGame();
    expect(ctrl.getState().screen).toBe('play');

    ctrl.handleHidden();
    ctrl.handleVisible();
    ctrl.retryEngine();
    ctrl.setNotice('Test notice');
    expect(ctrl.getState().notice).toBe('Test notice');
    await ctrl.leaveToSetup();
    expect(ctrl.getState().screen).toBe('setup');
    await ctrl.confirmClearLocalData();
    ctrl.dispose();
  });

  it('supports Classic (basic) mode as default: Computer-first immediate move and Play Again keeps user choice', async () => {
    const storage = createMemoryStorage();
    const locks = createInMemoryLocks();
    const engine = new FakeEnginePort();
    let seq = 1;
    const ctrl = createAppController({
      storage,
      locks,
      engine,
      sound: { playStone: () => undefined, playWin: () => undefined },
      idGen: () => `id-${String(seq++)}`,
      seedGen: () => 12,
      now: () => 1000,
      minObserveMs: 0,
    });

    await ctrl.init();
    expect(ctrl.getState().setupOpening).toBe('basic');
    expect(ctrl.getState().setupFirstPlayer).toBe('P1');

    // User chooses Computer goes first (P2)
    ctrl.setSetupFirstPlayer('P2');
    await ctrl.startNewGame();

    expect(ctrl.getState().record?.openingRule).toBe('basic');
    expect(ctrl.getState().record?.opener).toBe('P2');
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P2', stone: 1 });
    expect(engine.requests.length).toBe(1);
    expect(engine.requests[0]?.kind).toBe('MOVE');

    // Computer plays H8 (112)
    const req = engine.requests[0];
    if (req) {
      engine.emit({
        protocol: 1,
        gameId: req.gameId,
        revision: req.revision,
        requestId: req.requestId,
        epoch: req.epoch,
        phase: 'S5',
        actor: 'P2',
        kind: 'MOVE',
        status: 'ok',
        proposal: { type: 'PLACE', at: idx('H8'), stone: 1 },
        depth: 1,
        elapsedMs: 5,
      });
    }
    await flush();
    expect(ctrl.getState().position?.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 2 });

    // Resign -> Play Again keeps user's choice (Computer still P2 first!)
    await ctrl.confirmResign();
    await ctrl.playAgain();
    expect(ctrl.getState().record?.openingRule).toBe('basic');
    expect(ctrl.getState().record?.opener).toBe('P2');
  });
});
