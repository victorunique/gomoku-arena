import { coordToIndex, createEmptyBoard } from '../../src/domain/board';
import { chooseMove } from '../../src/engine/search';

function idx(c: string): number {
  const v = coordToIndex(c);
  if (v === null) throw new Error(`Bad coord ${c}`);
  return v;
}

function makeBoard(blacks: string[], whites: string[]): Uint8Array {
  const b = createEmptyBoard();
  for (const c of blacks) b[idx(c)] = 1;
  for (const c of whites) b[idx(c)] = 2;
  return b;
}

const immediateWinPass = (() => {
  let pass = 0;
  for (let row = 1; row <= 10; row += 1) {
    const b = makeBoard(
      [`B${row}`, `C${row}`, `D${row}`, `E${row}`],
      [`A${row}`, 'O1', 'O2', 'O3'],
    );
    if (chooseMove(b, 1, 'hard', 200, row).at === idx(`F${row}`)) pass += 1;
  }
  return pass;
})();

const blockPass = (() => {
  let pass = 0;
  for (let col = 0; col < 10; col += 1) {
    const c = 'ABCDEFGHIJKLMNO'[col + 1] ?? 'B';
    const b = makeBoard(
      [`${c}1`, 'O15', 'O14'],
      [`${c}2`, `${c}3`, `${c}4`, `${c}5`],
    );
    if (chooseMove(b, 1, 'hard', 200, col + 1).at === idx(`${c}6`)) pass += 1;
  }
  return pass;
})();

const overlinePass = (() => {
  let pass = 0;
  for (let row = 2; row <= 11; row += 1) {
    const b = makeBoard(
      [`C${row}`, `D${row}`, `E${row}`, `G${row}`, `H${row}`, 'A1', 'B1', 'C1', 'D1'],
      ['A15', 'B15', 'C15', 'D15', 'E15'],
    );
    b[idx('E15')] = 0;
    if (chooseMove(b, 1, 'hard', 200, row).at === idx('E1')) pass += 1;
  }
  return pass;
})();

const forced3PlyPass = (() => {
  let pass = 0;
  for (let row = 3; row <= 12; row += 1) {
    const b = makeBoard(
      [`G${row}`, `H${row}`, `I${row}`],
      ['A1', 'B1', 'C1'],
    );
    const mv = chooseMove(b, 1, 'hard', 400, row).at;
    if (mv === idx(`F${row}`) || mv === idx(`J${row}`)) pass += 1;
  }
  return pass;
})();

console.log(
  JSON.stringify(
    {
      immediateWin: `${immediateWinPass}/10`,
      mandatoryBlock: `${blockPass}/10`,
      overlineTrap: `${overlinePass}/10`,
      forced3Ply: `${forced3PlyPass}/10`,
    },
    null,
    2,
  ),
);

if (immediateWinPass < 10 || blockPass < 10 || overlinePass < 10 || forced3PlyPass < 9) {
  process.exit(1);
}
