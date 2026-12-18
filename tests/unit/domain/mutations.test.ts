import { describe, expect, it } from 'vitest';
import { budgetForLevel, createInitialAppState, toMode } from '../../../src/app/commands';
import { canCpuAcceptDraw, deriveControls, isCpuSeat } from '../../../src/app/controls';
import { coordToIndex, createEmptyBoard, indexToXY, xyToIndex } from '../../../src/domain/board';
import { createInitialPosition, createInitialRecord, replayRecord, stepPosition } from '../../../src/domain/replay';
import { inspectLast } from '../../../src/domain/rules';
import { applyUndo, computeUndoPrefix } from '../../../src/domain/undo';
import type { MoveEvent, RecordV1 } from '../../../src/domain/types';
import { canonicalOpeningKey, OPENING_BOOK, pickOpeningStone, transformCenterSymmetry } from '../../../src/engine/book';
import { deriveSeed, hashString, mulberry32 } from '../../../src/engine/rng';
import { DEFAULT_PREFERENCES } from '../../../src/platform/preferences';

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

describe('commands, controls, and canCpuAcceptDraw exhaustive tests', () => {
  it('checks budgetForLevel, toMode, and createInitialAppState', () => {
    expect(budgetForLevel('easy')).toBe(80);
    expect(budgetForLevel('medium')).toBe(300);
    expect(budgetForLevel('hard')).toBe(1000);
    expect(toMode('cpu', 'hard')).toEqual({ mode: 'cpu', difficulty: 'hard' });
    expect(toMode('local', 'hard')).toEqual({ mode: 'local', difficulty: null });

    const s = createInitialAppState(DEFAULT_PREFERENCES);
    expect(s).toEqual({
      screen: 'setup',
      prefs: DEFAULT_PREFERENCES,
      setupMode: 'cpu',
      setupLevel: 'easy',
      setupOpening: 'basic',
      setupFirstPlayer: 'P1',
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
    });
  });

  it('checks deriveControls across every phase, seat, thinking, hint, and offeredAt state', () => {
    expect(deriveControls(null, null, false, false).canPlace).toBe(false);

    const cpuRec = createInitialRecord({ gameId: 'c1', mode: 'cpu', difficulty: 'easy', opener: 'P1', seed: 1 });
    const posS1 = createInitialPosition('P1');
    expect(isCpuSeat(cpuRec, 'P1')).toBe(false);
    expect(isCpuSeat(cpuRec, 'P2')).toBe(true);

    const cS1 = deriveControls(cpuRec, posS1, false, false);
    expect(cS1).toEqual({
      isCpuTurn: false,
      isGameOver: false,
      canPlace: true,
      canChooseColour: false,
      canAddTwo: false,
      canUndo: false,
      canHint: false,
      canOfferDraw: false,
      canResign: false,
    });

    // S1 while thinking locks placement
    expect(deriveControls(cpuRec, posS1, true, false).canPlace).toBe(false);

    // S2 CPU turn
    const s2Rec: RecordV1 = {
      ...cpuRec,
      events: [
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 2 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H9'), stone: 1 },
      ],
    };
    const rS2 = replayRecord(s2Rec);
    expect(rS2.ok).toBe(true);
    if (!rS2.ok) return;
    const cS2Cpu = deriveControls(s2Rec, rS2.position, false, false);
    expect(cS2Cpu.isCpuTurn).toBe(true);
    expect(cS2Cpu.canChooseColour).toBe(false);
    expect(cS2Cpu.canAddTwo).toBe(false);

    // S2 local human turn
    const localS2: RecordV1 = { ...s2Rec, mode: 'local', difficulty: null };
    const cS2Human = deriveControls(localS2, rS2.position, false, false);
    expect(cS2Human.canChooseColour).toBe(true);
    expect(cS2Human.canAddTwo).toBe(true);

    // S5 human turn with offeredAt already set
    const s5Rec: RecordV1 = {
      ...localS2,
      events: [...localS2.events, { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P2', stone: 1 }],
      offeredAt: [4],
    };
    const rS5 = replayRecord(s5Rec);
    expect(rS5.ok).toBe(true);
    if (!rS5.ok) return;
    const cS5 = deriveControls(s5Rec, rS5.position, false, false);
    expect(cS5.canOfferDraw).toBe(false);
    expect(cS5.canResign).toBe(true);
    expect(cS5.canHint).toBe(true);
    expect(deriveControls(s5Rec, rS5.position, true, true).canHint).toBe(true);
    expect(deriveControls(s5Rec, rS5.position, true, false).canHint).toBe(false);

    // Basic mode requires both players to have acted (count >= 2) before Offer Draw is enabled
    const basicRec = createInitialRecord({ gameId: 'b-draw', mode: 'cpu', difficulty: 'easy', openingRule: 'basic', opener: 'P1', seed: 1 });
    const basicPos0 = createInitialPosition('P1', 'basic');
    expect(deriveControls(basicRec, basicPos0, false, false).canOfferDraw).toBe(false);
    expect(deriveControls(basicRec, { ...basicPos0, count: 2 }, false, false).canOfferDraw).toBe(true);

    // END state
    const endPos = { ...rS5.position, turn: { phase: 'END' as const, outcome: { kind: 'full' as const } } };
    expect(deriveControls(s5Rec, endPos, false, false).isGameOver).toBe(true);
  });

  it('checks canCpuAcceptDraw at boundary 10 vs 11 empty cells and with immediate wins', () => {
    // Build a non-winning full pattern except 10 empty cells
    const board = createEmptyBoard();
    let count = 0;
    for (let y = 0; y < 15; y += 1) {
      for (let x = 0; x < 15; x += 1) {
        const i = y * 15 + x;
        if (i < 10) continue; // leave 10 empty
        board[i] = (x + 2 * y) % 4 < 2 ? 1 : 2;
        count += 1;
      }
    }
    const basePos = {
      board,
      count,
      last: 224,
      black: 'P1' as const,
      white: 'P2' as const,
      turn: { phase: 'S5' as const, actor: 'P1' as const, stone: 1 as const },
      overlineTriggered: false,
    };
    expect(canCpuAcceptDraw(basePos)).toBe(true);
    expect(canCpuAcceptDraw({ ...basePos, count: 214 })).toBe(false); // 11 empty -> false

    // Add immediate Black 4-in-a-row threat at A1..D1 -> E1 wins -> cannot accept draw
    const threatBoard = new Uint8Array(board);
    threatBoard[0] = 1;
    threatBoard[1] = 1;
    threatBoard[2] = 1;
    threatBoard[3] = 1;
    threatBoard[4] = 0;
    expect(canCpuAcceptDraw({ ...basePos, board: threatBoard, count: 219 })).toBe(false);
  });
});

describe('domain replay, rules, undo, rng, and book mutation killers', () => {
  it('verifies all domain error codes and CPU S1/S3 undo restrictions', () => {
    expect(indexToXY(0)).toEqual([0, 0]);
    expect(indexToXY(224)).toEqual([14, 14]);
    expect(() => indexToXY(-1)).toThrow(RangeError);
    expect(xyToIndex(7, 7)).toBe(112);
    expect(xyToIndex(7, -1)).toBeNull();
    expect(xyToIndex(7, 15)).toBeNull();

    const rec = createInitialRecord({ gameId: 'e1', mode: 'cpu', difficulty: 'easy', opener: 'P2', seed: 1 });
    const pos = createInitialPosition('P2');

    // Wrong actor in S1
    const wrongActor = stepPosition(pos, 'P2', { type: 'PLACE', phase: 'S1', actor: 'P1', at: 0, stone: 1 });
    expect(wrongActor.ok).toBe(false);
    if (!wrongActor.ok) expect(wrongActor.code).toBe('NOT_YOUR_TURN');

    // Wrong phase in S1
    const wrongPhase = stepPosition(pos, 'P2', { type: 'PLACE', phase: 'S5', actor: 'P2', at: 0, stone: 1 });
    expect(wrongPhase.ok).toBe(false);
    if (!wrongPhase.ok) expect(wrongPhase.code).toBe('BAD_PHASE');

    // CPU opener S1 with 1 stone -> undo disallowed
    const s1Cpu: RecordV1 = { ...rec, events: [{ type: 'PLACE', phase: 'S1', actor: 'P2', at: 112, stone: 1 }] };
    const rS1Cpu = replayRecord(s1Cpu);
    expect(rS1Cpu.ok && computeUndoPrefix(s1Cpu, rS1Cpu.position)).toBeNull();
    if (rS1Cpu.ok) {
      const undoFail = applyUndo(s1Cpu, rS1Cpu.position);
      expect(undoFail.ok).toBe(false);
      if (!undoFail.ok) {
        expect(undoFail.code).toBe('CANNOT_UNDO');
        expect(undoFail.message).toBe('No move to undo yet.');
      }
    }

    // CPU S3 undo disallowed; S4 and END undo disallowed
    const s3Cpu: RecordV1 = {
      ...createInitialRecord({ gameId: 's3c', mode: 'cpu', difficulty: 'easy', opener: 'P1', seed: 1 }),
      events: [
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 2 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H9'), stone: 1 },
        { type: 'ADD_TWO', phase: 'S2', actor: 'P2' },
      ],
    };
    const rS3Cpu = replayRecord(s3Cpu);
    expect(rS3Cpu.ok && computeUndoPrefix(s3Cpu, rS3Cpu.position)).toBeNull();
    const endedRes = { ...pos, turn: { phase: 'END' as const, outcome: { kind: 'full' as const } } };
    expect(computeUndoPrefix(rec, endedRes)).toBeNull();

    // inspectLast exact ordered coordinates on edges and non-winning 4-in-a-row
    const edgeBoard = createEmptyBoard();
    for (const c of ['A1', 'B1', 'C1', 'D1']) edgeBoard[idx(c)] = 1;
    expect(inspectLast(edgeBoard, idx('A1'))).toEqual({ lines: [], overline: false });
    edgeBoard[idx('E1')] = 1;
    expect(inspectLast(edgeBoard, idx('C1'))).toEqual({ lines: [[0, 1, 2, 3, 4]], overline: false });

    const topEdge = createEmptyBoard();
    for (const c of ['K15', 'L15', 'M15', 'N15', 'O15']) topEdge[idx(c)] = 2;
    expect(inspectLast(topEdge, idx('M15'))).toEqual({ lines: [[220, 221, 222, 223, 224]], overline: false });

    const leftVert = createEmptyBoard();
    for (const c of ['A1', 'A2', 'A3', 'A4', 'A5']) leftVert[idx(c)] = 1;
    expect(inspectLast(leftVert, idx('A3'))).toEqual({ lines: [[0, 15, 30, 45, 60]], overline: false });

    const diagDown = createEmptyBoard();
    for (const c of ['A15', 'B14', 'C13', 'D12', 'E11']) diagDown[idx(c)] = 2;
    expect(inspectLast(diagDown, idx('C13'))).toEqual({ lines: [[210, 196, 182, 168, 154]], overline: false });

    // stepChoiceOrAdd error branches (wrong phase, wrong actor, bad action)
    const s2Base = replayRecord({
      ...createInitialRecord({ gameId: 's2e', mode: 'local', difficulty: null, opener: 'P1', seed: 1 }),
      events: [
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 2 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H9'), stone: 1 },
      ],
    });
    if (s2Base.ok) {
      const badActor = stepPosition(s2Base.position, 'P1', { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P1', stone: 1 });
      expect(badActor.ok).toBe(false);
      if (!badActor.ok) expect(badActor.code).toBe('NOT_YOUR_TURN');
      const badPhase = stepPosition(s2Base.position, 'P1', { type: 'CHOOSE_COLOUR', phase: 'S4', actor: 'P2', stone: 1 });
      expect(badPhase.ok).toBe(false);
      if (!badPhase.ok) expect(badPhase.code).toBe('BAD_PHASE');
      const badPlaceInS2 = stepPosition(s2Base.position, 'P1', { type: 'PLACE', phase: 'S1', actor: 'P2', at: 0, stone: 1 });
      expect(badPlaceInS2.ok).toBe(false);
      if (!badPlaceInS2.ok) expect(badPlaceInS2.code).toBe('BAD_PHASE');
    }

    // GAME_ENDED rejects further moves
    const endedPos = { ...pos, turn: { phase: 'END' as const, outcome: { kind: 'full' as const } } };
    const afterEnd = stepPosition(endedPos, 'P2', { type: 'PLACE', phase: 'S5', actor: 'P1', at: 0, stone: 1 });
    expect(afterEnd.ok).toBe(false);
    if (!afterEnd.ok) expect(afterEnd.code).toBe('GAME_ENDED');

    // Overline triggers overlineTriggered flag in S5
    const s5Events: MoveEvent[] = [
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('D8'), stone: 1 },
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('A1'), stone: 2 },
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('E8'), stone: 1 },
      { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P2', stone: 2 },
      { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('A2'), stone: 2 },
      { type: 'PLACE', phase: 'S5', actor: 'P1', at: idx('F8'), stone: 1 },
      { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('A3'), stone: 2 },
      { type: 'PLACE', phase: 'S5', actor: 'P1', at: idx('H8'), stone: 1 },
      { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('A4'), stone: 2 },
      { type: 'PLACE', phase: 'S5', actor: 'P1', at: idx('I8'), stone: 1 },
      { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('A6'), stone: 2 },
      { type: 'PLACE', phase: 'S5', actor: 'P1', at: idx('G8'), stone: 1 }, // 6 in a row!
    ];
    const ovRec = { ...createInitialRecord({ gameId: 'ov', mode: 'local', difficulty: null, opener: 'P1', seed: 1 }), events: s5Events };
    const ovRes = replayRecord(ovRec);
    expect(ovRes.ok).toBe(true);
    if (ovRes.ok) {
      expect(ovRes.position.overlineTriggered).toBe(true);
      expect(ovRes.position.turn.phase).toBe('S5');
    }

    // inspectLast throws on invalid board length
    expect(() => inspectLast(new Uint8Array(10), 0)).toThrow(RangeError);
  });

  it('locks down rng exact values and book symmetry / fallback paths', () => {
    expect(hashString('abc')).toBe(440920331);
    expect(hashString('abc')).not.toBe(hashString('abd'));
    const rFixed = mulberry32(42);
    expect(rFixed()).toBeCloseTo(0.6011037519201636, 10);
    expect(rFixed()).toBeCloseTo(0.44829055899754167, 10);
    const r = mulberry32(deriveSeed(12345, 'S5', 4, 'test'));
    const v1 = r();
    const v2 = r();
    expect(v1).toBeGreaterThanOrEqual(0);
    expect(v1).toBeLessThan(1);
    expect(v2).toBeGreaterThanOrEqual(0);
    expect(v2).toBeLessThan(1);
    expect(v1).not.toBe(v2);

    // transformCenterSymmetry: center H8 (112) is fixed under all 8 symmetries
    for (let s = 0; s < 8; s += 1) {
      expect(transformCenterSymmetry(112, s)).toBe(112);
    }
    // 90-degree rotation of I8 (x=8,y=7 -> dx=1,dy=0) gives H9 (dx=0,dy=1 -> x=7,y=8 -> 127)
    expect(transformCenterSymmetry(idx('I8'), 1)).toBe(idx('H9'));
    // Reflection across vertical axis (sym=4) of I8 gives G8
    expect(transformCenterSymmetry(idx('I8'), 4)).toBe(idx('G8'));

    // canonicalOpeningKey is identical when black stones are swapped or rotated
    const t0 = OPENING_BOOK[0];
    expect(t0).toBeDefined();
    if (t0 !== undefined) {
      expect(canonicalOpeningKey(t0[0], t0[1], t0[2])).toBe(canonicalOpeningKey(t0[2], t0[1], t0[0]));
      expect(canonicalOpeningKey(t0[0], t0[1], t0[2])).toBe(
        canonicalOpeningKey(
          transformCenterSymmetry(t0[0], 2),
          transformCenterSymmetry(t0[1], 2),
          transformCenterSymmetry(t0[2], 2),
        ),
      );
    }

    // pickOpeningStone falls back cleanly when preferred cells are occupied
    const occupied = new Uint8Array(225);
    occupied.fill(1);
    occupied[5] = 0;
    expect(pickOpeningStone(occupied, 1, 42)).toBe(5);
  });
});
