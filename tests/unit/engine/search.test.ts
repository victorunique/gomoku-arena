import { describe, expect, it } from 'vitest';
import { coordToIndex, createEmptyBoard } from '../../../src/domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../../../src/domain/replay';
import { chooseMove, computeHint } from '../../../src/engine/search';
import { decideOpening } from '../../../src/engine/swap2';
import type { RecordV1, Stone } from '../../../src/domain/types';

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

function makeBoard(blacks: string[], whites: string[]): Uint8Array {
  const board = createEmptyBoard();
  for (const c of blacks) board[idx(c)] = 1;
  for (const c of whites) board[idx(c)] = 2;
  return board;
}

describe('AI search, tactics, Hint, and Swap2 decisions', () => {
  it('takes immediate exact-5 win across all levels and ignores 6-in-a-row overline traps', () => {
    // Immediate win at J10 for Black (E5 blocked by White)
    const winBoard = makeBoard(
      ['F6', 'G7', 'H8', 'I9'],
      ['E5', 'A1', 'A2', 'A3'],
    );
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const res = chooseMove(winBoard, 1, level, 200, 123);
      expect(res.at).toBe(idx('J10'));
    }

    // Overline trap: D8,E8,F8,H8,I8 + G8 makes 6 (NOT a win), while A1..D1 + E1 is exact 5!
    const trapBoard = makeBoard(
      ['D8', 'E8', 'F8', 'H8', 'I8', 'A1', 'B1', 'C1', 'D1'],
      ['A10', 'B10', 'C10', 'D10', 'O1', 'O2', 'O3', 'O4'],
    );
    const res = chooseMove(trapBoard, 1, 'medium', 200, 123);
    expect(res.at).toBe(idx('E1'));
  });

  it('blocks unique opponent win on Medium/Hard and hints WIN / BLOCK / BUILD properly', () => {
    const blockBoard = makeBoard(
      ['H8', 'H9', 'A1'],
      ['D5', 'E5', 'F5', 'G5'],
    );
    // C5 and H5 both win for White; block one of them
    const hintWin = computeHint(
      makeBoard(['F6', 'G7', 'H8', 'I9'], ['E5', 'A1', 'A2', 'A3']),
      1,
      200,
      1,
    );
    expect(hintWin.reason).toBe('WIN');
    expect(hintWin.at).toBe(idx('J10'));

    // Single mandatory block at H5 (C5 is blocked by Black)
    blockBoard[idx('C5')] = 1;
    const hintBlock = computeHint(blockBoard, 1, 200, 1);
    expect(hintBlock.reason).toBe('BLOCK');
    expect(hintBlock.at).toBe(idx('H5'));

    const medBlock = chooseMove(blockBoard, 1, 'medium', 200, 1);
    expect(medBlock.at).toBe(idx('H5'));
    const hardBlock = chooseMove(blockBoard, 1, 'hard', 300, 1);
    expect(hardBlock.at).toBe(idx('H5'));
  });

  it('Easy blocks single mandatory threat at ~80% rate across deterministic draws', () => {
    const board = makeBoard(['H8', 'H9', 'C5'], ['D5', 'E5', 'F5', 'G5']);
    let blocked = 0;
    for (let i = 0; i < 100; i += 1) {
      const res = chooseMove(board, 1, 'easy', 80, i + 1, () => (i + 0.5) / 100);
      if (res.at === idx('H5')) blocked += 1;
    }
    expect(blocked).toBe(80);
  });

  it('Hard finds a 3-ply forced win (open-four creation)', () => {
    // Black has G8, H8, I8 (open on both F8 and J8 -> playing F8 or J8 creates an unstoppable open four)
    const board = makeBoard(
      ['G8', 'H8', 'I8'],
      ['A1', 'B1', 'C1'],
    );
    const res = chooseMove(board, 1, 'hard', 500, 7);
    expect([idx('F8'), idx('J8')]).toContain(res.at);
  });

  it('Swap2 AI makes valid S1, S2, S3, S4 decisions', () => {
    const rec0 = createInitialRecord({ gameId: 'sw', mode: 'cpu', difficulty: 'medium', opener: 'P1', seed: 10 });
    const r0 = replayRecord(rec0);
    expect(r0.ok).toBe(true);
    if (!r0.ok) return;

    let rec: RecordV1 = rec0;
    let pos = r0.position;
    for (const [c, s] of [['H8', 1], ['I8', 2], ['H9', 1]] as const) {
      const step = applyEvent(rec, pos, { type: 'PLACE', phase: 'S1', actor: 'P1', at: idx(c), stone: s as Stone });
      expect(step.ok).toBe(true);
      if (step.ok) {
        rec = step.record;
        pos = step.position;
      }
    }

    const s2Proposal = decideOpening(rec, pos, 'medium', 200);
    expect(['CHOOSE_COLOUR', 'ADD_TWO']).toContain(s2Proposal.type);

    // Force S3 mid-branch after ADD_TWO + 1 white stone
    const addRes = applyEvent(rec, pos, { type: 'ADD_TWO', phase: 'S2', actor: 'P2' });
    expect(addRes.ok).toBe(true);
    if (!addRes.ok) return;
    const wRes = applyEvent(addRes.record, addRes.position, { type: 'PLACE', phase: 'S3', actor: 'P2', at: idx('G7'), stone: 2 });
    expect(wRes.ok).toBe(true);
    if (!wRes.ok) return;
    const s3Proposal = decideOpening(wRes.record, wRes.position, 'medium', 200);
    expect(s3Proposal.type).toBe('PLACE');
    if (s3Proposal.type === 'PLACE') {
      expect(s3Proposal.stone).toBe(1);
      expect(wRes.position.board[s3Proposal.at]).toBe(0);
    }
  });
});
