import { describe, expect, it } from 'vitest';
import { coordToIndex } from '../../../src/domain/board';
import { assignColours } from '../../../src/domain/opening';
import { applyEvent, createInitialRecord, replayRecord } from '../../../src/domain/replay';
import type { MoveEvent, RecordV1, Seat } from '../../../src/domain/types';

function idx(coord: string): number {
  const v = coordToIndex(coord);
  if (v === null) throw new Error(`Bad coord ${coord}`);
  return v;
}

describe('Swap2 opening state machine (R-01, R-02, TDD §06)', () => {
  it('assignColours always starts S5 with White to move', () => {
    const r1 = assignColours('P2', 1);
    expect(r1).toEqual({
      black: 'P2',
      white: 'P1',
      turn: { phase: 'S5', actor: 'P1', stone: 2 },
    });

    const r2 = assignColours('P2', 2);
    expect(r2).toEqual({
      black: 'P1',
      white: 'P2',
      turn: { phase: 'S5', actor: 'P2', stone: 2 },
    });
  });

  it('R-01 & R-02: traverses all 4 Swap2 branches for both openers (P1 and P2)', () => {
    for (const opener of ['P1', 'P2'] as const) {
      const other: Seat = opener === 'P1' ? 'P2' : 'P1';
      const s1Events: MoveEvent[] = [
        { type: 'PLACE', phase: 'S1', actor: opener, at: idx('H8'), stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: opener, at: idx('I8'), stone: 2 },
        { type: 'PLACE', phase: 'S1', actor: opener, at: idx('H9'), stone: 1 },
      ];

      // Branch 1: B chooses Black -> A plays White move 4
      const b1 = replayRecord({
        ...createInitialRecord({ gameId: 'b1', mode: 'local', difficulty: null, opener, seed: 1 }),
        events: [...s1Events, { type: 'CHOOSE_COLOUR', phase: 'S2', actor: other, stone: 1 }],
      });
      expect(b1.ok).toBe(true);
      if (b1.ok) {
        expect(b1.position.black).toBe(other);
        expect(b1.position.white).toBe(opener);
        expect(b1.position.turn).toEqual({ phase: 'S5', actor: opener, stone: 2 });
      }

      // Branch 2: B chooses White -> B plays White move 4
      const b2 = replayRecord({
        ...createInitialRecord({ gameId: 'b2', mode: 'local', difficulty: null, opener, seed: 1 }),
        events: [...s1Events, { type: 'CHOOSE_COLOUR', phase: 'S2', actor: other, stone: 2 }],
      });
      expect(b2.ok).toBe(true);
      if (b2.ok) {
        expect(b2.position.black).toBe(opener);
        expect(b2.position.white).toBe(other);
        expect(b2.position.turn).toEqual({ phase: 'S5', actor: other, stone: 2 });
      }

      const addTwoEvents: MoveEvent[] = [
        ...s1Events,
        { type: 'ADD_TWO', phase: 'S2', actor: other },
        { type: 'PLACE', phase: 'S3', actor: other, at: idx('G7'), stone: 2 },
        { type: 'PLACE', phase: 'S3', actor: other, at: idx('J9'), stone: 1 },
      ];

      // Branch 3: B adds two, A chooses Black -> B plays White move 6
      const b3 = replayRecord({
        ...createInitialRecord({ gameId: 'b3', mode: 'local', difficulty: null, opener, seed: 1 }),
        events: [...addTwoEvents, { type: 'CHOOSE_COLOUR', phase: 'S4', actor: opener, stone: 1 }],
      });
      expect(b3.ok).toBe(true);
      if (b3.ok) {
        expect(b3.position.black).toBe(opener);
        expect(b3.position.white).toBe(other);
        expect(b3.position.turn).toEqual({ phase: 'S5', actor: other, stone: 2 });
      }

      // Branch 4: B adds two, A chooses White -> A plays White move 6
      const b4 = replayRecord({
        ...createInitialRecord({ gameId: 'b4', mode: 'local', difficulty: null, opener, seed: 1 }),
        events: [...addTwoEvents, { type: 'CHOOSE_COLOUR', phase: 'S4', actor: opener, stone: 2 }],
      });
      expect(b4.ok).toBe(true);
      if (b4.ok) {
        expect(b4.position.black).toBe(other);
        expect(b4.position.white).toBe(opener);
        expect(b4.position.turn).toEqual({ phase: 'S5', actor: opener, stone: 2 });
      }

      // S4 must reject ADD_TWO
      const s4Rec = {
        ...createInitialRecord({ gameId: 's4', mode: 'local', difficulty: null, opener, seed: 1 }),
        events: addTwoEvents,
      };
      const s4Pos = replayRecord(s4Rec);
      expect(s4Pos.ok).toBe(true);
      if (s4Pos.ok) {
        const bad = applyEvent(s4Rec, s4Pos.position, { type: 'ADD_TWO', phase: 'S2', actor: opener });
        expect(bad.ok).toBe(false);
      }
    }
  });

  it('TDD §06: replays every prefix of the canonical saved game accurately', () => {
    const full: RecordV1 = {
      schemaVersion: 1,
      gameId: '4e704838-a0bd-483b-81bd-73ca80382aab',
      revision: 7,
      openingRule: 'swap2',
      mode: 'cpu',
      difficulty: 'hard',
      opener: 'P1',
      seed: 20261218,
      events: [
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: 112, stone: 1 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: 113, stone: 2 },
        { type: 'PLACE', phase: 'S1', actor: 'P1', at: 127, stone: 1 },
        { type: 'ADD_TWO', phase: 'S2', actor: 'P2' },
        { type: 'PLACE', phase: 'S3', actor: 'P2', at: 96, stone: 2 },
        { type: 'PLACE', phase: 'S3', actor: 'P2', at: 129, stone: 1 },
        { type: 'CHOOSE_COLOUR', phase: 'S4', actor: 'P1', stone: 2 },
      ],
      offeredAt: [],
    };

    const p3 = replayRecord({ ...full, events: full.events.slice(0, 3) });
    expect(p3.ok && p3.position.turn).toEqual({ phase: 'S2', actor: 'P2' });

    const p4 = replayRecord({ ...full, events: full.events.slice(0, 4) });
    expect(p4.ok && p4.position.turn).toEqual({ phase: 'S3', actor: 'P2', stone: 2, step: 1 });

    const p5 = replayRecord({ ...full, events: full.events.slice(0, 5) });
    expect(p5.ok && p5.position.turn).toEqual({ phase: 'S3', actor: 'P2', stone: 1, step: 2 });

    const p6 = replayRecord({ ...full, events: full.events.slice(0, 6) });
    expect(p6.ok && p6.position.turn).toEqual({ phase: 'S4', actor: 'P1' });

    const p7 = replayRecord(full);
    expect(p7.ok && p7.position.turn).toEqual({ phase: 'S5', actor: 'P1', stone: 2 });
    if (p7.ok) {
      expect(p7.position.last).toBe(129);
      expect(p7.position.count).toBe(5);
    }
  });

  it('Classic (basic) mode starts immediately in S5 with opener as Black', () => {
    for (const opener of ['P1', 'P2'] as const) {
      const other: Seat = opener === 'P1' ? 'P2' : 'P1';
      const rec = createInitialRecord({
        gameId: `basic-${opener}`,
        mode: 'cpu',
        difficulty: 'easy',
        openingRule: 'basic',
        opener,
        seed: 7,
      });
      const r0 = replayRecord(rec);
      expect(r0.ok).toBe(true);
      if (!r0.ok) continue;
      expect(r0.position.black).toBe(opener);
      expect(r0.position.white).toBe(other);
      expect(r0.position.turn).toEqual({ phase: 'S5', actor: opener, stone: 1 });

      const m1 = applyEvent(rec, r0.position, { type: 'PLACE', phase: 'S5', actor: opener, at: idx('H8'), stone: 1 });
      expect(m1.ok).toBe(true);
      if (m1.ok) {
        expect(m1.position.turn).toEqual({ phase: 'S5', actor: other, stone: 2 });
      }
    }
  });
});
