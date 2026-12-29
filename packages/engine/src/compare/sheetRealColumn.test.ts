// A real column (14.85, the owner's answer of 2026-12-29, and section 4 of the review of that day):
// a value typed in a column that was empty is a Cell added, and Column added is for a real new
// column: one put between others, or one that holds two values or more and has a heading or a value
// in at least half of the rows that hold one. The same for removed. The rows do not change: a value
// typed under the list is a Row added. Each test writes by hand the cards it expects, both ways.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';

function line(card: ChangeCard): string {
  const values = [card.oldValue !== undefined ? `old "${card.oldValue}"` : '', card.newValue !== undefined ? `new "${card.newValue}"` : ''].filter(Boolean).join(' ');
  return `${card.label} · ${formatLocation(card.location)}${values ? ` · ${values}` : ''}`;
}

const cards = (a: CellSpec[][], b: CellSpec[][]): string[] => compareSheets(oneSheet(a), oneSheet(b)).cards.map(line);

/** A list of 20 items under a heading row: Name and Qty. */
const list = (): CellSpec[][] => [['Name', 'Qty'], ...Array.from({ length: 20 }, (_, k): CellSpec[] => [`Item ${k + 1}`, k + 1])];

/** The list with values in column C, by their row. */
const withC = (values: Record<number, string>): CellSpec[][] => list().map((row, k) => (values[k + 1] !== undefined ? [...row, values[k + 1]!] : row));

/** The cards one way, and the cards the other way with added read as removed. */
function both(neu: CellSpec[][], added: readonly string[], removed: readonly string[]): void {
  assert.deepEqual(cards(list(), neu), added);
  assert.deepEqual(cards(neu, list()), removed);
}

test('one note typed in an empty column: one Cell added, and the other way one Cell removed', () => {
  both(withC({ 8: 'call back' }),
    ['Cell added · Sheet "Sheet1", cell C8 · new "call back"'],
    ['Cell removed · Sheet "Sheet1", cell C8 · old "call back"']);
});

test('two notes in an empty column, in two of 21 rows and no heading: two Cell added, and two Cell removed', () => {
  both(withC({ 5: 'late', 14: 'paid twice' }),
    ['Cell added · Sheet "Sheet1", cell C5 · new "late"', 'Cell added · Sheet "Sheet1", cell C14 · new "paid twice"'],
    ['Cell removed · Sheet "Sheet1", cell C5 · old "late"', 'Cell removed · Sheet "Sheet1", cell C14 · old "paid twice"']);
});

test('a heading alone: one value, so a Cell added, and a Cell removed', () => {
  both(withC({ 1: 'Notes' }),
    ['Cell added · Sheet "Sheet1", cell C1 · new "Notes"'],
    ['Cell removed · Sheet "Sheet1", cell C1 · old "Notes"']);
});

test('a heading with two values out of 20 rows: a Column added, and a Column removed', () => {
  both(withC({ 1: 'Notes', 5: 'late', 14: 'paid twice' }),
    ['Column added · Sheet "Sheet1", column C · new "Notes | late | paid twice"'],
    ['Column removed · Sheet "Sheet1", column C · old "Notes | late | paid twice"']);
});

test('a full column with no heading: a Column added, and a Column removed', () => {
  const values = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [k + 2, `n${k + 1}`]));
  const all = Array.from({ length: 20 }, (_, k) => `n${k + 1}`).join(' | ');
  both(withC(values), [`Column added · Sheet "Sheet1", column C · new "${all}"`], [`Column removed · Sheet "Sheet1", column C · old "${all}"`]);
});

test('a column put in the middle with one value: the column after it moved, so a Column added, and a Column removed', () => {
  const middle = list().map((row, k): CellSpec[] => [row[0]!, k === 7 ? 'x' : null, row[1]!]);
  both(middle, ['Column added · Sheet "Sheet1", column B · new "x"'], ['Column removed · Sheet "Sheet1", column B · old "x"']);
});

test('a note typed under the list in an empty column is a Row added, and the other way a Row removed', () => {
  both([...list(), [], [], [null, null, 'checked by Ann']],
    ['Row added · Sheet "Sheet1", row 24 · new "checked by Ann"'],
    ['Row removed · Sheet "Sheet1", row 24 · old "checked by Ann"']);
});

test('the first value of an empty sheet: a value in a new row and a new column is a Row added (the rows do not change), and the other way a Row removed', () => {
  const empty = book({ sheets: [{ name: 'Sheet1', rows: [] }] });
  const one = oneSheet([['Hello']]);
  assert.deepEqual(compareSheets(empty, one).cards.map(line), ['Row added · Sheet "Sheet1", row 1 · new "Hello"']);
  assert.deepEqual(compareSheets(one, empty).cards.map(line), ['Row removed · Sheet "Sheet1", row 1 · old "Hello"']);
});
