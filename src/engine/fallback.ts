import { CENTER_INDEX } from '../domain/board';
import { otherStone } from '../domain/opening';
import { replayRecord } from '../domain/replay';
import type { Stone, Turn } from '../domain/types';
import type { EngineProposal, FallbackInput } from './types';
import { pickOpeningStone } from './book';
import { generateCandidates, rankCandidates } from './moves';
import { evaluateBoard, findExactWins } from './patterns';

function yieldSlice(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function staticBestMove(board: Uint8Array, side: Stone): { at: number; reason: 'WIN' | 'BLOCK' | 'BUILD' } {
  const ownWins = findExactWins(board, side);
  if (ownWins.length > 0) return { at: ownWins[0] ?? CENTER_INDEX, reason: 'WIN' };
  const oppWins = findExactWins(board, otherStone(side));
  if (oppWins.length > 0) return { at: oppWins[0] ?? CENTER_INDEX, reason: 'BLOCK' };
  const ranked = rankCandidates(board, side, generateCandidates(board));
  return { at: ranked[0]?.at ?? CENTER_INDEX, reason: 'BUILD' };
}

function decideFallbackProposal(req: FallbackInput, board: Uint8Array, turn: Turn): EngineProposal | null {
  if (turn.phase === 'END') return null;
  if (req.kind === 'HINT' && turn.phase === 'S5') {
    const res = staticBestMove(board, turn.stone);
    return { type: 'HINT', at: res.at, reason: res.reason };
  }
  if (turn.phase === 'S1') {
    return { type: 'PLACE', at: pickOpeningStone(board, turn.step, req.record.seed), stone: turn.stone };
  }
  if (!('stone' in turn)) {
    return { type: 'CHOOSE_COLOUR', stone: -evaluateBoard(board, 2) >= 0 ? 1 : 2 };
  }
  const best = staticBestMove(board, turn.stone);
  return { type: 'PLACE', at: best.at, stone: turn.stone };
}

export async function runSlicedFallback(req: FallbackInput): Promise<EngineProposal | null> {
  const replayed = replayRecord(req.record);
  if (!replayed.ok) return null;
  await yieldSlice();
  return decideFallbackProposal(req, new Uint8Array(replayed.position.board), replayed.position.turn);
}
