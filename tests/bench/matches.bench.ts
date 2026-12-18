import { createEmptyBoard } from '../../src/domain/board';
import { inspectLast } from '../../src/domain/rules';
import type { Level, Stone } from '../../src/domain/types';
import { chooseMove } from '../../src/engine/search';

function playMatch(blackLevel: Level, whiteLevel: Level, seed: number): 1 | 2 | 0 {
  const board = createEmptyBoard();
  board[112] = 1; // H8
  board[113] = 2; // I8
  board[127] = 1; // H9
  let side: Stone = 2;
  for (let move = 3; move < 120; move += 1) {
    const level = side === 1 ? blackLevel : whiteLevel;
    const budget = level === 'easy' ? 40 : level === 'medium' ? 120 : 250;
    const res = chooseMove(board, side, level, budget, seed + move);
    if (board[res.at] !== 0) return 0;
    board[res.at] = side;
    if (inspectLast(board, res.at).lines.length > 0) return side;
    side = side === 1 ? 2 : 1;
  }
  return 0;
}

function runSeries(strong: Level, weak: Level, pairs: number): number {
  let score = 0;
  for (let i = 0; i < pairs; i += 1) {
    const r1 = playMatch(strong, weak, i * 17 + 1);
    score += r1 === 1 ? 1 : r1 === 0 ? 0.5 : 0;
    const r2 = playMatch(weak, strong, i * 17 + 9);
    score += r2 === 2 ? 1 : r2 === 0 ? 0.5 : 0;
  }
  return score / (pairs * 2);
}

const medVsEasy = runSeries('medium', 'easy', 6);
const hardVsMed = runSeries('hard', 'medium', 4);
console.log(JSON.stringify({ medVsEasyRate: medVsEasy, hardVsMedRate: hardVsMed }, null, 2));
if (medVsEasy < 0.6 || hardVsMed < 0.5) process.exit(1);
