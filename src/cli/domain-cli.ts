import { coordToIndex, indexToCoord } from '../domain/board';
import { applyEvent, createInitialRecord, replayRecord } from '../domain/replay';
import type { Position, RecordV1, Stone } from '../domain/types';

function printHelp(): void {
  console.log([
    'Gomoku Arena Domain CLI',
    'Usage: npm run cli:domain -- [options]',
    'Options:',
    '  --moves "H8,I8,H9"      Comma-separated coordinates for S1 (and S5 after choose)',
    '  --add-two "G7,J9"       Optional Swap2 Add Two Stones (white, black)',
    '  --choose black|white    Colour choice in S2 or S4',
    '  --opening basic|swap2   Opening rule (default: swap2)',
    '  --opener P1|P2          Initial opener (default: P1)',
    '  --help                  Show this help message',
  ].join('\n'));
}

function parseArg(args: readonly string[], flag: string): string | null {
  const idx = args.indexOf(flag);
  if (idx < 0) return null;
  return args[idx + 1] ?? null;
}

function formatPosition(record: RecordV1, position: Position): string {
  return JSON.stringify({
    gameId: record.gameId,
    revision: record.revision,
    count: position.count,
    last: position.last !== null ? indexToCoord(position.last) : null,
    black: position.black,
    white: position.white,
    turn: position.turn,
  }, null, 2);
}

function applyCoords(record: RecordV1, position: Position, coords: readonly string[]): { record: RecordV1; position: Position } {
  let curRec = record;
  let curPos = position;
  for (const raw of coords) {
    const at = coordToIndex(raw);
    if (at === null) throw new Error(`Invalid coordinate: ${raw}`);
    const turn = curPos.turn;
    if (turn.phase !== 'S1' && turn.phase !== 'S3' && turn.phase !== 'S5') {
      throw new Error(`Cannot place at ${raw} during phase ${turn.phase}`);
    }
    const res = applyEvent(curRec, curPos, { type: 'PLACE', phase: turn.phase, actor: turn.actor, at, stone: turn.stone });
    if (!res.ok) throw new Error(`${res.code}: ${res.message}`);
    curRec = res.record;
    curPos = res.position;
  }
  return { record: curRec, position: curPos };
}

function applyOptionalOpening(
  args: readonly string[],
  state: { record: RecordV1; position: Position },
): { record: RecordV1; position: Position } {
  let { record, position } = state;
  const addTwoArg = parseArg(args, '--add-two');
  if (addTwoArg && position.turn.phase === 'S2') {
    const addRes = applyEvent(record, position, { type: 'ADD_TWO', phase: 'S2', actor: position.turn.actor });
    if (!addRes.ok) throw new Error(addRes.message);
    ({ record, position } = applyCoords(addRes.record, addRes.position, addTwoArg.split(',').map((s) => s.trim())));
  }
  const chooseArg = parseArg(args, '--choose');
  if (chooseArg && (position.turn.phase === 'S2' || position.turn.phase === 'S4')) {
    const stone: Stone = chooseArg.toLowerCase() === 'white' ? 2 : 1;
    const chRes = applyEvent(record, position, { type: 'CHOOSE_COLOUR', phase: position.turn.phase, actor: position.turn.actor, stone });
    if (!chRes.ok) throw new Error(chRes.message);
    record = chRes.record;
    position = chRes.position;
  }
  return { record, position };
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    printHelp();
    return;
  }
  const opener = parseArg(args, '--opener') === 'P2' ? 'P2' : 'P1';
  const openingRule = parseArg(args, '--opening') === 'basic' ? 'basic' : 'swap2';
  const initRec = createInitialRecord({ gameId: 'cli', mode: 'local', difficulty: null, openingRule, opener, seed: 1 });
  const init = replayRecord(initRec);
  if (!init.ok) throw new Error(init.message);

  const movesArg = parseArg(args, '--moves');
  const allMoves = movesArg ? movesArg.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (openingRule === 'basic') {
    const state = applyCoords(initRec, init.position, allMoves);
    console.log(formatPosition(state.record, state.position));
    return;
  }
  let state = applyCoords(initRec, init.position, allMoves.slice(0, 3));
  state = applyOptionalOpening(args, state);
  state = applyCoords(state.record, state.position, allMoves.slice(3));
  console.log(formatPosition(state.record, state.position));
}

main();
