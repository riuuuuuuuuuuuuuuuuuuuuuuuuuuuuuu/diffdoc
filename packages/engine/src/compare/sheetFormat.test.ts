// The look of the cells, the groups and the order (Stage 14 Part G1, commit 4 of the brief): one
// Formatting changed per property that differs (14.35, 14.40, 14.83), the whole file's look as one
// Formatting changed per property (14.81), the groups of 14.80 and the order of the cards.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import type { CellFormat } from '../model/sheet.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';

function line(card: ChangeCard): string {
  const property = card.label === 'Formatting changed' ? ` (${card.detail.property})` : '';
  const values = [card.oldValue !== undefined ? `old "${card.oldValue}"` : '', card.newValue !== undefined ? `new "${card.newValue}"` : ''].filter(Boolean).join(' ');
  return `${card.label}${property} · ${formatLocation(card.location)}${values ? ` · ${values}` : ''}${card.significance === 'Minor' ? ' · Minor' : ''}`;
}

const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);

/** Three rows of a name and a number; `b2` is row 2's number cell. */
const rows = (b2: CellSpec): CellSpec[][] => [['Name', 'Qty'], ['Ann', b2], ['Bob', 7]];
const styled = (v: string | number, format: CellFormat): CellSpec => ({ v, format });

test('one Formatting changed for each property that differs, Minor, and none with Ignore formatting on', () => {
  const old = oneSheet(rows(5));
  const now = oneSheet(rows(styled(5, { bold: true, fill: '#FFFF00' })));
  assert.deepEqual(lines(compareSheets(old, now).cards), [
    'Formatting changed (bold) · Sheet "Sheet1", cell B2 · old "not bold" new "bold" · Minor',
    'Formatting changed (fill colour) · Sheet "Sheet1", cell B2 · old "none" new "#FFFF00" · Minor',
  ]);
  const [card] = compareSheets(old, now).cards;
  assert.equal(card?.contentType, 'Formatting');
  assert.deepEqual(card?.label === 'Formatting changed' ? card.detail : undefined, { property: 'bold', text: '5' });
  assert.deepEqual(lines(compareSheets(old, now, { ignoreFormatting: true }).cards), []);
  // Each of the nine properties on its own.
  const each: [CellFormat, string][] = [
    [{ numberFormat: '0.00' }, 'number format'], [{ bold: true }, 'bold'], [{ italic: true }, 'italic'], [{ font: 'Arial' }, 'font'],
    [{ size: 14 }, 'size'], [{ colour: '#FF0000' }, 'colour'], [{ fill: '#00FF00' }, 'fill colour'], [{ border: 'left:thin' }, 'border'],
    [{ alignment: 'centre' }, 'alignment'],
  ];
  for (const [format, property] of each) {
    const cards = compareSheets(old, oneSheet(rows(styled(5, format)))).cards;
    assert.deepEqual(cards.map((c) => (c.label === 'Formatting changed' ? c.detail.property : c.label)), [property]);
  }
});

test('the same look written two ways is no change: General and none, black and automatic', () => {
  const pairs: [CellFormat, CellFormat][] = [
    [{ numberFormat: 'General' }, {}], [{ colour: '#000000' }, {}], [{ bold: false }, {}], [{ border: 'left:thin#000000' }, { border: 'left:thin' }],
  ];
  for (const [a, b] of pairs) assert.deepEqual(lines(compareSheets(oneSheet(rows(styled(5, a))), oneSheet(rows(styled(5, b)))).cards), [], JSON.stringify([a, b]));
});

test('a cell with only a format, and a value that changed with its look: each card in its place', () => {
  const old = oneSheet([['Name', 'Qty'], ['Ann', { format: { fill: '#FFFF00' } }]]);
  const now = oneSheet([['Name', 'Qty'], ['Ann', { format: { fill: '#FF0000' } }]]);
  assert.deepEqual(lines(compareSheets(old, now).cards), ['Formatting changed (fill colour) · Sheet "Sheet1", cell B2 · old "#FFFF00" new "#FF0000" · Minor']);
  // A value put in a cell with only a format, and the format changed too.
  const valued = oneSheet([['Name', 'Qty'], ['Ann', { v: 9, format: { fill: '#FF0000' } }]]);
  assert.deepEqual(lines(compareSheets(old, valued).cards), [
    'Cell added · Sheet "Sheet1", cell B2 · new "9"',
    'Formatting changed (fill colour) · Sheet "Sheet1", cell B2 · old "#FFFF00" new "#FF0000" · Minor',
  ]);
  // A value changed and made bold.
  assert.deepEqual(lines(compareSheets(oneSheet(rows(5)), oneSheet(rows(styled(6, { bold: true })))).cards), [
    'Cell changed · Sheet "Sheet1", cell B2 · old "5" new "6"',
    'Formatting changed (bold) · Sheet "Sheet1", cell B2 · old "not bold" new "bold" · Minor',
  ]);
});

test('an added row or column brings no Formatting changed', () => {
  const old = oneSheet(rows(5));
  const withRow = oneSheet([...rows(5).slice(0, 2), [styled('Cy', { bold: true }), styled(3, { fill: '#FFFF00' })], ...rows(5).slice(2)]);
  assert.deepEqual(lines(compareSheets(old, withRow).cards), ['Row added · Sheet "Sheet1", row 3 · new "Cy | 3"']);
  const withColumn = oneSheet(rows(5).map((r, k) => [r[0], styled(`x${k}`, { italic: true }), r[1]]));
  assert.deepEqual(lines(compareSheets(old, withColumn).cards), ['Column added · Sheet "Sheet1", column B · new "x0 | x1 | x2"']);
});

test('14.81: the default changes from Calibri to Arial and one cell is made bold: two cards', () => {
  const old = book({ defaultFormat: { font: 'Calibri', size: 11 }, sheets: [{ name: 'Sheet1', rows: rows(5) }] });
  const now = book({ defaultFormat: { font: 'Arial', size: 11 }, sheets: [{ name: 'Sheet1', rows: rows(styled(5, { bold: true })) }] });
  assert.deepEqual(lines(compareSheets(old, now).cards), [
    'Formatting changed (font) · Whole file · old "Calibri" new "Arial" · Minor',
    'Formatting changed (bold) · Sheet "Sheet1", cell B2 · old "not bold" new "bold" · Minor',
  ]);
  assert.deepEqual(lines(compareSheets(old, now, { ignoreFormatting: true }).cards), []);
});

test('14.81: the default changes while the cells keep their look: the whole file\'s card only', () => {
  // The new file's default is Arial, and every cell of it says Calibri, so each cell looks as it
  // did. The whole file's card is still there: the file's own default font changed (a cell typed in
  // the new file is Arial), and no cell's card, because no cell looks different.
  const old = book({ defaultFormat: { font: 'Calibri' }, sheets: [{ name: 'Sheet1', rows: rows(5) }] });
  const calibri = (v: string | number): CellSpec => styled(v, { font: 'Calibri' });
  const now = book({ defaultFormat: { font: 'Arial' }, sheets: [{ name: 'Sheet1', rows: rows(5).map((r) => r.map((c) => calibri(c as string | number))) }] });
  assert.deepEqual(lines(compareSheets(old, now).cards), ['Formatting changed (font) · Whole file · old "Calibri" new "Arial" · Minor']);
  // A cell that had its default and now has a font of its own that is neither default: its own card too.
  const times = book({ defaultFormat: { font: 'Arial' }, sheets: [{ name: 'Sheet1', rows: rows(styled(5, { font: 'Times' })) }] });
  assert.deepEqual(lines(compareSheets(old, times).cards), [
    'Formatting changed (font) · Whole file · old "Calibri" new "Arial" · Minor',
    'Formatting changed (font) · Sheet "Sheet1", cell B2 · old "Calibri" new "Times" · Minor',
  ]);
  // A cell that keeps a font of its own on both sides: nothing for it.
  const own = (format: CellFormat) => book({ defaultFormat: format, sheets: [{ name: 'Sheet1', rows: rows(styled(5, { font: 'Courier' })) }] });
  assert.deepEqual(lines(compareSheets(own({ font: 'Calibri' }), own({ font: 'Arial' })).cards), ['Formatting changed (font) · Whole file · old "Calibri" new "Arial" · Minor']);
});

test('14.80: the groups, two cards or more each, and each card in one group at most', () => {
  const old = oneSheet([['Name', 'Qty', 'Total'], ...Array.from({ length: 6 }, (_, k): CellSpec[] => [`Item ${k}`, k, { v: k * 2, f: `B${k + 2}*2` }])]);
  // B2 and B3 made bold (the same property, the same old and new values); the stored results of C6
  // and C7 differ under the same formulas (results recalculated).
  const now = oneSheet([['Name', 'Qty', 'Total'], ...Array.from({ length: 6 }, (_, k): CellSpec[] => [
    `Item ${k}`, k < 2 ? styled(k, { bold: true }) : k, { v: k >= 4 ? k * 2 + 1 : k * 2, f: `B${k + 2}*2` },
  ])]);
  const cards = compareSheets(old, now).cards;
  assert.equal(cards.length, 4);
  const groups = new Map<string, string[]>();
  for (const card of cards) {
    assert.ok(card.group !== undefined, `${line(card)} is in a group`);
    assert.ok(!card.group.startsWith('swap: '), 'a sheet group is not a swap group');
    const list = groups.get(card.group) ?? [];
    list.push(line(card));
    groups.set(card.group, list);
  }
  assert.deepEqual([...groups.values()], [
    ['Formatting changed (bold) · Sheet "Sheet1", cell B2 · old "not bold" new "bold" · Minor', 'Formatting changed (bold) · Sheet "Sheet1", cell B3 · old "not bold" new "bold" · Minor'],
    ['Cell changed · Sheet "Sheet1", cell C6 · old "8" new "9"', 'Cell changed · Sheet "Sheet1", cell C7 · old "10" new "11"'],
  ]);
  // The same old value to the same new value, and neighbouring rows added.
  const same = compareSheets(oneSheet([['a', 'x'], ['b', 'x'], ['c', 'y']]), oneSheet([['a', 'z'], ['b', 'z'], ['c', 'y']])).cards;
  assert.equal(new Set(same.map((c) => c.group)).size, 1);
  assert.equal(same.length, 2);
  const added = compareSheets(oneSheet([['a'], ['b']]), oneSheet([['a'], ['n1'], ['n2'], ['b']])).cards;
  assert.deepEqual(lines(added), ['Row added · Sheet "Sheet1", row 2 · new "n1"', 'Row added · Sheet "Sheet1", row 3 · new "n2"']);
  assert.ok(added[0]!.group !== undefined && added[0]!.group === added[1]!.group);
  // A card alone is in no group.
  const alone = compareSheets(oneSheet([['a'], ['b']]), oneSheet([['a'], ['n1'], ['b']])).cards;
  assert.equal(alone[0]!.group, undefined);
  // A moved row with its own changed cell and that cell's look: one group, the row's card first.
  const base: CellSpec[][] = [['Name', 'Qty', 'Note'], ['Ann', 1, 'red'], ['Bob', 2, 'blue'], ['Cid', 3, 'green'], ['Dee', 4, 'grey'], ['Eve', 5, 'pink']];
  const moved: CellSpec[][] = [base[0]!, base[1]!, base[3]!, base[4]!, base[5]!, ['Bob', styled(20, { italic: true }), 'blue']];
  const both = compareSheets(oneSheet(base), oneSheet(moved)).cards;
  assert.deepEqual(lines(both), [
    'Row moved · Sheet "Sheet1", row 6',
    'Cell changed · Sheet "Sheet1", cell B6 · old "2" new "20"',
    'Formatting changed (italic) · Sheet "Sheet1", cell B6 · old "not italic" new "italic" · Minor',
  ]);
  assert.equal(both[0]!.label === 'Row moved' ? formatLocation(both[0]!.oldLocation) : '', 'Sheet "Sheet1", row 3');
  assert.equal(new Set(both.map((c) => c.group)).size, 1);
  assert.ok(both[0]!.group !== undefined);
});

test('the order: properties, the whole file\'s look, the sheets in the new order with a removed one at its old place, then columns and rows', () => {
  const old = book({
    properties: { title: 'A' }, defaultFormat: { font: 'Calibri' },
    sheets: [{ name: 'One', rows: [['a', 1]] }, { name: 'Gone', rows: [['g', 9]] }, { name: 'Two', rows: [['b', 2], ['c', 3]] }],
  });
  const now = book({
    properties: { title: 'B' }, defaultFormat: { font: 'Arial' },
    sheets: [{ name: 'One', rows: [['a', 1, 'new']] }, { name: 'Two', rows: [['b', styled(20, { bold: true })], ['c', 3], ['d', 4]] }],
  });
  assert.deepEqual(lines(compareSheets(old, now).cards), [
    'Document property changed · Whole file · old "A" new "B"',
    'Formatting changed (font) · Whole file · old "Calibri" new "Arial" · Minor',
    // One value in a column that was empty is a Cell added (14.85, the owner's answer of 2026-12-29).
    'Cell added · Sheet "One", cell C1 · new "new"',
    'Sheet removed · Sheet "Gone"',
    'Cell changed · Sheet "Two", cell B1 · old "2" new "20"',
    'Formatting changed (bold) · Sheet "Two", cell B1 · old "not bold" new "bold" · Minor',
    'Row added · Sheet "Two", row 3 · new "d | 4"',
  ]);
});
