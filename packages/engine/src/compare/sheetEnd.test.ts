// The end of a sheet (Stage 14 Part G1, round 2, the review of 2026-12-29, section 3): typing one
// more row under a list is the most common edit there is. Past the last line the two sheets lined
// up, a line moves as that line did, by the lines put in or taken out above it, and lines typed or
// cleared at the end move nothing (rule a). A reference past the last line that holds a value is the
// same as written, or moved by the lines added or removed in the middle or at the end too; an end on
// a line removed at the end is the same as written or shrunk (rule b). "_xlfn." and "_xlws." are not
// part of a formula (rule c). Each test writes by hand the cards it expects, and nothing else is
// reported.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';

const line = (card: ChangeCard): string => {
  const old = 'oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '';
  return `${card.label} · ${formatLocation(card.location)}${old}`;
};
const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);

/** A price list from row 2, under a heading, with two formulas in column D that look past its end. */
const ITEMS: readonly (readonly [string, number])[] = [['Pen', 3], ['Desk', 250], ['Lamp', 40], ['Chair', 85], ['Mug', 7]];
function priceList(items: readonly (readonly [string, number])[], formulas: { max: string; look: string }): CellSpec[][] {
  const max = Math.max(...items.map(([, p]) => p));
  return [
    ['Item', 'Price', null, { f: formulas.max, v: max }],
    ...items.map(([item, price], k): CellSpec[] => (k === 0 ? [item, price, null, { f: formulas.look, v: 3 }] : [item, price])),
  ];
}
const PAST = { max: 'MAX(B2:B1000)', look: 'VLOOKUP("Pen",$A$1:$B$500,2,FALSE)' };

test('a row typed under a list: one Row added, and MAX(B2:B1000) and VLOOKUP(..., $A$1:$B$500, ...) are the same formulas', () => {
  // On 4c27236: the two formulas were Cell changed, old and new text the same (B1001 and B501 read).
  const typed = [...ITEMS, ['Clip', 2]] as const;
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(typed, PAST))).cards), ['Row added · Sheet "Sheet1", row 7']);
  // The program that inserted the row before typing it wrote B1001 and B501: the same too.
  const inserted = { max: 'MAX(B2:B1001)', look: 'VLOOKUP("Pen",$A$1:$B$501,2,FALSE)' };
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(typed, inserted))).cards), ['Row added · Sheet "Sheet1", row 7']);
});

test('a row typed under a list on another sheet: one Row added, and MAX(Data!B2:B1000) is the same formula', () => {
  // On 4c27236: the formula on Summary was Cell changed.
  const data = (items: readonly (readonly [string, number])[]): CellSpec[][] => [['Item', 'Price'], ...items.map(([i, p]): CellSpec[] => [i, p])];
  const summary: CellSpec[][] = [['Highest', { f: 'MAX(Data!B2:B1000)', v: 250 }]];
  const before = book({ sheets: [{ name: 'Data', rows: data(ITEMS) }, { name: 'Summary', rows: summary }] });
  const after = book({ sheets: [{ name: 'Data', rows: data([...ITEMS, ['Clip', 2]]) }, { name: 'Summary', rows: summary }] });
  assert.deepEqual(lines(compareSheets(before, after).cards), ['Row added · Sheet "Data", row 7']);
});

test('the last row cleared, or deleted: one Row removed, and the formulas past the end are the same', () => {
  // On 4c27236: MAX(B2:B1000) was Cell changed (B999 read), and so was the VLOOKUP (B499).
  const cleared = ITEMS.slice(0, 4);
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(cleared, PAST))).cards), ['Row removed · Sheet "Sheet1", row 6']);
  // Deleted, the program wrote B999 and B499: the same too.
  const deleted = { max: 'MAX(B2:B999)', look: 'VLOOKUP("Pen",$A$1:$B$499,2,FALSE)' };
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(cleared, deleted))).cards), ['Row removed · Sheet "Sheet1", row 6']);
});

test('a range that ends on the last row, and that row cleared or deleted: the same formula as written or shrunk', () => {
  // On 4c27236: cleared (the range written the same, B2:B6) was Cell changed; deleted (B2:B5) was not.
  const exact = { max: 'MAX(B2:B6)', look: 'VLOOKUP("Pen",$A$1:$B$6,2,FALSE)' };
  const shrunk = { max: 'MAX(B2:B5)', look: 'VLOOKUP("Pen",$A$1:$B$5,2,FALSE)' };
  const cleared = ITEMS.slice(0, 4);
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, exact)), oneSheet(priceList(cleared, exact))).cards), ['Row removed · Sheet "Sheet1", row 6']);
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, exact)), oneSheet(priceList(cleared, shrunk))).cards), ['Row removed · Sheet "Sheet1", row 6']);
});

test('a range whose end inside the data was changed by hand is still a change: SUM(B2:B6) to SUM(B2:B7) after a row typed at row 7', () => {
  const sum = (to: number, v: number): CellSpec => ({ f: `SUM(B2:B${to})`, v });
  const total = ITEMS.reduce((s, [, p]) => s + p, 0);
  const before: CellSpec[][] = [['Item', 'Price', null, sum(6, total)], ...ITEMS.map(([i, p]): CellSpec[] => [i, p])];
  const after: CellSpec[][] = [['Item', 'Price', null, sum(7, total)], ...ITEMS.map(([i, p]): CellSpec[] => [i, p]), ['Clip', 0]];
  const cards = compareSheets(oneSheet(before), oneSheet(after)).cards;
  assert.deepEqual(lines(cards), ['Cell changed · Sheet "Sheet1", cell D1', 'Row added · Sheet "Sheet1", row 7']);
  const cell = cards.find((c) => c.label === 'Cell changed')!;
  if (cell.label === 'Cell changed') assert.deepEqual(cell.detail.formula, { old: 'SUM(B2:B6)', new: 'SUM(B2:B7)' });
});

test('a row inserted in the middle: one Row added, whether the program wrote B1001 or kept B1000', () => {
  // On 4c27236: B1001 gave one card, B1000 two (a Cell changed on MAX).
  const inserted = [...ITEMS.slice(0, 2), ['Clip', 2], ...ITEMS.slice(2)] as const;
  const wrote = { max: 'MAX(B2:B1001)', look: 'VLOOKUP("Pen",$A$1:$B$501,2,FALSE)' };
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(inserted, wrote))).cards), ['Row added · Sheet "Sheet1", row 4']);
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(inserted, PAST))).cards), ['Row added · Sheet "Sheet1", row 4']);
  // A row inserted in the middle and one under the list: B1001 (the middle only), B1002 (both inserted), or B1000.
  const both = [...inserted, ['Tape', 1]] as const;
  for (const to of [1000, 1001, 1002]) {
    const written = { max: `MAX(B2:B${to})`, look: 'VLOOKUP("Pen",$A$1:$B$500,2,FALSE)' };
    assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(both, written))).cards),
      ['Row added · Sheet "Sheet1", row 4', 'Row added · Sheet "Sheet1", row 8'], `B${to}`);
  }
  // A number no reading gives is a change.
  const wrong = { max: 'MAX(B2:B1003)', look: PAST.look };
  assert.deepEqual(lines(compareSheets(oneSheet(priceList(ITEMS, PAST)), oneSheet(priceList(both, wrong))).cards),
    ['Cell changed · Sheet "Sheet1", cell D1', 'Row added · Sheet "Sheet1", row 4', 'Row added · Sheet "Sheet1", row 8']);
});

test('a column typed at the right end: one Column added, and COUNTA($B2:$Z2) is the same formula in every row', () => {
  // On 4c27236: every row's formula was Cell changed ($AA read).
  const rows = (typed: boolean): CellSpec[][] => [
    ['Count', 'Name', 'City', ...(typed ? ['Note'] : [])],
    ...['Ann', 'Bo', 'Cy', 'Di'].map((name, k): CellSpec[] => [{ f: `COUNTA($B${k + 2}:$Z${k + 2})`, v: typed ? 3 : 2 }, name, `City ${k}`, ...(typed ? [`note ${k}`] : [])]),
  ];
  const cards = compareSheets(oneSheet(rows(false)), oneSheet(rows(true))).cards;
  // The results the program computed again are Cell changed (14.6), the formulas the same.
  assert.deepEqual(lines(cards), [
    'Column added · Sheet "Sheet1", column D',
    ...[2, 3, 4, 5].map((r) => `Cell changed · Sheet "Sheet1", cell A${r}`),
  ]);
  for (const card of cards.slice(1)) {
    assert.equal(card.label, 'Cell changed');
    if (card.label === 'Cell changed') assert.equal(card.detail.formula?.rewritten, undefined);
  }
});

test('a sheet striped down to row 30 with values down to row 10, and one row typed in row 11: one Row added, no Formatting changed', () => {
  // On 4c27236: 40 Formatting changed, because the stripes below row 11 were read as moved by one.
  const stripe = (r: number): CellSpec => ({ v: '', format: { fill: r % 2 === 0 ? '#DDDDDD' : '#FFFFFF' } });
  const sheet = (typed: boolean): CellSpec[][] => Array.from({ length: 30 }, (_, k): CellSpec[] => {
    const r = k + 1;
    const fill = { fill: r % 2 === 0 ? '#DDDDDD' : '#FFFFFF' };
    if (r <= 10 || (typed && r === 11)) return [{ v: `Item ${r}`, format: fill }, { v: r * 10, format: fill }];
    return [stripe(r), stripe(r)];
  });
  assert.deepEqual(lines(compareSheets(oneSheet(sheet(false)), oneSheet(sheet(true))).cards), ['Row added · Sheet "Sheet1", row 11']);
});

test('_xlfn. and _xlws. in front of a function are not part of the formula: XLOOKUP and _xlfn.XLOOKUP are the same', () => {
  // On 4c27236: Cell changed.
  const sheet = (formula: string): CellSpec[][] => [['Pen', 3, { f: formula, v: 3 }], ['Desk', 250]];
  const cards = (a: string, b: string): string[] => lines(compareSheets(oneSheet(sheet(a)), oneSheet(sheet(b))).cards);
  assert.deepEqual(cards('XLOOKUP("Pen",A1:A2,B1:B2)', '_xlfn.XLOOKUP("Pen",A1:A2,B1:B2)'), []);
  assert.deepEqual(cards('_xlfn._xlws.SORT(A1:B2)', 'SORT(A1:B2)'), []);
  // In a text in quotes it is part of the text.
  assert.deepEqual(cards('LEN("_xlfn.X")', 'LEN("X")'), ['Cell changed · Sheet "Sheet1", cell C1']);
  // Another function is another formula.
  assert.deepEqual(cards('XLOOKUP("Pen",A1:A2,B1:B2)', '_xlfn.XMATCH("Pen",A1:A2,B1:B2)'), ['Cell changed · Sheet "Sheet1", cell C1']);
});
