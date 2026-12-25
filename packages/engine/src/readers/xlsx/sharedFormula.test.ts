// The scanner of the shared formulas of an XLSX (the owner's answer of 2026-12-24, 14.62): it never
// throws, it keeps what it does not know, its count of the characters is exact, and its time grows
// with the length of the text only. What the reader makes of it, case by case against LibreOffice,
// is in read.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAST_COLUMN, LAST_ROW, movedLength, moveShared, parseShared, rangeHolds, sharedIndexOf } from './sharedFormula.ts';

const move = (text: string, rows: number, columns: number): string => moveShared(parseShared(text), rows, columns);

test('the last column is XFD and the last row is 1,048,576', () => {
  assert.equal(LAST_COLUMN, 16384);
  assert.equal(LAST_ROW, 1048576);
  assert.equal(move('XFC1048575', 1, 1), 'XFD1048576');
  assert.equal(move('XFD1048576', 0, 0), 'XFD1048576');
});

test('a text the scanner does not know is kept as it is, and it never throws', () => {
  const odd = ['', '"abc', "'Sheet1", "'Sheet1'", '[1', 'Table1[[Val]', '#', '$', '$$$', '::', '!A1', "''!A1", 'A1:', ':A1', 'SUM(', '1E', '1E+', '.5', '{1,2;3,4}', '=A1', 'A', 'A0', 'A01', ' A1', 'R1C1', 'A1!B2'];
  const moved = odd.map((text) => move(text, 1, 1));
  assert.deepEqual(moved, ['', '"abc', "'Sheet1", "'Sheet1'", '[1', 'Table1[[Val]', '#', '$', '$$$', '::', '!B2', "''!B2", 'B2:', ':B2', 'SUM(', '1E', '1E+', '.5', '{1,2;3,4}', '=B2', 'A', 'A0', 'B2', ' A1', 'R1C1', 'A1!C3']);
});

test('a text with no relative part is the same text, the same string, at every cell', () => {
  const shared = parseShared('$A$1+SUM($B:$B)+"x"');
  assert.equal(shared.moves, false);
  assert.equal(moveShared(shared, 5, 7), shared.text);
  assert.equal(movedLength(shared, 5, 7), shared.text.length);
});

test('the count of the characters is exactly the length of the text written out, on the sheet and off it', () => {
  const texts = [
    'A5*2+$A5+A$5+$A$5', 'SUM(5:5)', 'SUM(A:A)', 'SUM($5:6)', 'SUM(A5:B$7)', 'Sheet2!A5+Sheet2!$A$5', "'A1 B2'!A5",
    '[1]Sheet1!A1+A1', 'SUM(A1:XFD1)', 'SUM(XFD:XFD)', 'SUM(1048576:1048576)', 'Z9+ZZ99+XFD9', 'a5*2+$a$5', 'SUM(Sheet1:Sheet2!A1)',
    '"A1"&A1', 'LOG10(A1)', 'SUM(Table1[Val])+A1', 'A9+A99+A999+A9999+A99999+A999999',
  ];
  const shifts = [[0, 0], [1, 0], [0, 1], [-1, -1], [9, 9], [1000, 0], [0, 700], [0, 16383], [-5, 0], [1048575, 0], [-1048576, -16384]];
  let checked = 0;
  for (const text of texts) {
    const shared = parseShared(text);
    for (const [rows, columns] of shifts) {
      assert.equal(movedLength(shared, rows!, columns!), moveShared(shared, rows!, columns!).length, `${text} moved ${rows}, ${columns}`);
      checked++;
    }
  }
  assert.equal(checked, texts.length * shifts.length);
});

test('the time grows with the length of the text only: hostile texts of 200,000 characters are read once', () => {
  const size = 200_000;
  const hostile = ['['.repeat(size), "'".repeat(size), '"'.repeat(size), '#'.repeat(size), '$'.repeat(size), 'A:'.repeat(size / 2),
    '1:'.repeat(size / 2), 'S:'.repeat(size / 2) + '!', 'x'.repeat(size) + '(', '('.repeat(size) + 'A1'];
  for (const text of hostile) {
    const shared = parseShared(text);
    assert.equal(shared.text.length, text.length);
    assert.equal(movedLength(shared, 1, 1), moveShared(shared, 1, 1).length);
  }
  assert.equal(move('('.repeat(size) + 'A1', 1, 1), '('.repeat(size) + 'B2');
  assert.equal(move('A1+'.repeat(50_000) + 'A1', 1, 0), 'A2+'.repeat(50_000) + 'A2');
});

test('the index a shared formula names: a whole number; anything else names none', () => {
  assert.deepEqual(['0', '00', '+0', '7', '123456789', '-1', '-0', 'x', '', '1.5', '+', ' 1', undefined].map(sharedIndexOf),
    [0, 0, 0, 7, 123456789, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
});

test('the range of a shared formula holds a cell: one cell or two ends, either way round, any letter case, with dollars', () => {
  assert.equal(rangeHolds('B1:B4', 3, 2), true);
  assert.equal(rangeHolds('B4:B1', 3, 2), true);
  assert.equal(rangeHolds('b1:b4', 3, 2), true);
  assert.equal(rangeHolds('$B$1:$B$4', 3, 2), true);
  assert.equal(rangeHolds('B6', 6, 2), true);
  assert.equal(rangeHolds('C1:C2', 5, 2), false);
  for (const ref of ['nonsense', '', 'B1:', ':B1', 'B1:B2:B3', 'XFE1', 'A0', undefined]) assert.equal(rangeHolds(ref, 1, 2), false, String(ref));
});
