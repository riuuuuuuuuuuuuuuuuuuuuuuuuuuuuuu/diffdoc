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

test('p. a row added whose one value stands in a column that holds no other value: one Row added, and the columns past it keep their places', () => {
  // Found by the real files (FormulaEvalTestData.xls, LibreOffice's copy with one row inserted): the
  // new row reached a column with no other value; read as a column added, it moved every column
  // past it by one, so a whole-row reference ($A5:$Z5) and a look at E7 looked changed.
  const rows: CellSpec[][] = [
    ['Name', 'Qty', { v: 3, f: 'COUNTA($A5:$Z5)' }],
    ...Array.from({ length: 5 }, (_, k): CellSpec[] => [`Item ${k}`, k, `x${k}`]),
  ];
  const look = { v: '', format: { fill: '#969696' } } as const;
  const withLook = (r: CellSpec[][], at: number): CellSpec[][] => r.map((row, k) => (k === at ? [...row, '', look] : row));
  const old = oneSheet(withLook(rows, 5));
  const inserted: CellSpec[][] = [
    ['Name', 'Qty', { v: 3, f: 'COUNTA($A6:$Z6)' }], rows[1]!, rows[2]!,
    ['New', 9, 'n', 'only here'], ...rows.slice(3),
  ];
  assert.deepEqual(lines(compareSheets(old, oneSheet(withLook(inserted, 6))).cards), ['Row added · Sheet "Sheet1", row 4 · new "New | 9 | n | only here"']);
  // The same the other way: the row removed held the one value of its column.
  assert.deepEqual(lines(compareSheets(oneSheet(withLook(inserted, 6)), old).cards), ['Row removed · Sheet "Sheet1", row 4 · old "New | 9 | n | only here"']);
  // A column of its own at the end, with values in rows both sides share, is still a column added.
  const plain = list(5);
  const appended = plain.map((row, k) => [...row, `note ${k}`]);
  assert.deepEqual(lines(compareSheets(oneSheet(plain), oneSheet(appended)).cards), ['Column added · Sheet "Sheet1", column C · new "note 0 | note 1 | note 2 | note 3 | note 4"']);
});

test('q. a column inserted while every row\'s stored result changed: the rows are the same rows, told apart by their formulas', () => {
  // Found by the real files (Basic_Expense_Template_2011.xls against LibreOffice's copy with one
  // column inserted, whose formulas LibreOffice also computed again): with a column inserted, the
  // formula of each old row was not seen as the same as the new row's, so rows that share only their
  // formula and one text were given as removed and added.
  const rows = (result: string, inserted: boolean): CellSpec[][] => [
    inserted ? ['H1', 'New', 'H2', 'H3'] : ['H1', 'H2', 'H3'],
    ...Array.from({ length: 6 }, (_, k): CellSpec[] => {
      const r = k + 2;
      const formula: CellSpec = { v: result, f: `TRIM(${inserted ? 'C' : 'B'}${r})` };
      return inserted ? [formula, `new ${r}`, '', 'x'] : [formula, '', 'x'];
    }),
  ];
  const cards = lines(compareSheets(oneSheet(rows('a', false)), oneSheet(rows('b', true))).cards);
  assert.deepEqual(cards, [
    'Column added · Sheet "Sheet1", column B · new "New | new 2 | new 3 | new 4 | new 5 | new 6 | new 7"',
    ...Array.from({ length: 6 }, (_, k) => `Cell changed · Sheet "Sheet1", cell A${k + 2} · old "a" new "b"`),
  ]);
});

test('r. a column that holds only the value of a row added, with a column added after it: the columns are paired as they were, and no two unrelated columns are compared', () => {
  // Found by the review of this step: a column that holds only the value of a row added was read as
  // empty even when a column added stood after it, so the old column C was paired with the new
  // column D, which it shares nothing with, and six Cell changed cards came out.
  const items = [0, 1, 2, 3, 4];
  const old: CellSpec[][] = [['Name', 'Qty', 'Old'], ...items.map((k): CellSpec[] => [`Item ${k}`, k, `o ${k}`])];
  const neu: CellSpec[][] = [
    ['Name', 'Qty', '', 'New'],
    ...items.slice(0, 2).map((k): CellSpec[] => [`Item ${k}`, k, '', `n ${k}`]),
    ['J', 9, 'only here'],
    ...items.slice(2).map((k): CellSpec[] => [`Item ${k}`, k, '', `n ${k}`]),
  ];
  // The column that holds only "only here" is no real column (14.85, the owner's answer of
  // 2026-12-29): no Column added or removed for it, and the row's card holds its value.
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    'Column removed · Sheet "Sheet1", column C · old "Old | o 0 | o 1 | o 2 | o 3 | o 4"',
    'Column added · Sheet "Sheet1", column D · new "New | n 0 | n 1 | n 2 | n 3 | n 4"',
    'Row added · Sheet "Sheet1", row 4 · new "J | 9 | only here"',
  ]);
  assert.deepEqual(lines(compareSheets(oneSheet(neu), oneSheet(old)).cards), [
    'Column removed · Sheet "Sheet1", column D · old "New | n 0 | n 1 | n 2 | n 3 | n 4"',
    'Column added · Sheet "Sheet1", column C · new "Old | o 0 | o 1 | o 2 | o 3 | o 4"',
    'Row removed · Sheet "Sheet1", row 4 · old "J | 9 | only here"',
  ]);
});

test('s. a row or a column of only spaces or punctuation is Minor, and only the switch that leaves it empty hides it', () => {
  // Found by the review of this step: such a line was Major, and Ignore spacing hid it, though a
  // switch hides only a Minor change (SPEC section 4).
  const up: CellSpec[][] = [['a'], ['b']];
  const row = (text: string): CellSpec[][] => [['a'], [text], ['b']];
  const cards = (a: CellSpec[][], b: CellSpec[][], options = {}): string[] => lines(compareSheets(oneSheet(a), oneSheet(b), options).cards);
  assert.deepEqual(cards(up, row('   ')), ['Row added · Sheet "Sheet1", row 2 · new "   " · Minor']);
  assert.deepEqual(cards(row('   '), up), ['Row removed · Sheet "Sheet1", row 2 · old "   " · Minor']);
  assert.deepEqual(cards(up, row('   '), { ignoreSpacing: true }), []);
  assert.deepEqual(cards(up, row('   '), { ignorePunctuation: true }), ['Row added · Sheet "Sheet1", row 2 · new "   " · Minor']);
  assert.deepEqual(cards(up, row('.')), ['Row added · Sheet "Sheet1", row 2 · new "." · Minor']);
  assert.deepEqual(cards(up, row('.'), { ignoreSpacing: true }), ['Row added · Sheet "Sheet1", row 2 · new "." · Minor']);
  assert.deepEqual(cards(up, row('.'), { ignorePunctuation: true }), []);
  assert.deepEqual(cards(row('.'), up, { ignorePunctuation: true }), []);
  // Spaces and a punctuation mark: each switch alone leaves something, the two together nothing.
  assert.deepEqual(cards(up, row(' . '), { ignoreSpacing: true }), ['Row added · Sheet "Sheet1", row 2 · new " . " · Minor']);
  assert.deepEqual(cards(up, row(' . '), { ignorePunctuation: true }), ['Row added · Sheet "Sheet1", row 2 · new " . " · Minor']);
  assert.deepEqual(cards(up, row(' . '), { ignoreSpacing: true, ignorePunctuation: true }), []);
  // A row that holds nothing at all stays as 12.9 says: Minor, and Ignore spacing alone hides it.
  const look: CellSpec = { v: '', format: { bold: true } };
  assert.deepEqual(cards(up, [['a'], [look], ['b']]), ['Row added · Sheet "Sheet1", row 2 · Minor']);
  assert.deepEqual(cards(up, [['a'], [look], ['b']], { ignorePunctuation: true }), ['Row added · Sheet "Sheet1", row 2 · Minor']);
  assert.deepEqual(cards(up, [['a'], [look], ['b']], { ignoreSpacing: true }), []);
  // A row with a value besides the spaces is Major.
  assert.deepEqual(cards(up, [['a'], ['  ', 'x'], ['b']]), ['Row added · Sheet "Sheet1", row 2 · new "   | x"']);
  // The same for a column.
  const square: CellSpec[][] = [['a', 'b'], ['c', 'd']];
  const column = (x: string, y: string): CellSpec[][] => [['a', x, 'b'], ['c', y, 'd']];
  assert.deepEqual(cards(square, column(' ', '  ')), ['Column added · Sheet "Sheet1", column B · new "  |   " · Minor']);
  assert.deepEqual(cards(column(' ', '  '), square), ['Column removed · Sheet "Sheet1", column B · old "  |   " · Minor']);
  assert.deepEqual(cards(square, column(' ', '  '), { ignoreSpacing: true }), []);
  assert.deepEqual(cards(square, column('-', '.'), { ignoreSpacing: true }), ['Column added · Sheet "Sheet1", column B · new "- | ." · Minor']);
  assert.deepEqual(cards(square, column('-', '.'), { ignorePunctuation: true }), []);
  assert.deepEqual(cards(square, [['a', look, 'b'], ['c', '', 'd']], { ignorePunctuation: true }), ['Column added · Sheet "Sheet1", column B · Minor']);
  assert.deepEqual(cards(square, [['a', look, 'b'], ['c', '', 'd']], { ignoreSpacing: true }), []);
});

test('t. the cancel signal: a signal already aborted stops the comparison before it starts, and one aborted while it runs stops it soon', () => {
  const rows = (changed: boolean): CellSpec[][] => Array.from({ length: 100_000 }, (_, k): CellSpec[] => [`Item ${k}`, changed ? k + 0.5 : k]);
  const old = oneSheet(rows(false));
  const neu = oneSheet(rows(true));
  const controller = new AbortController();
  controller.abort();
  assert.throws(() => compareSheets(old, neu, {}, controller.signal), (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
  // The comparison runs in one go, so a signal that turns aborted at a moment is made by hand: it
  // says it is aborted once 30 ms have gone by since the comparison started.
  let deadline = Infinity;
  let stopped = Infinity;
  const signal = {
    get aborted() { return performance.now() >= deadline; },
    reason: new DOMException('stopped', 'AbortError'),
    throwIfAborted() { if (performance.now() >= deadline) { stopped = performance.now(); throw new DOMException('stopped', 'AbortError'); } },
    addEventListener() {}, removeEventListener() {}, onabort: null, dispatchEvent() { return false; },
  } as unknown as AbortSignal;
  deadline = performance.now() + 30;
  assert.throws(() => compareSheets(old, neu, {}, signal), (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
  // The aim is 1 s; on this input the stops measured for Part G1 were 0.4 to 100.7 ms, on a machine
  // that ran the whole comparison in 8.5 to 10.8 s.
  assert.ok(stopped - deadline < 1000, `stopped ${Math.round(stopped - deadline)} ms after the deadline`);
});

test('u. every number of a sheet changed: one Cell changed for each, more cards than one call can take as its arguments', () => {
  // Found by a probe of the cancel on a sheet whose every number changed: the cards were put in the
  // list by one call with each card as an argument, which stops with "Maximum call stack size
  // exceeded" past about 125,000 arguments in Node 22.
  const rows = (shift: number): CellSpec[][] => [
    ['id', ...Array.from({ length: 40 }, (_, c) => `h${c}`)],
    ...Array.from({ length: 4_000 }, (_, k): CellSpec[] => [`id ${k}`, ...Array.from({ length: 40 }, (_, c) => k * 40 + c + shift)]),
  ];
  const cards = compareSheets(oneSheet(rows(0)), oneSheet(rows(0.5))).cards;
  assert.equal(cards.length, 160_000);
  assert.ok(cards.every((card) => card.label === 'Cell changed'));
  assert.equal(line(cards[0]!), 'Cell changed · Sheet "Sheet1", cell B2 · old "0" new "0.5"');
  assert.equal(line(cards.at(-1)!), 'Cell changed · Sheet "Sheet1", cell AO4001 · old "159999" new "159999.5"');
});

// Round 2 of Part G1 (the reviewer's several edits at once, 2026-12-29): when two rows are the same
// row. A row's typed values are its values that come from no formula, and "held by no other row" is
// counted over the whole sheet, on both sides.

/** A row of an item list: the item, its quantity, its price, and a Total formula of its own row. */
const itemRow = (r: number, [item, qty, price]: readonly [string, number, number]): CellSpec[] =>
  [item, qty, price, { f: `B${r}*C${r}`, v: qty * price }];
const itemSheet = (items: readonly (readonly [string, number, number])[]): CellSpec[][] =>
  [['Item', 'Qty', 'Price', 'Total'], ...items.map((it, k) => itemRow(k + 2, it))];

test('v. Item, Qty, Price, Total: a row removed and a row added further down, or at the very end: Row removed and Row added, nothing else', () => {
  // On 4c27236: the two rows left over shared the shape of their Total formula, held "only by them",
  // so the added row was read as the removed one moved, with every cell changed.
  const items = [['Pen', 10, 1.5], ['Desk', 1, 250], ['Lamp', 3, 40], ['Chair', 4, 85], ['Mug', 6, 7.25], ['Book', 5, 12], ['Bag', 7, 30]] as const;
  const printer = ['Printer', 2, 120] as const;
  const without = items.filter((it) => it[0] !== 'Desk');
  const further = [...without.slice(0, 4), printer, ...without.slice(4)];
  assert.deepEqual(lines(compareSheets(oneSheet(itemSheet(items)), oneSheet(itemSheet(further))).cards), [
    'Row removed · Sheet "Sheet1", row 3 · old "Desk | 1 | 250 | 250"',
    'Row added · Sheet "Sheet1", row 6 · new "Printer | 2 | 120 | 240"',
  ]);
  const atEnd = [...without, printer];
  assert.deepEqual(lines(compareSheets(oneSheet(itemSheet(items)), oneSheet(itemSheet(atEnd))).cards), [
    'Row removed · Sheet "Sheet1", row 3 · old "Desk | 1 | 250 | 250"',
    'Row added · Sheet "Sheet1", row 8 · new "Printer | 2 | 120 | 240"',
  ]);
});

test('w. Name, Paid, City, OK: a row removed and a row with three of its four values added elsewhere are two rows; the row itself moved with its city edited is one', () => {
  const people: CellSpec[][] = [
    ['Name', 'Paid', 'City', 'OK'],
    ['Ann', 'yes', 'Pune', 'x'], ['Bo', 'no', 'Delhi', 'x'], ['Cy', 'yes', 'Delhi', 'x'], ['Di', 'no', 'Lima', 'x'],
    ['Ed', 'no', 'Delhi', 'x'], ['Flo', 'yes', 'Pune', 'x'], ['Gus', 'no', 'Oslo', 'x'],
  ];
  const bo = people[2]!;
  const others = people.filter((r) => r !== bo);
  // "no", "Delhi" and "x" are held by other rows too, so the three values Bo and Zed share are no proof.
  const zed = [...others.slice(0, 6), ['Zed', 'no', 'Delhi', 'x'], ...others.slice(6)];
  assert.deepEqual(lines(compareSheets(oneSheet(people), oneSheet(zed)).cards), [
    'Row removed · Sheet "Sheet1", row 3 · old "Bo | no | Delhi | x"',
    'Row added · Sheet "Sheet1", row 7 · new "Zed | no | Delhi | x"',
  ]);
  // Bo's own row: three of its four values the same, and "Bo" held by no other row.
  const moved = [...others.slice(0, 6), ['Bo', 'no', 'Lima', 'x'], ...others.slice(6)];
  const cards = compareSheets(oneSheet(people), oneSheet(moved)).cards;
  assert.deepEqual(lines(cards), [
    'Row moved · Sheet "Sheet1", row 7 from Sheet "Sheet1", row 3',
    'Cell changed · Sheet "Sheet1", cell C7 · old "Delhi" new "Lima"',
  ]);
  assert.ok(cards[0]!.group !== undefined && cards[0]!.group === cards[1]!.group);
});

test('x. a report: a title, an empty row, a heading row, 20 items with a Total each and a Sum row; one quantity edited, one item removed, one added and a Discount column put in', () => {
  const items = Array.from({ length: 20 }, (_, k) => [`Item ${k + 1}`, (k % 7) + 1, 10 + k] as const);
  const report = (list: readonly (readonly [string, number, number])[], discount: boolean): CellSpec[][] => {
    const top = 4;
    const body = list.map(([item, qty, price], k): CellSpec[] => {
      const r = top + k;
      const total: CellSpec = { f: `B${r}*C${r}`, v: qty * price };
      return discount ? [item, qty, price, (k % 3) * 5, total] : [item, qty, price, total];
    });
    const last = top + list.length - 1;
    const totalColumn = discount ? 'E' : 'D';
    const sum = list.reduce((s, [, qty, price]) => s + qty * price, 0);
    const sumRow: CellSpec[] = discount
      ? ['Sum', null, null, null, { f: `SUM(${totalColumn}4:${totalColumn}${last})`, v: sum }]
      : ['Sum', null, null, { f: `SUM(${totalColumn}4:${totalColumn}${last})`, v: sum }];
    return [
      ['Sales report 2026'], [],
      discount ? ['Item', 'Qty', 'Price', 'Discount', 'Total'] : ['Item', 'Qty', 'Price', 'Total'],
      ...body, sumRow,
    ];
  };
  // Item 3 (row 6) gets a quantity of 5 for 3; Item 9 (row 12) is removed; Extra is put in before Item 16.
  const edited = items.map((it) => (it[0] === 'Item 3' ? [it[0], 5, it[2]] as const : it)).filter((it) => it[0] !== 'Item 9');
  const extra = ['Extra', 9, 99.5] as const;
  const neu = [...edited.slice(0, 14), extra, ...edited.slice(14)];
  const old = report(items, false);
  const now = report(neu, true);
  const discounts = neu.map((_, k) => (k % 3) * 5).join(' | ');
  const sum = (list: readonly (readonly [string, number, number])[]): number => list.reduce((s, [, q, p]) => s + q * p, 0);
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(now)).cards), [
    // The column put in: its heading and a value in each item's row.
    `Column added · Sheet "Sheet1", column D · new "Discount | ${discounts}"`,
    // The quantity edited, and the Total of its row, which the program computed again (14.6).
    'Cell changed · Sheet "Sheet1", cell B6 · old "3" new "5"',
    'Cell changed · Sheet "Sheet1", cell E6 · old "36" new "60"',
    // Item 9 removed: it shares no typed value with Extra, so the two are two rows.
    'Row removed · Sheet "Sheet1", row 12 · old "Item 9 | 2 | 18 | 36"',
    // Extra, where it was put in, with its Discount and its Total.
    `Row added · Sheet "Sheet1", row 18 · new "Extra | 9 | 99.5 | ${(14 % 3) * 5} | 895.5"`,
    // The Sum's formula is the same formula (its range follows the rows and the column), and its
    // stored result is another (14.6).
    `Cell changed · Sheet "Sheet1", cell E24 · old "${sum(items)}" new "${sum(neu)}"`,
  ]);
});

test('y. columns left over between the same neighbours, as many on each side: by their place when other columns line up the rows, unless their headings differ', () => {
  // On 4c27236: three Column removed and three Column added, because no number column shares a value.
  const numbers = (shift: number): CellSpec[][] => Array.from({ length: 6 }, (_, k) => [`n${k + 1}`, k + 1 + shift, 2 * (k + 1) + shift, 3 * (k + 1) + shift]);
  const cards = lines(compareSheets(oneSheet(numbers(0)), oneSheet(numbers(0.5))).cards);
  assert.deepEqual(cards, Array.from({ length: 6 }, (_, k) => ['B', 'C', 'D'].map((c, m) =>
    `Cell changed · Sheet "Sheet1", cell ${c}${k + 1} · old "${(m + 1) * (k + 1)}" new "${(m + 1) * (k + 1) + 0.5}"`)).flat());
  // Two columns with a heading each, and different headings, at the same place are two columns.
  const named = (heading: string, values: readonly CellSpec[]): CellSpec[][] =>
    [['Name', heading], ...values.map((v, k): CellSpec[] => [`n${k + 1}`, v])];
  assert.deepEqual(lines(compareSheets(oneSheet(named('Amount', [1, 2, 3])), oneSheet(named('Notes', ['a', 'b', 'c']))).cards), [
    'Column removed · Sheet "Sheet1", column B · old "Amount | 1 | 2 | 3"',
    'Column added · Sheet "Sheet1", column B · new "Notes | a | b | c"',
  ]);
  // The same heading and other values: the same column.
  assert.deepEqual(lines(compareSheets(oneSheet(named('Amount', [1, 2, 3])), oneSheet(named('Amount', [4, 5, 6]))).cards), [
    'Cell changed · Sheet "Sheet1", cell B2 · old "1" new "4"',
    'Cell changed · Sheet "Sheet1", cell B3 · old "2" new "5"',
    'Cell changed · Sheet "Sheet1", cell B4 · old "3" new "6"',
  ]);
});

test('z. a Row moved or Column moved card is never written for a line whose number did not change', () => {
  // On 4c27236: three rows reversed gave "row 2 from row 2".
  const three: CellSpec[][] = [['a', 1], ['b', 2], ['c', 3]];
  assert.deepEqual(lines(compareSheets(oneSheet(three), oneSheet([...three].reverse())).cards), [
    'Row moved · Sheet "Sheet1", row 1 from Sheet "Sheet1", row 3',
    'Row moved · Sheet "Sheet1", row 3 from Sheet "Sheet1", row 1',
  ]);
  const columns: CellSpec[][] = [['a', 'b', 'c'], ['a1', 'b1', 'c1']];
  const reversed = columns.map((r) => [...r].reverse());
  assert.deepEqual(lines(compareSheets(oneSheet(columns), oneSheet(reversed)).cards), [
    'Column moved · Sheet "Sheet1", column A from Sheet "Sheet1", column C',
    'Column moved · Sheet "Sheet1", column C from Sheet "Sheet1", column A',
  ]);
  // Rows A to E become D, E, C, A, B: C stays at row 3, though the fewest moves move it with one
  // of the two blocks; it gets no card.
  const five: CellSpec[][] = ['A', 'B', 'C', 'D', 'E'].map((x, k) => [x, k]);
  const shuffled = [3, 4, 2, 0, 1].map((k) => five[k]!);
  const cards = lines(compareSheets(oneSheet(five), oneSheet(shuffled)).cards);
  assert.equal(cards.length, 2);
  assert.ok(cards.every((c) => c.startsWith('Row moved')));
  assert.ok(!cards.some((c) => c.includes('row 3 from')));
});
