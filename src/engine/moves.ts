import { BOARD_SIZE, CELL_COUNT, CENTER_INDEX } from '../domain/board';
import type { Stone } from '../domain/types';
import { scorePointForStone } from './patterns';

function buildNeighbors(): readonly (readonly number[])[] {
  const table: number[][] = [];
  for (let i = 0; i < CELL_COUNT; i += 1) {
    const x = i % BOARD_SIZE;
    const y = Math.floor(i / BOARD_SIZE);
    const list: number[] = [];
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE) {
          list.push(ny * BOARD_SIZE + nx);
        }
      }
    }
    table.push(list);
  }
  return table;
}

const NEIGHBORS_R2: readonly (readonly number[])[] = buildNeighbors();

export type ScoredMove = {
  readonly at: number;
  readonly score: number;
};

function markNeighborhood(board: Uint8Array): { marked: Uint8Array; hasAnyStone: boolean } {
  const marked = new Uint8Array(CELL_COUNT);
  let hasAnyStone = false;
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (board[i] === 0) continue;
    hasAnyStone = true;
    const nbrs = NEIGHBORS_R2[i];
    if (nbrs === undefined) continue;
    for (const n of nbrs) {
      if (board[n] === 0) marked[n] = 1;
    }
  }
  return { marked, hasAnyStone };
}

export function generateCandidates(board: Uint8Array): number[] {
  const { marked, hasAnyStone } = markNeighborhood(board);
  if (!hasAnyStone) return [CENTER_INDEX];
  const out: number[] = [];
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (marked[i] === 1) out.push(i);
  }
  if (out.length > 0) return out;
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (board[i] === 0) out.push(i);
  }
  return out;
}

export function rankCandidates(board: Uint8Array, stone: Stone, candidates: readonly number[]): ScoredMove[] {
  const opp: Stone = stone === 1 ? 2 : 1;
  const scored: ScoredMove[] = [];
  for (const at of candidates) {
    const attack = scorePointForStone(board, at, stone);
    const defence = scorePointForStone(board, at, opp);
    scored.push({ at, score: 10 * attack + 11 * defence });
  }
  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.at - b.at));
  return scored;
}
