// The XLSX reader (Stage 14 Part C, docs/STAGE14_PLAN.md, the plan's Part C and the owner's answers
// of 2026-12-16 and 2026-12-17): what a workbook becomes in the shared language, the six kinds of
// part it asks for, and every bound and hostile shape.
//
// The files are built by hand (fixture.ts), so the reader is tested on packages no library wrote.
// The plan's real files are not in the repository; they are read by a proof run from /tmp, whose
// output is in review-shots/s14-c/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readXlsx } from './read.ts';
import { buildXlsx, rows } from './fixture.ts';
import { walkSheet } from './cells.ts';
import { BUILT_IN_NUMBER_FORMATS, NO_STYLES, looksLikeDate } from './styles.ts';
import { openPackage } from '../docx/package.ts';
import { buildZip } from '../docx/fixture.ts';
import { buildContainer } from '../doc/containerFixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { checkFiles } from '../../intake/intake.ts';
import { sameMoment } from '../../compare/sheetDates.ts';
import { cellLook, sameLook } from '../../compare/sheetLook.ts';
import type { CellFormat, SheetCell, SheetModel } from '../../model/sheet.ts';

/** The message a reader refuses with, or "read" when it reads. */
function outcome(run: () => unknown): string {
  try { run(); return 'read'; } catch (error) {
    if (error instanceof ReadRefusal) return error.refusal;
    throw error;
  }
}
const UNSAFE = MESSAGES.unsafe;
const DAMAGED = MESSAGES.damaged;

/** A style table: the default style (nothing), a bold italic red Arial on yellow with a border, and a date format. */
const STYLES = '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>'
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
  + '<font><b/><i/><sz val="12"/><color rgb="FFFF0000"/><name val="Arial"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="2"><border><left/><right/><top/><bottom/></border>'
  + '<border><left style="thin"><color rgb="FF000000"/></left><right style="thin"/></border></borders>'
  + '<cellXfs count="3">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="1" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'
  + '</cellXfs>';

const cellOf = (model: SheetModel, sheet: number, row: number, column: number): SheetCell | undefined =>
  model.workbook.sheets[sheet]!.cells.find((cell) => cell.row === row && cell.column === column);

// ---------------------------------------------------------------------------
// What a workbook becomes

test('a small workbook is read into the shared language', () => {
  const bytes = buildXlsx({
    sharedStrings: '<si><t>Total</t></si><si><t>Ada</t></si>',
    styles: STYLES,
    sheets: [
      {
        name: 'Sales',
        xml: rows([
          [1, '<c r="A1" t="s"><v>0</v></c><c r="B1"><v>1400</v></c>'],
          [2, '<c r="A2" t="s"><v>1</v></c><c r="B2" t="b"><v>1</v></c><c r="C2" t="e"><v>#NAME?</v></c>'],
          [3, '<c r="A3"><f>SUM(B1:B2)</f><v>1400</v></c><c r="B3" s="2"><v>40575</v></c>'],
          // B4 is empty with a format (a cell); C4 is empty with no format (not a cell).
          [4, '<c r="A4" t="inlineStr"><is><t>inline</t></is></c><c r="B4" s="1"/><c r="C4"/>'],
        ]),
      },
      { name: 'Empty', xml: '<sheetData/>' },
    ],
  });
  const model = readXlsx(bytes, 'book.xlsx');
  assert.equal(model.kind, 'sheet');
  assert.equal(model.format, 'xlsx');
  assert.deepEqual(model.workbook.details, { name: 'book.xlsx', sizeBytes: bytes.length, format: 'xlsx' });
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.position]), [['Sales', 1], ['Empty', 2]]);

  const sales = model.workbook.sheets[0]!;
  assert.equal(sales.cells.length, 9);
  assert.deepEqual(sales.range, { rows: 4, columns: 3 });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'Total' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'number', number: 1400 });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'text', text: 'Ada' });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'boolean', boolean: true });
  assert.deepEqual(cellOf(model, 0, 2, 3)!.value, { kind: 'error', error: '#NAME?' });
  // The formula is kept as the file stores it, and the value beside it is the one the file stored.
  assert.deepEqual(cellOf(model, 0, 3, 1)!.value, { kind: 'number', number: 1400 });
  assert.equal(cellOf(model, 0, 3, 1)!.formula, 'SUM(B1:B2)');
  // A number shown as a date is the serial the file stored, never converted.
  assert.deepEqual(cellOf(model, 0, 3, 2)!.value, { kind: 'date', stored: '40575' });
  assert.deepEqual(cellOf(model, 0, 4, 1)!.value, { kind: 'text', text: 'inline' });
  assert.deepEqual(cellOf(model, 0, 4, 2)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 4, 3), undefined, 'an empty cell with no format is not a cell');
  // A cell with a value and no format has no format at all.
  assert.equal(cellOf(model, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 1)!.formula, undefined);

  // A sheet with no cell has no range.
  assert.deepEqual(model.workbook.sheets[1]!.cells, []);
  assert.equal(model.workbook.sheets[1]!.range, undefined);
});

test('styles are resolved once: a cell holds the format of its style, and every cell of a style shares one object', () => {
  const bytes = buildXlsx({
    styles: STYLES,
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" s="1"><v>1</v></c><c r="B1" s="1"><v>2</v></c><c r="C1" s="2"><v>3</v></c>'], [2, '<c r="A2" s="0"><v>4</v></c>']]) }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  const expected: CellFormat = {
    bold: true, italic: true, font: 'Arial', size: 12, colour: '#FF0000',
    fill: '#FFFF00', border: 'left:thin#000000 right:thin', alignment: 'centre',
  };
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, expected);
  assert.equal(cellOf(model, 0, 1, 1)!.format, cellOf(model, 0, 1, 2)!.format, 'one format object for one style');
  assert.deepEqual(cellOf(model, 0, 1, 3)!.format, { numberFormat: 'yyyy-mm-dd' });
  // A style that sets nothing is no format: the cell has none.
  assert.equal(cellOf(model, 0, 2, 1)!.format, undefined);
});

test('the shared-string table is read: rich text runs are joined and a phonetic run is left out', () => {
  const bytes = buildXlsx({
    sharedStrings: '<si><t>plain</t></si>'
      + '<si><r><t>Hello</t></r><r><t xml:space="preserve"> world</t></r><rPh sb="0" eb="5"><t>furigana</t></rPh></si>'
      + '<si><t>caf&#233;</t></si>',
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>']]) }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'plain' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'text', text: 'Hello world' });
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'text', text: 'café' });
});

// ---------------------------------------------------------------------------
// Shared formulas (the owner's answer of 2026-12-24, 14.62): what LibreOffice 26.2 shows for each
// case was measured on hand-written files (review-shots/s14-e-round7.md).

/** Text for an XML element's content. */
const xmlText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A cell that gives the text of a shared formula; its range is the cell itself unless one is named. */
const giving = (address: string, si: number | string, text: string, ref = address): string =>
  `<c r="${address}"><f t="shared" ref="${ref}" si="${si}">${xmlText(text)}</f></c>`;
/** A cell that shares a formula and writes no text of its own. */
const sharing = (address: string, si: number | string): string => `<c r="${address}"><f t="shared" si="${si}"/></c>`;

/** The row and the column of an address ("B7" is row 7, column 2). */
function placeOf(address: string): [number, number] {
  const found = /^([A-Z]+)(\d+)$/.exec(address)!;
  let column = 0;
  for (const letter of found[1]!) column = column * 26 + letter.charCodeAt(0) - 64;
  return [Number(found[2]), column];
}

/** A sheet of cells, written row by row in the order of their places. */
function sheetOf(cells: readonly string[]): string {
  const byRow = new Map<number, { column: number; xml: string }[]>();
  for (const xml of cells) {
    const [row, column] = placeOf(/r="([A-Z]+\d+)"/.exec(xml)![1]!);
    const list = byRow.get(row) ?? [];
    list.push({ column, xml });
    byRow.set(row, list);
  }
  return rows([...byRow.entries()].sort(([a], [b]) => a - b)
    .map(([row, list]) => [row, list.sort((x, y) => x.column - y.column).map((cell) => cell.xml).join('')] as const));
}

const formulaAt = (model: SheetModel, address: string, sheet = 0): string | undefined => {
  const [row, column] = placeOf(address);
  return cellOf(model, sheet, row, column)?.formula;
};

/**
 * Each shared text in a cell of its own with an index of its own, the cells that share it, and the
 * formula each cell must have: the formulas the reader gives, beside the ones expected.
 */
function sharedCases(cases: readonly (readonly [string, string, readonly (readonly [string, string])[]])[]): { actual: string[][]; expected: string[][] } {
  const cells: string[] = [];
  const expected: string[][] = [];
  cases.forEach(([address, text, followers], si) => {
    cells.push(giving(address, si, text));
    expected.push([address, text]);
    for (const [follower, formula] of followers) {
      cells.push(sharing(follower, si));
      expected.push([follower, formula]);
    }
  });
  const model = readXlsx(buildXlsx({ sheets: [{ name: 'Sheet1', xml: sheetOf(cells) }] }), 's.xlsx');
  return { actual: expected.map(([address]) => [address!, formulaAt(model, address!) ?? '(no formula)']), expected };
}

test('14.62: a cell that shares a formula keeps its own full formula, the shared text with its relative references moved to it', () => {
  const bytes = buildXlsx({
    sheets: [{
      name: 'S',
      xml: rows([
        [2, '<c r="A2"><v>40575</v></c><c r="B2"><f>WORKDAY(A2,5)</f><v>40582</v></c>'],
        [3, '<c r="A3"><v>40576</v></c><c r="B3"><f t="shared" ref="B3:B4" si="0">WORKDAY(A3,5)</f><v>40583</v></c>'],
        [4, '<c r="A4"><v>40577</v></c><c r="B4"><f t="shared" si="0"/><v>40584</v></c>'],
      ]),
    }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  assert.equal(cellOf(model, 0, 2, 2)!.formula, 'WORKDAY(A2,5)');
  assert.equal(cellOf(model, 0, 3, 2)!.formula, 'WORKDAY(A3,5)');
  // B4 stores only the index of the formula it shares: it has the shared text moved one row down.
  // Nothing is calculated, and the value beside it is the one the file stored.
  assert.equal(cellOf(model, 0, 4, 2)!.formula, 'WORKDAY(A4,5)');
  assert.deepEqual(cellOf(model, 0, 4, 2)!.value, { kind: 'number', number: 40584 });
});

test('14.62: the distance is counted from the cell that holds the shared text; a cell before it, or outside its range, still has the formula', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: sheetOf([
        giving('C3', 0, 'A3*2', 'C3:C6'), sharing('C1', 0), sharing('C2', 0), sharing('C4', 0), sharing('C8', 0), sharing('E3', 0),
        // The text in the middle of its range: D1 and D2 come before it in the file.
        giving('D3', 1, 'A3+1', 'D1:D6'), sharing('D1', 1), sharing('D2', 1), sharing('D4', 1),
        // B7 is in the same row, three columns to the left: A7 moved three columns left is off the sheet.
        giving('E7', 2, 'A7-1', 'E7:E8'), sharing('B7', 2), sharing('E8', 2),
      ]),
    }],
  }), 's.xlsx');
  assert.deepEqual(
    ['C1', 'C2', 'C3', 'C4', 'C8', 'E3', 'D1', 'D2', 'D3', 'D4', 'E7', 'B7', 'E8'].map((address) => formulaAt(model, address)),
    ['A1*2', 'A2*2', 'A3*2', 'A4*2', 'A8*2', 'C3*2', 'A1+1', 'A2+1', 'A3+1', 'A4+1', 'A7-1', '#REF!-1', 'A8-1'],
  );
});

test('14.62: a cell that shares a formula and writes a text of its own has the shared formula', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: sheetOf([
        giving('B1', 0, 'A1*2', 'B1:B3'),
        '<c r="B2"><f t="shared" si="0">A2+100</f></c>',
        // A range and a text of its own, for an index B1 already gave: B1's text still wins.
        '<c r="B3"><f t="shared" ref="B3:B3" si="0">A3+100</f></c>',
      ]),
    }],
  }), 's.xlsx');
  assert.deepEqual(['B1', 'B2', 'B3'].map((address) => formulaAt(model, address)), ['A1*2', 'A2*2', 'A3*2']);
});

test('14.62: when one sheet gives the same index twice the first text is used for all, and another sheet has its own', () => {
  const model = readXlsx(buildXlsx({
    sheets: [
      {
        name: 'Sheet1',
        xml: sheetOf([
          giving('B1', 0, 'A1*2', 'B1:B3'), sharing('B2', 0), sharing('B3', 0),
          giving('B5', 0, 'A5+1000', 'B5:B7'), sharing('B6', 0), sharing('B7', 0),
        ]),
      },
      { name: 'Sheet2', xml: sheetOf([giving('B1', 0, 'A1-1', 'B1:B2'), sharing('B2', 0)]) },
    ],
  }), 's.xlsx');
  assert.deepEqual(['B1', 'B2', 'B3', 'B5', 'B6', 'B7'].map((address) => formulaAt(model, address)),
    ['A1*2', 'A2*2', 'A3*2', 'A5*2', 'A6*2', 'A7*2']);
  assert.deepEqual(['B1', 'B2'].map((address) => formulaAt(model, address, 1)), ['A1-1', 'A2-1']);
});

test('14.62: a cell that names an index no cell gives a text for, or that names none, keeps what it writes and is never damaged', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: sheetOf([
        '<c r="B1"><f t="shared" si="7">A1*3</f></c>',
        '<c r="B2"><f t="shared">A2*3</f></c>',
        sharing('B3', 8),
        '<c r="B4"><f t="shared"/></c>',
        // A range that does not hold its own cell gives no text.
        '<c r="B5"><f t="shared" ref="C1:C2" si="9">A5*3</f></c>', sharing('B6', 9),
        '<c r="C6"><f t="shared" si="x">A6*3</f></c>',
        '<c r="C7"><f t="shared" si="-1">A7*3</f></c>',
        '<c r="C8"><f t="shared" ref="nonsense" si="5">A8*3</f></c>', sharing('C9', 5),
      ]),
    }],
  }), 's.xlsx');
  assert.deepEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'C6', 'C7', 'C8', 'C9'].map((address) => formulaAt(model, address)),
    ['A1*3', 'A2*3', '', '', 'A5*3', '', 'A6*3', 'A7*3', 'A8*3', '']);
});

test('14.62: what an index and a range may be: "00" and "+0" name 0, a range may be one cell, its two ends the other way round, in small letters or with dollars', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: sheetOf([
        giving('B1', 0, 'A1*2', 'B1:B2'), sharing('B2', '00'), '<c r="B8"><f t="shared" si="+0">A8*8</f></c>',
        giving('B6', 6, 'A6*6', 'B6'), sharing('B7', 6),
        giving('K2', 20, 'A2*3', 'K3:K1'), sharing('K3', 20),
        giving('L2', 21, 'A2*4', 'l2:l3'), sharing('L3', 21),
        giving('M2', 22, 'A2*5', '$M$2:$M$3'), sharing('M3', 22),
      ]),
    }],
  }), 's.xlsx');
  assert.deepEqual(['B2', 'B8', 'B7', 'K3', 'L3', 'M3'].map((address) => formulaAt(model, address)),
    ['A2*2', 'A8*2', 'A7*6', 'A3*3', 'A3*4', 'A3*5']);
});

test('14.62: how a reference moves: the relative parts move, the absolute ones do not, a whole row moves by rows and a whole column by columns', () => {
  const { actual, expected } = sharedCases([
    ['B5', 'A5*2+$A5+A$5+$A$5', [['C5', 'B5*2+$A5+B$5+$A$5'], ['B6', 'A6*2+$A6+A$5+$A$5']]],
    ['D5', 'SUM(5:5)', [['D6', 'SUM(6:6)'], ['E5', 'SUM(5:5)']]],
    ['F5', 'SUM(A:A)', [['G5', 'SUM(B:B)'], ['F6', 'SUM(A:A)']]],
    ['H5', 'SUM($5:6)', [['H6', 'SUM($5:7)'], ['I5', 'SUM($5:6)']]],
    ['J5', 'SUM(A5:B$7)', [['J6', 'SUM(A6:B$7)'], ['K5', 'SUM(B5:C$7)']]],
    ['L5', 'SUM($A:B)', [['M5', 'SUM($A:C)']]],
    ['N5', 'Sheet2!A5+Sheet2!$A$5', [['O6', 'Sheet2!B6+Sheet2!$A$5']]],
    // A part the move does not change is kept as the file writes it; a part it changes is in capitals.
    ['P5', 'a5*2+$a$5', [['Q6', 'B6*2+$a$5']]],
    ['R5', 'SUM(A1:A3 A2:B2)', [['S6', 'SUM(B2:B4 B3:C3)']]],
    ['T5', 'SUM(Sheet2!A5:B6)', [['U6', 'SUM(Sheet2!B6:C7)']]],
    ['V5', 'A5+A5+A5', [['W6', 'B6+B6+B6']]],
    ['X5', 'SUM(Sheet1:Sheet2!A1)', [['Y6', 'SUM(Sheet1:Sheet2!B2)']]],
    ['Z5', 'SUM(A1#)', [['AA6', 'SUM(B2#)']]],
    ['AB5', 'SUM5+LOG10', [['AC6', 'SUN6+LOH11']]],
    ['AD5', '$A$1:A2', [['AE6', '$A$1:B3']]],
    ['AF5', 'A1:B2:C3', [['AG6', 'B2:C3:D4']]],
  ]);
  assert.deepEqual(actual, expected);
  // The two ends of a range are never put in another order.
  const crossing = sharedCases([
    ['B5', 'SUM(A5:A$7)', [['B9', 'SUM(A9:A$7)']]],
    ['E1', 'SUM($C1:D1)', [['C2', 'SUM($C2:B2)']]],
    ['F5', 'SUM(A5:B$7)', [['G10', 'SUM(B10:C$7)']]],
    ['H5', 'SUM(5:$7)', [['H9', 'SUM(9:$7)']]],
    ['I1', 'SUM($C:D)', [['G2', 'SUM($C:B)']]],
  ]);
  assert.deepEqual(crossing.actual, crossing.expected);
});

test('14.62: a reference a move takes off the sheet is written "#REF!" whole, with the name of its sheet', () => {
  const { actual, expected } = sharedCases([
    ['B5', 'XFD5+1', [['C5', '#REF!+1']]],
    ['B6', 'A6+1', [['A6', '#REF!+1']]],
    ['B2', 'A1+1', [['B1', '#REF!+1']]],
    ['C10', 'SUM(A10:XFD10)', [['D10', 'SUM(#REF!)']]],
    ['C11', 'SUM(A11:B11)', [['B11', 'SUM(#REF!)']]],
    ['C20', 'SUM(XFD:XFD)', [['D20', 'SUM(#REF!)']]],
    ['C30', 'SUM(1048576:1048576)', [['C31', 'SUM(#REF!)']]],
    ['C40', 'Sheet2!XFD1', [['D40', '#REF!']]],
    ['C50', '$XFD$5+XFD$5', [['D50', '$XFD$5+#REF!']]],
    ['C60', 'XFC5+1', [['D60', 'XFD5+1']]],
    ['C70', 'A1048576+1', [['C71', '#REF!+1']]],
    ['E5', "'A1 B2'!XFD5+1", [['F5', '#REF!+1']]],
    ['E8', 'SUM(Sheet1:Sheet2!XFD1)', [['F8', 'SUM(#REF!)']]],
    ['E9', 'SUM(XFC:XFD)', [['F9', 'SUM(#REF!)']]],
    ['G10', 'SUM(A:B)', [['F10', 'SUM(#REF!)']]],
    // A workbook outside the file: the same rule (LibreOffice spells these its own way: round 7's report).
    ['E6', '[1]Sheet1!XFD1+1', [['F6', '#REF!+1']]],
  ]);
  assert.deepEqual(actual, expected);
});

test('14.62: what is never moved: a string, a sheet name in quotes, a function, a defined name, a number, an error and what stands in brackets', () => {
  const texts: [string, string][] = [
    ['"A1"&A1', '"A1"&B2'],
    ['"say ""A1"" now"&A1', '"say ""A1"" now"&B2'],
    ["'A1 B2'!A5+A1", "'A1 B2'!B6+B2"],
    ["'it''s A1'!A5+A1", "'it''s A1'!B6+B2"],
    ['LOG10(A1)+A1', 'LOG10(B2)+B2'],
    ['ATAN2(A1,B1)', 'ATAN2(B2,C2)'],
    ['BIN2DEC("101")+A1', 'BIN2DEC("101")+B2'],
    ['rate_A1*A1', 'rate_A1*B2'],
    ['_A1+A1', '_A1+B2'],
    ['A1.x+A1', 'A1.x+B2'],
    ['1E5+A1', '1E5+B2'],
    ['#REF!+A1', '#REF!+B2'],
    ['SUM(Table1[Val])+A1', 'SUM(Table1[Val])+B2'],
    ['SUM(Table1[[#This Row],[Val]])+A1', 'SUM(Table1[[#This Row],[Val]])+B2'],
    ['[1]Sheet1!A1+A1', '[1]Sheet1!B2+B2'],
    ['TRUE+A1', 'TRUE+B2'],
    ['IF(A1>0,"B2",C3)', 'IF(B2>0,"B2",D4)'],
    // A column past XFD or a row past 1,048,576 is a name, not a reference.
    ['XFE1+A1048577+A1', 'XFE1+A1048577+B2'],
  ];
  // Each text at B<n>, the cell that shares it one row down and one column right.
  const { actual, expected } = sharedCases(texts.map(([text, moved], k) => [`B${10 + 2 * k}`, text, [[`C${11 + 2 * k}`, moved]]] as const));
  assert.deepEqual(actual, expected);
});

test("14.62, the reviewer's case: typing over B1 of a formula shared by B1:B4 leaves B2, B3 and B4 with the same formulas", () => {
  const before = readXlsx(buildXlsx({
    sheets: [{ name: 'S', xml: sheetOf([giving('B1', 0, 'A1*2', 'B1:B4'), sharing('B2', 0), sharing('B3', 0), sharing('B4', 0)]) }],
  }), 'before.xlsx');
  // Excel writes the text again at B2 when B1 no longer holds it.
  const after = readXlsx(buildXlsx({
    sheets: [{ name: 'S', xml: sheetOf(['<c r="B1"><v>99</v></c>', giving('B2', 0, 'A2*2', 'B2:B4'), sharing('B3', 0), sharing('B4', 0)]) }],
  }), 'after.xlsx');
  const formulas = (model: SheetModel) => ['B2', 'B3', 'B4'].map((address) => formulaAt(model, address));
  assert.deepEqual(formulas(before), ['A2*2', 'A3*2', 'A4*2']);
  assert.deepEqual(formulas(after), formulas(before));
  assert.equal(formulaAt(after, 'B1'), undefined);
});

test('14.62: a shared text in a cell a merged range covers still gives the text, because the formulas are written before the covered cells are dropped', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: sheetOf([giving('C1', 0, 'A1*2', 'C1:C3'), sharing('C2', 0), sharing('C3', 0)])
        + '<mergeCells count="1"><mergeCell ref="B1:C1"/></mergeCells>',
    }],
  }), 's.xlsx');
  assert.equal(formulaAt(model, 'C1'), undefined, 'C1 is covered by B1:C1 and is not a cell');
  assert.deepEqual(['C2', 'C3'].map((address) => formulaAt(model, address)), ['A2*2', 'A3*2']);
});

test('14.62 with 14.59: a place written twice keeps the formula of the last value written there, shared or not', () => {
  const model = readXlsx(buildXlsx({
    sheets: [{
      name: 'S',
      xml: rows([
        [2, giving('B2', 0, 'A2*2', 'B2:B5').replace('</c>', '<v>4</v></c>')],
        [3, '<c r="B3"><f t="shared" si="0"/><v>6</v></c>'],
        [4, '<c r="B4"><f t="shared" si="0"/><v>8</v></c>'],
        [5, '<c r="B5"><v>9</v></c>'],
        // Written again: B3 as a value with no formula, B4 as an empty cell, B5 as a cell that shares the formula.
        [3, '<c r="B3"><v>7</v></c>'],
        [4, '<c r="B4"/>'],
        [5, '<c r="B5"><f t="shared" si="0"/><v>10</v></c>'],
      ]),
    }],
  }), 's.xlsx');
  assert.equal(formulaAt(model, 'B3'), undefined);
  assert.deepEqual(cellOf(model, 0, 3, 2)!.value, { kind: 'number', number: 7 });
  assert.equal(formulaAt(model, 'B4'), 'A4*2', 'an empty record never removes a formula');
  assert.equal(formulaAt(model, 'B5'), 'A5*2');
  assert.deepEqual(cellOf(model, 0, 5, 2)!.value, { kind: 'number', number: 10 });
});

test('14.62: the characters the shared formulas of one file write out are counted before they are built, and a file over LIMITS.zipUnpackedBytes is unsafe', () => {
  // One long text that never moves, shared down a column: every cell writes it out again.
  const text = `"${'x'.repeat(100_000)}"`;
  const fits = Math.floor(LIMITS.zipUnpackedBytes / text.length);
  const column = (cells: number) => sheetOf([giving('A1', 0, text, `A1:A${cells}`), ...Array.from({ length: cells - 1 }, (_, k) => sharing(`A${k + 2}`, 0))]);
  const atBound = buildXlsx({ sheets: [{ name: 'S', xml: column(fits) }] });
  assert.equal(outcome(() => readXlsx(atBound, 's.xlsx')), 'read');
  const model = readXlsx(atBound, 's.xlsx');
  assert.equal(formulaAt(model, `A${fits}`), text);
  assert.equal(outcome(() => readXlsx(buildXlsx({ sheets: [{ name: 'S', xml: column(fits + 1) }] }), 's.xlsx')), UNSAFE);
  // The bound is the file's: two sheets that each fit, but not together, are over it.
  const half = Math.ceil((fits + 1) / 2);
  assert.equal(outcome(() => readXlsx(buildXlsx({ sheets: [{ name: 'S', xml: column(half) }] }), 's.xlsx')), 'read');
  assert.equal(outcome(() => readXlsx(buildXlsx({ sheets: [{ name: 'S', xml: column(half) }, { name: 'T', xml: column(half) }] }), 's.xlsx')), UNSAFE);
});

test('a formula with no stored value is a cell with no value; a cell of type "str" keeps the text the file stored', () => {
  const bytes = buildXlsx({
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><f>1+1</f></c><c r="B1" t="str"><f>CONCAT("a","b")</f><v>ab</v></c><c r="C1" t="d"><v>2026-12-16</v></c>']]) }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 1, 1)!.formula, '1+1');
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'text', text: 'ab' });
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'date', stored: '2026-12-16' });
});

test('a merged range is read as one cell in its top-left corner', () => {
  const bytes = buildXlsx({
    styles: STYLES,
    sheets: [{
      name: 'S',
      xml: rows([[1, '<c r="A1" t="inlineStr"><is><t>Title</t></is></c><c r="B1" s="1"/><c r="C1"><v>7</v></c>'],
        [2, '<c r="A2" s="1"/><c r="B2" s="1"/>']])
        + '<mergeCells count="1"><mergeCell ref="A1:B2"/></mergeCells>',
    }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  // A1 is the corner and stays; B1, A2 and B2 are covered by the range and are not cells of the model.
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), [[1, 1], [1, 3]]);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'Title' });
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1, columns: 3 });
});

test('a Strict Open XML workbook is read: both relationship types and both r:id namespaces', () => {
  const bytes = buildXlsx({
    strict: true,
    sharedStrings: '<si><t>strict</t></si>',
    sheets: [{ name: 'Invoice_sample', xml: rows([[1, '<c r="A1" t="s"><v>0</v></c>']]) }],
  });
  const model = readXlsx(bytes, 'strict.xlsx');
  assert.deepEqual(model.workbook.sheets.map((sheet) => sheet.name), ['Invoice_sample']);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'strict' });
});

test('a chart sheet is a sheet of the workbook with no cell, and its part is never unpacked', () => {
  const bytes = buildXlsx({
    sheets: [
      { name: 'Data', xml: rows([[1, '<c r="A1"><v>1</v></c>']]) },
      { name: 'Chart', kind: 'chartsheet', xml: '<sheetData/>' },
    ],
  });
  const parts: string[] = [];
  const model = readXlsx(bytes, 'c.xlsx', (part) => parts.push(part));
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.cells.length, sheet.range]), [['Data', 1, { rows: 1, columns: 1 }], ['Chart', 0, undefined]]);
  // The package's own relationships are read for the document properties; the chart sheet's part is not.
  assert.deepEqual(parts.sort(), ['_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
});

test('a cell without an address takes the next column, and a row without a number the next row', () => {
  const bytes = buildXlsx({
    sheets: [{
      name: 'S',
      xml: '<sheetData><row><c t="inlineStr"><is><t>a</t></is></c><c t="inlineStr"><is><t>b</t></is></c></row>'
        + '<row><c t="inlineStr"><is><t>c</t></is></c></row>'
        + '<row r="10"><c t="inlineStr"><is><t>d</t></is></c><c r="D10" t="inlineStr"><is><t>e</t></is></c></row></sheetData>',
    }],
  });
  const model = readXlsx(bytes, 's.xlsx');
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column, (cell.value as { text: string }).text]),
    [[1, 1, 'a'], [1, 2, 'b'], [2, 1, 'c'], [10, 1, 'd'], [10, 4, 'e']]);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 10, columns: 4 });
});

// ---------------------------------------------------------------------------
// Nothing is ever run, and no part outside the five kinds is ever unpacked

const MARKER = '/tmp/diffdoc-was-run-s14c-xlsx';
const PAYLOAD = `#!/bin/sh\ntouch ${MARKER}\n`;

test('a macro part, an outside link, an embedded object, a control, a drawing and app.xml are never unpacked or run; the document properties are', () => {
  assert.equal(existsSync(MARKER), false, `${MARKER} exists before the file is read`);
  const bytes = buildXlsx({
    sharedStrings: '<si><t>hello</t></si>',
    styles: STYLES,
    sheets: [{ name: 'Sheet1', xml: rows([[1, '<c r="A1" t="s"><v>0</v></c>']]) }],
    // The workbook's document properties, related to the package (14.42).
    core: '<dc:title>Budget</dc:title><dc:creator>Ada</dc:creator>',
    // Related to the package as well, and never unpacked.
    app: '<Application>DiffDoc test</Application>',
    // Related to the workbook as its theme, and unpacked for its colours only (14.57).
    theme: '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>',
    extra: [
      { name: 'xl/vbaProject.bin', data: PAYLOAD, method: 0 },
      { name: 'xl/externalLinks/externalLink1.xml', data: `<externalLink><payload>${PAYLOAD}</payload></externalLink>` },
      { name: 'xl/externalLinks/_rels/externalLink1.xml.rels', data: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///etc/passwd" TargetMode="External"/></Relationships>' },
      { name: 'xl/embeddings/oleObject1.bin', data: PAYLOAD, method: 0 },
      { name: 'xl/embeddings/Microsoft_Excel_Worksheet1.xlsx', data: PAYLOAD, method: 0 },
      { name: 'xl/activeX/activeX1.xml', data: '<activeX><payload>touch /tmp/diffdoc-was-run-s14c-xlsx</payload></activeX>' },
      { name: 'xl/ctrlProps/ctrlProp1.xml', data: '<formControlPr/>' },
      { name: 'xl/drawings/drawing1.xml', data: '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"/>' },
      { name: 'xl/media/image1.png', data: PAYLOAD, method: 0 },
      { name: 'xl/calcChain.xml', data: '<calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>' },
    ],
  });
  const parts: string[] = [];
  const model = readXlsx(bytes, 'book.xlsx', (part) => parts.push(part));
  // The seven kinds of part the reader names (the document properties through the package's own
  // relationships, `_rels/.rels`, and the theme through the workbook's, 14.57), and nothing else:
  // `docProps/app.xml` is not among them.
  assert.deepEqual([...parts].sort(), [
    '_rels/.rels', 'docProps/core.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml',
    'xl/styles.xml', 'xl/theme/theme1.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
  ]);
  assert.equal(parts.includes('docProps/app.xml'), false);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  assert.deepEqual(model.workbook.properties, { title: 'Budget', author: 'Ada' });
  // Nothing was run: the marker file the payload would create is not there.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists after the file was read: something was run`);
});

test("the workbook's document properties are read as the Word reader reads them (14.42)", () => {
  const bytes = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    core: '<dc:title> Budget </dc:title><dc:subject>Third quarter</dc:subject><dc:creator>Ada</dc:creator>'
      + '<cp:keywords>q3, budget</cp:keywords><dc:description>Notes</dc:description><cp:category>Finance</cp:category>'
      + '<dc:description></dc:description><dcterms:created xsi:type="dcterms:W3CDTF" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">2026-12-16T09:00:00Z</dcterms:created>'
      + '<cp:lastModifiedBy>Grace</cp:lastModifiedBy><cp:revision>3</cp:revision>',
  });
  const model = readXlsx(bytes, 'p.xlsx');
  // Title, subject, author, keywords, description and category; a value is trimmed and an empty one
  // is no value; the dates, the revision and "last modified by" are never read.
  assert.deepEqual(model.workbook.properties, {
    title: 'Budget', subject: 'Third quarter', author: 'Ada', keywords: 'q3, budget', description: 'Notes', category: 'Finance',
  });
  // A workbook with no document properties has none.
  const none = readXlsx(buildXlsx({ sheets: [{ name: 'S', xml: '<sheetData/>' }] }), 'n.xlsx');
  assert.deepEqual(none.workbook.properties, {});
  // A file whose core part is not related to the package is not read by a guessed path.
  const unlinked = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    extra: [{ name: 'docProps/core.xml', data: '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Hidden</dc:title></cp:coreProperties>' }],
  });
  const parts: string[] = [];
  const read = readXlsx(unlinked, 'u.xlsx', (part) => parts.push(part));
  assert.deepEqual(read.workbook.properties, {});
  assert.equal(parts.includes('docProps/core.xml'), false);
});

test('the date system is recorded, and a date cell of a 1900 file and one of a 1904 file are the same moment (14.43, 14.44)', () => {
  // A1 is shown as a date (style 2 is "yyyy-mm-dd"); B1 is the same number shown as a number.
  const sheet = (serial: string) => rows([[1, `<c r="A1" s="2"><v>${serial}</v></c><c r="B1"><v>${serial}</v></c>`]]);
  const read = (serial: string, date1904: boolean, name: string) =>
    readXlsx(buildXlsx({ styles: STYLES, date1904, sheets: [{ name: 'S', xml: sheet(serial) }] }), name);
  const storedOf = (model: SheetModel) => {
    const value = cellOf(model, 0, 1, 1)!.value;
    return value.kind === 'date' ? value.stored : '';
  };
  const old1900 = read('46346', false, 'old.xlsx');
  const new1904 = read('44884', true, 'new.xlsx');
  assert.equal(old1900.workbook.dateSystem, '1900');
  assert.equal(new1904.workbook.dateSystem, '1904');
  // The stored value is still shown as the file stores it.
  assert.deepEqual(cellOf(old1900, 0, 1, 1)!.value, { kind: 'date', stored: '46346' });
  assert.deepEqual(cellOf(new1904, 0, 1, 1)!.value, { kind: 'date', stored: '44884' });
  // The same moment: 46346 in a 1900 file and 44884 in a 1904 one. Neither a false date change
  // (the serials differ) nor a missed one (the same serial would be another day).
  assert.equal(sameMoment(storedOf(old1900), old1900.workbook.dateSystem, storedOf(new1904), new1904.workbook.dateSystem), true);
  const other = read('44885', true, 'other.xlsx');
  assert.equal(sameMoment(storedOf(old1900), old1900.workbook.dateSystem, storedOf(other), other.workbook.dateSystem), false);
  // The same day at another time is a change (14.44): 9:00 against 17:00, in one file's system and
  // across the two systems. 46346.375 is 9:00 and 46346.708333333336 is 17:00 in a 1900 file; the
  // same two moments are 44884.375 and 44884.708333333336 in a 1904 file.
  const morning = read('46346.375', false, 'morning.xlsx');
  const evening = read('46346.708333333336', false, 'evening.xlsx');
  const evening1904 = read('44884.708333333336', true, 'evening-1904.xlsx');
  assert.equal(sameMoment(storedOf(morning), morning.workbook.dateSystem, storedOf(evening), evening.workbook.dateSystem), false);
  assert.equal(sameMoment(storedOf(morning), morning.workbook.dateSystem, storedOf(evening1904), evening1904.workbook.dateSystem), false);
  // The same time in the two systems is the same moment.
  const morning1904 = read('44884.375', true, 'morning-1904.xlsx');
  assert.equal(sameMoment(storedOf(morning), morning.workbook.dateSystem, storedOf(morning1904), morning1904.workbook.dateSystem), true);
  // A number that is not shown as a date is never shifted.
  assert.deepEqual(cellOf(old1900, 0, 1, 2)!.value, { kind: 'number', number: 46346 });
  assert.deepEqual(cellOf(new1904, 0, 1, 2)!.value, { kind: 'number', number: 44884 });
});

test('a DDE formula and an address outside the file are read as text, and nothing is run or opened', () => {
  const bytes = buildXlsx({
    sheets: [{
      name: 'Sheet1',
      xml: rows([[1, '<c r="A1" t="str"><f>DDE("cmd","/c calc","a1")</f><v>launched</v></c>'
        + '<c r="B1" t="str"><f>\'file:///etc/passwd\'!A1</f><v>outside</v></c>'
        + '<c r="C1" t="inlineStr"><is><t>an ordinary string</t></is></c>']]),
    }],
  });
  const model = readXlsx(bytes, 'dde.xlsx');
  assert.equal(cellOf(model, 0, 1, 1)!.formula, 'DDE("cmd","/c calc","a1")');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'launched' });
  assert.equal(cellOf(model, 0, 1, 2)!.formula, "'file:///etc/passwd'!A1");
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'text', text: 'an ordinary string' });
  assert.equal(existsSync(MARKER), false);
});

test('a password-protected XLSX gets the XLSX password message, and a container without the encrypted package is damaged', () => {
  const locked = buildContainer([{ name: 'EncryptedPackage', data: new Uint8Array(4096) }]);
  assert.equal(outcome(() => readXlsx(locked, 'locked.xlsx')), MESSAGES.passwordProtectedXlsx);
  const other = buildContainer([{ name: 'Workbook', data: new Uint8Array(4096) }]);
  assert.equal(outcome(() => readXlsx(other, 'other.xlsx')), DAMAGED);
});

// ---------------------------------------------------------------------------
// The bounds

test('the zip limits refuse a part that lies about its size and a package with too many entries', () => {
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const honest = buildXlsx({ sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c>']]) }] });
  assert.equal(outcome(() => readXlsx(honest, 'b.xlsx')), 'read');
  // A part the reader never asks for is never unpacked, so a lie in it is never seen.
  const unasked = buildXlsx({
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c>']]) }],
    extra: [{ name: 'xl/worksheets/sheet2.xml', data: `<x><!--${' '.repeat(5_000_000)}--></x>`, declaredSize: 1_000 }],
  });
  assert.equal(outcome(() => readXlsx(unasked, 'l.xlsx')), 'read');
  // A sheet part that declares 1,000 bytes and really holds 5 MB is refused after a bounded
  // number of real bytes, while it is unpacked (the Word reader's decision 49).
  const liar = buildZip([
    { name: 'xl/workbook.xml', data: `<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: 'xl/worksheets/sheet1.xml', data: `<worksheet xmlns="${MAIN}"><!--${' '.repeat(5_000_000)}--></worksheet>`, declaredSize: 1_000 },
  ]);
  assert.equal(outcome(() => readXlsx(liar, 'l.xlsx')), UNSAFE);
  // More entries than the limit, refused from the file list before anything is unpacked.
  const many = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    extra: Array.from({ length: LIMITS.zipEntries }, (_, k) => ({ name: `f${k}.xml`, data: 'x', method: 0 as const })),
  });
  assert.equal(outcome(() => readXlsx(many, 'm.xlsx')), UNSAFE);
});

test('the XML rules: a DOCTYPE and nesting deeper than the limit are unsafe, and XML that is not well-formed is damaged', () => {
  const doctype = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    rawSheet: '<?xml version="1.0"?><!DOCTYPE worksheet [<!ENTITY x "y">]><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>',
  });
  assert.equal(outcome(() => readXlsx(doctype, 'd.xlsx')), UNSAFE);

  const deep = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    rawSheet: '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + `${'<a>'.repeat(LIMITS.xmlMaxDepth + 4)}${'</a>'.repeat(LIMITS.xmlMaxDepth + 4)}</worksheet>`,
  });
  assert.equal(outcome(() => readXlsx(deep, 'deep.xlsx')), UNSAFE);

  const broken = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    rawSheet: '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"></worksheet>',
  });
  assert.equal(outcome(() => readXlsx(broken, 'broken.xlsx')), DAMAGED);
});

test('a package with no workbook part, and a sheet whose relationship is missing or points outside the file, are damaged', () => {
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const noWorkbook = buildZip([{ name: 'xl/sharedStrings.xml', data: `<sst xmlns="${MAIN}"/>` }]);
  assert.equal(outcome(() => readXlsx(noWorkbook, 'n.xlsx')), DAMAGED);
  // A workbook part with no sheet at all is read as a workbook with no sheet.
  const noSheets = buildXlsx({ sheets: [{ name: 'S', xml: '<sheetData/>' }], workbook: `<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${REL}"/>` });
  assert.deepEqual(readXlsx(noSheets, 'n.xlsx').workbook.sheets, []);
  const noRels = buildXlsx({ sheets: [{ name: 'S', xml: '<sheetData/>' }], rels: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>' });
  assert.equal(outcome(() => readXlsx(noRels, 'n.xlsx')), DAMAGED);
  const outside = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    rels: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="file:///etc/passwd" TargetMode="External"/></Relationships>',
  });
  assert.equal(outcome(() => readXlsx(outside, 'o.xlsx')), DAMAGED);
  const noPart = buildXlsx({
    sheets: [{ name: 'S', xml: '<sheetData/>' }],
    rels: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/missing.xml"/></Relationships>',
  });
  assert.equal(outcome(() => readXlsx(noPart, 'n.xlsx')), DAMAGED);
});

test('a cell that points at a string the table does not hold, and a value that is not a number, are damaged', () => {
  const badIndex = buildXlsx({
    sharedStrings: '<si><t>only one</t></si>',
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" t="s"><v>7</v></c>']]) }],
  });
  assert.equal(outcome(() => readXlsx(badIndex, 'b.xlsx')), DAMAGED);
  const badNumber = buildXlsx({
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>not a number</v></c>']]) }],
  });
  assert.equal(outcome(() => readXlsx(badNumber, 'b.xlsx')), DAMAGED);
  const badAddress = buildXlsx({
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A0"><v>1</v></c>']]) }],
  });
  assert.equal(outcome(() => readXlsx(badAddress, 'b.xlsx')), DAMAGED);
});

test('a file with more sheets than the limit is refused before any sheet part is unpacked (14.18, 14.36)', () => {
  const sheets = Array.from({ length: LIMITS.sheetCount + 1 }, (_, k) => ({ name: `S${k}`, xml: rows([[1, '<c r="A1"><v>1</v></c>']]) }));
  const parts: string[] = [];
  assert.equal(outcome(() => readXlsx(buildXlsx({ sheets }), 'many.xlsx', (part) => parts.push(part))), MESSAGES.spreadsheetTooManySheets(LIMITS.sheetCount + 1));
  assert.equal(MESSAGES.spreadsheetTooManySheets(LIMITS.sheetCount + 1), `This spreadsheet has ${LIMITS.sheetCount + 1} sheets. DiffDoc compares spreadsheets up to ${LIMITS.sheetCount} sheets.`);
  assert.deepEqual(parts.sort(), ['xl/_rels/workbook.xml.rels', 'xl/workbook.xml']);
  // A file at the limit is read.
  assert.equal(outcome(() => readXlsx(buildXlsx({ sheets: sheets.slice(0, LIMITS.sheetCount) }), 'limit.xlsx')), 'read');
});

/** A sheet of `cells` cells, 20 to a row; the last one is the cell `last` (a cell that would make the keeping walk fail). */
function hugeSheet(cells: number, last: string): string {
  const letters = (column: number) => String.fromCharCode(64 + column);
  const out: string[] = ['<sheetData>'];
  let made = 0;
  for (let r = 1; made < cells; r++) {
    const row: string[] = [];
    for (let c = 1; c <= 20 && made < cells; c++, made++) {
      row.push(made === cells - 1 ? last : `<c r="${letters(c)}${r}"><v>${made}</v></c>`);
    }
    out.push(`<row r="${r}">${row.join('')}</row>`);
  }
  out.push('</sheetData>');
  return out.join('');
}

test('a sheet part bigger than half the unpacked limit is read: each pass over the parts has its own package', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // A sheet part of about 5.6 MB: the reader reads it twice (the cheap bound, then the cells).
    const bytes = buildXlsx({ sheets: [{ name: 'S', xml: hugeSheet(200_000, '<c r="T10000"><v>199999</v></c>') }] });
    assert.equal(outcome(() => readXlsx(bytes, 'big.xlsx')), 'read');
    // With the limit at 10 MB, one pass (5.6 MB) is inside it and the two passes together (11.2 MB)
    // would not be: the file is read, because the bound of the package reader is on one pass.
    limits.zipUnpackedBytes = 10_000_000;
    assert.equal(outcome(() => readXlsx(bytes, 'big.xlsx')), 'read');
    // A part over the limit of one pass is still refused, from the file list, before anything is unpacked.
    limits.zipUnpackedBytes = 5_000_000;
    assert.equal(outcome(() => readXlsx(bytes, 'big.xlsx')), UNSAFE);
  } finally {
    Object.assign(limits, saved);
  }
});

test('a huge sheet is refused with the cell message before any cell is kept (14.17, 14.19, 14.36)', () => {
  // One cell more than the limit. The last cell points at a shared string the file does not hold:
  // if the cells were ever built, the reader would answer "damaged" instead.
  const cells = LIMITS.fileCells + 1;
  const bytes = buildXlsx({ sheets: [{ name: 'Huge', xml: hugeSheet(cells, '<c r="T50001" t="s"><v>5</v></c>') }] });
  const message = `This spreadsheet has ${cells.toLocaleString('en-US')} cells. DiffDoc compares spreadsheets up to ${LIMITS.fileCells.toLocaleString('en-US')} cells.`;
  assert.equal(outcome(() => readXlsx(bytes, 'huge.xlsx')), message);
  assert.equal(message, MESSAGES.spreadsheetTooManyCells(cells, LIMITS.fileCells));
});

test('a huge shared-string table is refused as unsafe before any string is kept (14.41)', () => {
  const entries = LIMITS.sharedStringEntries + 1;
  const table: string[] = [];
  for (let k = 0; k < entries; k++) table.push(`<si><t>${k.toString(36)}</t></si>`);
  // One cell, and its index is past the end of the table: if the table and the cells were ever
  // kept, the reader would answer "damaged" instead.
  const bytes = buildXlsx({
    sharedStrings: table.join(''),
    sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" t="s"><v>99999999</v></c>']]) }],
  });
  assert.equal(outcome(() => readXlsx(bytes, 'huge.xlsx')), UNSAFE);
  assert.equal(UNSAFE, "This file couldn't be opened safely, so DiffDoc stopped.");
  // A table at the cap, with one cell, is read: the entries are not cells (14.41).
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    limits.sharedStringEntries = 3;
    const three = buildXlsx({
      sharedStrings: '<si><t>a</t></si><si><t>b</t></si><si><t>c</t></si>',
      sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" t="s"><v>0</v></c>']]) }],
    });
    assert.equal(outcome(() => readXlsx(three, 'three.xlsx')), 'read');
    limits.sharedStringEntries = 2;
    assert.equal(outcome(() => readXlsx(three, 'three.xlsx')), UNSAFE);
  } finally {
    Object.assign(limits, saved);
  }
});

test('the cheap bound never refuses a file the exact count allows, and one message serves both cell limits (14.36)', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // Six <c> elements, two of them cells (the other four are empty with no format).
    const six = buildXlsx({ sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c><c r="B1"/><c r="C1"/>'], [2, '<c r="A2"><v>2</v></c><c r="B2"/><c r="C2"/>']]) }] });
    limits.fileCells = 3;
    limits.sheetCells = 3;
    // The bound says six and the exact count says two: the file is read.
    assert.equal(outcome(() => readXlsx(six, 'six.xlsx')), 'read');
    limits.fileCells = 1;
    limits.sheetCells = 1;
    assert.equal(outcome(() => readXlsx(six, 'six.xlsx')), 'This spreadsheet has 2 cells. DiffDoc compares spreadsheets up to 1 cells.');
    // A file at the limit is read; one cell more is refused.
    const five = buildXlsx({ sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1"><v>3</v></c><c r="D1"><v>4</v></c><c r="E1"><v>5</v></c>']]) }] });
    limits.fileCells = 5;
    limits.sheetCells = 5;
    assert.equal(outcome(() => readXlsx(five, 'five.xlsx')), 'read');
    limits.fileCells = 4;
    assert.equal(outcome(() => readXlsx(five, 'five.xlsx')), 'This spreadsheet has 5 cells. DiffDoc compares spreadsheets up to 4 cells.');
    // Two sheets of four cells: the file is inside its own limit and a sheet is over the sheet limit.
    const two = buildXlsx({
      sheets: [
        { name: 'A', xml: rows([[1, '<c r="A1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1"><v>3</v></c><c r="D1"><v>4</v></c>']]) },
        { name: 'B', xml: rows([[1, '<c r="A1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1"><v>3</v></c><c r="D1"><v>4</v></c>']]) },
      ],
    });
    limits.fileCells = 10;
    limits.sheetCells = 3;
    assert.equal(outcome(() => readXlsx(two, 'two.xlsx')), 'This spreadsheet has 8 cells. DiffDoc compares spreadsheets up to 3 cells.');
    // The shared-string table has a cap of its own and its entries are not cells (14.41): three
    // entries and two cells are read under a cell limit of two and a table cap of three, and the
    // same file is refused as unsafe when the cap is two.
    limits.fileCells = 2;
    limits.sheetCells = 2;
    limits.sharedStringEntries = 3;
    const table = buildXlsx({
      sharedStrings: '<si><t>a</t></si><si><t>b</t></si><si><t>c</t></si>',
      sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>']]) }],
    });
    assert.equal(outcome(() => readXlsx(table, 'table.xlsx')), 'read');
    limits.sharedStringEntries = 2;
    assert.equal(outcome(() => readXlsx(table, 'table.xlsx')), UNSAFE);
  } finally {
    Object.assign(limits, saved);
  }
});

test('the exact count counts cells only: the shared-string entries never push a file over the cell limit (14.41)', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // Twelve <c> elements, three of them cells (the other nine are empty with no format), and a
    // table of nine entries.
    const bytes = buildXlsx({
      sharedStrings: Array.from({ length: 9 }, (_, k) => `<si><t>s${k}</t></si>`).join(''),
      sheets: [{
        name: 'S',
        xml: rows([
          [1, '<c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1"/><c r="D1"/>'],
          [2, '<c r="A2" t="s"><v>1</v></c><c r="B2"/><c r="C2"/><c r="D2"/>'],
          [3, '<c r="A3" t="s"><v>2</v></c><c r="B3"/><c r="C3"/><c r="D3"/>'],
        ]),
      }],
    });
    limits.fileCells = 10;
    limits.sheetCells = 10;
    // The cheap bound says twelve, over the limit of ten, so the exact count decides. It says
    // three cells: the file is read. (A count that adds the nine entries of the table to the cells
    // would say twelve and refuse it, although its cells are inside the limit.)
    assert.equal(outcome(() => readXlsx(bytes, 'three.xlsx')), 'read');
    // A file truly over the cell limit is still refused, and the message names its own cells.
    limits.fileCells = 2;
    limits.sheetCells = 2;
    assert.equal(outcome(() => readXlsx(bytes, 'three.xlsx')), 'This spreadsheet has 3 cells. DiffDoc compares spreadsheets up to 2 cells.');
  } finally {
    Object.assign(limits, saved);
  }
});

test('the front desk is not turned on by this part: an XLSX pair is still refused as unsupported', () => {
  const bytes = buildXlsx({ sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c>']]) }] });
  const answer = checkFiles({ name: 'old.xlsx', bytes }, { name: 'new.xlsx', bytes });
  assert.deepEqual(answer, { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('xlsx') });
});

// ---------------------------------------------------------------------------
// The workbook's own default (the owner's answers of 2026-12-18, 14.52 and 14.53)

test("a style is compared with the workbook's own default, the first cell style: B1 on a font identical to font 0 gives the same cells as A1 (14.52, 14.53)", () => {
  // Font 0 and font 1 say the same thing; the first cell style names font 0 and the second font 1.
  const styles = '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>'
    + '<font><sz val="11"/><name val="Calibri"/></font></fonts>'
    + '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/></border></borders>'
    + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'
    + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/></cellXfs>';
  const sheet = (b1: string) => rows([[1, `<c r="A1" s="0"><v>1</v></c>${b1}<c r="C1" s="1"/><c r="D1" s="0"/>`]]);
  const styled = readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: sheet('<c r="B1" s="1"><v>1</v></c>') }] }), 'styled.xlsx');
  const plain = readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: sheet('<c r="B1"><v>1</v></c>') }] }), 'plain.xlsx');
  // A1 names the default and B1 a style whose font is font 0 under another number: the same cells.
  assert.deepEqual(styled.workbook.sheets, plain.workbook.sheets);
  assert.deepEqual(cellOf(styled, 0, 1, 2)!.value, { kind: 'number', number: 1 });
  assert.equal(cellOf(styled, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(styled, 0, 1, 2)!.format, undefined);
  // An empty cell whose style adds nothing to the default is not a cell, and does not count (14.53).
  assert.equal(cellOf(styled, 0, 1, 3), undefined);
  assert.equal(cellOf(styled, 0, 1, 4), undefined);
  assert.equal(styled.workbook.sheets[0]!.cells.length, 2);
});

test('a style that really differs from the default shows exactly what differs: bold, a fill, another number format (14.52)', () => {
  // The workbook's default is the first cell style: Calibri 11 on a yellow fill with a thin
  // border, centred. Every other style keeps all of that and changes one thing.
  const keeps = 'applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"';
  const styles = '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.00"/></numFmts>'
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="11"/><name val="Calibri"/></font>'
    + '<font><sz val="12"/><name val="Calibri"/></font>'
    + '<font><sz val="11"/><name val="Verdana"/></font></fonts>'
    + '<fills count="2"><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill>'
    + '<fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/></patternFill></fill></fills>'
    + '<borders count="1"><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders>'
    + '<cellXfs count="7">'
    + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="0" fontId="0" fillId="1" borderId="0" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" ${keeps}><alignment horizontal="center"/></xf>`
    + `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" ${keeps}><alignment horizontal="right"/></xf>`
    + '</cellXfs>';
  const cells = [0, 1, 2, 3, 4, 5, 6].map((k) => `<c r="${String.fromCharCode(65 + k)}1" s="${k}"><v>1</v></c>`).join('');
  const model = readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: rows([[1, cells]]) }] }), 'differs.xlsx');
  const formatOf = (column: number) => cellOf(model, 0, 1, column)!.format;
  assert.equal(formatOf(1), undefined, 'the default itself is no format');
  assert.deepEqual(formatOf(2), { bold: true });
  assert.deepEqual(formatOf(3), { fill: '#00FF00' });
  assert.deepEqual(formatOf(4), { numberFormat: '0.00' });
  assert.deepEqual(formatOf(5), { size: 12 });
  assert.deepEqual(formatOf(6), { font: 'Verdana' });
  assert.deepEqual(formatOf(7), { alignment: 'right' });
});

// ---------------------------------------------------------------------------
// The real look (the owner's answer of 2026-12-24, 14.56): each workbook keeps its own default look
// beside its cells, and a cell says also what it turns off in that default, so two cells are
// compared by what they really look like (compare/sheetLook.ts).

/** A style part: the fonts, the fills, the borders, the cell styles and the file's own number formats. */
function styleSheet(parts: { fonts: readonly string[]; fills?: readonly string[]; borders?: readonly string[]; xfs: readonly string[]; numFmts?: string }): string {
  const fills = parts.fills ?? ['<fill><patternFill patternType="none"/></fill>'];
  const borders = parts.borders ?? ['<border><left/><right/><top/><bottom/></border>'];
  return (parts.numFmts ?? '')
    + `<fonts count="${parts.fonts.length}">${parts.fonts.join('')}</fonts>`
    + `<fills count="${fills.length}">${fills.join('')}</fills>`
    + `<borders count="${borders.length}">${borders.join('')}</borders>`
    + `<cellXfs count="${parts.xfs.length}">${parts.xfs.join('')}</cellXfs>`;
}
/** A workbook of one sheet whose cells are given as the inside of row 1. */
const workbookOf = (styles: string, cells: string, name: string) =>
  readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: rows([[1, cells]]) }] }), name);
/** The look a cell really has, from its workbook's default and its own format. */
const lookAt = (model: SheetModel, column: number) => cellLook(model.workbook.defaultFormat, cellOf(model, 0, 1, column)?.format);

const CALIBRI_11 = '<font><sz val="11"/><name val="Calibri"/></font>';
const ARIAL_10 = '<font><sz val="10"/><name val="Arial"/></font>';
const PLAIN_XF = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>';

test('(i) the default font changes from Calibri 11 to Arial 10: an unstyled cell has two different looks (14.56)', () => {
  const before = workbookOf(styleSheet({ fonts: [CALIBRI_11], xfs: [PLAIN_XF] }), '<c r="A1"><v>1</v></c>', 'before.xlsx');
  const after = workbookOf(styleSheet({ fonts: [ARIAL_10], xfs: [PLAIN_XF] }), '<c r="A1"><v>1</v></c>', 'after.xlsx');
  assert.deepEqual(before.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.deepEqual(after.workbook.defaultFormat, { font: 'Arial', size: 10 });
  // Each cell is its own workbook's default look, so it has no format of its own.
  assert.equal(cellOf(before, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(after, 0, 1, 1)!.format, undefined);
  assert.ok(!sameLook(lookAt(before, 1), lookAt(after, 1)));
});

test('(ii) a cell that is Arial 10 in both files has the same look when the default changes from Calibri to Arial (14.56)', () => {
  const before = workbookOf(
    styleSheet({ fonts: [CALIBRI_11, ARIAL_10], xfs: [PLAIN_XF, '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>'] }),
    '<c r="A1" s="1"><v>1</v></c>', 'before.xlsx');
  const after = workbookOf(styleSheet({ fonts: [ARIAL_10], xfs: [PLAIN_XF] }), '<c r="A1"><v>1</v></c>', 'after.xlsx');
  assert.deepEqual(cellOf(before, 0, 1, 1)!.format, { font: 'Arial', size: 10 });
  assert.equal(cellOf(after, 0, 1, 1)!.format, undefined);
  assert.deepEqual(lookAt(before, 1), { font: 'Arial', size: 10 });
  assert.ok(sameLook(lookAt(before, 1), lookAt(after, 1)));
});

test('(iii) the default is bold on yellow and one cell is made plain: the plain cell turns the fill off and the looks differ (14.56)', () => {
  const fonts = ['<font><b/><sz val="11"/><name val="Calibri"/></font>', CALIBRI_11];
  const fills = ['<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill>', '<fill><patternFill patternType="none"/></fill>'];
  const xfs = [PLAIN_XF, '<xf numFmtId="0" fontId="1" fillId="1" borderId="0" applyFont="1" applyFill="1"/>'];
  const before = workbookOf(styleSheet({ fonts, fills, xfs }), '<c r="A1"><v>1</v></c><c r="B1"><v>2</v></c>', 'before.xlsx');
  const after = workbookOf(styleSheet({ fonts, fills, xfs }), '<c r="A1" s="1"><v>1</v></c><c r="B1"><v>2</v></c><c r="C1" s="1"/>', 'after.xlsx');
  assert.deepEqual(after.workbook.defaultFormat, { bold: true, font: 'Calibri', size: 11, fill: '#FFFF00' });
  assert.deepEqual(cellOf(after, 0, 1, 1)!.format, { bold: false, unset: ['fill'] });
  assert.deepEqual(lookAt(after, 1), { font: 'Calibri', size: 11 });
  assert.ok(!sameLook(lookAt(before, 1), lookAt(after, 1)), 'the cell made plain');
  assert.ok(sameLook(lookAt(before, 2), lookAt(after, 2)), 'the cell left alone');
  // An empty cell that turns something off in the default is a cell (14.53, 14.56).
  assert.deepEqual(cellOf(after, 0, 1, 3), { row: 1, column: 3, value: { kind: 'empty' }, format: { bold: false, unset: ['fill'] } });
});

test('(iv) a number format of the file\'s own whose code is "General", in any letter case, is no number format (14.56)', () => {
  const numFmts = '<numFmts count="2"><numFmt numFmtId="164" formatCode="General"/><numFmt numFmtId="165" formatCode="GENERAL"/></numFmts>';
  const xfs = [PLAIN_XF, '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>', '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'];
  const model = workbookOf(styleSheet({ numFmts, fonts: [CALIBRI_11], xfs }), '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c><c r="C1" s="2"><v>1</v></c>', 'general.xlsx');
  assert.equal(cellOf(model, 0, 1, 2)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 3)!.format, undefined);
  assert.ok(sameLook(lookAt(model, 1), lookAt(model, 2)));
  assert.ok(sameLook(lookAt(model, 1), lookAt(model, 3)));
  // A default whose number format is "General" is a default with no number format.
  const generalDefault = workbookOf(styleSheet({ numFmts, fonts: [CALIBRI_11], xfs: [xfs[1]!, PLAIN_XF] }), '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c>', 'general-default.xlsx');
  assert.deepEqual(generalDefault.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.equal(cellOf(generalDefault, 0, 1, 2)!.format, undefined);
});

test('(v) a font that says "not bold" and "not italic" outright has the same look as one that says nothing (14.56)', () => {
  const fonts = [CALIBRI_11, '<font><b val="0"/><i val="0"/><sz val="11"/><name val="Calibri"/></font>'];
  const model = workbookOf(styleSheet({ fonts, xfs: [PLAIN_XF, '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>'] }),
    '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c><c r="C1" s="1"/>', 'not-bold.xlsx');
  assert.equal(cellOf(model, 0, 1, 2)!.format, undefined);
  assert.ok(sameLook(lookAt(model, 1), lookAt(model, 2)));
  // An empty cell on that font sets nothing, so it is not a cell (14.53).
  assert.equal(cellOf(model, 0, 1, 3), undefined);
});

test('the looks are right when neither default sets anything (14.56)', () => {
  const fonts = ['<font/>', '<font><b/></font>'];
  const xfs = [PLAIN_XF, '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1"/>'];
  const one = workbookOf(styleSheet({ fonts, xfs }), '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c>', 'one.xlsx');
  const two = workbookOf(styleSheet({ fonts, xfs }), '<c r="A1" s="1"><v>1</v></c><c r="B1" s="1"><v>1</v></c>', 'two.xlsx');
  assert.equal(one.workbook.defaultFormat, undefined);
  assert.equal(Object.hasOwn(one.workbook, 'defaultFormat'), false, 'the field is absent');
  assert.deepEqual(cellOf(one, 0, 1, 2)!.format, { bold: true });
  assert.deepEqual(lookAt(one, 2), { bold: true });
  assert.ok(!sameLook(lookAt(one, 1), lookAt(two, 1)));
  assert.ok(sameLook(lookAt(one, 2), lookAt(two, 2)));
  // A workbook with no style part has no default and no format.
  const bare = readXlsx(buildXlsx({ sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c>']]) }] }), 'bare.xlsx');
  assert.equal(Object.hasOwn(bare.workbook, 'defaultFormat'), false);
  assert.deepEqual(lookAt(bare, 1), {});
});

// ---------------------------------------------------------------------------
// Theme and indexed colours (the owner's answer of 2026-12-24, 14.57): "In an XLSX, a theme colour
// and an indexed colour are read as the real colour, "#RRGGBB", with the tint applied. For this the
// reader also opens the workbook's theme part, for its colours only." Every colour below is the
// one LibreOffice 26.2 shows for the same cell (the colour table of review-shots/s14-e-round5.md).

/** The colour scheme of the Office theme of 2007 to 2010, the one SampleSS.xlsx carries. */
const OFFICE_THEME = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements>'
  + '<a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>'
  + '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F497D"/></a:dk2>'
  + '<a:lt2><a:srgbClr val="EEECE1"/></a:lt2><a:accent1><a:srgbClr val="4F81BD"/></a:accent1>'
  + '<a:accent2><a:srgbClr val="C0504D"/></a:accent2><a:accent3><a:srgbClr val="9BBB59"/></a:accent3>'
  + '<a:accent4><a:srgbClr val="8064A2"/></a:accent4><a:accent5><a:srgbClr val="4BACC6"/></a:accent5>'
  + '<a:accent6><a:srgbClr val="F79646"/></a:accent6><a:hlink><a:srgbClr val="0000FF"/></a:hlink>'
  + '<a:folHlink><a:srgbClr val="800080"/></a:folHlink></a:clrScheme>'
  + '<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Cambria"/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/></a:minorFont></a:fontScheme>'
  + '</a:themeElements><a:extraClrSchemeLst><a:extraClrScheme><a:clrScheme name="Other"><a:dk1><a:srgbClr val="123456"/></a:dk1>'
  + '<a:lt1><a:srgbClr val="654321"/></a:lt1></a:clrScheme></a:extraClrScheme></a:extraClrSchemeLst></a:theme>';

/** A style part whose first cell style is plain and whose other cell styles each use one fill, font or border. */
function colourStyles(parts: { fills?: readonly string[]; fonts?: readonly string[]; borders?: readonly string[]; colors?: string }): string {
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
    ...(parts.fills ?? []).map((colour) => `<fill><patternFill patternType="solid"><fgColor ${colour}/><bgColor indexed="64"/></patternFill></fill>`)];
  const fonts = ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>',
    ...(parts.fonts ?? []).map((colour) => `<font><sz val="11"/><color ${colour}/><name val="Calibri"/></font>`)];
  const borders = ['<border><left/><right/><top/><bottom/></border>',
    ...(parts.borders ?? []).map((colour) => `<border><left style="thick"><color ${colour}/></left><right/><top/><bottom/></border>`)];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
    ...(parts.fills ?? []).map((_, k) => `<xf numFmtId="0" fontId="0" fillId="${k + 2}" borderId="0" applyFill="1"/>`),
    ...(parts.fonts ?? []).map((_, k) => `<xf numFmtId="0" fontId="${k + 1}" fillId="0" borderId="0" applyFont="1"/>`),
    ...(parts.borders ?? []).map((_, k) => `<xf numFmtId="0" fontId="0" fillId="0" borderId="${k + 1}" applyBorder="1"/>`)];
  return `<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills>`
    + `<borders count="${borders.length}">${borders.join('')}</borders><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>${parts.colors ?? ''}`;
}
/** A workbook of one row, cell k on cell style k (A1 on the plain style), with the theme given or none. */
function colourBook(styles: string, theme: string | undefined, options: { strict?: boolean; extra?: readonly { name: string; data: string }[] } = {}): SheetModel {
  const count = Number(/<cellXfs count="(\d+)"/.exec(styles)![1]);
  const cells = Array.from({ length: count }, (_, k) => `<c r="${String.fromCharCode(65 + k)}1" s="${k}"><v>1</v></c>`).join('');
  return readXlsx(buildXlsx({
    styles, sheets: [{ name: 'S', xml: rows([[1, cells]]) }],
    ...(theme !== undefined ? { theme } : {}), ...(options.strict ? { strict: true } : {}), ...(options.extra ? { extra: options.extra } : {}),
  }), 'colours.xlsx');
}
/** The whole look of cell k of row 1 (column k + 1). */
const lookOfCell = (model: SheetModel, k: number) => cellLook(model.workbook.defaultFormat, cellOf(model, 0, 1, k + 1)?.format);

test('a fill of a theme colour is read as the colour of the workbook\'s theme, "#RRGGBB" (14.57)', () => {
  for (const strict of [false, true]) {
    const model = colourBook(colourStyles({ fills: ['theme="4"', 'theme="0"', 'theme="11"'] }), OFFICE_THEME, { strict });
    assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { fill: '#4F81BD' }, strict ? 'Strict' : 'Transitional');
    assert.equal(lookOfCell(model, 2).fill, '#FFFFFF', 'lt1 is theme colour 0');
    assert.equal(lookOfCell(model, 3).fill, '#800080', 'folHlink is theme colour 11');
  }
});

test('a font colour of a theme colour is read as the theme\'s colour, a system colour by the value it had when the file was saved (14.57)', () => {
  const model = colourBook(colourStyles({ fonts: ['theme="5"', 'theme="1"', 'theme="3"', 'theme="2"'] }), OFFICE_THEME);
  // The default font is theme colour 1 (dk1, the system's window text, saved as black).
  assert.deepEqual(model.workbook.defaultFormat, { font: 'Calibri', size: 11, colour: '#000000' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { colour: '#C0504D' });
  assert.equal(cellOf(model, 0, 1, 3)!.format, undefined, 'theme colour 1 is the default font\'s own colour');
  assert.equal(lookOfCell(model, 3).colour, '#1F497D', 'dk2 is theme colour 3');
  assert.equal(lookOfCell(model, 4).colour, '#EEECE1', 'lt2 is theme colour 2');
});

test('a tint makes a colour lighter or darker in HLS, as ECMA-376 says and LibreOffice shows (14.57)', () => {
  const model = colourBook(colourStyles({
    fills: ['theme="4" tint="0.39997558519241921"', 'theme="4" tint="-0.25"', 'theme="5" tint="0.8"', 'theme="9" tint="-0.5"',
      'theme="0" tint="-0.25"', 'rgb="FF4F81BD" tint="0.5"', 'theme="5" tint="2"', 'theme="5" tint="-1"', 'theme="4" tint="x"'],
    fonts: ['theme="4" tint="0.6"', 'rgb="FF4F81BD" tint="-0.25"'],
  }), OFFICE_THEME);
  const fills = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => lookOfCell(model, k).fill);
  assert.deepEqual(fills, ['#95B3D7', '#376092', '#F2DCDB', '#984807', '#BFBFBF', '#A7C0DE', '#FFFFFF', '#000000', '#4F81BD']);
  assert.equal(lookOfCell(model, 10).colour, '#B9CDE5');
  assert.equal(lookOfCell(model, 11).colour, '#376092');
});

test('an indexed colour is the standard palette\'s, or the file\'s own where the file\'s list reaches; 64, 65 and auto are system colours and give none (14.57)', () => {
  const standard = colourBook(colourStyles({
    fills: ['indexed="10"', 'indexed="63"', 'indexed="10" tint="-0.5"', 'indexed="64"', 'indexed="65"', 'auto="1"', 'indexed="80"'],
    fonts: ['indexed="12"'],
  }), OFFICE_THEME);
  assert.deepEqual([1, 2, 3].map((k) => lookOfCell(standard, k).fill), ['#FF0000', '#333333', '#800000']);
  for (const k of [4, 5, 6, 7]) assert.equal(lookOfCell(standard, k).fill, undefined, `fill ${k}`);
  assert.equal(lookOfCell(standard, 8).colour, '#0000FF');
  // The file's own list replaces the standard palette as far as it reaches.
  const own = colourBook(colourStyles({
    fills: ['indexed="0"', 'indexed="2"', 'indexed="3"', 'indexed="10"'],
    fonts: ['indexed="1"'],
    colors: '<colors><indexedColors><rgbColor rgb="00112233"/><rgbColor rgb="00445566"/><rgbColor rgb="00778899"/></indexedColors></colors>',
  }), OFFICE_THEME);
  assert.deepEqual([1, 2, 3, 4].map((k) => lookOfCell(own, k).fill), ['#112233', '#778899', '#00FF00', '#FF0000']);
  assert.equal(lookOfCell(own, 5).colour, '#445566');
});

test('a colour that names more than one thing is read in LibreOffice\'s order: the theme, then the RGB value, then the index (14.57)', () => {
  const model = colourBook(colourStyles({ fills: ['theme="4" rgb="FFFF0000"', 'rgb="FF00FF00" indexed="10"', 'indexed="10" auto="1"'] }), OFFICE_THEME);
  assert.deepEqual([1, 2, 3].map((k) => lookOfCell(model, k).fill), ['#4F81BD', '#00FF00', '#FF0000']);
});

test('a border of a theme colour is read as the theme\'s colour (14.57)', () => {
  const model = colourBook(colourStyles({ borders: ['theme="8"', 'theme="4" tint="-0.25"', 'indexed="10" tint="0.4"'] }), OFFICE_THEME);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { border: 'left:thick#4BACC6' });
  assert.equal(lookOfCell(model, 2).border, 'left:thick#376092');
  assert.equal(lookOfCell(model, 3).border, 'left:thick#FF6666');
});

test('a theme colour the file cannot give is what LibreOffice shows: white in a fill, no colour in a font or a border (14.57)', () => {
  const styles = colourStyles({ fills: ['theme="4"', 'theme="4" tint="0.4"'], fonts: ['theme="5"'], borders: ['theme="4"'] });
  const look = (model: SheetModel) => [lookOfCell(model, 1).fill, lookOfCell(model, 2).fill, lookOfCell(model, 3).colour, lookOfCell(model, 4).border];
  // A workbook with no theme part.
  const none = colourBook(styles, undefined);
  assert.deepEqual(look(none), ['#FFFFFF', '#FFFFFF', undefined, 'left:thick']);
  assert.equal(none.workbook.defaultFormat?.colour, undefined, 'the default font\'s theme colour 1 is no colour');
  // A theme part in the package that the workbook does not name is never unpacked, so it is no theme.
  const parts: string[] = [];
  readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: '<sheetData/>' }], extra: [{ name: 'xl/theme/theme1.xml', data: OFFICE_THEME }] }), 'u.xlsx', (part) => parts.push(part));
  assert.equal(parts.includes('xl/theme/theme1.xml'), false);
  const unrelated = colourBook(styles, undefined, { extra: [{ name: 'xl/theme/theme1.xml', data: OFFICE_THEME }] });
  assert.deepEqual(look(unrelated), look(none));
  // An index the theme does not hold, and one that is not a number.
  const outside = colourBook(colourStyles({ fills: ['theme="12"', 'theme="-1"'], fonts: ['theme="99"'], borders: ['theme="12"'] }), OFFICE_THEME);
  assert.deepEqual([lookOfCell(outside, 1).fill, lookOfCell(outside, 2).fill, lookOfCell(outside, 3).colour, lookOfCell(outside, 4).border],
    ['#FFFFFF', '#FFFFFF', undefined, 'left:thick']);
});

test('a damaged theme part refuses the file as damaged, and a theme part with a DOCTYPE as unsafe, as any other part (14.57)', () => {
  const styles = colourStyles({ fills: ['theme="4"'] });
  const book = (theme: string) => buildXlsx({ styles, sheets: [{ name: 'S', xml: rows([[1, '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c>']]) }], theme });
  assert.equal(outcome(() => readXlsx(book('<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements>'), 'd.xlsx')), DAMAGED);
  assert.equal(outcome(() => readXlsx(book('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e "x">]><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>'), 'u.xlsx')), UNSAFE);
  // A theme part that is well-formed and holds no colour scheme is a theme with no colours.
  const empty = readXlsx(book('<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/>'), 'e.xlsx');
  assert.equal(lookOfCell(empty, 1).fill, '#FFFFFF');
});

test('a cell whose fill changes from none to a theme colour has two different looks (14.57)', () => {
  const styles = colourStyles({ fills: ['theme="4"'] });
  const before = readXlsx(buildXlsx({ styles, theme: OFFICE_THEME, sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" s="0"><v>1</v></c>']]) }] }), 'before.xlsx');
  const after = readXlsx(buildXlsx({ styles, theme: OFFICE_THEME, sheets: [{ name: 'S', xml: rows([[1, '<c r="A1" s="1"><v>1</v></c>']]) }] }), 'after.xlsx');
  assert.equal(lookOfCell(before, 0).fill, undefined);
  assert.equal(lookOfCell(after, 0).fill, '#4F81BD');
  assert.ok(!sameLook(lookOfCell(before, 0), lookOfCell(after, 0)));
});

// ---------------------------------------------------------------------------
// The apply flags of a cell style (Stage 14 Part E round 6, the reviewer's bug): a cell style's own
// number format, font, fill, border and alignment always count, whatever its apply flags say, as
// LibreOffice 26.2 shows them (review-shots/s14-e-round6.md); LibreOffice writes applyFont="false"
// on the first cell style of every XLSX it saves.

const RED_ARIAL_14 = '<font><b/><sz val="14"/><color rgb="FFFF0000"/><name val="Arial"/></font>';
const GREEN_CALIBRI_11 = '<font><sz val="11"/><color rgb="FF00B050"/><name val="Calibri"/></font>';
const FLAG_FILLS = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>',
  '<fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/><bgColor indexed="64"/></patternFill></fill>'];
const FLAG_BORDERS = ['<border><left/><right/><top/><bottom/><diagonal/></border>',
  '<border><left style="thin"><color rgb="FFFF0000"/></left><right style="thin"><color rgb="FFFF0000"/></right>'
  + '<top style="thin"><color rgb="FFFF0000"/></top><bottom style="thin"><color rgb="FFFF0000"/></bottom><diagonal/></border>'];
const RED_THIN = 'left:thin#FF0000 right:thin#FF0000 top:thin#FF0000 bottom:thin#FF0000';
const FLAG_GROUPS = ['Font', 'Fill', 'Border', 'NumberFormat', 'Alignment'] as const;

/** A style part of the round 6 flag proof, with the two named styles LibreOffice's proof file has. */
function flagStyles(xfs: readonly string[]): string {
  return '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.000"/></numFmts>'
    + `<fonts count="3">${CALIBRI_11}${RED_ARIAL_14}${GREEN_CALIBRI_11}</fonts>`
    + `<fills count="4">${FLAG_FILLS.join('')}</fills><borders count="2">${FLAG_BORDERS.join('')}</borders>`
    + '<cellStyleXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'
    + '<xf numFmtId="164" fontId="1" fillId="2" borderId="1"><alignment horizontal="center"/></xf></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="2"><cellStyle name="Normal" xfId="0" builtinId="0"/><cellStyle name="Loud" xfId="1"/></cellStyles>';
}
/** One cell a cell style, in row 1 from A, each holding the number 45000.25. */
const flagBook = (xfs: readonly string[], name: string) =>
  workbookOf(flagStyles(xfs), xfs.map((_, k) => `<c r="${String.fromCharCode(65 + k)}1" s="${k}"><v>45000.25</v></c>`).join(''), name);
const every = (value: string) => FLAG_GROUPS.map((group) => ` apply${group}="${value}"`).join('');

test('a cell style\'s own font, fill, border, number format and alignment count when its apply flags say "0" or "false", as LibreOffice shows them (round 6)', () => {
  const loud = 'numFmtId="164" fontId="1" fillId="2" borderId="1"';
  const xfs = [
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"${every('false')}/>`,
    // Every group at "0": on the named style "Normal" (its own values differ from it) and on "Loud" (the same).
    `<xf ${loud} xfId="0"${every('0')}><alignment horizontal="center"/></xf>`,
    `<xf ${loud} xfId="1"${every('0')}><alignment horizontal="center"/></xf>`,
    // Its own values are the default's, its named style's are Loud's: LibreOffice shows the default.
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="1"${every('0')}/>`,
    // The reviewer's second shape: a green font on a green fill, every flag "false".
    `<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0"${every('false')}/>`,
  ];
  for (const value of ['0', 'false']) {
    xfs.push(`<xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="${value}"/>`,
      `<xf numFmtId="0" fontId="0" fillId="2" borderId="0" applyFill="${value}"/>`,
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="${value}"/>`,
      `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="${value}"/>`,
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="${value}"><alignment horizontal="center"/></xf>`);
  }
  const model = flagBook(xfs, 'flags.xlsx');
  const formatOf = (k: number) => cellOf(model, 0, 1, k + 1)!.format;
  const font = { bold: true, font: 'Arial', size: 14, colour: '#FF0000' };
  assert.deepEqual(model.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.equal(formatOf(0), undefined);
  assert.deepEqual(formatOf(1), { numberFormat: '0.000', ...font, fill: '#FFFF00', border: RED_THIN, alignment: 'centre' });
  assert.deepEqual(formatOf(2), formatOf(1));
  assert.equal(formatOf(3), undefined);
  assert.deepEqual(formatOf(4), { colour: '#00B050', fill: '#00FF00' });
  for (const at of [5, 10]) {
    assert.deepEqual(formatOf(at), font);
    assert.deepEqual(formatOf(at + 1), { fill: '#FFFF00' });
    assert.deepEqual(formatOf(at + 2), { border: RED_THIN });
    assert.deepEqual(formatOf(at + 3), { numberFormat: '0.000' });
    assert.deepEqual(formatOf(at + 4), { alignment: 'centre' });
  }
  // The same cells with every flag at "1" give the same formats.
  const on = flagBook(xfs.map((xf) => xf.replace(/apply(\w+)="(?:0|false)"/g, 'apply$1="1"')), 'on.xlsx');
  assert.deepEqual(on.workbook.sheets, model.workbook.sheets);
  assert.deepEqual(on.workbook.defaultFormat, model.workbook.defaultFormat);
});

test('a workbook shaped as LibreOffice saves one (applyFont="false" on the first cell style) has its default font (round 6)', () => {
  const lo = ' applyFont="false" applyBorder="false" applyAlignment="false" applyProtection="false"';
  const align = '<alignment horizontal="general" vertical="bottom" textRotation="0" wrapText="false" indent="0" shrinkToFit="false"/><protection locked="true" hidden="false"/>';
  const styles = '<numFmts count="1"><numFmt numFmtId="164" formatCode="General"/></numFmts>'
    + '<fonts count="2"><font><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b val="true"/><sz val="10"/><name val="Arial"/><family val="2"/></font></fonts>'
    + `<fills count="2">${FLAG_FILLS[0]}${FLAG_FILLS[1]}</fills><borders count="1">${FLAG_BORDERS[0]}</borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyFont="true" applyBorder="true" applyAlignment="true" applyProtection="true">${align}</xf></cellStyleXfs>`
    + `<cellXfs count="2"><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0"${lo}>${align}</xf>`
    + `<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0"${lo.replace('applyFont="false"', 'applyFont="true"')}>${align}</xf></cellXfs>`;
  const model = workbookOf(styles, '<c r="A1" s="0"><v>1</v></c><c r="B1" s="1"><v>2</v></c><c r="C1" s="0"/>', 'lo.xlsx');
  assert.deepEqual(model.workbook.defaultFormat, { font: 'Arial', size: 10 });
  assert.equal(cellOf(model, 0, 1, 1)!.format, undefined);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { bold: true });
  // The empty cell on the default style is not a cell.
  assert.equal(model.workbook.sheets[0]!.cells.length, 2);
  assert.deepEqual(lookAt(model, 2), { bold: true, font: 'Arial', size: 10 });
});

test('a number on a date format is a date when the cell style says applyNumberFormat="0" or "false" (round 6)', () => {
  const xfs = [PLAIN_XF, '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="0"/>',
    '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="false"/>'];
  const model = workbookOf(styleSheet({ fonts: [CALIBRI_11], xfs }), '<c r="A1" s="1"><v>45000.25</v></c><c r="B1" s="2"><v>45000.25</v></c><c r="C1"><v>45000.25</v></c>', 'date.xlsx');
  for (const column of [1, 2]) {
    assert.deepEqual(cellOf(model, 0, 1, column)!.value, { kind: 'date', stored: '45000.25' });
    assert.deepEqual(cellOf(model, 0, 1, column)!.format, { numberFormat: 'm/d/yyyy' });
  }
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'number', number: 45000.25 });
});

test('the horizontal alignment "general" is no alignment (round 6)', () => {
  const general = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment horizontal="general"/></xf>';
  const centre = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment horizontal="center"/></xf>';
  // A cell on "general" is a cell with no alignment, and an empty one is not a cell.
  const model = workbookOf(styleSheet({ fonts: [CALIBRI_11], xfs: [PLAIN_XF, general] }), '<c r="A1" s="1"><v>1</v></c><c r="B1" s="1"/>', 'general.xlsx');
  assert.equal(cellOf(model, 0, 1, 1)!.format, undefined);
  assert.equal(model.workbook.sheets[0]!.cells.length, 1);
  // A default on "general" sets no alignment, so a centred cell differs from it by the alignment only.
  const lo = workbookOf(styleSheet({ fonts: [CALIBRI_11], xfs: [general, centre, PLAIN_XF] }), '<c r="A1"><v>1</v></c><c r="B1" s="1"><v>1</v></c><c r="C1" s="2"><v>1</v></c>', 'lo.xlsx');
  assert.deepEqual(lo.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.deepEqual(cellOf(lo, 0, 1, 2)!.format, { alignment: 'centre' });
  assert.equal(cellOf(lo, 0, 1, 3)!.format, undefined);
});

// ---------------------------------------------------------------------------
// One cell at one place (the owner's answer of 2026-12-24, 14.59): "14.55 holds for an XLSX too:
// one cell at one place, the last value written (with its formula) and the last format written,
// and an empty record never removes a value." Every expected cell is what LibreOffice 26.2 shows
// for the same sheet (review-shots/s14-e-round6.md); a `<c>` with no `s` writes no format.

/** The text, number or date of a cell, for short assertions. */
const shown = (cell: SheetCell) => {
  const v = cell.value;
  return v.kind === 'text' ? v.text : v.kind === 'number' ? v.number : v.kind === 'date' ? `date ${v.stored}` : v.kind;
};
const placesOf = (model: SheetModel) => model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column, shown(cell), cell.formula, cell.format]);
/** The sheet part's own count beside the cells kept: the walk that counts and the walk that keeps. */
function countsOf(sheetData: string): { counted: number; kept: number } {
  const bytes = buildXlsx({ sheets: [{ name: 'S', xml: sheetData }] });
  const counted = walkSheet(openPackage(bytes), 'xl/worksheets/sheet1.xml', NO_STYLES, undefined, false).count;
  const walk = walkSheet(openPackage(bytes), 'xl/worksheets/sheet1.xml', NO_STYLES, [], true);
  assert.equal(walk.count, counted);
  return { counted, kept: walk.cells.length };
}
/** Style 1 is a yellow fill and style 2 a date (numFmt 14) on a green fill, as in LibreOffice's proof files. */
const PLACE_STYLES = styleSheet({
  fonts: [CALIBRI_11],
  fills: FLAG_FILLS,
  xfs: [PLAIN_XF, '<xf numFmtId="0" fontId="0" fillId="2" borderId="0" applyFill="1"/>',
    '<xf numFmtId="14" fontId="0" fillId="3" borderId="0" applyFill="1" applyNumberFormat="1"/>'],
});
const YELLOW = { fill: '#FFFF00' };
const GREEN_DATE = { numberFormat: BUILT_IN_NUMBER_FORMATS[14], fill: '#00FF00' };

test('a sheet that names a place twice holds one cell there, the last value written: the three shapes of round 5 (14.59)', () => {
  const twoC = '<sheetData><row r="1"><c r="A1"><v>1</v></c><c r="A1"><v>2</v></c></row></sheetData>';
  const rowTwice = '<sheetData><row r="1"><c r="A1"><v>1</v></c></row><row r="1"><c r="A1" t="inlineStr"><is><t>second</t></is></c></row></sheetData>';
  // A cell with no address takes the column after the one before it: B1 again.
  const noAddress = '<sheetData><row r="1"><c r="B1"><v>1</v></c><c r="A1"><v>2</v></c><c><v>3</v></c></row></sheetData>';
  const read = (xml: string) => readXlsx(buildXlsx({ sheets: [{ name: 'S', xml }] }), 'twice.xlsx');
  assert.deepEqual(placesOf(read(twoC)), [[1, 1, 2, undefined, undefined]]);
  assert.deepEqual(placesOf(read(rowTwice)), [[1, 1, 'second', undefined, undefined]]);
  // The cells keep the order their first record came in.
  assert.deepEqual(placesOf(read(noAddress)), [[1, 2, 3, undefined, undefined], [1, 1, 2, undefined, undefined]]);
  // The limits count every `<c>` that makes a cell, so the count is never lower than the cells kept.
  assert.deepEqual(countsOf(twoC), { counted: 2, kept: 1 });
  assert.deepEqual(countsOf(rowTwice), { counted: 2, kept: 1 });
  assert.deepEqual(countsOf(noAddress), { counted: 3, kept: 2 });
});

test('a cell with no value never removes a value or its formula, and writes its format; a number is a date or not by the format it is now shown with (14.59)', () => {
  const model = workbookOf(PLACE_STYLES, '<c r="A1"><v>7</v></c><c r="A1" s="1"/>'
    + '<c r="B1" s="1" t="inlineStr"><is><t>t</t></is></c><c r="B1"/>'
    + '<c r="C1"><v>45000.25</v></c><c r="C1" s="2"/>'
    + '<c r="D1" s="2"><v>45000.25</v></c><c r="D1" s="1"/>'
    + '<c r="E1"><f>1+1</f><v>2</v></c><c r="E1" s="1"/>', 'value-then-empty.xlsx');
  assert.deepEqual(placesOf(model), [
    [1, 1, 7, undefined, YELLOW],
    // A `<c>` with no `s` writes no format: B1 keeps its yellow.
    [1, 2, 't', undefined, YELLOW],
    [1, 3, 'date 45000.25', undefined, GREEN_DATE],
    [1, 4, 45000.25, undefined, YELLOW],
    [1, 5, 2, '1+1', YELLOW],
  ]);
});

test('an empty cell written first takes the value written after it, and keeps its format when the value names no style (14.59)', () => {
  const before = workbookOf(PLACE_STYLES, '<c r="A1" s="1"/><c r="A1"><v>5</v></c>'
    + '<c r="B1" s="1"/><c r="B1"/><c r="C1"/><c r="C1" s="1"/>', 'empty-then-value.xlsx');
  assert.deepEqual(placesOf(before), [[1, 1, 5, undefined, YELLOW], [1, 2, 'empty', undefined, YELLOW], [1, 3, 'empty', undefined, YELLOW]]);
  // `s="0"` names the first cell style, which sets nothing: it writes that, and an empty cell left with no format is no cell.
  const explicit = workbookOf(PLACE_STYLES, '<c r="A1" s="1"/><c r="A1" s="0"><v>5</v></c>'
    + '<c r="B1" s="1"><v>6</v></c><c r="B1" s="0"/>'
    + '<c r="C1" s="2"><v>45000.25</v></c><c r="C1" s="0"/>'
    + '<c r="D1" s="1"><v>8</v></c><c r="D1"><v>9</v></c>'
    + '<c r="E1" s="1"/><c r="E1" s="0"/>', 'explicit-s0.xlsx');
  assert.deepEqual(placesOf(explicit), [
    [1, 1, 5, undefined, undefined],
    [1, 2, 6, undefined, undefined],
    [1, 3, 45000.25, undefined, undefined],
    [1, 4, 9, undefined, YELLOW],
  ]);
});

// ---------------------------------------------------------------------------
// The border of a merged range (the owner's answer of 2026-12-24, 14.65): "The border of a merged
// range is read as LibreOffice shows it: its left and top sides from its top-left cell, its right
// side from its top-right cell and its bottom side from its bottom-left cell." Every expected border
// is what LibreOffice 26.2 shows for the same file (review-shots/s14-e/r7-c2-make-probes.py, m-xlsx.xlsx).

/** A border of the sides given, each a style and an ARGB colour. */
function sides(given: { left?: string; right?: string; top?: string; bottom?: string }): string {
  const one = (name: 'left' | 'right' | 'top' | 'bottom') => {
    const value = given[name];
    if (value === undefined) return `<${name}/>`;
    const [style, rgb] = value.split(' ');
    return `<${name} style="${style}"><color rgb="${rgb}"/></${name}>`;
  };
  return `<border>${one('left')}${one('right')}${one('top')}${one('bottom')}<diagonal/></border>`;
}
const BLACK = 'thin FF000000', RED = 'thin FFFF0000', BLUE = 'thin FF0000FF', GREEN = 'thin FF00FF00';
/** The cell styles of the proof: 0 nothing, 1 left+top, 2 right red, 3 bottom blue, 4 right+bottom green, 5 all four, 6 left medium purple. */
const MERGE_STYLES = styleSheet({
  fonts: [CALIBRI_11],
  borders: [sides({}), sides({ left: BLACK, top: BLACK }), sides({ right: RED }), sides({ bottom: BLUE }),
    sides({ right: GREEN, bottom: GREEN }), sides({ left: BLACK, right: BLACK, top: BLACK, bottom: BLACK }), sides({ left: 'medium FF800080' })],
  xfs: [0, 1, 2, 3, 4, 5, 6].map((k) => `<xf numFmtId="0" fontId="0" fillId="0" borderId="${k}"/>`),
});
/** A sheet of the cells given (address, style, value or none) and the merged ranges given. */
function mergedBook(styles: string, cells: readonly (readonly [string, number, number?])[], merges: readonly string[]): SheetModel {
  const byRow = new Map<number, string[]>();
  for (const [address, style, value] of [...cells].sort((a, b) => placeOf(a[0])[0] - placeOf(b[0])[0] || placeOf(a[0])[1] - placeOf(b[0])[1])) {
    const row = placeOf(address)[0];
    const xml = value === undefined ? `<c r="${address}" s="${style}"/>` : `<c r="${address}" s="${style}"><v>${value}</v></c>`;
    byRow.set(row, [...(byRow.get(row) ?? []), xml]);
  }
  const merge = `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`;
  return readXlsx(buildXlsx({ styles, sheets: [{ name: 'S', xml: rows([...byRow].map(([row, list]) => [row, list.join('')])) + merge }] }), 'merged.xlsx');
}
/** The border a cell really has, or "no cell". */
const borderAt = (model: SheetModel, address: string): string | null | 'no cell' => {
  const [row, column] = placeOf(address);
  const cell = cellOf(model, 0, row, column);
  return cell === undefined ? 'no cell' : (cellLook(model.workbook.defaultFormat, cell.format).border ?? null);
};
const B = '#000000', R = '#FF0000', U = '#0000FF';

test('14.65: a merged range has its top-left cell\'s left and top, its top-right cell\'s right and its bottom-left cell\'s bottom, as LibreOffice shows it', () => {
  const model = mergedBook(MERGE_STYLES, [
    ['B2', 1, 1], ['D2', 2], ['B4', 3],
    ['B10', 4, 2],
    ['B6', 0, 3], ['D7', 2],
    ['C14', 2],
    ['B16', 5, 5],
    ['B20', 5, 6], ['C20', 2],
    ['E2', 5, 7],
    ['H3', 3],
    ['K2', 6, 9], ['L3', 4],
    ['O2', 2, 10],
  ], ['B2:D4', 'B10:D12', 'B6:D8', 'B14:C14', 'B16:B18', 'B20:C21', 'E2:F2', 'H2:I3', 'K2:L3', 'N2:O2']);
  assert.deepEqual(['B2', 'B10', 'B6', 'B14', 'B16', 'B20', 'E2', 'H2', 'K2', 'N2'].map((address) => [address, borderAt(model, address)]), [
    // The four facts of the brief: all four sides; no right and no bottom; a right only D7 has is not shown; a right on C14 with nothing at B14.
    ['B2', `left:thin${B} right:thin${R} top:thin${B} bottom:thin${U}`],
    ['B10', null],
    ['B6', null],
    ['B14', `right:thin${R}`],
    // One column: the top-right cell is the top-left one. One row: the bottom-left cell is.
    ['B16', `left:thin${B} right:thin${B} top:thin${B}`],
    ['B20', `left:thin${B} right:thin${R} top:thin${B}`],
    ['E2', `left:thin${B} top:thin${B} bottom:thin${B}`],
    // No cell at the top-left: the range becomes one empty cell with the border found.
    ['H2', `bottom:thin${U}`],
    // The bottom-right cell gives nothing.
    ['K2', 'left:medium#800080'],
    ['N2', `right:thin${R}`],
  ]);
  assert.deepEqual(cellOf(model, 0, 2, 8)!.value, { kind: 'empty' });
  // The covered cells are not cells, the value of O2 with them.
  assert.deepEqual(['D2', 'B4', 'D7', 'C14', 'C20', 'H3', 'L3', 'O2'].map((address) => borderAt(model, address)), Array(8).fill('no cell'));
});

test('14.65: an empty top-left cell whose look then sets nothing is not a cell, and the number of cells never goes up', () => {
  // B10 is empty with a right and a bottom of its own, and nothing stands at D10 and B12.
  const empty = mergedBook(MERGE_STYLES, [['B10', 4], ['A1', 0, 1]], ['B10:D12']);
  assert.equal(borderAt(empty, 'B10'), 'no cell');
  assert.equal(empty.workbook.sheets[0]!.cells.length, 1);
  // A thousand ranges with nothing at their top-left and a right side on their top-right cell: as many cells after as before.
  const cells: [string, number][] = [];
  const merges: string[] = [];
  for (let k = 1; k <= 1000; k++) {
    cells.push([`C${k}`, 2]);
    merges.push(`B${k}:C${k}`);
  }
  const many = mergedBook(MERGE_STYLES, cells, merges);
  assert.equal(many.workbook.sheets[0]!.cells.length, 1000);
  assert.ok(many.workbook.sheets[0]!.cells.every((cell) => cell.column === 2 && cellLook(many.workbook.defaultFormat, cell.format).border === `right:thin${R}`));
  // The whole sheet as one range, found by its corners only.
  const whole = mergedBook(MERGE_STYLES, [['XFD1', 2], ['A1048576', 3]], ['A1:XFD1048576']);
  assert.deepEqual(whole.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column, cellLook(whole.workbook.defaultFormat, cell.format).border]),
    [[1, 1, `right:thin${R} bottom:thin${U}`]]);
});

test('14.65: the border is compared with the workbook\'s default look, and one look is one object', () => {
  // The default (the first cell style) has all four sides; a style with no border turns them off.
  const boxed = styleSheet({
    fonts: [CALIBRI_11],
    borders: [sides({ left: BLACK, right: BLACK, top: BLACK, bottom: BLACK }), sides({}), sides({ left: BLACK, top: BLACK, bottom: BLACK })],
    xfs: [0, 1, 2].map((k) => `<xf numFmtId="0" fontId="0" fillId="0" borderId="${k}"/>`),
  });
  const model = mergedBook(boxed, [['B2', 0, 1], ['E2', 0, 2], ['F2', 1], ['H2', 2, 3]], ['B2:C3', 'E2:F3']);
  // Nothing at C2 and B3: their sides are the default's, so B2 still looks like the default.
  assert.equal(cellOf(model, 0, 2, 2)!.format, undefined);
  // F2 has no right side, so E2:F3 has none; E3 is not there, so the bottom is the default's.
  assert.equal(borderAt(model, 'E2'), `left:thin${B} top:thin${B} bottom:thin${B}`);
  // That is the look of H2's own style, and it is the same object.
  assert.equal(cellOf(model, 0, 2, 5)!.format, cellOf(model, 0, 2, 8)!.format);
  // Two ranges given one new look share it.
  const two = mergedBook(MERGE_STYLES, [['B2', 1, 1], ['C2', 2], ['B5', 1, 2], ['C5', 2]], ['B2:C3', 'B5:C6']);
  assert.equal(borderAt(two, 'B2'), `left:thin${B} right:thin${R} top:thin${B}`);
  assert.equal(cellOf(two, 0, 2, 2)!.format, cellOf(two, 0, 5, 2)!.format);
});

test('14.65: ranges that overlap, repeat or name one cell never throw and never add cells', () => {
  const model = mergedBook(MERGE_STYLES, [['B2', 1, 1], ['C2', 2], ['C3', 2], ['D4', 3]], ['B2:C3', 'B2:C3', 'C3:D4', 'D4', 'D4:D4']);
  assert.ok(model.workbook.sheets[0]!.cells.length <= 4);
  assert.equal(borderAt(model, 'B2'), `left:thin${B} right:thin${R} top:thin${B}`);
});

// ---------------------------------------------------------------------------
// One number format written two ways (the owner's answer of 2026-12-24, 14.64): "Two number format
// codes that show every value the same way are the same number format. The built-in codes and a
// code with no locale tag are read in their English (United States) form, so the built-in formats
// 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as Excel and LibreOffice show them. Any two codes
// that can show one value differently stay different."

/**
 * The code LibreOffice 26.2 gives each built-in number format of an XLSX file that writes no code of
 * its own for it (measured, review-shots/s14-e-round7.md). Given the reader's code as a code of the
 * file's own, LibreOffice shows 0, 1, -1, 0.5, 1234.5, -1234.567, 46380.75, 1E10 and a text the same
 * way, with the same colour, for every one of them.
 */
const LIBREOFFICE_BUILT_IN: Readonly<Record<number, string>> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  5: '$#,##0_);($#,##0)', 6: '$#,##0_);[RED]($#,##0)', 7: '$#,##0.00_);($#,##0.00)', 8: '$#,##0.00_);[RED]($#,##0.00)',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'M/D/YYYY', 15: 'D-MMM-YY', 16: 'D-MMM', 17: 'MMM-YY', 18: 'H:MM AM/PM', 19: 'H:MM:SS AM/PM',
  20: 'H:MM', 21: 'H:MM:SS', 22: 'M/D/YYYY H:MM',
  37: '#,##0_);(#,##0)', 38: '#,##0_);[RED](#,##0)', 39: '#,##0.00_);(#,##0.00)', 40: '#,##0.00_);[RED](#,##0.00)',
  41: '_(* #,##0_);_(* (#,##0);_(* "-"_);_(@_)', 42: '_($* #,##0_);_($* (#,##0);_($* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', 44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)',
  45: 'MM:SS', 46: '[H]:MM:SS', 47: 'MM:SS.0', 48: '##0.0E+0', 49: '@',
};

test('14.64: each built-in number format is read in its English (United States) form, one number format with the code LibreOffice shows', () => {
  assert.deepEqual(Object.keys(BUILT_IN_NUMBER_FORMATS), Object.keys(LIBREOFFICE_BUILT_IN));
  for (const [id, code] of Object.entries(LIBREOFFICE_BUILT_IN)) {
    const ours = BUILT_IN_NUMBER_FORMATS[Number(id)]!;
    assert.ok(sameLook({ numberFormat: ours }, { numberFormat: code }), `built-in format ${id}: ${ours} and LibreOffice's ${code}`);
  }
  assert.equal(BUILT_IN_NUMBER_FORMATS[14], 'm/d/yyyy');
  assert.equal(BUILT_IN_NUMBER_FORMATS[22], 'm/d/yyyy h:mm');
  // Whether a cell shows a date does not move: 14 to 22 and 45 to 47, as before.
  const dates = Object.entries(BUILT_IN_NUMBER_FORMATS).filter(([, code]) => looksLikeDate(code)).map(([id]) => Number(id));
  assert.deepEqual(dates, [14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
});

test('14.64: a cell on the built-in format 14 or 22 is a date, read as "m/d/yyyy" or "m/d/yyyy h:mm"', () => {
  const xfs = [PLAIN_XF, '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>',
    '<xf numFmtId="22" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'];
  const model = workbookOf(styleSheet({ fonts: [CALIBRI_11], xfs }), '<c r="A1" s="1"><v>46380.75</v></c><c r="B1" s="2"><v>46380.75</v></c>', 'built-in.xlsx');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, { numberFormat: 'm/d/yyyy' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { numberFormat: 'm/d/yyyy h:mm' });
  // The same cell in a file LibreOffice saved again, which writes the code "M/D/YYYY" of its own, has the same look.
  const saved = workbookOf(styleSheet({ numFmts: '<numFmts count="1"><numFmt numFmtId="164" formatCode="M/D/YYYY"/></numFmts>', fonts: [CALIBRI_11], xfs: [PLAIN_XF, '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'] }),
    '<c r="A1" s="1"><v>46380.75</v></c>', 'saved.xlsx');
  assert.deepEqual(cellOf(saved, 0, 1, 1)!.value, { kind: 'date', stored: '46380.75' });
  assert.ok(sameLook(lookAt(model, 1), lookAt(saved, 1)));
});

test('14.64: a file that writes its own code for the number 14 or 22 is read with that code, as LibreOffice shows it, and the cell is a date only when that code is one', () => {
  const numFmts = '<numFmts count="2"><numFmt numFmtId="14" formatCode="dd/mm/yyyy"/><numFmt numFmtId="22" formatCode="0.00"/></numFmts>';
  const xfs = [PLAIN_XF, '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>',
    '<xf numFmtId="22" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/>'];
  const model = workbookOf(styleSheet({ numFmts, fonts: [CALIBRI_11], xfs }), '<c r="A1" s="1"><v>46380.75</v></c><c r="B1" s="2"><v>46380.75</v></c>', 'own.xlsx');
  // LibreOffice shows 46380.75 as 24/12/2026 and as 46380.75 (review-shots/s14-e-round7.md).
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, { numberFormat: 'dd/mm/yyyy' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'number', number: 46380.75 });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, { numberFormat: '0.00' });
  // A code of the file's own for 14 is not the built-in 14: dd/mm/yyyy shows 24/12/2026 where m/d/yyyy shows 12/24/2026.
  assert.ok(!sameLook(lookAt(model, 1), { numberFormat: BUILT_IN_NUMBER_FORMATS[14]! }));
});

// ---------------------------------------------------------------------------
// Linked workbooks (the owner's answer of 2026-12-25, 14.69): a formula that uses another workbook
// names it by its file name, read from the relationships of the link's part; the part itself (the
// values it keeps of the linked file) is never unpacked, and the linked file is never opened.

const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const LINK_PATH = `${REL_NS}/externalLinkPath`;
const attrText = (text: string): string => xmlText(text).replace(/"/g, '&quot;');

/** The relationships file of a link's part, with these relationships in it. */
const linkRels = (...relationships: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS_NS}">${relationships.join('')}</Relationships>`;
/** The relationship by which a link names the workbook it links to. */
const pathTo = (target: string, type = LINK_PATH, id = 'rId1'): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${attrText(target)}" TargetMode="External"/>`;
/** A link's own part, as Excel writes it: the linked sheet's names and the values it last read there. */
const LINK_PART = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><externalLink xmlns="${MAIN_NS}"><externalBook xmlns:r="${REL_NS}" r:id="rId1">`
  + '<sheetNames><sheetName val="Sheet1"/></sheetNames><sheetDataSet><sheetData sheetId="0"><row r="1"><cell r="A1"><v>999</v></cell></row></sheetData></sheetDataSet>'
  + '</externalBook></externalLink>';

/** One `<externalReference>` of the workbook; a string is the Target of a link to a workbook, as Excel writes one. */
interface LinkEntry {
  /** The relationships file of the link's part; none when left out. */
  readonly rels?: string;
  /** The link's part; LINK_PART when left out, and no part in the package when null. */
  readonly part?: string | null;
  /** The workbook's relationship to the part, instead of the usual one. */
  readonly relationship?: string;
  /** The `<externalReference>` element, instead of the usual one. */
  readonly reference?: string;
}

/** A workbook of one sheet that lists one `<externalReference>` for each entry, in order. */
function linkedWorkbook(sheetXml: string, entries: readonly (LinkEntry | string)[], linkType = `${REL_NS}/externalLink`): Uint8Array {
  const all = entries.map((entry): LinkEntry => (typeof entry === 'string' ? { rels: linkRels(pathTo(entry)) } : entry));
  const references = all.map((entry, k) => entry.reference ?? `<externalReference r:id="rIdLink${k + 1}"/>`).join('');
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">`
    + `<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets><externalReferences>${references}</externalReferences></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELS_NS}">`
    + `<Relationship Id="rId1" Type="${REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>`
    + all.map((entry, k) => entry.relationship ?? `<Relationship Id="rIdLink${k + 1}" Type="${linkType}" Target="externalLinks/externalLink${k + 1}.xml"/>`).join('')
    + '</Relationships>';
  const extra = all.flatMap((entry, k) => [
    ...(entry.part === null ? [] : [{ name: `xl/externalLinks/externalLink${k + 1}.xml`, data: entry.part ?? LINK_PART }]),
    ...(entry.rels === undefined ? [] : [{ name: `xl/externalLinks/_rels/externalLink${k + 1}.xml.rels`, data: entry.rels }]),
  ]);
  return buildXlsx({ sheets: [{ name: 'Sheet1', xml: sheetXml }], workbook, rels, extra });
}

/** A sheet whose column A holds these formulas, from A1 down. */
const formulaColumn = (formulas: readonly string[]): string => sheetOf(formulas.map((text, k) => `<c r="A${k + 1}"><f>${xmlText(text)}</f></c>`));
/** The formulas of column A, from A1 down. */
const columnFormulas = (model: SheetModel, count: number): (string | undefined)[] => Array.from({ length: count }, (_, k) => formulaAt(model, `A${k + 1}`));
/** The formulas the reader gives for these, in a workbook that lists these links. */
const linkedFormulas = (formulas: readonly string[], entries: readonly (LinkEntry | string)[], linkType?: string): (string | undefined)[] =>
  columnFormulas(readXlsx(linkedWorkbook(formulaColumn(formulas), entries, linkType), 'l.xlsx'), formulas.length);

test('14.69: a formula that uses another workbook names it by its file name, so Budget2025 against Budget2026 is another formula', () => {
  const formulas = ['[1]Sheet1!A1*2', 'SUM([1]Sheet1!A1:B3)', "'[1]Sheet 1'!A1", '[1]!Total', '[1]Jan:Mar!A1', '[1]Sheet1!$A$1+Sheet1!A1'];
  const old = linkedFormulas(formulas, ['../Budget2025.xlsx']);
  const now = linkedFormulas(formulas, ['../Budget2026.xlsx']);
  assert.deepEqual(old, ['[Budget2025.xlsx]Sheet1!A1*2', 'SUM([Budget2025.xlsx]Sheet1!A1:B3)', "'[Budget2025.xlsx]Sheet 1'!A1",
    '[Budget2025.xlsx]!Total', '[Budget2025.xlsx]Jan:Mar!A1', '[Budget2025.xlsx]Sheet1!$A$1+Sheet1!A1']);
  assert.deepEqual(now, ['[Budget2026.xlsx]Sheet1!A1*2', 'SUM([Budget2026.xlsx]Sheet1!A1:B3)', "'[Budget2026.xlsx]Sheet 1'!A1",
    '[Budget2026.xlsx]!Total', '[Budget2026.xlsx]Jan:Mar!A1', '[Budget2026.xlsx]Sheet1!$A$1+Sheet1!A1']);
  // Each formula is another formula, though the file stores the same text for it: "[1]".
  old.forEach((formula, k) => assert.notEqual(formula, now[k]));
});

test('14.69: the folder is not read: the same file in another folder is the same formula, by every relationship type a link may use', () => {
  for (const target of ['Budget2026.xlsx', '../Budget2026.xlsx', '../../Shared/Budget2026.xlsx', 'file:///C:/Users/a/Documents/Budget2026.xlsx',
    '/home/b/reports/Budget2026.xlsx', 'Reports\\2026\\Budget2026.xlsx', 'file:///\\\\server\\share\\Budget2026.xlsx']) {
    assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], [target]), ['[Budget2026.xlsx]Sheet1!A1'], target);
  }
  // A Strict Open XML workbook's relationship to the link, and each type a link may name its file by.
  assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], ['../Budget2026.xlsx'], 'http://purl.oclc.org/ooxml/officeDocument/relationships/externalLink'), ['[Budget2026.xlsx]Sheet1!A1']);
  for (const type of ['http://purl.oclc.org/ooxml/officeDocument/relationships/externalLinkPath',
    'http://schemas.microsoft.com/office/2006/relationships/xlExternalLinkPath/xlPathMissing',
    'http://schemas.microsoft.com/office/2006/relationships/xlExternalLinkPath/xlStartup',
    'http://schemas.microsoft.com/office/2006/relationships/xlExternalLinkPath/xlLibrary']) {
    assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], [{ rels: linkRels(pathTo('C:\\Old\\Budget2026.xlsx', type)) }]), ['[Budget2026.xlsx]Sheet1!A1'], type);
  }
});

test('14.69: the file name is decoded, and the whole name takes quotes when it needs them, with an apostrophe doubled', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    ['My%20Budget.xlsx', '[1]Sheet1!A1', "'[My Budget.xlsx]Sheet1'!A1"],
    ['My%20Budget.xlsx', "'[1]Sheet 1'!A1", "'[My Budget.xlsx]Sheet 1'!A1"],
    ['My%20Budget.xlsx', '[1]!Total', "'[My Budget.xlsx]'!Total"],
    ['My%20Budget.xlsx', '[1]Jan:Mar!A1', "'[My Budget.xlsx]Jan:Mar'!A1"],
    ["Bob's%20Budget.xlsx", '[1]Sheet1!A1', "'[Bob''s Budget.xlsx]Sheet1'!A1"],
    ["Bob's.xlsx", "'[1]Sheet 1'!A1", "'[Bob''s.xlsx]Sheet 1'!A1"],
    ['Budget-2026.xlsx', '[1]Sheet1!A1', "'[Budget-2026.xlsx]Sheet1'!A1"],
    ['Caf%C3%A9.xlsx', '[1]Sheet1!A1', '[Café.xlsx]Sheet1!A1'],
    // Kept as written: an escape that cannot be decoded, and one that decodes to a control character.
    ['Budget%ZZ.xlsx', '[1]Sheet1!A1', "'[Budget%ZZ.xlsx]Sheet1'!A1"],
    ['Line%0ABreak.xlsx', '[1]Sheet1!A1', "'[Line%0ABreak.xlsx]Sheet1'!A1"],
  ];
  for (const [target, formula, expected] of cases) assert.deepEqual(linkedFormulas([formula], [target]), [expected], `${target} ${formula}`);
});

test('14.69: kept as the formula writes it, and never damaged: [0], a number with no entry, a DDE link, an OLE link, a broken relationship and a table\'s column', () => {
  const entries: (LinkEntry | string)[] = [
    // 1: a DDE link names no file: its part has no relationships.
    { part: `<externalLink xmlns="${MAIN_NS}"><ddeLink ddeService="Excel" ddeTopic="C:\\x.xls"/></externalLink>` },
    // 2: an OLE link names an object, not a workbook.
    { part: `<externalLink xmlns="${MAIN_NS}"><oleLink xmlns:r="${REL_NS}" r:id="rId1" progId="Word.Document.12"/></externalLink>`,
      rels: linkRels(`<Relationship Id="rId1" Type="${REL_NS}/oleObject" Target="file:///C:/x.docx" TargetMode="External"/>`) },
    // 3: an entry with no r:id.
    { reference: '<externalReference/>', rels: linkRels(pathTo('Three.xlsx')) },
    // 4: an r:id that names no relationship.
    { reference: '<externalReference r:id="rIdNone"/>', rels: linkRels(pathTo('Four.xlsx')) },
    // 5: an r:id that names the sheet's relationship.
    { reference: '<externalReference r:id="rId1"/>' },
    // 6: the workbook's relationship to the link points outside the file.
    { relationship: `<Relationship Id="rIdLink6" Type="${REL_NS}/externalLink" Target="file:///C:/Six.xlsx" TargetMode="External"/>` },
    // 7: the workbook's relationship is of another type.
    { relationship: `<Relationship Id="rIdLink7" Type="${REL_NS}/worksheet" Target="externalLinks/externalLink7.xml"/>`, rels: linkRels(pathTo('Seven.xlsx')) },
    // 8: the link's relationships file is not well-formed.
    { rels: `<Relationships xmlns="${PACKAGE_RELS_NS}"><Relationship Id="rId1" Type="${LINK_PATH}" Target="Eight.xlsx" TargetMode="External"` },
    // 9: two relationships of a path type, and a part whose externalBook names the first: read since
    // the owner's answer of 2026-12-27 to the review of 14.69 ("The right one is the one the
    // externalBook element names with its r:id"), so it is no longer kept as written.
    { rels: linkRels(pathTo('NineA.xlsx'), pathTo('NineB.xlsx', LINK_PATH, 'rId2')) },
    // 10: a relationship of a path type that points inside the file.
    { rels: linkRels(`<Relationship Id="rId1" Type="${LINK_PATH}" Target="../Ten.xlsx"/>`) },
    // 11: the link's part is not in the package.
    { part: null, rels: linkRels(pathTo('Eleven.xlsx')) },
    // 12: a Target that names a folder and no file.
    { rels: linkRels(pathTo('../folder/')) },
    // 13: a link to a workbook, so the formulas are read with the links.
    'Good.xlsx',
  ];
  const kept = [
    '[0]!Name', ...Array.from({ length: 12 }, (_, k) => `[${k + 1}]Sheet1!A1`), '[14]Sheet1!A1', '[013]Sheet1!A1',
    'SUM(Table1[13])', 'Table1[[#This Row],[13]]', "'Sheet [13]'!A1", '[13]+1',
  ];
  const bytes = linkedWorkbook(formulaColumn([...kept, '"[13]Sheet1!A1"&[13]Sheet1!A1']), entries);
  assert.equal(outcome(() => readXlsx(bytes, 'l.xlsx')), 'read');
  const formulas = columnFormulas(readXlsx(bytes, 'l.xlsx'), kept.length + 1);
  // Entry 9 is read by the relationship its externalBook names (the owner's answer of 2026-12-27).
  assert.deepEqual(formulas, [...kept.map((formula) => (formula === '[9]Sheet1!A1' ? '[NineA.xlsx]Sheet1!A1' : formula)), '"[13]Sheet1!A1"&[Good.xlsx]Sheet1!A1']);
});

test('14.69: the part of a link is never unpacked, so the values it keeps are never read; only its relationships are, and only when the workbook lists it', () => {
  const sheet = formulaColumn(['[1]Sheet1!A1', '[2]Sheet1!A1']);
  const parts: string[] = [];
  const model = readXlsx(linkedWorkbook(sheet, [`../${'Budget2026.xlsx'}`, { part: `<externalLink xmlns="${MAIN_NS}"><ddeLink ddeService="x" ddeTopic="y"/></externalLink>` }]), 'l.xlsx', (part) => parts.push(part));
  assert.deepEqual(columnFormulas(model, 2), ['[Budget2026.xlsx]Sheet1!A1', '[2]Sheet1!A1']);
  assert.deepEqual(parts.sort(), ['_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/externalLinks/_rels/externalLink1.xml.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  // The same package with a workbook that lists no link: no link's relationships are read, and "[1]" is kept as written.
  const unlisted: string[] = [];
  const bytes = buildXlsx({
    sheets: [{ name: 'Sheet1', xml: sheet }],
    extra: [{ name: 'xl/externalLinks/externalLink1.xml', data: LINK_PART }, { name: 'xl/externalLinks/_rels/externalLink1.xml.rels', data: linkRels(pathTo('../Budget2026.xlsx')) }],
  });
  assert.deepEqual(columnFormulas(readXlsx(bytes, 'l.xlsx', (part) => unlisted.push(part)), 2), ['[1]Sheet1!A1', '[2]Sheet1!A1']);
  assert.deepEqual(unlisted.sort(), ['_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  // Two entries that name one part read its relationships once.
  const once: string[] = [];
  const twice = linkedWorkbook(sheet, ['../Budget2026.xlsx', { reference: '<externalReference r:id="rIdLink1"/>' }]);
  assert.deepEqual(columnFormulas(readXlsx(twice, 'l.xlsx', (part) => once.push(part)), 2), ['[Budget2026.xlsx]Sheet1!A1', '[Budget2026.xlsx]Sheet1!A1']);
  assert.equal(once.filter((part) => part === 'xl/externalLinks/_rels/externalLink1.xml.rels').length, 1);
});

test('14.69: a formula shared by many cells names the linked workbook by its file name in every cell', () => {
  const cells = [giving('B1', 0, '[1]Sheet1!A1*2', 'B1:B3'), sharing('B2', 0), sharing('B3', 0), giving('C1', 1, "'[1]Sheet 1'!A1+1", 'C1:C2'), sharing('C2', 1)];
  const read = (target: string) => {
    const model = readXlsx(linkedWorkbook(sheetOf(cells), [target]), 'l.xlsx');
    return ['B1', 'B2', 'B3', 'C1', 'C2'].map((address) => formulaAt(model, address));
  };
  assert.deepEqual(read('../Budget2026.xlsx'), ['[Budget2026.xlsx]Sheet1!A1*2', '[Budget2026.xlsx]Sheet1!A2*2', '[Budget2026.xlsx]Sheet1!A3*2',
    "'[Budget2026.xlsx]Sheet 1'!A1+1", "'[Budget2026.xlsx]Sheet 1'!A2+1"]);
  assert.deepEqual(read('../My%20Budget.xlsx'), ["'[My Budget.xlsx]Sheet1'!A1*2", "'[My Budget.xlsx]Sheet1'!A2*2", "'[My Budget.xlsx]Sheet1'!A3*2",
    "'[My Budget.xlsx]Sheet 1'!A1+1", "'[My Budget.xlsx]Sheet 1'!A2+1"]);
});

test('14.69: the characters a long file name writes out in many cells are counted before any is built, and a file over LIMITS.zipUnpackedBytes is unsafe', () => {
  // A file name of 100,005 characters: each "[1]Sheet1!A1" writes out 100,016 characters.
  const long = `${'x'.repeat(100_000)}.xlsx`;
  const each = 1 + long.length + 1 + 'Sheet1!A1'.length;
  const fits = Math.floor(LIMITS.zipUnpackedBytes / each);
  const entry: LinkEntry = { rels: linkRels(pathTo(`../${long}`)) };
  // Three cells are read, each with the whole name.
  assert.deepEqual(linkedFormulas(['[1]Sheet1!A1', '[1]Sheet1!A2', '[1]Sheet1!A3'], [entry]), [`[${long}]Sheet1!A1`, `[${long}]Sheet1!A2`, `[${long}]Sheet1!A3`]);
  // One cell more than the bound holds is unsafe: the cells are plain formulas,
  const plain = Array.from({ length: fits + 1 }, (_, k) => `<c r="A${k + 1}"><f>[1]Sheet1!A1</f></c>`);
  assert.equal(outcome(() => readXlsx(linkedWorkbook(sheetOf(plain), [entry]), 'l.xlsx')), UNSAFE);
  // or one formula that the cells share.
  const shared = [giving('A1', 0, '[1]Sheet1!A1', `A1:A${fits + 1}`), ...Array.from({ length: fits }, (_, k) => sharing(`A${k + 2}`, 0))];
  assert.equal(outcome(() => readXlsx(linkedWorkbook(sheetOf(shared), [entry]), 'l.xlsx')), UNSAFE);
});

// ---------------------------------------------------------------------------
// A link whose part's relationships name more than one path (the owner's answer of 2026-12-27 to the
// review of 14.69): newer Excel often writes two of the same type for one link, the file's own
// Target and the same file by its whole address ([MS-XLSX] 2.6.228, alternateUrls; openpyxl's issue
// 2019 shows such a file). The one that counts is the one the part's externalBook names with its r:id.

/** A link's own part whose externalBook names `id` (none when undefined), with an alternateUrls naming the other address. */
const bookNaming = (id: string | undefined, inside = ''): string =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><externalLink xmlns="${MAIN_NS}" xmlns:xxl21="http://schemas.microsoft.com/office/spreadsheetml/2021/extlinks2021">`
  + `<externalBook xmlns:r="${REL_NS}"${id === undefined ? '' : ` r:id="${id}"`}><xxl21:alternateUrls absoluteUrl="rId2"/>${inside}`
  + '<sheetNames><sheetName val="Sheet1"/></sheetNames><sheetDataSet><sheetData sheetId="0"><row r="1"><cell r="A1"><v>999</v></cell></row></sheetData></sheetDataSet>'
  + '</externalBook></externalLink>';
/** The link of the review: rId1 the file's own Target, rId2 the same file by its whole address, both of the type externalLinkPath. */
const twoPaths = (name: string, folder = 'C:\\Work'): string => linkRels(pathTo(`file:///${folder}\\${name}`, LINK_PATH, 'rId2'), pathTo(name));

test('14.69: a link whose relationships name two paths is read by the one its externalBook names, so Budget2025 against Budget2026 is another formula', () => {
  const formulas = ['[1]Sheet1!A1*2', "'[1]Sheet 1'!A1"];
  // On 206f507 both read "[1]Sheet1!A1*2", so the change of the linked workbook was missed.
  assert.deepEqual(linkedFormulas(formulas, [{ rels: twoPaths('Budget2025.xlsx'), part: bookNaming('rId1') }]),
    ['[Budget2025.xlsx]Sheet1!A1*2', "'[Budget2025.xlsx]Sheet 1'!A1"]);
  assert.deepEqual(linkedFormulas(formulas, [{ rels: twoPaths('Budget2026.xlsx'), part: bookNaming('rId1') }]),
    ['[Budget2026.xlsx]Sheet1!A1*2', "'[Budget2026.xlsx]Sheet 1'!A1"]);
  // The same file in another folder is the same formula, and so is the same file named by its whole address.
  assert.deepEqual(linkedFormulas(formulas, [{ rels: twoPaths('Budget2026.xlsx', 'D:\\Archive\\2026'), part: bookNaming('rId1') }]),
    ['[Budget2026.xlsx]Sheet1!A1*2', "'[Budget2026.xlsx]Sheet 1'!A1"]);
  assert.deepEqual(linkedFormulas(formulas, [{ rels: twoPaths('Budget2026.xlsx'), part: bookNaming('rId2') }]),
    ['[Budget2026.xlsx]Sheet1!A1*2', "'[Budget2026.xlsx]Sheet 1'!A1"]);
  // Two paths that name two files: the one the externalBook names counts, whatever the order of the relationships.
  const other = linkRels(pathTo('Old.xlsx', LINK_PATH, 'rId2'), pathTo('New.xlsx'));
  assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], [{ rels: other, part: bookNaming('rId1') }]), ['[New.xlsx]Sheet1!A1']);
  assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], [{ rels: other, part: bookNaming('rId2') }]), ['[Old.xlsx]Sheet1!A1']);
  // Three paths, and the Strict namespace of the r:id.
  const three = linkRels(pathTo('A.xlsx'), pathTo('B.xlsx', LINK_PATH, 'rId2'), pathTo('C.xlsx', LINK_PATH, 'rId3'));
  const strict = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><externalLink xmlns="http://purl.oclc.org/ooxml/spreadsheetml/main">`
    + '<externalBook xmlns:r="http://purl.oclc.org/ooxml/officeDocument/relationships" r:id="rId3"/></externalLink>';
  assert.deepEqual(linkedFormulas(['[1]Sheet1!A1'], [{ rels: three, part: strict }]), ['[C.xlsx]Sheet1!A1']);
});

test('14.69: with more than one path, the link is kept as written when the externalBook names no path that points outside the file', () => {
  const rels = twoPaths('Budget2026.xlsx');
  const cases: readonly (readonly [string, LinkEntry])[] = [
    ['no r:id', { rels, part: bookNaming(undefined) }],
    ['an r:id that names no relationship', { rels, part: bookNaming('rIdNone') }],
    ['an r:id that names a relationship of another type', { rels: linkRels(pathTo('A.xlsx'), pathTo('B.xlsx', LINK_PATH, 'rId2'), `<Relationship Id="rId3" Type="${REL_NS}/oleObject" Target="file:///C:/x.docx" TargetMode="External"/>`), part: bookNaming('rId3') }],
    ['an r:id that names a path inside the file', { rels: linkRels(pathTo('A.xlsx'), `<Relationship Id="rId2" Type="${LINK_PATH}" Target="../B.xlsx"/>`), part: bookNaming('rId2') }],
    ['no externalBook', { rels, part: `<externalLink xmlns="${MAIN_NS}"><ddeLink ddeService="x" ddeTopic="y"/></externalLink>` }],
    ['an externalBook that is not the root\'s child', { rels, part: `<externalLink xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><extLst><externalBook r:id="rId1"/></extLst></externalLink>` }],
    ['a root that is not externalLink', { rels, part: `<other xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><externalBook r:id="rId1"/></other>` }],
    ['a part that is not well-formed', { rels, part: `<externalLink xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><externalBook r:id="rId1">` }],
    ['no part in the package', { rels, part: null }],
  ];
  for (const [what, entry] of cases) {
    assert.deepEqual(linkedFormulas(['[1]Sheet1!A1', '[2]Sheet1!A1'], [entry, 'Good.xlsx']), ['[1]Sheet1!A1', '[Good.xlsx]Sheet1!A1'], what);
  }
});

test('14.69: with one path the link\'s part is not unpacked; with more than one it is, for its externalBook\'s r:id, and its cached values are never kept', () => {
  const sheet = formulaColumn(['[1]Sheet1!A1', '[2]Sheet1!A1', '[3]Sheet1!A1']);
  const parts: string[] = [];
  const bytes = linkedWorkbook(sheet, [
    '../One.xlsx',
    { rels: twoPaths('Two.xlsx'), part: bookNaming('rId1') },
    { reference: '<externalReference r:id="rIdLink2"/>' },
  ]);
  const model = readXlsx(bytes, 'l.xlsx', (part) => parts.push(part));
  assert.deepEqual(columnFormulas(model, 3), ['[One.xlsx]Sheet1!A1', '[Two.xlsx]Sheet1!A1', '[Two.xlsx]Sheet1!A1']);
  assert.deepEqual(parts.sort(), ['_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/externalLinks/_rels/externalLink1.xml.rels',
    'xl/externalLinks/_rels/externalLink2.xml.rels', 'xl/externalLinks/externalLink2.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  // The value the link keeps of the linked file (999) is nowhere in the model: the one sheet holds the three formulas and nothing else.
  assert.equal(model.workbook.sheets.length, 1);
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column, cell.value.kind]), [[1, 1, 'empty'], [2, 1, 'empty'], [3, 1, 'empty']]);
});
