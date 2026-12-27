// The spreadsheet comparer: which sheet, row and column is which (Stage 14 Part G1, the table of
// the brief, a to o). Each test writes by hand the cards it expects, and nothing else is reported.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';

/** A card as one line: its label, its place, its old place for a move, and its values. */
function line(card: ChangeCard): string {
  const old = 'oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '';
  const values = [card.oldValue !== undefined ? `old "${card.oldValue}"` : '', card.newValue !== undefined ? `new "${card.newValue}"` : ''].filter(Boolean).join(' ');
  return `${card.label} · ${formatLocation(card.location)}${old}${values ? ` · ${values}` : ''}${card.significance === 'Minor' ? ' · Minor' : ''}`;
}

const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);

/** Rows of a list: a name and a number, from 1. */
const list = (n: number, name = (i: number) => `Item ${i}`, value = (i: number) => i * 10): CellSpec[][] =>
  Array.from({ length: n }, (_, k) => [name(k + 1), value(k + 1)]);

test('a. the same cells in another order in the model: nothing', () => {
  const rows = list(20);
  const old = oneSheet(rows);
  const reversed = book({ sheets: [{ name: 'Sheet1', cells: rows.flatMap((r, k) => r.map((c, j) => [k + 1, j + 1, c] as const)).reverse() }] });
  assert.deepEqual(lines(compareSheets(old, reversed).cards), []);
});

test('b. one row inserted at the top, in the middle, at the end, and one removed: one card each', () => {
  const rows = list(10);
  const insert = (at: number): CellSpec[][] => [...rows.slice(0, at), ['New', 999], ...rows.slice(at)];
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(insert(0))).cards), ['Row added · Sheet "Sheet1", row 1 · new "New | 999"']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(insert(5))).cards), ['Row added · Sheet "Sheet1", row 6 · new "New | 999"']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(insert(10))).cards), ['Row added · Sheet "Sheet1", row 11 · new "New | 999"']);
  const removed = [...rows.slice(0, 4), ...rows.slice(5)];
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(removed)).cards), ['Row removed · Sheet "Sheet1", row 5 · old "Item 5 | 50"']);
});

test('c. 50,000 rows of 97 different rows, one inserted in the middle: one Row added', () => {
  const rows = Array.from({ length: 50_000 }, (_, k): CellSpec[] => [`Name ${(k * 37) % 97}`, (k * 37) % 97]);
  const inserted = [...rows.slice(0, 25_000), ['Inserted', -1], ...rows.slice(25_000)];
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(inserted)).cards), ['Row added · Sheet "Sheet1", row 25001 · new "Inserted | -1"']);
});

test('d. one column inserted: one Column added; one column and one row: one of each', () => {
  const rows: CellSpec[][] = Array.from({ length: 8 }, (_, k) => [`Name ${k}`, k, k * 2]);
  const withColumn = rows.map((r, k) => [r[0], `x${k}`, r[1], r[2]]);
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(withColumn)).cards),
    ['Column added · Sheet "Sheet1", column B · new "x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7"']);
  const both = [...withColumn.slice(0, 3), ['New', 'xx', 100, 200], ...withColumn.slice(3)];
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(both)).cards), [
    'Column added · Sheet "Sheet1", column B · new "x0 | x1 | x2 | xx | x3 | x4 | x5 | x6 | x7"',
    'Row added · Sheet "Sheet1", row 4 · new "New | xx | 100 | 200"',
  ]);
});

/** 1,000 rows of a name, a quantity and a price, under a header. */
function priced(name: (i: number) => string, price: (i: number) => number): CellSpec[][] {
  return [['Name', 'Qty', 'Price'], ...Array.from({ length: 1000 }, (_, k): CellSpec[] => [name(k), (k * 7) % 13, price(k)])];
}

for (const [title, name] of [
  ['e. 1,000 rows of a name, a quantity and a price', (k: number) => `Product ${k}`],
  ['f. the same, with the names repeated in blocks of 10', (k: number) => `Product ${Math.floor(k / 10)}`],
] as const) {
  test(`${title}: every price changed and one row inserted in the middle: 1,000 Cell changed and one Row added`, () => {
    const old = priced(name, (k) => 100 + k);
    const changed = priced(name, (k) => 1000 + k);
    const neu = [...changed.slice(0, 501), [name(500), 5, 77], ...changed.slice(501)];
    const cards = compareSheets(oneSheet(old), oneSheet(neu)).cards;
    assert.equal(cards.length, 1001);
    assert.deepEqual(cards.filter((c) => c.label !== 'Cell changed').map(line), [`Row added · Sheet "Sheet1", row 502 · new "${name(500)} | 5 | 77"`]);
    const changedCells = cards.filter((c) => c.label === 'Cell changed');
    assert.equal(changedCells.length, 1000);
    // Every one is a price, in the row the old row went to, from its old price to its new one.
    changedCells.forEach((card, k) => {
      const row = k < 500 ? k + 2 : k + 3;
      assert.equal(line(card), `Cell changed · Sheet "Sheet1", cell C${row} · old "${100 + k}" new "${1000 + k}"`);
    });
  });
}

test('g. a list with a Total row: a row added above the total, and the total\'s value changed: one Row added, one Cell changed', () => {
  const body = list(5).map((r, k) => [r[0], r[1]] as CellSpec[]);
  const old: CellSpec[][] = [['Name', 'Amount'], ...body, ['Total', { f: 'SUM(B2:B6)', v: 150 }]];
  const neu: CellSpec[][] = [['Name', 'Amount'], ...body, ['Item 6', 60], ['Total', { f: 'SUM(B2:B7)', v: 210 }]];
  const cards = compareSheets(oneSheet(old), oneSheet(neu)).cards;
  assert.deepEqual(lines(cards), [
    'Row added · Sheet "Sheet1", row 7 · new "Item 6 | 60"',
    'Cell changed · Sheet "Sheet1", cell B8 · old "150" new "210"',
  ]);
  const cell = cards[1]!;
  assert.equal(cell.label, 'Cell changed');
  if (cell.label === 'Cell changed') assert.deepEqual(cell.detail.formula, { old: 'SUM(B2:B6)', new: 'SUM(B2:B7)' });
});

test('h. columns id, a and b: one row\'s a and b change: two Cell changed, no row removed or added', () => {
  const rows: CellSpec[][] = [['id', 'a', 'b'], ...Array.from({ length: 10 }, (_, k): CellSpec[] => [k + 1, `a${k}`, `b${k}`])];
  const neu = rows.map((r, k) => (k === 4 ? [r[0], 'A!', 'B!'] : r));
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(neu)).cards), [
    'Cell changed · Sheet "Sheet1", cell B5 · old "a3" new "A!"',
    'Cell changed · Sheet "Sheet1", cell C5 · old "b3" new "B!"',
  ]);
});

test('i. a sheet sorted by another column: Row moved only, the fewest there can be', () => {
  // Sorted by the second column, which runs backwards in two halves: rows 1-5 and 6-10 swap blocks.
  const rows: CellSpec[][] = Array.from({ length: 10 }, (_, k) => [`Name ${k + 1}`, k < 5 ? k + 6 : k - 4]);
  const sorted = [...rows].sort((x, y) => (x[1] as number) - (y[1] as number));
  const cards = compareSheets(oneSheet(rows), oneSheet(sorted)).cards;
  assert.ok(cards.every((c) => c.label === 'Row moved'));
  // The two blocks of five changed places: five rows moved is the fewest.
  assert.equal(cards.length, 5);
});

test('j. a row moved and one of its cells edited: Row moved and Cell changed, in one group', () => {
  const rows = list(10);
  const neu = [...rows.slice(0, 2), ...rows.slice(3, 8), ['Item 3', 31], ...rows.slice(8)];
  const cards = compareSheets(oneSheet(rows), oneSheet(neu)).cards;
  assert.deepEqual(lines(cards), [
    'Row moved · Sheet "Sheet1", row 8 from Sheet "Sheet1", row 3',
    'Cell changed · Sheet "Sheet1", cell B8 · old "30" new "31"',
  ]);
  assert.ok(cards[0]!.group !== undefined && cards[0]!.group === cards[1]!.group);
});

test('k. two columns changed places: one Column moved', () => {
  const rows: CellSpec[][] = Array.from({ length: 6 }, (_, k) => [`a${k}`, `b${k}`, `c${k}`, `d${k}`]);
  const swapped = rows.map((r) => [r[0], r[2], r[1], r[3]]);
  const cards = compareSheets(oneSheet(rows), oneSheet(swapped)).cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.label, 'Column moved');
});

test('l. a block of 100 rows removed: 100 Row removed, in one group', () => {
  const rows = list(300);
  const neu = [...rows.slice(0, 100), ...rows.slice(200)];
  const cards = compareSheets(oneSheet(rows), oneSheet(neu)).cards;
  assert.equal(cards.length, 100);
  cards.forEach((card, k) => assert.equal(line(card), `Row removed · Sheet "Sheet1", row ${101 + k} · old "Item ${101 + k} | ${(101 + k) * 10}"`));
  assert.equal(new Set(cards.map((c) => c.group)).size, 1);
  assert.ok(cards[0]!.group !== undefined);
});

test('m. an empty row inserted between full rows: one Row added, Minor, hidden by Ignore spacing; empty rows at the bottom: nothing', () => {
  const rows = list(10);
  const neu: CellSpec[][] = [...rows.slice(0, 5), [], ...rows.slice(5)];
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(neu)).cards), ['Row added · Sheet "Sheet1", row 6 · Minor']);
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet(neu), { ignoreSpacing: true }).cards), []);
  // Empty rows at the bottom hold no cell, so the two sheets hold the same cells.
  assert.deepEqual(lines(compareSheets(oneSheet(rows), oneSheet([...rows, [], [], []])).cards), []);
});

test('n. a sheet added, removed, renamed, moved, and renamed with one cell edited: 1, 1, 1, 1 and 2 cards', () => {
  const s = (name: string, seed: number) => ({ name, rows: list(6, (i) => `${name} ${seed} ${i}`) });
  const three = [s('Alpha', 1), s('Beta', 2), s('Gamma', 3)];
  const run = (neu: ReturnType<typeof s>[]) => lines(compareSheets(book({ sheets: three }), book({ sheets: neu })).cards);
  assert.deepEqual(run([...three, s('Delta', 4)]), ['Sheet added · Sheet "Delta"']);
  assert.deepEqual(run([three[0]!, three[2]!]), ['Sheet removed · Sheet "Beta"']);
  assert.deepEqual(run([three[0]!, { ...three[1]!, name: 'Budget' }, three[2]!]), ['Sheet renamed · Sheet "Budget" · old "Beta" new "Budget"']);
  assert.deepEqual(run([three[1]!, three[2]!, three[0]!]), ['Sheet moved · Sheet "Alpha" from Sheet "Alpha"']);
  const edited = { name: 'Budget', rows: three[1]!.rows.map((r, k) => (k === 2 ? [r[0], 'edited'] : r)) };
  assert.deepEqual(run([three[0]!, edited, three[2]!]), [
    'Sheet renamed · Sheet "Budget" · old "Beta" new "Budget"',
    'Cell changed · Sheet "Budget", cell B3 · old "30" new "edited"',
  ]);
});

test('o. two sheets that share nothing: no hang, and one card for each column', () => {
  const old: CellSpec[][] = Array.from({ length: 2000 }, (_, k) => [`a${k}`, k, `x${k}`]);
  const neu: CellSpec[][] = Array.from({ length: 3000 }, (_, k) => [`b${k}`, -k - 1, `y${k}`, k * 0.5 + 0.25]);
  const started = performance.now();
  const cards = compareSheets(oneSheet(old), oneSheet(neu)).cards;
  assert.ok(performance.now() - started < 30_000);
  // No column shares a value, so every old column is removed and every new one added; their rows
  // bring no card. A removed column stands just after the column it followed, and these followed none.
  assert.deepEqual(cards.map((c) => `${c.label} · ${formatLocation(c.location)}`), [
    'Column removed · Sheet "Sheet1", column A', 'Column removed · Sheet "Sheet1", column B', 'Column removed · Sheet "Sheet1", column C',
    'Column added · Sheet "Sheet1", column A', 'Column added · Sheet "Sheet1", column B', 'Column added · Sheet "Sheet1", column C',
    'Column added · Sheet "Sheet1", column D',
  ]);
});
