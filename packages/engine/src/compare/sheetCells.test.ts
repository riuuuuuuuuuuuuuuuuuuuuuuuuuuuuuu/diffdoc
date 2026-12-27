// The cards of the cells (Stage 14 Part G1, commit 3 of the brief): Cell added, removed and
// changed for each paired row and column, the Minor rule, the switches (14.27) and the file's
// properties.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';

function line(card: ChangeCard): string {
  const values = [card.oldValue !== undefined ? `old "${card.oldValue}"` : '', card.newValue !== undefined ? `new "${card.newValue}"` : ''].filter(Boolean).join(' ');
  return `${card.label} · ${formatLocation(card.location)}${values ? ` · ${values}` : ''}${card.significance === 'Minor' ? ' · Minor' : ''}`;
}

const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);

/** A header and three rows; `edit` changes row 3's second cell. */
const rows = (edit: CellSpec): CellSpec[][] => [['Name', 'Note'], ['Ann', 'first'], ['Bob', edit], ['Cy', 'third']];

test('a text cell changed in spacing, capitals or punctuation alone is Minor; any other change is Major', () => {
  const cases: [CellSpec, string][] = [
    ['second ', 'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "second " · Minor'],
    ['Second', 'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "Second" · Minor'],
    ['second.', 'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "second." · Minor'],
    ['secant', 'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "secant"'],
    [2, 'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "2"'],
  ];
  for (const [edit, expected] of cases) {
    assert.deepEqual(lines(compareSheets(oneSheet(rows('second')), oneSheet(rows(edit))).cards), [expected]);
  }
  // A text a formula gave is never Minor.
  const old = oneSheet(rows({ v: 'second', f: 'LOWER(A9)' }));
  const now = oneSheet(rows({ v: 'Second', f: 'LOWER(A9)' }));
  assert.deepEqual(lines(compareSheets(old, now).cards), ['Cell changed · Sheet "Sheet1", cell B3 · old "second" new "Second"']);
});

test('the Cell changed detail: the kinds always, the words of a text that became a text', () => {
  const [card] = compareSheets(oneSheet(rows('the red fox')), oneSheet(rows('the blue fox'))).cards;
  assert.equal(card?.label, 'Cell changed');
  if (card?.label !== 'Cell changed') return;
  assert.deepEqual(card.detail.kinds, { old: 'text', new: 'text' });
  assert.ok(card.detail.words && card.detail.words.length > 0);
  assert.equal(card.detail.formula, undefined);
  const [number] = compareSheets(oneSheet(rows('12')), oneSheet(rows(12))).cards;
  if (number?.label !== 'Cell changed') return assert.fail('a text 12 and a number 12 differ');
  assert.deepEqual(number.detail.kinds, { old: 'text', new: 'number' });
  assert.equal(number.detail.words, undefined);
});

test('14.27: the switches hide a text cell\'s change only when neither side has a formula', () => {
  const spaced = (v: string, f?: string): CellSpec[][] => rows(f ? { v, f } : v);
  assert.equal(compareSheets(oneSheet(spaced('a  b')), oneSheet(spaced('a b')), { ignoreSpacing: true }).cards.length, 0);
  assert.equal(compareSheets(oneSheet(spaced('Apple')), oneSheet(spaced('apple')), { ignoreCapitals: true }).cards.length, 0);
  assert.equal(compareSheets(oneSheet(spaced('a, b')), oneSheet(spaced('a b')), { ignorePunctuation: true }).cards.length, 0);
  assert.equal(compareSheets(oneSheet(spaced('Apple', 'A1')), oneSheet(spaced('apple', 'A1')), { ignoreCapitals: true }).cards.length, 1);
  // A number is never touched: 1.5 against 15 is a change with Ignore punctuation on.
  assert.equal(compareSheets(oneSheet(rows(1.5)), oneSheet(rows(15)), { ignorePunctuation: true }).cards.length, 1);
});

test('a value against a cell with only a format is Cell added or Cell removed; an empty text against no cell is nothing', () => {
  // The cell with a value has the same look, so only its value is compared (commit 4 adds the look's own cards).
  const formatted: CellSpec = { format: { bold: true } };
  const valued: CellSpec = { v: 'second', format: { bold: true } };
  assert.deepEqual(lines(compareSheets(oneSheet(rows(formatted)), oneSheet(rows(valued))).cards), ['Cell added · Sheet "Sheet1", cell B3 · new "second"']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows(valued)), oneSheet(rows(formatted))).cards), ['Cell removed · Sheet "Sheet1", cell B3 · old "second"']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows('second')), oneSheet(rows(null))).cards), ['Cell removed · Sheet "Sheet1", cell B3 · old "second"']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows('')), oneSheet(rows(null))).cards), []);
  assert.deepEqual(lines(compareSheets(oneSheet(rows(null)), oneSheet(rows(''))).cards), []);
});

test('a number and a date that stores it hold the same value; dates are compared in their own date systems', () => {
  const asDate = (stored: string): CellSpec => ({ v: { kind: 'date', stored } });
  assert.deepEqual(lines(compareSheets(oneSheet(rows(46015)), oneSheet(rows(asDate('46015')))).cards), []);
  const old = book({ sheets: [{ name: 'Sheet1', rows: rows(asDate('46015')) }] });
  const same = book({ sheets: [{ name: 'Sheet1', rows: rows(asDate('44553')) }], dateSystem: '1904' });
  assert.deepEqual(lines(compareSheets(old, same).cards), []);
  const later = book({ sheets: [{ name: 'Sheet1', rows: rows(asDate('44554.375')) }], dateSystem: '1904' });
  assert.deepEqual(lines(compareSheets(old, later).cards), ['Cell changed · Sheet "Sheet1", cell B3 · old "2025-12-24" new "2025-12-25 09:00"']);
});

test('a number the same at 15 digits is no change; a CSV\'s cells are written with no sheet', () => {
  assert.deepEqual(lines(compareSheets(oneSheet(rows(0.1 + 0.2)), oneSheet(rows(0.3))).cards), []);
  assert.deepEqual(lines(compareSheets(oneSheet(rows(0.3), 'csv'), oneSheet(rows(0.31), 'csv')).cards), ['Cell changed · Cell B3 · old "0.3" new "0.31"']);
});

test('the file\'s properties come first, through the one function every format uses', () => {
  const old = book({ sheets: [{ name: 'Sheet1', rows: rows('second') }], properties: { title: 'Budget', author: 'Ann' } });
  const now = book({ sheets: [{ name: 'Sheet1', rows: rows('Second') }], properties: { title: 'Budget 2026', author: 'Ann' } });
  assert.deepEqual(lines(compareSheets(old, now).cards), [
    'Document property changed · Whole file · old "Budget" new "Budget 2026"',
    'Cell changed · Sheet "Sheet1", cell B3 · old "second" new "Second" · Minor',
  ]);
});
