import { describe, expect, it } from 'vitest';
import { coordToIndex, createEmptyBoard, xyToIndex } from '../../../src/domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../../../src/domain/replay';
import { inspectLast } from '../../../src/domain/rules';
import { runSlicedFallback } from '../../../src/engine/fallback';
import { chooseMove, evaluatePositionAtDepth } from '../../../src/engine/search';
import { decideOpening } from '../../../src/engine/swap2';
import { packBoard, TranspositionTable } from '../../../src/engine/tt';
import { findVcfWin } from '../../../src/engine/vcf';
import type { Stone } from '../../../src/domain/types';

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

describe('TranspositionTable, VCF, fallback, and board edge cases', () => {
  it('validates xyToIndex and inspectLast range errors', () => {
    expect(xyToIndex(0, 0)).toBe(0);
    expect(xyToIndex(14, 14)).toBe(224);
    expect(xyToIndex(-1, 0)).toBeNull();
    expect(xyToIndex(15, 0)).toBeNull();
    expect(xyToIndex(1.5, 0)).toBeNull();

    const empty = createEmptyBoard();
    expect(() => inspectLast(empty, 0)).toThrow(RangeError);
    expect(() => inspectLast(empty, 225)).toThrow(RangeError);
  });

  it('stores, retrieves, and respects depth priority in TranspositionTable', () => {
    const tt = new TranspositionTable();
    const b1 = createEmptyBoard();
    b1[idx('H8')] = 1;
    b1[idx('I8')] = 2;

    expect(packBoard(b1).length).toBe(57);
    expect(tt.get(b1, 1)).toBeNull();

    tt.set(b1, 1, 3, 500, 0, idx('H9'));
    const hit = tt.get(b1, 1);
    expect(hit).not.toBeNull();
    expect(hit?.score).toBe(500);
    expect(hit?.bestMove).toBe(idx('H9'));
    expect(tt.get(b1, 2)).toBeNull();

    // Lower depth does not overwrite higher depth
    tt.set(b1, 1, 1, 100, 1, idx('G8'));
    expect(tt.get(b1, 1)?.depth).toBe(3);

    // Higher depth overwrites
    tt.set(b1, 1, 4, 900, 2, idx('J8'));
    expect(tt.get(b1, 1)?.depth).toBe(4);
    expect(tt.get(b1, 1)?.score).toBe(900);
  });

  it('runs Hard iterative deepening with TT, multi-threat defense, and VCF chain', () => {
    const mid = createEmptyBoard();
    for (const c of ['H8', 'H9', 'G7', 'I9']) mid[idx(c)] = 1;
    for (const c of ['I8', 'G8', 'F7', 'J10']) mid[idx(c)] = 2;

    const hardRes = chooseMove(mid, 1, 'hard', 120, 42);
    expect(mid[hardRes.at]).toBe(0);
    expect(hardRes.depth).toBeGreaterThanOrEqual(1);

    const evalScore = evaluatePositionAtDepth(mid, 1, 1, 80);
    expect(Number.isFinite(evalScore)).toBe(true);

    // Multi-threat defense (opponent has 2 immediate wins)
    const multi = createEmptyBoard();
    for (const c of ['D5', 'E5', 'F5', 'G5']) multi[idx(c)] = 2;
    multi[idx('H8')] = 1;
    const defRes = chooseMove(multi, 1, 'medium', 80, 1);
    expect([idx('C5'), idx('H5')]).toContain(defRes.at);

    // VCF finds 2-step continuous four win
    const vcfBoard = createEmptyBoard();
    for (const c of ['F8', 'G8', 'H8', 'I7', 'I6', 'I5']) vcfBoard[idx(c)] = 1;
    for (const c of ['E8', 'I4', 'A1', 'A2', 'A3']) vcfBoard[idx(c)] = 2;
    const vcfWin = findVcfWin(vcfBoard, 1, 6, 150);
    expect(vcfWin).not.toBeNull();
  });

  it('runs sliced fallback across S1, S2, S3, S4, S5, and HINT', async () => {
    const rec0 = createInitialRecord({ gameId: 'fb', mode: 'cpu', difficulty: 'hard', opener: 'P2', seed: 7 });
    const p1 = await runSlicedFallback({ kind: 'OPENING', record: rec0, level: 'hard', phase: 'S1', actor: 'P2' });
    expect(p1?.type).toBe('PLACE');

    const init = replayRecord(rec0);
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    let rec = rec0;
    let pos = init.position;
    for (const [c, s] of [['H8', 1], ['I8', 2], ['H9', 1]] as const) {
      const r = applyEvent(rec, pos, { type: 'PLACE', phase: 'S1', actor: 'P2', at: idx(c), stone: s as Stone });
      if (r.ok) {
        rec = r.record;
        pos = r.position;
      }
    }

    const p2 = await runSlicedFallback({ kind: 'OPENING', record: rec, level: 'hard', phase: 'S2', actor: 'P1' });
    expect(p2?.type).toBe('CHOOSE_COLOUR');

    // S4 opening decision via decideOpening
    const add = applyEvent(rec, pos, { type: 'ADD_TWO', phase: 'S2', actor: 'P1' });
    if (!add.ok) return;
    const w = applyEvent(add.record, add.position, { type: 'PLACE', phase: 'S3', actor: 'P1', at: idx('G7'), stone: 2 });
    if (!w.ok) return;
    const b = applyEvent(w.record, w.position, { type: 'PLACE', phase: 'S3', actor: 'P1', at: idx('J9'), stone: 1 });
    if (!b.ok) return;
    const s4Dec = decideOpening(b.record, b.position, 'hard', 100);
    expect(s4Dec.type).toBe('CHOOSE_COLOUR');

    const ch = applyEvent(b.record, b.position, { type: 'CHOOSE_COLOUR', phase: 'S4', actor: 'P2', stone: 1 });
    if (!ch.ok) return;
    const pHint = await runSlicedFallback({ kind: 'HINT', record: ch.record, level: 'medium', phase: 'S5', actor: 'P1' });
    expect(pHint?.type).toBe('HINT');
    const pMove = await runSlicedFallback({ kind: 'MOVE', record: ch.record, level: 'hard', phase: 'S5', actor: 'P1' });
    expect(pMove?.type).toBe('PLACE');
  });
});
