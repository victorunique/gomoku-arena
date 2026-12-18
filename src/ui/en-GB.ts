import { indexToCoord } from '../domain/board';
import type { Level, Outcome, RecordV1, Seat, Stone } from '../domain/types';
import type { HintReason } from '../app/commands';

export const COPY = {
  brandFirst: 'Gomoku',
  brandSecond: 'Arena',
  heroTitle: 'Five in a row',
  heroDesc: "Make exactly five. A longer line won't win.",
  heroFoot: 'Horizontal, vertical or diagonal.',
  setupTitle: 'Game setup',
  setupSubtitle: 'Choose who to play.',
  modeCpu: 'Play vs Computer',
  modeCpuDesc: 'Practise at your own pace.',
  modeLocal: 'Two Players',
  modeLocalDesc: 'Take turns on this device.',
  styleLabel: 'Game style',
  styleBasic: 'Classic',
  styleSwap2: 'Pro (Swap2)',
  firstMoveLabel: 'First move',
  firstYou: 'You (Black)',
  firstCpu: 'Computer (Black)',
  difficultyLabel: 'Difficulty',
  startGame: 'Start Game',
  resumeTitle: 'Continue playing?',
  resumeGame: 'Resume Game',
  newGame: 'New Game',
  howToPlay: 'How to Play',
  more: 'More',
  undo: 'Undo',
  hint: 'Hint',
  hideHint: 'Hide Hint',
  findingMove: 'Finding a move...',
  zoomIn: 'Zoom in',
  showFullBoard: 'Show full board',
  playBlack: 'Play Black',
  playWhite: 'Play White',
  addTwo: 'Add Two Stones',
  chooseColour: 'Choose your colour',
  whitePlaysNext: 'White plays next.',
  whyBothColours: 'Why am I placing both colours?',
  whyBothAnswer:
    'Swap2 makes the opening fair. After you place black, white, and black, your opponent chooses which colour to play or adds two more stones.',
  offerDraw: 'Offer Draw',
  acceptDraw: 'Accept Draw',
  decline: 'Decline',
  resign: 'Resign',
  playAgain: 'Play Again',
  gameSetup: 'Game Setup',
  keepPlaying: 'Keep Playing',
  leaveGame: 'Leave Game',
  keepMove: 'Keep Move',
  allowUndo: 'Allow Undo',
  cancel: 'Cancel',
  close: 'Close',
  clearLocalData: 'Clear Local Data',
  reloadGame: 'Reload Game',
  retry: 'Retry',
  soundOff: 'Sound off',
  soundOn: 'Sound on',
  lightMode: 'Light mode',
  darkMode: 'Dark mode',
  switchLight: 'Switch to light mode',
  switchDark: 'Switch to dark mode',
  storageWarn: 'Saving is unavailable. You can still play.',
  protectedWarn: "Can't restore this game. Start a new game.",
  degradedWarn: 'Computer strength reduced.',
  conflictTitle: 'Game updated elsewhere',
  conflictBody: 'Your game changed in another tab. Reload to see the latest moves.',
  keyboardTip: 'Use arrow keys and press Enter to place a stone.',
} as const;

export function levelLabel(level: Level): string {
  if (level === 'easy') return 'Easy';
  if (level === 'medium') return 'Medium';
  return 'Hard';
}

export function seatName(mode: RecordV1['mode'], seat: Seat): string {
  if (mode === 'cpu') return seat === 'P1' ? 'You' : 'Computer';
  return seat === 'P1' ? 'Player 1' : 'Player 2';
}

export function stoneLabel(stone: Stone): string {
  return stone === 1 ? 'Black' : 'White';
}

export function openingStepPrompt(phase: 'S1' | 'S3', step: number): string {
  if (phase === 'S1') {
    if (step === 1) return 'Place a black stone.';
    if (step === 2) return 'Now place a white stone.';
    return 'Place one more black stone.';
  }
  return step === 1 ? 'Place a white stone.' : 'Now place a black stone.';
}

export function hintReasonText(reason: HintReason, at: number, playerStone: Stone): string {
  const coord = indexToCoord(at);
  if (reason === 'WIN') return `Win at ${coord}.`;
  if (reason === 'BLOCK') {
    const opp = playerStone === 1 ? 'White' : 'Black';
    return `Block ${opp} at ${coord}.`;
  }
  return `Build a line at ${coord}.`;
}

export function cellAriaLabel(at: number, value: number, isLast: boolean): string {
  const coord = indexToCoord(at);
  const state = value === 1 ? 'black' : value === 2 ? 'white' : 'empty';
  return isLast ? `${coord}, ${state}, last move` : `${coord}, ${state}`;
}

export function outcomeHeadline(mode: RecordV1['mode'], outcome: Outcome): string {
  if (!('winner' in outcome)) return "It's a draw.";
  if (mode === 'cpu') return outcome.winner === 'P1' ? 'You win!' : 'Computer wins';
  return `${seatName(mode, outcome.winner)} wins!`;
}

export function outcomeDetail(mode: RecordV1['mode'], outcome: Outcome): string {
  if (outcome.kind === 'full') return 'The board is full.';
  if (outcome.kind === 'agreement') return 'Both players agreed.';
  if (outcome.kind === 'resign') {
    const loser: Seat = outcome.winner === 'P1' ? 'P2' : 'P1';
    return `${seatName(mode, loser)} resigned.`;
  }
  if (outcome.kind !== 'five') return '';
  const firstLine = outcome.lines[0];
  if (firstLine === undefined || firstLine.length < 5) return 'Five in a row.';
  const start = indexToCoord(firstLine[0] ?? 0);
  const end = indexToCoord(firstLine[firstLine.length - 1] ?? 0);
  return `Connected ${start} to ${end}.`;
}
