import { describe, expect, it } from 'vitest';
import { coordToIndex } from '../../../src/domain/board';
import { createInitialRecord, replayRecord } from '../../../src/domain/replay';
import { applyUndo, computeUndoPrefix } from '../../../src/domain/undo';
import type { MoveEvent, RecordV1 } from '../../../src/domain/types';

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

describe('undo boundaries and prefix truncation (F-01, F-02)', () => {
  it('F-01: enforces S1, S2, S3, S4, and post-colour-choice undo rules', () => {
    const base = createInitialRecord({
      gameId: 'u1',
      mode: 'local',
      difficulty: null,
      opener: 'P1',
      seed: 7,
    });

    // S1 with 0 stones -> cannot undo
    const r0 = replayRecord(base);
    expect(r0.ok).toBe(true);
    if (r0.ok) expect(computeUndoPrefix(base, r0.position)).toBeNull();

    // S1 with 2 stones -> undo back to 1 stone (step 2 white)
    const s1Two: RecordV1 = {
      ...base,
      revision: 2,
      events: [
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 2 },
      ],
    };
    const r2 = replayRecord(s1Two);
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(computeUndoPrefix(s1Two, r2.position)).toBe(1);
      const undone = applyUndo(s1Two, r2.position);
      expect(undone.ok).toBe(true);
      if (undone.ok) {
        expect(undone.record.revision).toBe(3);
        expect(undone.position.turn).toEqual({ phase: 'S1', actor: 'P1', stone: 2, step: 2 });
      }
    }

    // S2 -> cannot undo opponent's S1
    const s2Rec: RecordV1 = {
      ...s1Two,
      revision: 3,
      events: [...s1Two.events, { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H9'), stone: 1 }],
    };
    const rS2 = replayRecord(s2Rec);
    expect(rS2.ok && computeUndoPrefix(s2Rec, rS2.position)).toBeNull();

    // S3 with 0 added stones -> undo removes ADD_TWO back to S2
    const s3Zero: RecordV1 = {
      ...s2Rec,
      revision: 4,
      events: [...s2Rec.events, { type: 'ADD_TWO', phase: 'S2', actor: 'P2' }],
    };
    const rS3Zero = replayRecord(s3Zero);
    expect(rS3Zero.ok && computeUndoPrefix(s3Zero, rS3Zero.position)).toBe(3);

    // S3 with 1 added white stone -> undo removes white stone, stays in S3
    const s3One: RecordV1 = {
      ...s3Zero,
      revision: 5,
      events: [...s3Zero.events, { type: 'PLACE', phase: 'S3', actor: 'P2', at: idx('G7'), stone: 2 }],
    };
    const rS3One = replayRecord(s3One);
    expect(rS3One.ok && computeUndoPrefix(s3One, rS3One.position)).toBe(4);

    // S5 before any S5 stone -> cannot undo colour choice
    const s5None: RecordV1 = {
      ...s2Rec,
      revision: 4,
      events: [...s2Rec.events, { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P2', stone: 1 }],
    };
    const rS5None = replayRecord(s5None);
    expect(rS5None.ok && computeUndoPrefix(s5None, rS5None.position)).toBeNull();
  });

  it('F-02: CPU mode S5 undo reverts to before last P1 S5 move and preserves valid offeredAt', () => {
    const events: MoveEvent[] = [
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H8'), stone: 1 },
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('I8'), stone: 2 },
      { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx('H9'), stone: 1 },
      { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P2', stone: 2 }, // P2 is White and plays move 4
      { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('G7'), stone: 2 },
    ];
    const beforeHumanS5: RecordV1 = {
      schemaVersion: 1,
      gameId: 'cpu-u',
      revision: 5,
      openingRule: 'swap2',
      mode: 'cpu',
      difficulty: 'medium',
      opener: 'P1',
      seed: 1,
      events,
      offeredAt: [5],
    };
    const rBefore = replayRecord(beforeHumanS5);
    expect(rBefore.ok && computeUndoPrefix(beforeHumanS5, rBefore.position)).toBeNull();

    // P1 plays move 5, P2 replies move 6 -> undo removes both back to index 5 (keeps offeredAt: [5])
    const afterReply: RecordV1 = {
      ...beforeHumanS5,
      revision: 7,
      events: [
        ...events,
        { type: 'PLACE', phase: 'S5', actor: 'P1', at: idx('J9'), stone: 1 },
        { type: 'PLACE', phase: 'S5', actor: 'P2', at: idx('F6'), stone: 2 },
      ],
      offeredAt: [5, 7],
    };
    const rAfter = replayRecord(afterReply);
    expect(rAfter.ok).toBe(true);
    if (rAfter.ok) {
      const undone = applyUndo(afterReply, rAfter.position);
      expect(undone.ok).toBe(true);
      if (undone.ok) {
        expect(undone.record.events.length).toBe(5);
        expect(undone.record.revision).toBe(8);
        expect(undone.record.offeredAt).toEqual([5]);
        expect(undone.position.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 1 });
      }
    }
  });
});
