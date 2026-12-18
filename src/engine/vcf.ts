import { otherStone } from '../domain/opening';
import type { Stone } from '../domain/types';
import { generateCandidates } from './moves';
import { findExactWins, SCORE_CLOSED_FOUR, scorePointForStone } from './patterns';

export type ClockFn = () => number;

type VcfContext = {
  readonly deadline: number;
  readonly now: ClockFn;
  aborted: boolean;
};

function findForcingMoves(board: Uint8Array, attacker: Stone): number[] {
  const candidates = generateCandidates(board);
  const forcing: number[] = [];
  for (const at of candidates) {
    if (scorePointForStone(board, at, attacker) >= SCORE_CLOSED_FOUR) {
      forcing.push(at);
    }
  }
  return forcing;
}

function tryAttackMove(
  board: Uint8Array,
  attacker: Stone,
  defender: Stone,
  at: number,
  depthLeft: number,
  ctx: VcfContext,
): boolean {
  board[at] = attacker;
  try {
    const threatWins = findExactWins(board, attacker);
    if (threatWins.length >= 2 && findExactWins(board, defender).length === 0) return true;
    const block = threatWins[0];
    return threatWins.length === 1 && block !== undefined
      ? defendAndRecurse(board, attacker, defender, block, depthLeft - 2, ctx)
      : false;
  } finally {
    board[at] = 0;
  }
}

function solveVcfAttack(
  board: Uint8Array,
  attacker: Stone,
  depthLeft: number,
  ctx: VcfContext,
): number | null {
  if (ctx.aborted || ctx.now() >= ctx.deadline) {
    ctx.aborted = true;
    return null;
  }
  const ownWins = findExactWins(board, attacker);
  if (ownWins.length > 0) return ownWins[0] ?? null;
  if (depthLeft <= 0) return null;

  const defender = otherStone(attacker);
  const oppWins = findExactWins(board, defender);
  if (oppWins.length > 1) return null;

  const attacks = oppWins.length === 1 ? oppWins : findForcingMoves(board, attacker);
  for (const at of attacks) {
    if (tryAttackMove(board, attacker, defender, at, depthLeft, ctx)) return at;
  }
  return null;
}

function defendAndRecurse(
  board: Uint8Array,
  attacker: Stone,
  defender: Stone,
  block: number,
  nextDepth: number,
  ctx: VcfContext,
): boolean {
  if (findExactWins(board, defender).length > 0) return false;
  board[block] = defender;
  try {
    return solveVcfAttack(board, attacker, nextDepth, ctx) !== null;
  } finally {
    board[block] = 0;
  }
}

export function findVcfWin(
  board: Uint8Array,
  attacker: Stone,
  maxPlies: number,
  budgetMs: number,
  now: ClockFn = () => performance.now(),
): number | null {
  const ctx: VcfContext = { deadline: now() + budgetMs, now, aborted: false };
  return solveVcfAttack(board, attacker, maxPlies, ctx);
}
