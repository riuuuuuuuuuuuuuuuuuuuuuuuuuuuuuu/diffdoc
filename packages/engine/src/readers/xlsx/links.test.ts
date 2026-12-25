// The workbooks the formulas of an XLSX link to (the owner's answer of 2026-12-25, 14.69): the file
// name read from a link's relationship, and the formulas written with it. The whole files are
// tested in read.test.ts; these are the two functions on their own, and the bound counted exactly.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileName, linkFormulas } from './links.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import type { SheetCell } from '../../model/sheet.ts';

/** Cells that hold these formulas, as a sheet's walk gives them. */
const cellsOf = (formulas: readonly (string | undefined)[]): SheetCell[] =>
  formulas.map((formula, k) => (formula === undefined
    ? { row: k + 1, column: 1, value: { kind: 'number', number: 1 } }
    : { row: k + 1, column: 1, value: { kind: 'empty' }, formula }));

/** The formulas of `formulas` once the links of `names` are written, with a budget of their own. */
function linked(formulas: readonly string[], names: readonly (string | undefined)[]): (string | undefined)[] {
  const cells = cellsOf(formulas);
  linkFormulas(cells, names, { characters: 0 });
  return cells.map((cell) => cell.formula);
}

test('14.69: the file name is the Target after its last "/" or "\\", whatever the folder', () => {
  for (const target of ['Budget2026.xlsx', '../Budget2026.xlsx', '../../Shared/Budget2026.xlsx', 'file:///C:/Users/a/Documents/Budget2026.xlsx',
    '/home/b/reports/Budget2026.xlsx', 'Reports\\2026\\Budget2026.xlsx', 'file:///\\\\server\\share\\Budget2026.xlsx', 'https://example.com/sites/team/Budget2026.xlsx']) {
    assert.equal(fileName(target), 'Budget2026.xlsx', target);
  }
  // A Target with no folder at all is the name, as the real file MissingPathExternal.xlsx writes it.
  assert.equal(fileName('Tabelle1'), 'Tabelle1');
});

test('14.69: the file name is decoded, and kept as written when it cannot be decoded or decodes to a control character', () => {
  assert.equal(fileName('../My%20Budget.xlsx'), 'My Budget.xlsx');
  assert.equal(fileName('Shared%20Documents/My%20Budget.xlsx'), 'My Budget.xlsx');
  assert.equal(fileName('Caf%C3%A9.xlsx'), 'Café.xlsx');
  assert.equal(fileName("Bob's%20Budget.xlsx"), "Bob's Budget.xlsx");
  // "%ZZ" is no escape, and "%E0%A4" is half of a character: neither can be decoded.
  assert.equal(fileName('Budget%ZZ.xlsx'), 'Budget%ZZ.xlsx');
  assert.equal(fileName('Bad%E0%A4.xlsx'), 'Bad%E0%A4.xlsx');
  // A line break or a NUL in the name is kept as the file writes it.
  assert.equal(fileName('Line%0ABreak.xlsx'), 'Line%0ABreak.xlsx');
  assert.equal(fileName('Nul%00.xlsx'), 'Nul%00.xlsx');
  assert.equal(fileName('Del%7F.xlsx'), 'Del%7F.xlsx');
  // The cut is made before the name is decoded: an escaped slash is part of the name.
  assert.equal(fileName('a%2Fb.xlsx'), 'a/b.xlsx');
  // A Target that ends with a folder names no file.
  assert.equal(fileName('../folder/'), undefined);
  assert.equal(fileName('C:\\folder\\'), undefined);
  assert.equal(fileName(''), undefined);
});

test('14.69: "[N]" before a sheet\'s name or before "!" is the Nth link, written as its file name', () => {
  const names = ['Budget2026.xlsx'];
  assert.deepEqual(linked([
    '[1]Sheet1!A1*2',
    'SUM([1]Sheet1!A1:B3)+[1]Sheet2!C4',
    '[1]!Total',
    '[1]Jan:Mar!A1',
    "'[1]Sheet 1'!A1",
    '[1]Sheet1!$A$1+Sheet1!A1',
    'TRIM([1]!SplitsItems($A1,",",COLUMN()-1))',
  ], names), [
    '[Budget2026.xlsx]Sheet1!A1*2',
    'SUM([Budget2026.xlsx]Sheet1!A1:B3)+[Budget2026.xlsx]Sheet2!C4',
    '[Budget2026.xlsx]!Total',
    '[Budget2026.xlsx]Jan:Mar!A1',
    "'[Budget2026.xlsx]Sheet 1'!A1",
    '[Budget2026.xlsx]Sheet1!$A$1+Sheet1!A1',
    'TRIM([Budget2026.xlsx]!SplitsItems($A1,",",COLUMN()-1))',
  ]);
  // The second and the third link, each by its own number.
  assert.deepEqual(linked(['[2]Sheet1!A1-[3]Sheet1!A1'], ['One.xlsx', 'Two.xlsx', 'Three.xlsx']), ['[Two.xlsx]Sheet1!A1-[Three.xlsx]Sheet1!A1']);
});

test('14.69: when the file name needs quotes the whole name takes them, with an apostrophe doubled', () => {
  assert.deepEqual(linked([
    '[1]Sheet1!A1',
    "'[1]Sheet 1'!A1",
    '[1]!Total',
    '[1]Jan:Mar!A1',
    'SUM([1]Sheet1!A1:B2)',
  ], ['My Budget.xlsx']), [
    "'[My Budget.xlsx]Sheet1'!A1",
    "'[My Budget.xlsx]Sheet 1'!A1",
    "'[My Budget.xlsx]'!Total",
    "'[My Budget.xlsx]Jan:Mar'!A1",
    "SUM('[My Budget.xlsx]Sheet1'!A1:B2)",
  ]);
  assert.deepEqual(linked(['[1]Sheet1!A1', "'[1]Sheet 1'!A1"], ["Bob's.xlsx"]), ["'[Bob''s.xlsx]Sheet1'!A1", "'[Bob''s.xlsx]Sheet 1'!A1"]);
  // Any character but a letter, a digit, "_" and "." needs quotes; a letter outside ASCII does not.
  assert.deepEqual(linked(['[1]Sheet1!A1'], ['Budget-2026.xlsx']), ["'[Budget-2026.xlsx]Sheet1'!A1"]);
  assert.deepEqual(linked(['[1]Sheet1!A1'], ['a]b.xlsx']), ["'[a]b.xlsx]Sheet1'!A1"]);
  assert.deepEqual(linked(['[1]Sheet1!A1'], ['Café_2026.xlsx']), ['[Café_2026.xlsx]Sheet1!A1']);
});

test('14.69: kept as the formula writes it: [0], a number with no entry, an entry kept as written, a table\'s column, a string and a quoted sheet\'s name', () => {
  const names = ['Good.xlsx', undefined];
  const kept = [
    '[0]!Name',
    '[0]Sheet1!A1',
    '[2]Sheet1!A1',
    '[3]Sheet1!A1',
    '[01]Sheet1!A1',
    '[1234567890]Sheet1!A1',
    'SUM(Table1[1])',
    'Table1[[#This Row],[1]]',
    'Table1[[#Headers],[1]:[2]]',
    '"[1]Sheet1!A1"',
    "'Sheet [1]'!A1",
    '[1]+2',
    '[1]',
    '[1',
    '[]Sheet1!A1',
  ];
  assert.deepEqual(linked(kept, names), kept);
  // A formula with a string and a link: only the link is written.
  assert.deepEqual(linked(['"[1]Sheet1!A1"&[1]Sheet1!A1'], names), ['"[1]Sheet1!A1"&[Good.xlsx]Sheet1!A1']);
});

test('14.69: every formula with a link is counted before any is built, and a file over LIMITS.zipUnpackedBytes is unsafe with nothing built', () => {
  const names = ['Budget2026.xlsx'];
  // "[Budget2026.xlsx]Sheet1!A1" is 26 characters.
  const exact = { characters: LIMITS.zipUnpackedBytes - 26 };
  const fits = cellsOf(['[1]Sheet1!A1']);
  linkFormulas(fits, names, exact);
  assert.equal(exact.characters, LIMITS.zipUnpackedBytes);
  assert.equal(fits[0]!.formula, '[Budget2026.xlsx]Sheet1!A1');

  const over = cellsOf(['[1]Sheet1!A1', '[1]Sheet1!A2']);
  const budget = { characters: LIMITS.zipUnpackedBytes - 51 };
  assert.throws(() => linkFormulas(over, names, budget), (error: unknown) => error instanceof ReadRefusal && error.refusal === MESSAGES.unsafe);
  // The first formula fitted, and still nothing was built.
  assert.deepEqual(over.map((cell) => cell.formula), ['[1]Sheet1!A1', '[1]Sheet1!A2']);

  // The budget is the file's: two sheets that each fit, but not together, are over it.
  const file = { characters: LIMITS.zipUnpackedBytes - 40 };
  linkFormulas(cellsOf(['[1]Sheet1!A1']), names, file);
  assert.throws(() => linkFormulas(cellsOf(['[1]Sheet1!A1']), names, file), (error: unknown) => error instanceof ReadRefusal && error.refusal === MESSAGES.unsafe);
});

test('14.69: a formula with no link, and a cell with no formula, count nothing and are left as they are', () => {
  const budget = { characters: LIMITS.zipUnpackedBytes };
  const cells = cellsOf(['SUM(A1:A3)', 'Table1[1]', undefined, '[2]Sheet1!A1', '"[1]x"']);
  linkFormulas(cells, ['Budget2026.xlsx'], budget);
  assert.equal(budget.characters, LIMITS.zipUnpackedBytes);
  assert.deepEqual(cells.map((cell) => cell.formula), ['SUM(A1:A3)', 'Table1[1]', undefined, '[2]Sheet1!A1', '"[1]x"']);
});
