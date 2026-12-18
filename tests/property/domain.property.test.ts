import { describe, expect, it } from 'vitest';
import { createEmptyBoard } from '../../src/domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../../src/domain/replay';
import { inspectLast } from '../../src/domain/rules';
import { applyUndo } from '../../src/domain/undo';
import type { Stone } from '../../src/domain/types';
import { findExactFivesOracle } from '../unit/domain/oracle';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function transformIndex(index: number, sym: number): number {
  let x = (index % 15) - 7;
  let y = Math.floor(index / 15) - 7;
  const rot = sym & 3;
  for (let i = 0; i < rot; i += 1) {
    const nx = -y;
    const ny = x;
    x = nx;
    y = ny;
  }
  if ((sym & 4) !== 0) x = -x;
  return (y + 7) * 15 + (x + 7);
}

function must<T>(val: T | undefined): T {
  if (val === undefined) throw new Error('Expected defined value');
  return val;
}

describe('domain property tests (deterministic seeds)', () => {
  it('inspectLast matches independent oracle and is invariant under all 8 D4 symmetries', () => {
    const rand = mulberry32(20261218);
    for (let trial = 0; trial < 120; trial += 1) {
      const board = createEmptyBoard();
      const placed: number[] = [];
      const count = 10 + Math.floor(rand() * 40);
      for (let i = 0; i < count; i += 1) {
        const at = Math.floor(rand() * 225);
        if (board[at] !== 0) continue;
        board[at] = (i % 2 === 0 ? 1 : 2) as Stone;
        placed.push(at);
      }
      const last = must(placed[placed.length - 1]);
      const stone = board[last] as Stone;
      const res = inspectLast(board, last);
      const oracleThroughLast = findExactFivesOracle(board, stone).filter((line) => line.includes(last));
      expect(res.lines.length).toBe(oracleThroughLast.length);

      for (let sym = 0; sym < 8; sym += 1) {
        const symBoard = createEmptyBoard();
        for (let i = 0; i < 225; i += 1) {
          symBoard[transformIndex(i, sym)] = board[i] ?? 0;
        }
        const symRes = inspectLast(symBoard, transformIndex(last, sym));
        expect(symRes.lines.length).toBe(res.lines.length);
        expect(symRes.overline).toBe(res.overline);
      }
    }
  });

  it('random valid games preserve invariants and undo equals exact prefix replay', () => {
    const rand = mulberry32(99123);
    for (let g = 0; g < 15; g += 1) {
      let record = createInitialRecord({
        gameId: `prop-${g}`,
        mode: 'local',
        difficulty: null,
        opener: g % 2 === 0 ? 'P1' : 'P2',
        seed: g + 1,
      });
      const init = replayRecord(record);
      expect(init.ok).toBe(true);
      if (!init.ok) continue;
      let pos = init.position;

      for (let step = 0; step < 30 && pos.turn.phase !== 'END'; step += 1) {
        const turn = pos.turn;
        if (turn.phase === 'S2' || turn.phase === 'S4') {
          const doAdd = turn.phase === 'S2' && rand() < 0.5;
          const ev = doAdd
            ? { type: 'ADD_TWO' as const, phase: 'S2' as const, actor: turn.actor }
            : { type: 'CHOOSE_COLOUR' as const, phase: turn.phase, actor: turn.actor, stone: (rand() < 0.5 ? 1 : 2) as Stone };
          const next = applyEvent(record, pos, ev);
          expect(next.ok).toBe(true);
          if (!next.ok) break;
          record = next.record;
          pos = next.position;
        } else if (turn.phase === 'S1' || turn.phase === 'S3' || turn.phase === 'S5') {
          const empties: number[] = [];
          for (let i = 0; i < 225; i += 1) if (pos.board[i] === 0) empties.push(i);
          const at = must(empties[Math.floor(rand() * empties.length)]);
          const next = applyEvent(record, pos, {
            type: 'PLACE',
            phase: turn.phase,
            actor: turn.actor,
            at,
            stone: turn.stone,
          });
          expect(next.ok).toBe(true);
          if (!next.ok) break;
          record = next.record;
          pos = next.position;
        }

        // Verify undo restores exact prefix state when allowed
        const undone = applyUndo(record, pos);
        if (undone.ok) {
          const replayed = replayRecord(undone.record);
          expect(replayed.ok).toBe(true);
          if (replayed.ok) {
            expect(Array.from(replayed.position.board)).toEqual(Array.from(undone.position.board));
            expect(replayed.position.turn).toEqual(undone.position.turn);
          }
        }
      }
    }
  });
});
