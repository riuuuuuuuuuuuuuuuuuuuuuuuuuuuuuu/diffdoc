// A formula is compared by its place (Stage 14 Part G1, commit 3 of the brief): the old formula is
// rewritten through the pairing of the rows, the columns and the sheets, and is the same when it
// equals the new one. Each case runs in the three notations: an XLSX and an XLS write A1 references
// with no "=", an ODS writes OpenFormula ("of:=[.B12]*2").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import type { SpreadsheetFormat } from '../model/file.ts';
import { compareSheets } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';
import { parseFormula, type Notation, type Reference } from './sheetFormulas.ts';

/** A card as one line, with its formula's texts when it has them. */
function line(card: ChangeCard): string {
  const old = 'oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '';
  const formula = card.label === 'Cell changed' ? card.detail.formula : undefined;
  const texts = formula ? ` · formula ${formula.old ?? '-'} => ${formula.new ?? '-'}${formula.rewritten !== undefined ? ` (rewritten ${formula.rewritten})` : ''}` : '';
  return `${card.label} · ${formatLocation(card.location)}${old}${texts}`;
}

const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);

/** The three notations, each with the formula as it writes it. */
interface Written { readonly xlsx: string; readonly ods: string; readonly xls?: string }

const NOTATIONS: readonly Notation[] = ['xlsx', 'xls', 'ods'];
const textIn = (w: Written, n: Notation): string => (n === 'ods' ? w.ods : n === 'xls' ? (w.xls ?? w.xlsx) : w.xlsx);

/** Rows 1 to 12 of a name and a number, then the row of the formula two rows below. */
const LIST: CellSpec[][] = Array.from({ length: 12 }, (_, k) => [`Item ${k + 1}`, (k + 1) * 10]);

/** The list with one row put in before row `at` (counted from 1). */
const insertAt = (rows: readonly CellSpec[][], at: number, row: CellSpec[]): CellSpec[][] => [...rows.slice(0, at - 1), row, ...rows.slice(at - 1)];
const removeAt = (rows: readonly CellSpec[][], at: number): CellSpec[][] => [...rows.slice(0, at - 1), ...rows.slice(at)];

/** The cards of an old list with a formula row and a new one, in a notation. */
function compareWith(n: Notation, oldRows: CellSpec[][], newRows: CellSpec[][]): string[] {
  return lines(compareSheets(oneSheet(oldRows, n as SpreadsheetFormat), oneSheet(newRows, n as SpreadsheetFormat)).cards);
}

/** A formula row: a label, then the formula with its stored value. */
const formulaRow = (label: string, f: string, v: number | string): CellSpec[] => [label, { v, f }];

test('B12*2 becomes B13*2 after a row is inserted above: the same formula, one Row added', () => {
  const old: Written = { xlsx: 'B12*2', ods: 'of:=[.B12]*2' };
  const now: Written = { xlsx: 'B13*2', ods: 'of:=[.B13]*2' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Double', textIn(old, n), 240)];
    const after = insertAt([...LIST, [], formulaRow('Double', textIn(now, n), 240)], 3, ['New', 5]);
    assert.deepEqual(compareWith(n, before, after), ['Row added · Sheet "Sheet1", row 3'], n);
  }
});

test('SUM(B2:B10) becomes SUM(B2:B11) after a row is inserted inside the range: the same formula', () => {
  const old: Written = { xlsx: 'SUM(B2:B10)', ods: 'of:=SUM([.B2:.B10])' };
  const now: Written = { xlsx: 'SUM(B2:B11)', ods: 'of:=SUM([.B2:.B11])' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Total', textIn(old, n), 540)];
    // The inserted row holds no number, so the stored result stays: only the formula is compared here.
    const after = insertAt([...LIST, [], formulaRow('Total', textIn(now, n), 540)], 5, ['Note']);
    assert.deepEqual(compareWith(n, before, after), ['Row added · Sheet "Sheet1", row 5'], n);
  }
});

test('a range that now covers a row inserted below it is a change', () => {
  const old: Written = { xlsx: 'SUM(B2:B10)', ods: 'of:=SUM([.B2:.B10])' };
  const now: Written = { xlsx: 'SUM(B2:B11)', ods: 'of:=SUM([.B2:.B11])' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Total', textIn(old, n), 540)];
    const after = insertAt([...LIST, [], formulaRow('Total', textIn(now, n), 540)], 11, ['Note']);
    assert.deepEqual(compareWith(n, before, after), [
      'Row added · Sheet "Sheet1", row 11',
      `Cell changed · Sheet "Sheet1", cell B15 · formula ${textIn(old, n)} => ${textIn(now, n)}`,
    ], n);
  }
});

test('a range whose last row was removed shrinks: the same formula', () => {
  const old: Written = { xlsx: 'SUM(B2:B10)', ods: 'of:=SUM([.B2:.B10])' };
  const now: Written = { xlsx: 'SUM(B2:B9)', ods: 'of:=SUM([.B2:.B9])' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Total', textIn(old, n), 540)];
    const after = removeAt([...LIST, [], formulaRow('Total', textIn(now, n), 540)], 10);
    assert.deepEqual(compareWith(n, before, after), ['Row removed · Sheet "Sheet1", row 10'], n);
  }
});

test('a reference to a removed cell, now #REF!, is a change, and the card keeps the three texts', () => {
  const old: Written = { xlsx: 'B5*2', ods: 'of:=[.B5]*2' };
  const now: Written = { xlsx: '#REF!*2', ods: 'of:=[.#REF!]*2' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Double', textIn(old, n), 100)];
    const after = removeAt([...LIST, [], ['Double', { v: { kind: 'error', error: '#REF!' }, f: textIn(now, n) }]], 5);
    const rewritten = n === 'ods' ? 'of:=#REF!*2' : '#REF!*2';
    assert.deepEqual(compareWith(n, before, after), [
      'Row removed · Sheet "Sheet1", row 5',
      `Cell changed · Sheet "Sheet1", cell B13 · formula ${textIn(old, n)} => ${textIn(now, n)} (rewritten ${rewritten})`,
    ], n);
  }
});

test('absolute and mixed references move with their cells, as a spreadsheet moves them on an insert', () => {
  const old: Written = { xlsx: '$B$1*B$1+$B1', ods: 'of:=[.$B$1]*[.B$1]+[.$B1]' };
  const now: Written = { xlsx: '$B$2*B$2+$B2', ods: 'of:=[.$B$2]*[.B$2]+[.$B2]' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Mixed', textIn(old, n), 30)];
    const after = insertAt([...LIST, [], formulaRow('Mixed', textIn(now, n), 30)], 1, ['Top', 1]);
    assert.deepEqual(compareWith(n, before, after), ['Row added · Sheet "Sheet1", row 1'], n);
  }
});

test('whole columns and whole rows move too: A:A after a column inserted before A, 1:3 after a row at the top', () => {
  const rows: CellSpec[][] = Array.from({ length: 6 }, (_, k) => [k + 1, `Name ${k + 1}`]);
  const cols: Written = { xlsx: 'SUM(A:A)', ods: 'of:=SUM([.A:.A])' };
  const colsNow: Written = { xlsx: 'SUM(B:B)', ods: 'of:=SUM([.B:.B])' };
  const rws: Written = { xlsx: 'SUM(1:3)', ods: 'of:=SUM([.1:.3])' };
  const rwsNow: Written = { xlsx: 'SUM(2:4)', ods: 'of:=SUM([.2:.4])' };
  for (const n of NOTATIONS) {
    const before = [...rows, [], [{ v: 21, f: textIn(cols, n) }, 'Total']];
    const after = [...rows, [], [{ v: 21, f: textIn(colsNow, n) }, 'Total']].map((r, k) => [k === 6 ? null : `x${k}`, ...r]);
    assert.deepEqual(compareWith(n, before, after), ['Column added · Sheet "Sheet1", column A'], n);
    const before2 = [...rows, [], [{ v: 6, f: textIn(rws, n) }, 'Rows']];
    const after2 = insertAt([...rows, [], [{ v: 6, f: textIn(rwsNow, n) }, 'Rows']], 1, ['Top']);
    assert.deepEqual(compareWith(n, before2, after2), ['Row added · Sheet "Sheet1", row 1'], n);
  }
});

/** A workbook of a Summary sheet with one formula and a few data sheets. */
function workbook(n: Notation, formula: string, data: Record<string, CellSpec[][]>, value: number) {
  return book({
    format: n as SpreadsheetFormat,
    sheets: [{ name: 'Summary', rows: [['Total', { v: value, f: formula }]] }, ...Object.entries(data).map(([name, rows]) => ({ name, rows }))],
  });
}

test('a reference to another sheet follows that sheet\'s rows, and a quoted name and a renamed sheet are read', () => {
  const data = LIST;
  const moved = insertAt(LIST, 1, ['Top', 1]);
  const cases: { name: string; renamed?: string; old: Written; now: Written }[] = [
    { name: 'Data', old: { xlsx: 'Data!B5*2', ods: 'of:=[$Data.B5]*2' }, now: { xlsx: 'Data!B6*2', ods: 'of:=[$Data.B6]*2' } },
    { name: 'My Data', old: { xlsx: "'My Data'!B5*2", ods: "of:=[$'My Data'.B5]*2" }, now: { xlsx: "'My Data'!B6*2", ods: "of:=[$'My Data'.B6]*2" } },
    { name: 'Data', renamed: 'Info', old: { xlsx: 'Data!B5*2', ods: 'of:=[$Data.B5]*2' }, now: { xlsx: 'Info!B6*2', ods: 'of:=[$Info.B6]*2' } },
  ];
  for (const n of NOTATIONS) {
    for (const c of cases) {
      const newName = c.renamed ?? c.name;
      const cards = lines(compareSheets(workbook(n, textIn(c.old, n), { [c.name]: data }, 100), workbook(n, textIn(c.now, n), { [newName]: moved }, 100)).cards);
      assert.deepEqual(cards, [
        ...(c.renamed ? [`Sheet renamed · Sheet "${newName}"`] : []),
        `Row added · Sheet "${newName}", row 1`,
      ], `${n} ${c.name}`);
    }
  }
});

test('a range of sheets keeps its ends, and a renamed first sheet is renamed in it', () => {
  const months = (first: string): Record<string, CellSpec[][]> => ({
    [first]: [['Jan', 1], ['a', 2]], Feb: [['Feb', 3], ['b', 4]], Mar: [['Mar', 5], ['c', 6]],
  });
  const old: Written = { xlsx: 'SUM(Jan:Mar!B2)', ods: 'of:=SUM([$Jan.B2:$Mar.B2])' };
  const now: Written = { xlsx: 'SUM(January:Mar!B2)', ods: 'of:=SUM([$January.B2:$Mar.B2])' };
  for (const n of NOTATIONS) {
    assert.deepEqual(lines(compareSheets(workbook(n, textIn(old, n), months('Jan'), 12), workbook(n, textIn(old, n), months('Jan'), 12)).cards), [], n);
    assert.deepEqual(lines(compareSheets(workbook(n, textIn(old, n), months('Jan'), 12), workbook(n, textIn(now, n), months('January'), 12)).cards),
      ['Sheet renamed · Sheet "January"'], n);
  }
});

test('a reference to a removed sheet is #REF!: a change', () => {
  for (const n of NOTATIONS) {
    const oldBook = workbook(n, n === 'ods' ? 'of:=[$Data.B5]*2' : 'Data!B5*2', { Data: LIST }, 100);
    const newBook = book({ format: n as SpreadsheetFormat, sheets: [{ name: 'Summary', rows: [['Total', { v: { kind: 'error', error: '#REF!' }, f: n === 'ods' ? 'of:=[$#REF!.B5]*2' : '#REF!*2' }]] }] });
    const cards = lines(compareSheets(oldBook, newBook).cards);
    assert.equal(cards.length, 2, n);
    assert.equal(cards[0], 'Cell changed · Sheet "Summary", cell B1 · formula '
      + `${n === 'ods' ? 'of:=[$Data.B5]*2' : 'Data!B5*2'} => ${n === 'ods' ? 'of:=[$#REF!.B5]*2' : '#REF!*2'} (rewritten ${n === 'ods' ? 'of:=#REF!*2' : '#REF!*2'})`, n);
    assert.equal(cards[1], 'Sheet removed · Sheet "Data"', n);
  }
});

test('a reference past the used area moves by the rows inserted above it', () => {
  const old: Written = { xlsx: 'B500*2+Z9', ods: 'of:=[.B500]*2+[.Z9]' };
  const now: Written = { xlsx: 'B501*2+Z10', ods: 'of:=[.B501]*2+[.Z10]' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Far', textIn(old, n), 0)];
    const after = insertAt([...LIST, [], formulaRow('Far', textIn(now, n), 0)], 1, ['Top', 1]);
    assert.deepEqual(compareWith(n, before, after), ['Row added · Sheet "Sheet1", row 1'], n);
    // Unchanged when nothing was inserted.
    assert.deepEqual(compareWith(n, before, before), [], n);
  }
});

test('a moved row whose formula points at its own row is one Row moved and no Cell changed', () => {
  const row = (i: number, n: Notation): CellSpec[] => [`Item ${i}`, i * 10, { v: i * 20, f: n === 'ods' ? `of:=[.B${i}]*2` : `B${i}*2` }];
  for (const n of NOTATIONS) {
    const before = Array.from({ length: 10 }, (_, k) => row(k + 1, n));
    // Item 3 goes to row 7; every row's formula points at its own row in the new file.
    const order = [1, 2, 4, 5, 6, 7, 3, 8, 9, 10];
    const after = order.map((item, k) => {
      const r = row(item, n);
      return [r[0], r[1], { v: item * 20, f: n === 'ods' ? `of:=[.B${k + 1}]*2` : `B${k + 1}*2` }];
    });
    assert.deepEqual(compareWith(n, before, after), ['Row moved · Sheet "Sheet1", row 7 from Sheet "Sheet1", row 3'], n);
  }
});

test('the text of the formula the same, but the rewritten old one not: a change with the three texts', () => {
  const old: Written = { xlsx: 'B12*2', ods: 'of:=[.B12]*2' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Double', textIn(old, n), 240)];
    // A row inserted above, and the formula still names row 12: it now points at another cell.
    const after = insertAt([...LIST, [], formulaRow('Double', textIn(old, n), 240)], 3, ['New', 5]);
    const rewritten = n === 'ods' ? 'of:=[.B13]*2' : 'B13*2';
    assert.deepEqual(compareWith(n, before, after), [
      'Row added · Sheet "Sheet1", row 3',
      `Cell changed · Sheet "Sheet1", cell B15 · formula ${textIn(old, n)} => ${textIn(old, n)} (rewritten ${rewritten})`,
    ], n);
  }
});

test('14.6: the same formula with another stored result is Cell changed', () => {
  const f: Written = { xlsx: 'SUM(B1:B12)', ods: 'of:=SUM([.B1:.B12])' };
  for (const n of NOTATIONS) {
    const before = [...LIST, [], formulaRow('Total', textIn(f, n), 780)];
    const after = [...LIST, [], formulaRow('Total', textIn(f, n), 790)];
    const cards = compareSheets(oneSheet(before, n as SpreadsheetFormat), oneSheet(after, n as SpreadsheetFormat)).cards;
    assert.deepEqual(lines(cards), [`Cell changed · Sheet "Sheet1", cell B14 · formula ${textIn(f, n)} => ${textIn(f, n)}`], n);
    assert.equal(cards[0]!.oldValue, '780');
    assert.equal(cards[0]!.newValue, '790');
  }
});

test('what is not a reference stays as written across an insert: a text, a name, a table\'s column, another workbook', () => {
  const cases: { old: Written; now: Written; same: boolean }[] = [
    { old: { xlsx: '"B12"&B12', ods: 'of:="B12"&[.B12]' }, now: { xlsx: '"B12"&B13', ods: 'of:="B12"&[.B13]' }, same: true },
    { old: { xlsx: '"B12"&B12', ods: 'of:="B12"&[.B12]' }, now: { xlsx: '"B13"&B13', ods: 'of:="B13"&[.B13]' }, same: false },
    { old: { xlsx: 'TAX_RATE*B12', xls: 'TAX2026*B12', ods: 'of:=TAX2026*[.B12]' }, now: { xlsx: 'TAX_RATE*B13', xls: 'TAX2026*B13', ods: 'of:=TAX2026*[.B13]' }, same: true },
    { old: { xlsx: 'LOG10(B12)', ods: 'of:=LOG10([.B12])' }, now: { xlsx: 'LOG10(B13)', ods: 'of:=LOG10([.B13])' }, same: true },
    { old: { xlsx: 'SUM(Table1[Price])', ods: 'of:=SUM(Table1)' }, now: { xlsx: 'SUM(Table1[Price])', ods: 'of:=SUM(Table1)' }, same: true },
    { old: { xlsx: '[Budget.xlsx]Sheet1!B12', ods: "of:=['Budget.ods'#$Sheet1.B12]" }, now: { xlsx: '[Budget.xlsx]Sheet1!B12', ods: "of:=['Budget.ods'#$Sheet1.B12]" }, same: true },
    { old: { xlsx: '[Budget.xlsx]Sheet1!B12', ods: "of:=['Budget.ods'#$Sheet1.B12]" }, now: { xlsx: '[Budget.xlsx]Sheet1!B13', ods: "of:=['Budget.ods'#$Sheet1.B13]" }, same: false },
  ];
  for (const n of NOTATIONS) {
    for (const c of cases) {
      const before = [...LIST, [], formulaRow('F', textIn(c.old, n), 1)];
      const after = insertAt([...LIST, [], formulaRow('F', textIn(c.now, n), 1)], 3, ['New', 5]);
      const cards = compareWith(n, before, after);
      assert.equal(cards.length, c.same ? 1 : 2, `${n} ${textIn(c.old, n)} => ${textIn(c.now, n)}: ${cards.join(' / ')}`);
    }
  }
});

test('an XLS formula kept as its tokens (14.73) is compared as it is', () => {
  const before = [...LIST, [], formulaRow('Codes', '1e0c00', 1)];
  assert.deepEqual(compareWith('xls', before, before), []);
  const after = insertAt([...LIST, [], formulaRow('Codes', '1e0c00', 1)], 3, ['New', 5]);
  assert.deepEqual(compareWith('xls', before, after), ['Row added · Sheet "Sheet1", row 3']);
  const other = [...LIST, [], formulaRow('Codes', '1e0d00', 1)];
  assert.deepEqual(compareWith('xls', before, other), ['Cell changed · Sheet "Sheet1", cell B14 · formula 1e0c00 => 1e0d00']);
});

// ---------------------------------------------------------------------------
// The reading itself: which pieces are references.

const refs = (text: string, n: Notation): string[] =>
  parseFormula(text, n).pieces.filter((p): p is Reference => typeof p !== 'string').map((p) => p.text);

test('the references a formula holds, and what is not one', () => {
  assert.deepEqual(refs('LOG10(B1)', 'xlsx'), ['B1']);
  assert.deepEqual(refs('TAX2026*B1', 'xls'), ['B1'], 'TAX is past IV, the last column of an XLS');
  assert.deepEqual(refs('TAX2026*B1', 'xlsx'), ['TAX2026', 'B1'], 'an XLSX reads TAX2026 as the cell in column 13,570, as Excel does');
  assert.deepEqual(refs('TAX_RATE*B1', 'xlsx'), ['B1']);
  assert.deepEqual(refs('of:=TAX2026*[.B1]', 'ods'), ['[.B1]']);
  assert.deepEqual(refs('"B12"&A1', 'xlsx'), ['A1']);
  assert.deepEqual(refs('of:="[.B12]"&[.A1]', 'ods'), ['[.A1]']);
  assert.deepEqual(refs('SUM(Table1[Price])+[@Price]*B1', 'xlsx'), ['B1']);
  assert.deepEqual(refs('SUM(Table1[[#This Row],[Price]])', 'xlsx'), []);
  assert.deepEqual(refs('[Budget.xlsx]Sheet1!A1+B1', 'xlsx'), ['B1']);
  assert.deepEqual(refs("'[Budget.xlsx]Sheet 1'!A1+B1", 'xlsx'), ['B1']);
  assert.deepEqual(refs("of:=['Budget2025.ods'#$Sheet1.A1]+[.B1]", 'ods'), ['[.B1]']);
  assert.deepEqual(refs('#REF!+B1', 'xlsx'), ['B1']);
  assert.deepEqual(refs('1e0100', 'xls'), []);
  assert.deepEqual(refs('Sheet1!A1:B2', 'xlsx'), ['Sheet1!A1:B2']);
  assert.deepEqual(refs("SUM('My Sheet'!$B$2:C9)", 'xlsx'), ["'My Sheet'!$B$2:C9"]);
  assert.deepEqual(refs('SUM(A:C)+SUM($1:3)', 'xlsx'), ['A:C', '$1:3']);
  assert.deepEqual(refs("of:=SUM([.A:.C])+[$'Sheet 2'.A1:.B9]", 'ods'), ['[.A:.C]', "[$'Sheet 2'.A1:.B9]"]);
  assert.deepEqual(refs('XFD1048576+XFE1', 'xlsx'), ['XFD1048576'], 'XFE is past the last column');
  assert.deepEqual(refs('IV65536+IW1+A65537', 'xls'), ['IV65536']);
  const range = parseFormula('Sheet1:Sheet3!A1', 'xlsx').pieces[0] as Reference;
  assert.deepEqual(range.sheet, { first: 'Sheet1', last: 'Sheet3' });
  const mixed = parseFormula('$B$1+B$1+$B1', 'xlsx').pieces.filter((p): p is Reference => typeof p !== 'string');
  assert.deepEqual(mixed.map((r) => [r.start.columnAbsolute, r.start.rowAbsolute]), [[true, true], [false, true], [true, false]]);
});
