import { describe, expect, it } from 'vitest';
import { coordToIndex, createEmptyBoard } from '../../../src/domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../../../src/domain/replay';
import { inspectLast } from '../../../src/domain/rules';
import type { MoveEvent, RecordV1, Stone } from '../../../src/domain/types';
import { findExactFivesOracle } from './oracle';

function idx(coord: string): number {
  const value = coordToIndex(coord);
  if (value === null) throw new Error(`Bad coord ${coord}`);
  return value;
}

function must<T>(val: T | undefined): T {
  if (val === undefined) throw new Error('Expected defined value');
  return val;
}

function buildFullBoardSequence(winLast: boolean): MoveEvent[] {
  const blacks: number[] = [];
  const whites: number[] = [];
  for (let y = 0; y < 15; y += 1) {
    for (let x = 0; x < 15; x += 1) {
      const i = y * 15 + x;
      let isBlack = (x + 2 * y) % 4 < 2;
      if (winLast) {
        if (i === idx('A1') || i === idx('A3')) isBlack = false;
        if (i === idx('C1') || i === idx('D1')) isBlack = true;
      }
      if (isBlack) blacks.push(i);
      else whites.push(i);
    }
  }
  const reserved = winLast ? idx('C1') : idx('A1');
  const bRem = blacks.filter((i) => i !== reserved);
  expect(bRem.length).toBe(112);
  expect(whites.length).toBe(112);

  const events: MoveEvent[] = [
    { type: 'PLACE', phase: 'S1', actor: 'P1', at: must(bRem[0]), stone: 1 },
    { type: 'PLACE', phase: 'S1', actor: 'P1', at: must(whites[0]), stone: 2 },
    { type: 'PLACE', phase: 'S1', actor: 'P1', at: must(bRem[1]), stone: 1 },
    { type: 'CHOOSE_COLOUR', phase: 'S2', actor: 'P2', stone: 2 },
  ];
  let bi = 2;
  let wi = 1;
  while (wi < 112) {
    events.push({ type: 'PLACE', phase: 'S5', actor: 'P2', at: must(whites[wi]), stone: 2 });
    wi += 1;
    if (bi < 112) {
      events.push({ type: 'PLACE', phase: 'S5', actor: 'P1', at: must(bRem[bi]), stone: 1 });
      bi += 1;
    }
  }
  events.push({ type: 'PLACE', phase: 'S5', actor: 'P1', at: reserved, stone: 1 });
  return events;
}

describe('rules and exact-five settlement (R-03 to R-07)', () => {
  it('R-04: detects exact five on all 4 axes and when boxed in, for both colours', () => {
    const cases: ReadonlyArray<{ coords: string[]; blockers?: string[] }> = [
      { coords: ['A1', 'B1', 'C1', 'D1', 'E1'], blockers: ['F1'] },
      { coords: ['O11', 'O12', 'O13', 'O14', 'O15'], blockers: ['O10'] },
      { coords: ['A1', 'B2', 'C3', 'D4', 'E5'], blockers: ['F6'] },
      { coords: ['A15', 'B14', 'C13', 'D12', 'E11'], blockers: ['F10'] },
      { coords: ['D8', 'E8', 'F8', 'G8', 'H8'], blockers: ['C8', 'I8'] },
    ];

    for (const stone of [1, 2] as const) {
      const opp: Stone = stone === 1 ? 2 : 1;
      for (const tc of cases) {
        const board = createEmptyBoard();
        for (const c of tc.coords) board[idx(c)] = stone;
        for (const b of tc.blockers ?? []) board[idx(b)] = opp;
        const last = idx(must(tc.coords[2]));
        const res = inspectLast(board, last);
        expect(res.lines.length).toBe(1);
        expect(res.overline).toBe(false);
        expect(findExactFivesOracle(board, stone).length).toBe(1);
      }
    }
  });

  it('R-05: treats six-in-a-row overline as non-winning for both colours', () => {
    for (const stone of [1, 2] as const) {
      const board = createEmptyBoard();
      for (const c of ['D8', 'E8', 'F8', 'G8', 'H8', 'I8']) board[idx(c)] = stone;
      const res = inspectLast(board, idx('G8'));
      expect(res.lines).toEqual([]);
      expect(res.overline).toBe(true);
      expect(findExactFivesOracle(board, stone)).toEqual([]);
    }
  });

  it('R-06: horizontal six + vertical five wins with only vertical line; dual-five reports both lines', () => {
    const board = createEmptyBoard();
    for (const c of ['D8', 'E8', 'F8', 'G8', 'H8', 'I8', 'G4', 'G5', 'G6', 'G7']) {
      board[idx(c)] = 1;
    }
    const res1 = inspectLast(board, idx('G8'));
    expect(res1.overline).toBe(true);
    expect(res1.lines.length).toBe(1);
    expect(res1.lines[0]).toEqual(['G4', 'G5', 'G6', 'G7', 'G8'].map(idx));

    board[idx('I8')] = 0;
    const res2 = inspectLast(board, idx('G8'));
    expect(res2.overline).toBe(false);
    expect(res2.lines.length).toBe(2);
  });

  it('R-03: allows A1 as first move and rejects occupied, out-of-range, wrong stone, and wrong phase', () => {
    const rec = createInitialRecord({
      gameId: 'g1',
      mode: 'local',
      difficulty: null,
      opener: 'P1',
      seed: 1,
    });
    const r0 = replayRecord(rec);
    expect(r0.ok).toBe(true);
    if (!r0.ok) return;

    const first = applyEvent(rec, r0.position, {
      type: 'PLACE',
      phase: 'S1',
      actor: 'P1',
      at: idx('A1'),
      stone: 1,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const occupied = applyEvent(first.record, first.position, {
      type: 'PLACE',
      phase: 'S1',
      actor: 'P1',
      at: idx('A1'),
      stone: 2,
    });
    expect(occupied.ok).toBe(false);
    if (!occupied.ok) expect(occupied.code).toBe('OCCUPIED');

    const outOfRange = applyEvent(first.record, first.position, {
      type: 'PLACE',
      phase: 'S1',
      actor: 'P1',
      at: 225,
      stone: 2,
    });
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) expect(outOfRange.code).toBe('OUT_OF_RANGE');

    const wrongStone = applyEvent(first.record, first.position, {
      type: 'PLACE',
      phase: 'S1',
      actor: 'P1',
      at: idx('B1'),
      stone: 1,
    });
    expect(wrongStone.ok).toBe(false);
    if (!wrongStone.ok) expect(wrongStone.code).toBe('BAD_STONE');

    const wrongPhase = applyEvent(first.record, first.position, {
      type: 'CHOOSE_COLOUR',
      phase: 'S2',
      actor: 'P2',
      stone: 1,
    });
    expect(wrongPhase.ok).toBe(false);
  });

  it('R-07: verifies both 225-move full-board constructions (Board D draw vs Board W exact-5 win)', () => {
    const drawEvents = buildFullBoardSequence(false);
    const drawRecord: RecordV1 = {
      schemaVersion: 1,
      gameId: 'full-draw',
      revision: drawEvents.length,
      openingRule: 'swap2',
      mode: 'local',
      difficulty: null,
      opener: 'P1',
      seed: 1,
      events: drawEvents,
      offeredAt: [],
    };
    const drawRes = replayRecord(drawRecord);
    expect(drawRes.ok).toBe(true);
    if (drawRes.ok) {
      expect(drawRes.position.count).toBe(225);
      expect(drawRes.position.turn).toEqual({ phase: 'END', outcome: { kind: 'full' } });
    }

    const winEvents = buildFullBoardSequence(true);
    const winRecord: RecordV1 = {
      ...drawRecord,
      gameId: 'full-win',
      events: winEvents,
    };
    const winRes = replayRecord(winRecord);
    expect(winRes.ok).toBe(true);
    if (winRes.ok) {
      expect(winRes.position.count).toBe(225);
      expect(winRes.position.turn.phase).toBe('END');
      if (winRes.position.turn.phase === 'END') {
        expect(winRes.position.turn.outcome.kind).toBe('five');
        if (winRes.position.turn.outcome.kind === 'five') {
          expect(winRes.position.turn.outcome.winner).toBe('P1');
          expect(winRes.position.turn.outcome.lines[0]).toEqual(['B1', 'C1', 'D1', 'E1', 'F1'].map(idx));
        }
      }
    }
  });
});
