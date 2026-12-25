// The XLS reader (Stage 14 Part E, docs/STAGE14_PLAN.md, the plan's Part E and section 6.3, and
// the owner's answers of 2026-12-16, 2026-12-17 and 2026-12-18): what a workbook becomes in the
// shared language, the two streams it takes out, and every bound and hostile shape.
//
// The files are built by hand (fixture.ts), so the reader is tested on containers and records no
// library wrote. The plan's real files are not in the repository; they are read by a proof run
// from /tmp, whose output is in review-shots/s14-e/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { read as readContainer } from 'cfb';
import { readXls } from './read.ts';
import {
  REC, Writer, blank, bof, boolErr, buildXls, characters, concat, datemode, eof, externsheet, filepass, font, format,
  formula, label, labelSst, mergedCells, mulBlank, mulRk, number, palette, ptgExp, record, rk, rkValue, rstring,
  sheetPositions, shrfmla, sst, stringRecords, supbook, workbookStream, xf,
} from './fixture.ts';
import { buildContainer } from '../doc/containerFixture.ts';
import { summaryInformation } from '../doc/docFixture.ts';
import { packContainer } from '../../intake/partialSectorFixture.ts';
import { inspectContainer } from '../../intake/cfb.ts';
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

const cellOf = (model: SheetModel, sheet: number, row: number, column: number): SheetCell | undefined =>
  model.workbook.sheets[sheet]!.cells.find((cell) => cell.row === row && cell.column === column);

/**
 * The fonts of the tests. There is no font 4: the fifth FONT record is font 5, so the array holds
 * fonts 0, 1, 2, 3, 5, 6 and 7. Font 0 is Arial 10, plain, with no colour; the sixth record (font
 * 6) differs from it in every property, and the seventh (font 7) in its name and its size.
 */
const FONTS = [
  font({}),
  font({}),
  font({}),
  font({}),
  font({}),
  font({ name: 'Verdana', height: 240, weight: 0x02bc, italic: true, colour: 10 }),
  font({ name: 'Calibri', height: 220 }),
];

/** The number formats of the tests: one of the file's own. */
const FORMATS = [format(164, 'yyyy-mm-dd')];

/**
 * The cell formats of the tests: 0 sets nothing, 1 is a bold italic red Verdana on yellow with
 * borders and a centred alignment, 2 a date, 3 a built-in number format on another font, 4 a font
 * that is font 0 under another number (14.49), 5 a font that does not exist, 6 a pattern, 7 nothing
 * again, 8 an alignment alone, 9 a solid fill whose colours name none of the palette.
 */
const XFS = [
  xf({}),
  xf({ font: 6, alignment: 2, borders: [1, 1, 2, 2], borderColours: [8, 8, 10, 10], pattern: 1, foreground: 13 }),
  xf({ format: 164 }),
  xf({ font: 7, format: 2 }),
  xf({ font: 5 }),
  xf({ font: 4 }),
  xf({ pattern: 2, foreground: 10, background: 9 }),
  xf({ font: 0, format: 0 }),
  xf({ alignment: 1 }),
  xf({ pattern: 1, foreground: 64, background: 65 }),
];

const STYLES = [...FONTS, ...FORMATS, ...XFS];

const FULL: CellFormat = {
  bold: true, italic: true, font: 'Verdana', size: 12, colour: '#FF0000', fill: '#FFFF00',
  border: 'left:thin#000000 right:thin#000000 top:medium#FF0000 bottom:medium#FF0000', alignment: 'centre',
};

// ---------------------------------------------------------------------------
// What a workbook becomes

test('a small workbook is read into the shared language', () => {
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['Total'] }, { pieces: ['Ada'] }]), supbook(), externsheet()],
    sheets: [
      {
        name: 'Sales',
        records: [
          labelSst(0, 0, 0, 0),
          rk(0, 1, 0, rkValue({ whole: 1400 })),
          labelSst(1, 0, 1, 1),
          boolErr(1, 1, 0, 1, false),
          boolErr(1, 2, 0, 0x07, true),
          formula(2, 0, 0, { kind: 'number', value: 1400 }, [0x1e, 0x40, 0x1e, 0x00, 0x00]),
          number(2, 1, 2, 40575),
          label(3, 0, 0, 'inline'),
          // B4 is empty with a format (a cell); C4 is empty with no format (not a cell).
          blank(3, 1, 1),
          blank(3, 2, 0),
          mulRk(4, 0, [{ xf: 0, rk: rkValue({ whole: 1 }) }, { xf: 3, rk: rkValue({ whole: 2 }) }, { xf: 0, rk: rkValue({ whole: 3 }) }]),
          mulBlank(5, 0, [0, 1, 0, 1]),
        ],
      },
      { name: 'Empty', records: [] },
    ],
  });
  const model = readXls(bytes, 'book.xls');
  assert.equal(model.kind, 'sheet');
  assert.equal(model.format, 'xls');
  assert.deepEqual(model.workbook.details, { name: 'book.xls', sizeBytes: bytes.length, format: 'xls' });
  // This file holds no summary-information stream, so it gives no properties (a file that holds
  // one gives the properties the DOC reader reads from it, 14.50).
  assert.deepEqual(model.workbook.properties, {});
  assert.equal(model.workbook.dateSystem, '1900');
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.position]), [['Sales', 1], ['Empty', 2]]);

  const sales = model.workbook.sheets[0]!;
  assert.equal(sales.cells.length, 14);
  assert.deepEqual(sales.range, { rows: 6, columns: 4 });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'Total' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'number', number: 1400 });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'text', text: 'Ada' });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'boolean', boolean: true });
  assert.deepEqual(cellOf(model, 0, 2, 3)!.value, { kind: 'error', error: '#DIV/0!' });
  // A formula whose tokens cannot be read is kept as the tokens the file stores (14.63), and the
  // value beside it is the one the file stored.
  assert.deepEqual(cellOf(model, 0, 3, 1)!.value, { kind: 'number', number: 1400 });
  assert.equal(cellOf(model, 0, 3, 1)!.formula, '1e401e0000');
  // A number shown as a date is the serial the file stored, never converted.
  assert.deepEqual(cellOf(model, 0, 3, 2)!.value, { kind: 'date', stored: '40575' });
  assert.deepEqual(cellOf(model, 0, 4, 1)!.value, { kind: 'text', text: 'inline' });
  assert.deepEqual(cellOf(model, 0, 4, 2)!.value, { kind: 'empty' });
  assert.deepEqual(cellOf(model, 0, 4, 2)!.format, FULL);
  assert.equal(cellOf(model, 0, 4, 3), undefined, 'an empty cell with no format is not a cell');
  // MULRK: one cell a column, each with its own format. MULBLANK: only the two with a format are cells.
  assert.deepEqual(cellOf(model, 0, 5, 1)!.value, { kind: 'number', number: 1 });
  assert.deepEqual(cellOf(model, 0, 5, 2)!.value, { kind: 'number', number: 2 });
  assert.deepEqual(cellOf(model, 0, 5, 2)!.format, { numberFormat: '0.00', font: 'Calibri', size: 11 });
  assert.deepEqual(cellOf(model, 0, 5, 3)!.value, { kind: 'number', number: 3 });
  assert.deepEqual(cellOf(model, 0, 6, 2)!.value, { kind: 'empty' });
  assert.deepEqual(cellOf(model, 0, 6, 4)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 6, 1), undefined);
  assert.equal(cellOf(model, 0, 6, 3), undefined);
  // A cell with a value and no format has no format at all.
  assert.equal(cellOf(model, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 1)!.formula, undefined);

  // A sheet with no cell has no range.
  assert.deepEqual(model.workbook.sheets[1]!.cells, []);
  assert.equal(model.workbook.sheets[1]!.range, undefined);
});

test('RK values are decoded exactly, in all four encodings', () => {
  // A whole number, a whole number of hundredths, a double, a double of hundredths; each of them
  // positive, negative and large. The low two bits of an RK value are flags and never part of the number.
  const cases: readonly { readonly rk: number; readonly expected: number }[] = [
    { rk: rkValue({ whole: 12345 }), expected: 12345 },
    { rk: rkValue({ whole: 12345, hundredths: true }), expected: 12345 / 100 },
    { rk: rkValue({ number: 1.5 }), expected: 1.5 },
    { rk: rkValue({ number: 1.5, hundredths: true }), expected: 1.5 / 100 },
    { rk: rkValue({ whole: -1 }), expected: -1 },
    { rk: rkValue({ whole: -5, hundredths: true }), expected: -5 / 100 },
    { rk: rkValue({ number: -2.25 }), expected: -2.25 },
    { rk: rkValue({ number: 123456.75 }), expected: 123456.75 },
    { rk: rkValue({ whole: 536870911 }), expected: 536870911 },
    { rk: rkValue({ whole: -536870912 }), expected: -536870912 },
    { rk: 0x00000002, expected: 0 },
    { rk: 0x00000003, expected: 0 },
  ];
  const bytes = buildXls({
    sheets: [{ name: 'S', records: cases.map((entry, k) => rk(k, 0, 0, entry.rk)) }],
  });
  const model = readXls(bytes, 'rk.xls');
  assert.equal(model.workbook.sheets[0]!.cells.length, cases.length);
  cases.forEach((entry, k) => {
    const value = cellOf(model, 0, k + 1, 1)!.value;
    assert.deepEqual(value, { kind: 'number', number: entry.expected }, `RK ${entry.rk.toString(16)}`);
  });
  // A number whose high thirty bits are not a finite double is a damaged file.
  const notFinite = buildXls({ sheets: [{ name: 'S', records: [rk(0, 0, 0, 0x7ff00000)] }] });
  assert.equal(outcome(() => readXls(notFinite, 'nan.xls')), DAMAGED);
});

test('the shared-string table is read across CONTINUE records, with the flag of a split string changing', () => {
  const strings = Array.from({ length: 40 }, (_, k) => `string number ${k} with some text to make it long`);
  const table = sst([
    ...strings.map((text) => ({ pieces: [text] })),
    // A string cut between two characters: one byte a character first, then two bytes a character.
    { pieces: ['abc', { text: 'é☃', wide: true }] },
    // And the other way round.
    { pieces: [{ text: 'wide é', wide: true }, 'tail'] },
    // A string with formatting runs and phonetic data: neither is part of the text.
    { pieces: ['rich'], runs: 2, extended: 5 },
    { pieces: [''] },
  ], { maxRecord: 96 });
  assert.ok(table.length > 10, 'the table is cut into several records');
  assert.equal(table[0]![0]! | (table[0]![1]! << 8), REC.SST);
  assert.ok(table.slice(1).every((part) => (part[0]! | (part[1]! << 8)) === REC.CONTINUE), 'the rest are CONTINUE records');
  const bytes = buildXls({
    after: table,
    sheets: [{
      name: 'S',
      records: [
        labelSst(0, 0, 0, 0), labelSst(0, 1, 0, 40), labelSst(0, 2, 0, 41), labelSst(0, 3, 0, 42), labelSst(0, 4, 0, 43),
        labelSst(1, 0, 0, 39), labelSst(1, 1, 0, 17),
      ],
    }],
  });
  const model = readXls(bytes, 'sst.xls');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: strings[0] });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'text', text: 'abcé☃' });
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'text', text: 'wide étail' });
  assert.deepEqual(cellOf(model, 0, 1, 4)!.value, { kind: 'text', text: 'rich' });
  assert.deepEqual(cellOf(model, 0, 1, 5)!.value, { kind: 'text', text: '' });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'text', text: strings[39] });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'text', text: strings[17] });
  // Two cells that name one entry hold the same text (each cell has a value object of its own, as
  // in the XLSX reader).
  const twice = buildXls({
    after: sst([{ pieces: ['shared'] }, { pieces: ['other'] }]),
    sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 0), labelSst(0, 1, 0, 0), labelSst(0, 2, 0, 1)] }],
  });
  const both = readXls(twice, 'twice.xls');
  assert.deepEqual(cellOf(both, 0, 1, 1)!.value, { kind: 'text', text: 'shared' });
  assert.deepEqual(cellOf(both, 0, 1, 2)!.value, { kind: 'text', text: 'shared' });
  assert.deepEqual(cellOf(both, 0, 1, 3)!.value, { kind: 'text', text: 'other' });
});

test('the 1904 date system is recorded, and a date cell of a 1900 file and one of a 1904 file are the same moment (14.43, 14.44)', () => {
  // A1 is shown as a date (format 2 is "yyyy-mm-dd"); B1 is the same number shown as a number.
  const sheet = (serial: number) => [number(0, 0, 2, serial), number(0, 1, 0, serial)];
  const read = (serial: number, f1904: boolean, name: string) =>
    readXls(buildXls({ after: [...STYLES, datemode(f1904)], sheets: [{ name: 'S', records: sheet(serial) }] }), name);
  const storedOf = (model: SheetModel) => {
    const value = cellOf(model, 0, 1, 1)!.value;
    return value.kind === 'date' ? value.stored : '';
  };
  const old1900 = read(46346, false, 'old.xls');
  const new1904 = read(44884, true, 'new.xls');
  assert.equal(old1900.workbook.dateSystem, '1900');
  assert.equal(new1904.workbook.dateSystem, '1904');
  // The stored value is still shown as the file stores it.
  assert.deepEqual(cellOf(old1900, 0, 1, 1)!.value, { kind: 'date', stored: '46346' });
  assert.deepEqual(cellOf(new1904, 0, 1, 1)!.value, { kind: 'date', stored: '44884' });
  // The same moment: 46346 in a 1900 file and 44884 in a 1904 one.
  assert.equal(sameMoment(storedOf(old1900), old1900.workbook.dateSystem, storedOf(new1904), new1904.workbook.dateSystem), true);
  const other = read(44885, true, 'other.xls');
  assert.equal(sameMoment(storedOf(old1900), old1900.workbook.dateSystem, storedOf(other), other.workbook.dateSystem), false);
  // A number that is not shown as a date is never shifted.
  assert.deepEqual(cellOf(old1900, 0, 1, 2)!.value, { kind: 'number', number: 46346 });
  assert.deepEqual(cellOf(new1904, 0, 1, 2)!.value, { kind: 'number', number: 44884 });
  // A file with no DATEMODE record counts from 1900.
  assert.equal(readXls(buildXls({ after: STYLES, sheets: [{ name: 'S', records: [] }] }), 'none.xls').workbook.dateSystem, '1900');
});

test('a merged range is read as one cell in its top-left corner', () => {
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['corner'] }])],
    sheets: [{
      name: 'S',
      records: [
        labelSst(0, 0, 0, 0),
        // The other five cells of A1:C2 are empty with a format, as a merged range is written.
        blank(0, 1, 1), blank(0, 2, 1), blank(1, 0, 1), blank(1, 1, 1), blank(1, 2, 1),
        // B4:B6, whose corner is an empty cell with a format: the corner is kept, and the value
        // that is not in the corner is dropped.
        blank(3, 1, 1), number(4, 1, 0, 7), blank(5, 1, 1),
        // C8:C9, whose corner holds nothing: the value inside it is dropped and the range adds no
        // cell at all.
        number(8, 2, 0, 11),
        number(6, 0, 0, 9),
        mergedCells([[0, 1, 0, 2], [3, 5, 1, 1], [7, 8, 2, 2]]),
      ],
    }],
  });
  const model = readXls(bytes, 'merged.xls');
  const cells = model.workbook.sheets[0]!.cells;
  assert.deepEqual(cells.map((cell) => [cell.row, cell.column]), [[1, 1], [4, 2], [7, 1]]);
  assert.deepEqual(cells[0]!.value, { kind: 'text', text: 'corner' });
  assert.deepEqual(cells[1]!.value, { kind: 'empty' });
  assert.deepEqual(cells[2]!.value, { kind: 'number', number: 9 });
  // The used range is the kept cells' own.
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 7, columns: 2 });
});

test('the cell format is the XF the cell names, resolved once, and a property the file does not set is absent', () => {
  const records = XFS.map((_, index) => number(index, 0, index, index + 1));
  const bytes = buildXls({ after: STYLES, sheets: [{ name: 'S', records }] });
  const model = readXls(bytes, 'formats.xls');
  const formats = model.workbook.sheets[0]!.cells.map((cell) => cell.format);
  // 0 sets nothing; 1 is the full format.
  assert.equal(formats[0], undefined);
  assert.deepEqual(formats[1], FULL);
  // 2 a date; 3 a built-in number format on another font (bold and italic are not written, for
  // they are what font 0 has); 4 a font that is font 0 under another number (14.49).
  assert.deepEqual(formats[2], { numberFormat: 'yyyy-mm-dd' });
  assert.deepEqual(formats[3], { numberFormat: '0.00', font: 'Calibri', size: 11 });
  assert.equal(formats[4], undefined, 'a font that says what font 0 says adds nothing');
  assert.equal(formats[5], undefined, 'there is no font 4');
  // 6 a pattern, written as the pattern and the colours; 7 nothing; 8 an alignment alone.
  assert.deepEqual(formats[6], { fill: 'fine dots #FF0000 #FFFFFF' });
  assert.equal(formats[7], undefined);
  assert.deepEqual(formats[8], { alignment: 'left' });
  assert.equal(formats[9], undefined, 'a solid fill whose colours name none of the palette is no fill');
  // Every cell of one format shares one object.
  const twice = readXls(buildXls({ after: STYLES, sheets: [{ name: 'S', records: [number(0, 0, 1, 1), number(0, 1, 1, 2)] }] }), 'twice.xls');
  assert.equal(cellOf(twice, 0, 1, 1)!.format, cellOf(twice, 0, 1, 2)!.format);
  // A format index the file does not hold is no format.
  const unknown = readXls(buildXls({ after: STYLES, sheets: [{ name: 'S', records: [number(0, 0, 99, 1)] }] }), 'unknown.xls');
  assert.equal(cellOf(unknown, 0, 1, 1)!.format, undefined);
});

test('a font is compared by what it is, not by its number: a property equal to font 0 is not written (14.49)', () => {
  // Font 0 is Arial 10, plain, with no colour. The fifth FONT record (font 5) is the one the cells
  // name; there is no font 4.
  const read = (fonts: Uint8Array[], xfIndex: number) => readXls(buildXls({
    after: [...fonts, xf({ font: xfIndex })],
    sheets: [{ name: 'S', records: [number(0, 0, 0, 1), blank(0, 1, 0)] }],
  }), 'fonts.xls');
  const same = [font({}), font({}), font({}), font({}), font({})];
  // One workbook whose cells name font 0, one whose cells name font 5, which says what font 0
  // says: the same cells, and the empty cell with that format is not a cell in either.
  const byZero = read(same, 0);
  const byFive = read(same, 5);
  assert.deepEqual(byFive.workbook.sheets, byZero.workbook.sheets);
  assert.equal(cellOf(byZero, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(byZero, 0, 1, 2), undefined, 'an empty cell whose format sets nothing is not a cell');
  // A font that differs from font 0 in one property writes that property and nothing else. The
  // font a cell is compared with is the one the default cell XF names (14.54), so here the default
  // cell XF (XF 0) names font 0 and the cell names XF 1, on font 5.
  const onFive = (fonts: Uint8Array[]) => cellOf(readXls(buildXls({
    after: [...fonts, xf({ font: 0 }), xf({ font: 5 })],
    sheets: [{ name: 'S', records: [number(0, 0, 1, 1)] }],
  }), 'fonts.xls'), 0, 1, 1)!.format;
  const differing = (fifth: Uint8Array) => onFive([font({}), font({}), font({}), font({}), fifth]);
  assert.deepEqual(differing(font({ weight: 0x02bc })), { bold: true });
  assert.deepEqual(differing(font({ italic: true })), { italic: true });
  assert.deepEqual(differing(font({ name: 'Verdana' })), { font: 'Verdana' });
  assert.deepEqual(differing(font({ height: 240 })), { size: 12 });
  assert.deepEqual(differing(font({ colour: 10 })), { colour: '#FF0000' });
  // The other way round: font 0 is bold and the font the cell names is not.
  const baseBold = onFive([font({ weight: 0x02bc }), font({}), font({}), font({}), font({})]);
  assert.deepEqual(baseBold, { bold: false });
});

test('the colours are the palette\'s: the eight basic colours, the file\'s own palette, the default palette', () => {
  // One font for each colour index the tests name, and one XF for each of those fonts. A font is
  // named by its place in the table, and there is no font 4: the fifth FONT record is font 5, so
  // the record at place k + 1 is font k + 1 for the first three and font k + 2 from the fourth on.
  const indexes = [0, 2, 7, 8, 9, 10, 14, 63, 64, 65, 100, 0x7fff];
  const fonts = [font({}), ...indexes.map((index) => font({ colour: index }))];
  const fontIndex = (k: number) => (k + 1 >= 4 ? k + 2 : k + 1);
  const xfs = [xf({}), ...indexes.map((_, k) => xf({ font: fontIndex(k) }))];
  const sheet = indexes.map((_, k) => number(k, 0, k + 1, k));
  const read = (extra: Uint8Array[]) => readXls(buildXls({
    after: [...fonts, ...xfs, ...extra],
    sheets: [{ name: 'S', records: sheet }],
  }), 'colours.xls');
  // With no PALETTE record the default palette is used: colours 8 to 63.
  const standard = read([]);
  const colour = (model: SheetModel, k: number) => cellOf(model, 0, k + 1, 1)!.format?.colour;
  assert.equal(colour(standard, 0), '#000000');
  assert.equal(colour(standard, 1), '#FF0000');
  assert.equal(colour(standard, 2), '#00FFFF');
  assert.equal(colour(standard, 3), '#000000');
  assert.equal(colour(standard, 4), '#FFFFFF');
  assert.equal(colour(standard, 5), '#FF0000');
  // Colour 14 is magenta and colour 21 is teal in the standard palette (the one
  // `FormulaEvalTestData.xls` carries, checked in review-shots/s14-e/).
  assert.equal(colour(standard, 6), '#FF00FF');
  assert.equal(colour(standard, 7), '#333333');
  // 64 and up name no colour of the palette (the system colours and "automatic").
  for (const k of [8, 9, 10, 11]) assert.equal(colour(standard, k), undefined, `index ${indexes[k]}`);
  // A palette of the file's own replaces the default one, colour for colour, and the eight basic
  // colours stay what they are.
  const own = read([palette([[1, 2, 3], [4, 5, 6], [7, 8, 9]])]);
  assert.equal(colour(own, 0), '#000000');
  assert.equal(colour(own, 1), '#FF0000');
  assert.equal(colour(own, 2), '#00FFFF');
  assert.equal(colour(own, 3), '#010203');
  assert.equal(colour(own, 4), '#040506');
  assert.equal(colour(own, 5), '#070809');
  assert.equal(colour(own, 6), undefined, 'the file\'s palette holds three colours and no more');
  // The same two colours as a fill and a border: a solid fill and a thin border of colour 10.
  const filled = readXls(buildXls({
    after: [...fonts, xf({}), xf({ pattern: 1, foreground: 10 }), xf({ borders: [1, 0, 0, 0], borderColours: [10, 0, 0, 0] })],
    sheets: [{ name: 'S', records: [number(0, 0, 1, 1), number(0, 1, 2, 1)] }],
  }), 'filled.xls');
  assert.deepEqual(cellOf(filled, 0, 1, 1)!.format, { fill: '#FF0000' });
  assert.deepEqual(cellOf(filled, 0, 1, 2)!.format, { border: 'left:thin#FF0000' });
});

test('a formula whose tokens cannot be read is kept as the tokens the file stores (14.63), and its cached result is the cell\'s value', () => {
  const tokens = [0x2d, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x41, 0xff];
  const bytes = buildXls({
    after: STYLES,
    sheets: [{
      name: 'S',
      records: [
        formula(0, 0, 0, { kind: 'number', value: 1400 }, tokens),
        formula(0, 1, 0, { kind: 'number', value: 1400 }, [...tokens]),
        formula(0, 2, 0, { kind: 'number', value: 1400 }, [0x2d, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x41, 0xff]),
        formula(1, 0, 0, { kind: 'number', value: 40575 }, tokens),
        formula(1, 1, 2, { kind: 'number', value: 40575 }, tokens),
        formula(2, 0, 0, { kind: 'boolean', value: true }, tokens),
        formula(2, 1, 0, { kind: 'boolean', value: false }, tokens),
        formula(2, 2, 0, { kind: 'error', code: 0x1d }, tokens),
        formula(2, 3, 0, { kind: 'error', code: 0x2a }, tokens),
        formula(3, 0, 0, { kind: 'empty' }, tokens),
        formula(3, 1, 0, { kind: 'string' }, tokens),
        ...stringRecords(['the cached text']),
        formula(3, 2, 0, { kind: 'string' }, tokens),
        ...stringRecords(['a long cached text ', { text: 'with a second piece', wide: true }]),
      ],
    }],
  });
  const model = readXls(bytes, 'formulas.xls');
  const expected = '2d00000000000041ff';
  assert.equal(cellOf(model, 0, 1, 1)!.formula, expected);
  // Two cells with the same tokens hold the same formula; two with different tokens do not.
  assert.equal(cellOf(model, 0, 1, 2)!.formula, expected);
  assert.notEqual(cellOf(model, 0, 1, 3)!.formula, expected);
  assert.equal(cellOf(model, 0, 1, 3)!.formula, '2d00000000000141ff');
  // The cached result: a number, a number shown as a date (the cell's own format decides), a
  // boolean, an error, an empty text, a text from the STRING record that follows.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'number', number: 1400 });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'number', number: 40575 });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'date', stored: '40575' });
  assert.deepEqual(cellOf(model, 0, 3, 1)!.value, { kind: 'boolean', boolean: true });
  assert.deepEqual(cellOf(model, 0, 3, 2)!.value, { kind: 'boolean', boolean: false });
  assert.deepEqual(cellOf(model, 0, 3, 3)!.value, { kind: 'error', error: '#NAME?' });
  assert.deepEqual(cellOf(model, 0, 3, 4)!.value, { kind: 'error', error: '#N/A' });
  assert.deepEqual(cellOf(model, 0, 4, 1)!.value, { kind: 'text', text: '' });
  assert.deepEqual(cellOf(model, 0, 4, 2)!.value, { kind: 'text', text: 'the cached text' });
  assert.deepEqual(cellOf(model, 0, 4, 3)!.value, { kind: 'text', text: 'a long cached text with a second piece' });
  assert.equal(cellOf(model, 0, 4, 2)!.formula, expected);
  assert.equal(cellOf(model, 0, 4, 3)!.formula, expected);
});

test('a shared formula whose tokens cannot be read is kept with the cell (14.63): the cell\'s own PtgExp, then the shared tokens', () => {
  // A1 holds the shared formula of A1:A3; its own tokens are one PtgExp, which names A1, and the
  // tokens themselves are in the SHRFMLA record that follows it. A2 and A3 hold the same PtgExp.
  const sharedTokens = [0x4c, 0x00, 0x00, 0xfa, 0xc0, 0x1e, 0x01, 0x00];
  const records = (tokens: number[]) => [
    formula(0, 0, 0, { kind: 'number', value: 2 }, ptgExp(0, 0), true),
    shrfmla(0, 2, 0, 0, tokens),
    formula(1, 0, 0, { kind: 'number', value: 4 }, ptgExp(0, 0), true),
    formula(2, 0, 0, { kind: 'number', value: 6 }, ptgExp(0, 0), true),
    formula(0, 1, 0, { kind: 'number', value: 9 }, [0x1e, 0x09, 0x00]),
    formula(0, 2, 0, { kind: 'string' }, ptgExp(0, 0), true),
    shrfmla(0, 0, 2, 2, tokens),
    ...stringRecords(['text']),
  ];
  const read = (tokens: number[]) => readXls(buildXls({ after: STYLES, sheets: [{ name: 'S', records: records(tokens) }] }), 'shared.xls');
  const model = read(sharedTokens);
  const expected = `0100000000:${sharedTokens.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
  assert.equal(cellOf(model, 0, 1, 1)!.formula, expected);
  assert.equal(cellOf(model, 0, 2, 1)!.formula, expected);
  assert.equal(cellOf(model, 0, 3, 1)!.formula, expected);
  // One text for the cells that hold the same formula.
  assert.equal(cellOf(model, 0, 1, 1)!.formula, cellOf(model, 0, 2, 1)!.formula);
  // A cell of its own, read as text (14.63), and a shared formula whose master has a text result
  // (FORMULA, SHRFMLA, STRING).
  assert.equal(cellOf(model, 0, 1, 2)!.formula, '9');
  assert.equal(cellOf(model, 0, 1, 3)!.formula, expected);
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'text', text: 'text' });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'number', number: 2 });
  // A change in the shared tokens is a change of the formula of every cell of the group, although
  // each cell's own tokens are the same PtgExp.
  const changed = read([...sharedTokens.slice(0, 7), 0x02]);
  assert.notEqual(cellOf(changed, 0, 1, 1)!.formula, expected);
  assert.notEqual(cellOf(changed, 0, 2, 1)!.formula, expected);
  assert.equal(cellOf(changed, 0, 2, 1)!.formula, cellOf(changed, 0, 1, 1)!.formula);
  // A cell that says it is shared but holds no PtgExp is read from its own tokens and nothing else (14.63: as text).
  const own = readXls(buildXls({
    after: STYLES,
    sheets: [{ name: 'S', records: [formula(0, 0, 0, { kind: 'number', value: 1 }, [0x1e, 0x01, 0x00], true), shrfmla(0, 0, 0, 0, sharedTokens)] }],
  }), 'own.xls');
  assert.equal(cellOf(own, 0, 1, 1)!.formula, '1');
});

test('an RSTRING cell is read as a text cell: its string, and never its formatting runs', () => {
  const bytes = buildXls({
    after: STYLES,
    sheets: [{
      name: 'S',
      records: [
        rstring(0, 0, 0, 'plain'),
        rstring(0, 1, 1, 'rich text', { runs: 2 }),
        rstring(0, 2, 0, 'with phonetic data', { extended: 7 }),
        rstring(0, 3, 0, 'both', { runs: 1, extended: 3 }),
        rstring(0, 4, 0, 'Ünïcödé ☃'),
        rstring(0, 5, 0, 'wide', { wide: true }),
        rstring(0, 6, 0, ''),
      ],
    }],
  });
  const model = readXls(bytes, 'rstring.xls');
  const cells = model.workbook.sheets[0]!.cells;
  assert.equal(cells.length, 7);
  assert.deepEqual(cells.map((cell) => cell.value), [
    { kind: 'text', text: 'plain' }, { kind: 'text', text: 'rich text' }, { kind: 'text', text: 'with phonetic data' },
    { kind: 'text', text: 'both' }, { kind: 'text', text: 'Ünïcödé ☃' }, { kind: 'text', text: 'wide' }, { kind: 'text', text: '' },
  ]);
  // The format is the XF the cell names.
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, FULL);
  // What follows the characters is never looked at: a record that says it holds nine runs and
  // holds none is read as its text.
  const cut = buildXls({
    after: STYLES,
    sheets: [{
      name: 'S',
      records: [record(REC.RSTRING, concat([new Writer().u16(0).u16(0).u16(0).u16(5).u8(0x08).u16(9).done(), characters('abcde', false)]))],
    }],
  });
  assert.deepEqual(cellOf(readXls(cut, 'cut.xls'), 0, 1, 1)!.value, { kind: 'text', text: 'abcde' });
});

test('a chart sheet and a macro sheet are sheets with no cell, a module is not a sheet, and a chart inside a sheet is not read', () => {
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['hello'] }])],
    sheets: [
      {
        name: 'Data',
        records: [
          labelSst(0, 0, 0, 0),
          // A chart drawn on the sheet: its own substream, whose FORMULA record is not a cell.
          bof(0x0020),
          formula(0, 0, 0, { kind: 'number', value: 1 }, [0x1e, 0x01, 0x00]),
          eof(),
          number(1, 1, 0, 2),
        ],
      },
      { name: 'Chart1', kind: 2, substream: 0x0020, records: [formula(0, 0, 0, { kind: 'number', value: 5 }, [0x1e, 0x05, 0x00])] },
      { name: 'Macro1', kind: 1, substream: 0x0040, records: [number(0, 0, 0, 7)] },
      { name: 'Module1', kind: 6, substream: 0x0006, records: [number(0, 0, 0, 9)] },
    ],
  });
  const model = readXls(bytes, 'kinds.xls');
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.position, sheet.cells.length]), [
    ['Data', 1, 2], ['Chart1', 2, 0], ['Macro1', 3, 0],
  ]);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'number', number: 2 });
  // A sheet BOUNDSHEET calls a worksheet whose substream is a chart is read as a sheet with no cell.
  const mismatched = readXls(buildXls({
    after: STYLES,
    sheets: [{ name: 'Odd', kind: 0, substream: 0x0020, records: [number(0, 0, 0, 1)] }],
  }), 'odd.xls');
  assert.deepEqual(mismatched.workbook.sheets.map((sheet) => [sheet.name, sheet.cells.length]), [['Odd', 0]]);
});

test('a sheet name is read in one or two bytes a character, and what follows its characters is not part of it', () => {
  const bytes = buildXls({
    after: STYLES,
    sheets: [
      { name: 'Stations Météo', records: [] },
      { name: 'Ünïcödé ☃', records: [] },
    ],
  });
  const model = readXls(bytes, 'names.xls');
  assert.deepEqual(model.workbook.sheets.map((sheet) => sheet.name), ['Stations Météo', 'Ünïcödé ☃']);
  // A name whose flag has the reserved bits set (the two bits that would say a string carries
  // formatting runs and phonetic data): they are ignored in a sheet's name ([MS-XLS] 2.5.240), and
  // the bytes that follow the characters in the record are not part of the name.
  const name = new Writer().u8(5).u8(0x08 | 0x04).raw(characters('Plain', false)).u16(2).u32(0).u8(1).u8(2).u8(3).done();
  const made = buildXls({
    after: STYLES,
    sheets: [
      { name: 'Plain', records: [], boundsheet: (position) => record(REC.BOUNDSHEET, new Writer().u32(position).u16(0).raw(name).done()) },
      { name: 'Other', records: [] },
    ],
  });
  const read = readXls(made, 'runs.xls');
  assert.deepEqual(read.workbook.sheets.map((sheet) => sheet.name), ['Plain', 'Other']);
});

test('the stream is read up to the last sheet, and what follows it is never looked at', () => {
  const build = (tail: Uint8Array) => buildXls({
    after: [...STYLES, ...sst([{ pieces: ['hello'] }])],
    sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 0)] }],
    tail,
  });
  // The zeros a real stream is padded with, and bytes that would be a record running past the
  // stream if they were read.
  for (const tail of [new Uint8Array(600), new Uint8Array([0x03, 0x02, 0xff, 0x7f, 0x01, 0x02, 0x03])]) {
    const model = readXls(build(tail), 'padded.xls');
    assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  }
});

// ---------------------------------------------------------------------------
// Nothing is ever run, and no stream other than the two the reader takes out is ever taken out

const MARKER = '/tmp/diffdoc-was-run-s14e-xls';
const PAYLOAD = `#!/bin/sh\ntouch ${MARKER}\n`;
const MACRO = `Sub Main\n  Shell("touch ${MARKER}")\nEnd Sub\n`;

/** The streams a macro workbook carries beside its workbook stream, each holding a harmless payload. */
const HOSTILE_STREAMS = [
  { name: 'Module1', data: new Uint8Array([...Buffer.from(MACRO, 'latin1')]) },
  { name: 'ThisWorkbook', data: new Uint8Array([...Buffer.from(MACRO, 'latin1')]) },
  { name: 'Sheet1', data: new Uint8Array([...Buffer.from(MACRO, 'latin1')]) },
  { name: '_VBA_PROJECT', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: 'dir', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '__SRP_0', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '__SRP_1', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: 'PROJECT', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: 'PROJECTwm', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '\u0005SummaryInformation', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '\u0005DocumentSummaryInformation', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '\u0001CompObj', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: 'MsoDataStore', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: 'Ctls', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
  { name: '\u0001Ole10Native', data: new Uint8Array([...Buffer.from(PAYLOAD, 'latin1')]) },
];

test('a macro storage, MsoDataStore, Ctls and ObjectPool are never taken out; the summary information is only parsed as data; nothing is run', () => {
  assert.equal(existsSync(MARKER), false, `${MARKER} exists before the file is read`);
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['hello'] }])],
    sheets: [{ name: 'Sheet1', records: [labelSst(0, 0, 0, 0)] }],
    streams: HOSTILE_STREAMS,
    container: { storages: ['ObjectPool', '_VBA_PROJECT_CUR'] },
  });
  // The container really does hold them all.
  const held = readContainer(bytes, { type: 'array' }).FileIndex.filter((entry) => entry.type === 2).map((entry) => entry.name);
  for (const stream of HOSTILE_STREAMS) assert.ok(held.includes(stream.name), `the container holds ${stream.name}`);
  assert.ok(readContainer(bytes, { type: 'array' }).FileIndex.some((entry) => entry.name === 'ObjectPool' && entry.type === 1));

  let opened = 0;
  const streams: string[] = [];
  const model = readXls(bytes, 'macro.xls', { onOpen: () => { opened++; }, onStream: (name) => streams.push(name) });
  assert.equal(opened, 1, 'cfb is called once, for a container that passed our own check');
  // 14.50: the two streams the reader takes out, and no other. Here the summary-information stream
  // holds a payload and not a property set: it is parsed as data and gives no property.
  assert.deepEqual(streams, ['Workbook', '\u0005SummaryInformation'], 'the reader takes out two streams and no other');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  assert.deepEqual(model.workbook.properties, {}, 'a summary information stream that is not a property set gives no property');
  // Nothing was run: the marker file the payload would create is not there.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists after the file was read: something was run`);
});

test('the document properties are read from the summary-information stream by the DOC reader\'s own code (14.50)', () => {
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['hello'] }])],
    sheets: [{ name: 'Sheet1', records: [labelSst(0, 0, 0, 0)] }],
    streams: [{
      name: '\u0005SummaryInformation',
      data: summaryInformation({ title: 'Sales 2026', subject: 'Quarterly figures', author: 'Ada', keywords: 'sales, 2026', comments: 'The first draft.', pageCount: 12 }),
    }],
  });
  const streams: string[] = [];
  const model = readXls(bytes, 'props.xls', { onStream: (name) => streams.push(name) });
  assert.deepEqual(streams, ['Workbook', '\u0005SummaryInformation']);
  // The five properties the Word reader compares, under the same names; the page count is the DOC
  // reader's own and is not a property of a workbook.
  assert.deepEqual(model.workbook.properties, {
    title: 'Sales 2026', subject: 'Quarterly figures', author: 'Ada', keywords: 'sales, 2026', description: 'The first draft.',
  });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  // A file with no summary-information stream gives no property, and one stream is taken out.
  const plain: string[] = [];
  const none = readXls(buildXls({ after: STYLES, sheets: [{ name: 'S', records: [number(0, 0, 0, 1)] }] }), 'plain.xls', { onStream: (name) => plain.push(name) });
  assert.deepEqual(plain, ['Workbook']);
  assert.deepEqual(none.workbook.properties, {});
  // The document-summary stream is never taken out, whatever it holds.
  const withBoth: string[] = [];
  const both = readXls(buildXls({
    after: STYLES,
    sheets: [{ name: 'S', records: [number(0, 0, 0, 1)] }],
    streams: [
      { name: '\u0005SummaryInformation', data: summaryInformation({ title: 'T' }) },
      { name: '\u0005DocumentSummaryInformation', data: summaryInformation({ title: 'Never read' }) },
    ],
  }), 'both.xls', { onStream: (name) => withBoth.push(name) });
  assert.deepEqual(withBoth, ['Workbook', '\u0005SummaryInformation']);
  assert.deepEqual(both.workbook.properties, { title: 'T' });
});

test('a formula that would run a command, and text that would, are kept as tokens and as text; nothing is run', () => {
  const bytes = buildXls({
    after: [...STYLES, ...sst([{ pieces: [`=HYPERLINK("file:///etc/passwd","${MARKER}")`] }])],
    sheets: [{
      name: 'S',
      records: [
        // The tokens are whatever bytes a command would need if a formula were ever evaluated.
        formula(0, 0, 0, { kind: 'string' }, [0x1e, 0x74, 0x6f, 0x75, 0x63, 0x68, 0x20, 0x2f, 0x74, 0x6d, 0x70, 0x2f], true),
        shrfmla(0, 0, 0, 0, [0x1e, 0x63, 0x61, 0x6c, 0x63]),
        ...stringRecords(['launched']),
        formula(1, 0, 0, { kind: 'number', value: 1 }, [0x1e, 0x01, 0x00]),
        labelSst(2, 0, 0, 0),
        label(3, 0, 0, `=cmd|'/c touch ${MARKER}'!A0`),
      ],
    }],
    streams: HOSTILE_STREAMS,
  });
  const model = readXls(bytes, 'shell.xls');
  // The cell's own tokens are kept as they are. Its flag says it is a shared formula, but its
  // tokens are not the one PtgExp a follower of a shared formula holds, so the tokens of the
  // SHRFMLA record that follows are not its own and are not added to it.
  assert.equal(cellOf(model, 0, 1, 1)!.formula, '1e746f756368202f746d702f');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'launched' });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'number', number: 1 });
  assert.deepEqual(cellOf(model, 0, 3, 1)!.value, { kind: 'text', text: `=HYPERLINK("file:///etc/passwd","${MARKER}")` });
  assert.deepEqual(cellOf(model, 0, 4, 1)!.value, { kind: 'text', text: `=cmd|'/c touch ${MARKER}'!A0` });
  assert.equal(existsSync(MARKER), false);
});

// ---------------------------------------------------------------------------
// The bounds

test('a password-protected workbook gets the XLS password message before any cell is read (14.12)', () => {
  // The sheet holds a cell that names a string the table does not hold and a MULRK of a wrong
  // length: if the file were read on, the answer would be "damaged".
  const locked = buildXls({
    before: [filepass()],
    after: [...STYLES, ...sst([{ pieces: ['hello'] }])],
    sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 99), record(REC.MULRK, new Uint8Array(13))] }],
  });
  let opened = 0;
  const streams: string[] = [];
  assert.equal(outcome(() => readXls(locked, 'locked.xls', { onOpen: () => { opened++; }, onStream: (name) => streams.push(name) })),
    MESSAGES.passwordProtectedXls);
  assert.equal(MESSAGES.passwordProtectedXls, "This XLS file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(opened, 1);
  assert.deepEqual(streams, ['Workbook']);
  // A FILEPASS after the sheets' names and the shared strings is refused as well, and so is one
  // that follows a BIFF5 BOF (the password sentence comes before the version).
  const late = buildXls({
    after: [...STYLES, ...sst([{ pieces: ['hello'] }]), filepass()],
    sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 99)] }],
  });
  assert.equal(outcome(() => readXls(late, 'late.xls')), MESSAGES.passwordProtectedXls);
  const old = buildXls({ version: 0x0500, before: [filepass()], sheets: [{ name: 'S', records: [] }] });
  assert.equal(outcome(() => readXls(old, 'old.xls')), MESSAGES.passwordProtectedXls);
  // A workbook with no FILEPASS is read.
  const plain = buildXls({ after: [...STYLES, ...sst([{ pieces: ['hello'] }])], sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 0)] }] });
  assert.equal(outcome(() => readXls(plain, 'plain.xls')), 'read');
});

test('a workbook saved by Excel 95 or older, and a container that is not a workbook, are refused (14.51)', () => {
  const sheet = [{ name: 'S', records: [number(0, 0, 0, 1)] }];
  // A BIFF5 BOF in a `Workbook` stream, a BIFF5 file whose stream is named `Book`, and a BIFF8
  // BOF in a stream named `Book`: a workbook saved by Excel 95 or older, which this reader does not
  // read. The owner's sentence, word for word (14.51).
  assert.equal(outcome(() => readXls(buildXls({ version: 0x0500, sheets: sheet }), 'biff5.xls')), MESSAGES.xlsExcel95OrOlder);
  assert.equal(outcome(() => readXls(buildXls({ version: 0x0500, stream: 'Book', sheets: sheet }), 'book.xls')), MESSAGES.xlsExcel95OrOlder);
  assert.equal(outcome(() => readXls(buildXls({ stream: 'Book', sheets: sheet }), 'book8.xls')), MESSAGES.xlsExcel95OrOlder);
  assert.equal(MESSAGES.xlsExcel95OrOlder, "This XLS file was saved by Excel 95 or older, which DiffDoc doesn't read. Save it again as a newer XLS or XLSX and try again.");
  // The stream named `Book` is looked at by name only: it is never taken out.
  const streams: string[] = [];
  assert.equal(outcome(() => readXls(buildXls({ stream: 'Book', sheets: sheet }), 'book8.xls', { onStream: (name) => streams.push(name) })),
    MESSAGES.xlsExcel95OrOlder);
  assert.deepEqual(streams, [], 'no stream of a workbook saved by Excel 95 or older is taken out');
  // A stream that does not open with the workbook globals is not a workbook: it is damaged.
  assert.equal(outcome(() => readXls(buildXls({ first: 0x0010, sheets: sheet }), 'sheet.xls')), DAMAGED);
  assert.equal(outcome(() => readXls(buildXls({ firstRecord: record(0x0042, [0, 0]), sheets: sheet }), 'other.xls')), DAMAGED);
  assert.equal(outcome(() => readXls(buildContainer([{ name: 'Other', data: new Uint8Array(64) }]), 'none.xls')), DAMAGED);
  // A Word 97-2003 file is a container this reader does not open, and `cfb` is not given it.
  const word = new Uint8Array(600);
  word.set([0xec, 0xa5], 0);
  let opened = 0;
  assert.equal(outcome(() => readXls(buildContainer([{ name: 'WordDocument', data: word }]), 'word.xls', { onOpen: () => { opened++; } })), DAMAGED);
  assert.equal(opened, 0);
});

test('cfb is never called for a container that fails our own check', () => {
  const sheets = [{ name: 'S', records: [number(0, 0, 0, 1)] }];
  // The three hostile shapes of Stage 13 (docs/STAGE13_PLAN.md section 8 and appendix A.9).
  const hostile = {
    'a two-sector FAT cycle': buildXls({ sheets, tail: new Uint8Array(8000), container: { cycleAt: 1 } }),
    'a directory of 2,001 entries': buildXls({ sheets, container: { filler: 1999 } }),
    'a broken header': buildXls({ sheets, container: { brokenHeader: true } }),
  };
  for (const [name, bytes] of Object.entries(hostile)) {
    let opened = 0;
    const streams: string[] = [];
    assert.throws(
      () => readXls(bytes, 'hostile.xls', { onOpen: () => { opened++; }, onStream: (stream) => streams.push(stream) }),
      (error: unknown) => error instanceof ReadRefusal,
      name,
    );
    assert.equal(opened, 0, `cfb is never called: ${name}`);
    assert.deepEqual(streams, [], `no stream is read: ${name}`);
  }
  assert.deepEqual(inspectContainer(hostile['a two-sector FAT cycle']), { kind: 'unreadable', reason: 'chain' });
  assert.deepEqual(inspectContainer(hostile['a directory of 2,001 entries']), { kind: 'unreadable', reason: 'entries' });
  assert.deepEqual(inspectContainer(hostile['a broken header']), { kind: 'unreadable', reason: 'header' });
  // The two shapes that are refused as unsafe are the same answers the front desk gives.
  assert.equal(outcome(() => readXls(hostile['a two-sector FAT cycle'], 'cycle.xls')), UNSAFE);
  assert.equal(outcome(() => readXls(hostile['a directory of 2,001 entries'], 'many.xls')), UNSAFE);
  assert.equal(outcome(() => readXls(hostile['a broken header'], 'header.xls')), DAMAGED);
  // The directory is counted against LIMITS.cfbEntries, and 2,000 entries are still read.
  assert.equal(LIMITS.cfbEntries, 2000);
  const atLimit = buildXls({ sheets, container: { filler: 1998 } });
  assert.deepEqual(inspectContainer(atLimit), { kind: 'other' });
  assert.equal(outcome(() => readXls(atLimit, 'limit.xls')), 'read');
  // The hostile shapes are refused in a measured time, with no hang.
  for (const [name, bytes] of Object.entries(hostile)) {
    const started = performance.now();
    assert.throws(() => readXls(bytes, 'hostile.xls'), (error: unknown) => error instanceof ReadRefusal, name);
    assert.ok(performance.now() - started < 2000, `${name} is refused in under two seconds`);
  }
});

test('the limits are read from LIMITS: sheets, cells and the shared-string table (14.17, 14.18, 14.36, 14.41)', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // Sheets: a file with more sheets than the limit is refused before a sheet is read. Every
    // sheet holds a record that would be damaged if it were read.
    limits.sheetCount = 3;
    const sheets = (count: number, records: Uint8Array[]) => buildXls({
      sheets: Array.from({ length: count }, (_, k) => ({ name: `S${k}`, records })),
    });
    const many = (count: number) => sheets(count, [record(REC.MULRK, new Uint8Array(13))]);
    assert.equal(outcome(() => readXls(many(4), 'many.xls')), 'This spreadsheet has 4 sheets. DiffDoc compares spreadsheets up to 3 sheets.');
    assert.equal(outcome(() => readXls(many(4), 'many.xls')), MESSAGES.spreadsheetTooManySheets(4));
    // A file at the limit is read (its sheets hold a cell, not the record that would be damaged).
    assert.equal(outcome(() => readXls(sheets(3, [number(0, 0, 0, 1)]), 'limit.xls')), 'read');

    // Cells: a file over the limit is refused with the cell message before any cell is kept. The
    // last cell names a string the table does not hold: if the cells were ever built, the reader
    // would answer "damaged" instead.
    limits.fileCells = 3;
    limits.sheetCells = 3;
    const four = buildXls({
      after: sst([{ pieces: ['a'] }]),
      sheets: [{ name: 'S', records: [number(0, 0, 0, 1), number(0, 1, 0, 2), number(0, 2, 0, 3), labelSst(0, 3, 0, 99)] }],
    });
    assert.equal(outcome(() => readXls(four, 'four.xls')), 'This spreadsheet has 4 cells. DiffDoc compares spreadsheets up to 3 cells.');
    assert.equal(outcome(() => readXls(four, 'four.xls')), MESSAGES.spreadsheetTooManyCells(4, 3));
    // A file at the limit is read; a MULRK of three cells counts three.
    const three = buildXls({
      after: sst([{ pieces: ['a'] }]),
      sheets: [{ name: 'S', records: [mulRk(0, 0, [{ xf: 0, rk: 1 }, { xf: 0, rk: 2 }, { xf: 0, rk: 3 }])] }],
    });
    assert.equal(outcome(() => readXls(three, 'three.xls')), 'read');
    // An empty cell with no format is not a cell, so it does not count.
    const blanks = buildXls({
      sheets: [{ name: 'S', records: [number(0, 0, 0, 1), number(0, 1, 0, 2), number(0, 2, 0, 3), blank(0, 3, 0), mulBlank(1, 0, [0, 0, 0, 0])] }],
    });
    assert.equal(outcome(() => readXls(blanks, 'blanks.xls')), 'read');
    // One message serves both limits, and it names the file's own count: two sheets of two cells
    // are inside the file's limit, and one sheet is over the sheet limit.
    limits.fileCells = 4;
    limits.sheetCells = 1;
    const two = buildXls({
      sheets: [
        { name: 'A', records: [number(0, 0, 0, 1), number(0, 1, 0, 2)] },
        { name: 'B', records: [number(0, 0, 0, 3), number(0, 1, 0, 4)] },
      ],
    });
    assert.equal(outcome(() => readXls(two, 'two.xls')), 'This spreadsheet has 4 cells. DiffDoc compares spreadsheets up to 1 cells.');

    // The shared-string table has a cap of its own, and its entries are not cells (14.41): three
    // entries and two cells are read under a cell limit of two and a table cap of three, and the
    // same file is refused as unsafe when the cap is two, before a string is kept.
    limits.fileCells = 2;
    limits.sheetCells = 2;
    limits.sharedStringEntries = 3;
    const table = buildXls({
      after: sst([{ pieces: ['a'] }, { pieces: ['b'] }, { pieces: ['c'] }]),
      sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 0), labelSst(0, 1, 0, 1)] }],
    });
    assert.equal(outcome(() => readXls(table, 'table.xls')), 'read');
    limits.sharedStringEntries = 2;
    assert.equal(outcome(() => readXls(table, 'table.xls')), UNSAFE);
    // A table that says it holds more entries than the cap is refused on the count it gives, before
    // a single entry is walked.
    limits.sharedStringEntries = 3;
    assert.equal(outcome(() => readXls(buildXls({ after: sst([], { declared: 4 }), sheets: [{ name: 'S', records: [] }] }), 'declared.xls')), UNSAFE);
  } finally {
    Object.assign(limits, saved);
  }
  // The limits the reader was built with.
  assert.equal(LIMITS.sheetCount, 200);
  assert.equal(LIMITS.sheetCells, 1_000_000);
  assert.equal(LIMITS.fileCells, 1_000_000);
  assert.equal(LIMITS.sharedStringEntries, 1_000_000);
  // A table over the cap as it stands is refused as unsafe, before any string is kept: one cell
  // names an entry the table does not hold, so building the cells would answer "damaged" instead.
  const huge = buildXls({
    after: sst([{ pieces: ['a'] }], { declared: LIMITS.sharedStringEntries + 1 }),
    sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 99)] }],
  });
  assert.equal(outcome(() => readXls(huge, 'huge.xls')), UNSAFE);
});

test('a damaged record is refused as damaged: never a crash, never a loop', () => {
  const good = (records: Uint8Array[]) => buildXls({ after: STYLES, sheets: [{ name: 'S', records }] });
  const withStrings = (records: Uint8Array[]) => buildXls({
    after: [...STYLES, ...sst([{ pieces: ['a'] }, { pieces: ['b'] }])],
    sheets: [{ name: 'S', records }],
  });
  const cell = number(0, 0, 0, 1);
  const twoSheets = { after: STYLES, sheets: [{ name: 'A', records: [cell] }, { name: 'B', records: [cell] }] };
  const cases: readonly (readonly [string, Uint8Array])[] = [
    // A record that runs past the end of the stream.
    ['a record whose length runs past the stream', good([cell, record(REC.NUMBER, cell.subarray(4), 100)])],
    // A MULRK or MULBLANK whose column range is not the range it holds.
    ['a MULRK whose last column is before its first', good([mulRk(0, 2, [{ xf: 0, rk: 1 }], 1)])],
    ['a MULRK whose last column does not close the range', good([mulRk(0, 0, [{ xf: 0, rk: 1 }, { xf: 0, rk: 2 }], 5)])],
    ['a MULRK whose last column is beyond the sheet', good([mulRk(0, 254, [{ xf: 0, rk: 1 }, { xf: 0, rk: 2 }, { xf: 0, rk: 3 }])])],
    ['a MULRK of a length no range can have', good([record(REC.MULRK, new Uint8Array(13))])],
    ['a MULRK with no cell', good([record(REC.MULRK, new Uint8Array(6))])],
    ['a MULBLANK whose last column is before its first', good([mulBlank(0, 2, [0], 1)])],
    ['a MULBLANK whose last column does not close the range', good([mulBlank(0, 0, [0, 0], 5)])],
    ['a MULBLANK whose last column is beyond the sheet', good([mulBlank(0, 254, [0, 0, 0])])],
    ['a MULBLANK of a length no range can have', good([record(REC.MULBLANK, new Uint8Array(7))])],
    // Cells the format cannot have.
    ['a cell in a column beyond the sheet', good([number(0, 300, 0, 1)])],
    ['a number that is not a number', good([number(0, 0, 0, Number.NaN)])],
    ['a number too large to be one', good([number(0, 0, 0, Number.POSITIVE_INFINITY)])],
    ['an error code no spreadsheet names', good([boolErr(0, 0, 0, 0x55, true)])],
    ['a boolean that is neither 0 nor 1', good([boolErr(0, 0, 0, 2, false)])],
    ['a BOOLERR whose flag is neither', good([record(REC.BOOLERR, new Uint8Array([0, 0, 0, 0, 0, 0, 1, 2]))])],
    ['a cell record shorter than its fields', good([record(REC.LABELSST, new Uint8Array(9))])],
    ['a text cell whose text does not fit its record', good([record(REC.LABEL, concat([new Uint8Array([0, 0, 0, 0, 0, 0, 10, 0, 0]), characters('abc', false)]))])],
    ['an RSTRING record shorter than its fields', good([record(REC.RSTRING, new Uint8Array(8))])],
    ['an RSTRING whose characters do not fit its record', good([record(REC.RSTRING, concat([new Writer().u16(0).u16(0).u16(0).u16(10).u8(0).done(), characters('abc', false)]))])],
    ['an RSTRING whose runs do not fit its record', good([record(REC.RSTRING, new Writer().u16(0).u16(0).u16(0).u16(3).u8(0x08).u8(1).done())])],
    ['an RSTRING whose phonetic size does not fit its record', good([record(REC.RSTRING, new Writer().u16(0).u16(0).u16(0).u16(3).u8(0x04).u16(0).u8(1).done())])],
    ['an RSTRING in a column beyond the sheet', good([rstring(0, 300, 0, 'x')])],
    ['a cell that names a string the table does not hold', withStrings([labelSst(0, 0, 0, 99)])],
    // Formulas and their results.
    ['a formula record shorter than its fields', good([record(REC.FORMULA, new Uint8Array(21))])],
    ['a formula whose tokens do not fit its record', good([record(REC.FORMULA, new Writer().u16(0).u16(0).u16(0).f64(1).u16(0).u32(0).u16(5).u8(0x1e).u8(0x01).done())])],
    ['a formula whose result is text and has no STRING record', good([formula(0, 0, 0, { kind: 'string' }, [0x1e])])],
    ['a formula whose result is text and is followed by another cell', good([formula(0, 0, 0, { kind: 'string' }, [0x1e]), cell])],
    ['a STRING record no formula is waiting for', good([...stringRecords(['x'])])],
    ['a formula whose result is of no kind', good([record(REC.FORMULA, new Uint8Array([0, 0, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0, 0, 0]))])],
    // Merged ranges.
    ['a merged range whose first row is after its last', good([mergedCells([[3, 1, 0, 0]])])],
    ['a merged range whose first column is after its last', good([mergedCells([[0, 1, 3, 0]])])],
    ['a merged range beyond the sheet', good([mergedCells([[0, 1, 0, 300]])])],
    ['a merged range cut in two by the record\'s end', good([record(REC.MERGEDCELLS, new Uint8Array([1, 0, 0, 0, 1, 0, 0]))])],
    // The sheets.
    ['a sheet BOUNDSHEET names that is not in the stream', buildXls({ after: STYLES, sheets: [{ name: 'S', position: 99999, records: [cell] }] })],
    ['two sheets that start at the same place', buildXls({
      after: STYLES,
      sheets: [{ name: 'A', records: [cell] }, { name: 'B', position: sheetPositions(twoSheets)[0]!, records: [] }],
    })],
    ['a sheet name that does not fit its record', buildXls({
      after: STYLES,
      sheets: [{
        name: 'S', records: [],
        boundsheet: (position) => record(REC.BOUNDSHEET, new Writer().u32(position).u16(0).u8(20).u8(0).raw(characters('abc', false)).done()),
      }],
    })],
    ['a stream that ends before its last sheet', packContainer([{
      name: 'Workbook', data: workbookStream(twoSheets).subarray(0, sheetPositions(twoSheets)[1]!),
    }]).bytes],
    // The style tables.
    ['an XF record shorter than an XF', buildXls({ after: [record(REC.XF, new Uint8Array(10))], sheets: [{ name: 'S', records: [] }] })],
    ['a FONT record shorter than a font', buildXls({ after: [record(REC.FONT, new Uint8Array(8))], sheets: [{ name: 'S', records: [] }] })],
    ['a FONT record whose name does not fit', buildXls({ after: [record(REC.FONT, concat([new Uint8Array(14), new Uint8Array([20, 0]), characters('ab', false)]))], sheets: [{ name: 'S', records: [] }] })],
    ['a FORMAT record shorter than its fields', buildXls({ after: [record(REC.FORMAT, new Uint8Array(3))], sheets: [{ name: 'S', records: [] }] })],
    ['a PALETTE record shorter than its count', buildXls({ after: [record(REC.PALETTE, new Uint8Array(1))], sheets: [{ name: 'S', records: [] }] })],
  ];
  for (const [name, bytes] of cases) {
    assert.equal(outcome(() => readXls(bytes, 'bad.xls')), DAMAGED, name);
  }
});

test('a shared-string table whose CONTINUE records do not hold what the table says is damaged', () => {
  const sheet = [{ name: 'S', records: [labelSst(0, 0, 0, 0)] }];
  const cases: readonly (readonly [string, Uint8Array[]])[] = [
    // A string that says it is longer than the bytes the records hold.
    ['a string longer than its records', sst([{ pieces: ['abc'], declaredLength: 100 }])],
    // A table whose last CONTINUE record is cut short.
    ['a CONTINUE record cut short', sst([{ pieces: ['abcdefgh'] }, { pieces: ['ijkl'] }], { cut: 3 })],
    // A table that says it holds more strings than the records hold.
    ['a table that says it holds more strings than it does', sst([{ pieces: ['a'] }, { pieces: ['b'] }], { declared: 3 })],
    // A CONTINUE record whose flag byte is neither 0 nor 1.
    ['a flag byte that is neither 0 nor 1', [
      record(REC.SST, concat([new Writer().u32(1).u32(1).u16(5).u8(0).done(), characters('ab', false)])),
      record(REC.CONTINUE, new Uint8Array([2, 0x61, 0x62, 0x63])),
    ]],
    // A string whose fields are cut in two by the end of a record.
    ['a string length cut in two', [
      record(REC.SST, new Writer().u32(1).u32(1).u8(5).done()),
      record(REC.CONTINUE, new Writer().u8(0).u8(0).raw(characters('abcde', false)).done()),
    ]],
    // A two-byte string with one byte left at the end of a record.
    ['a character cut in two', [record(REC.SST, concat([new Writer().u32(1).u32(1).u16(3).u8(1).done(), characters('abc', true).subarray(0, 5)]))]],
    // An SST record shorter than its two counts.
    ['an SST record shorter than its counts', [record(REC.SST, new Uint8Array([1, 2, 3]))]],
    // A string whose formatting runs do not fit.
    ['formatting runs that do not fit', sst([{ pieces: ['abc'], runs: 5 }], { cut: 6 })],
    // A string whose phonetic data does not fit.
    ['phonetic data that does not fit', sst([{ pieces: ['abc'], extended: 40 }], { cut: 6 })],
  ];
  for (const [name, table] of cases) {
    assert.equal(outcome(() => readXls(buildXls({ after: [...STYLES, ...table], sheets: sheet }), 'sst.xls')), DAMAGED, name);
  }
  // The same table written whole is read.
  const whole = sst([{ pieces: ['abc'], runs: 5, extended: 40 }]);
  const model = readXls(buildXls({ after: [...STYLES, ...whole], sheets: sheet }), 'whole.xls');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'abc' });
});

test('a workbook whose chain ends in the file\'s last, partial sector is read like the whole one (14.15, 14.33)', () => {
  // The shape of the real workbook `ex45698-22488.xls`: the stream's last sector is the file's
  // last, and the file ends inside it. The stream is padded to 8,192 + 62 bytes, so the 65 bytes
  // cut off the file are padding the stream does not hold.
  const stream = workbookStream({ after: [...STYLES, ...sst([{ pieces: ['hello'] }])], sheets: [{ name: 'S', records: [labelSst(0, 0, 0, 0)] }] });
  const padded = new Uint8Array(8192 + 62);
  padded.set(stream);
  const whole = packContainer([{ name: 'Workbook', data: padded }]);
  const cut = packContainer([{ name: 'Workbook', data: padded }], { cut: 65 });
  assert.equal(whole.bytes.length % 512, 0, 'the whole file ends on a sector boundary');
  assert.equal(cut.bytes.length % 512, 512 - 65, 'the last sector holds 65 bytes');
  assert.deepEqual(inspectContainer(cut.bytes), { kind: 'other' });
  let opened = 0;
  const streams: string[] = [];
  const model = readXls(cut.bytes, 'cut.xls', { onOpen: () => { opened++; }, onStream: (name) => streams.push(name) });
  assert.equal(opened, 1);
  assert.deepEqual(streams, ['Workbook']);
  // The same workbook as the whole file: the same sheets, cells, formats and date system (the
  // file's own size differs, so the two details are not compared).
  const wholeModel = readXls(whole.bytes, 'cut.xls');
  assert.deepEqual(model.workbook.sheets, wholeModel.workbook.sheets);
  assert.equal(model.workbook.dateSystem, wholeModel.workbook.dateSystem);
  assert.deepEqual(model.workbook.properties, wholeModel.workbook.properties);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
});

test('the front desk is not turned on by this part: an XLS pair is still refused as unsupported', () => {
  const bytes = buildXls({ after: STYLES, sheets: [{ name: 'S', records: [number(0, 0, 0, 1)] }] });
  const answer = checkFiles({ name: 'old.xls', bytes }, { name: 'new.xls', bytes });
  assert.deepEqual(answer, { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('xls') });
});

test('cfb is pinned exactly to the version the reader was checked against', () => {
  const engine = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  assert.equal(engine.dependencies['cfb'], '1.2.2', 'no caret or range in packages/engine/package.json');
  const installed = JSON.parse(readFileSync(new URL('../../../../../node_modules/cfb/package.json', import.meta.url), 'utf8')) as { version: string };
  assert.equal(installed.version, '1.2.2', 'the installed cfb');
});

// ---------------------------------------------------------------------------
// The workbook's own default (the owner's answers of 2026-12-18, 14.52 and 14.53)

test('the number format, the fill, the border and the alignment are compared with the default cell XF, the first cell XF (14.52, 14.53)', () => {
  // XFs 0 and 1 are style XFs, so the first cell XF is XF 2: the workbook's default, a date format
  // on a yellow fill with thin borders, centred.
  const look = { format: 164, pattern: 1, foreground: 13, borders: [1, 1, 1, 1], alignment: 2 } as const;
  const xfs = [
    xf({ style: true }),
    xf({ style: true, pattern: 1, foreground: 10 }),
    xf(look),                                       // 2: the default cell XF
    xf(look),                                       // 3: the same look under another index
    xf({ format: 164 }),                            // 4: the default's number format alone
    xf({ pattern: 1, foreground: 13 }),             // 5: the default's fill alone
    xf({ borders: [1, 1, 1, 1] }),                  // 6: the default's border alone
    xf({ alignment: 2 }),                           // 7: the default's alignment alone
    xf({ format: 165 }),                            // 8: another number format
    xf({ pattern: 1, foreground: 10 }),             // 9: another fill
    xf({ borders: [2, 2, 2, 2] }),                  // 10: another border
    xf({ alignment: 1 }),                           // 11: another alignment
    xf({ ...look, alignment: 1 }),                  // 12: the default's whole look with another alignment
  ];
  const records = [...xfs.map((_, index) => number(index, 0, index, index + 1)), blank(13, 0, 3)];
  const model = readXls(buildXls({ after: [...FONTS, ...FORMATS, format(165, '0.00'), ...xfs], sheets: [{ name: 'S', records }] }), 'default.xls');
  const formatOf = (row: number) => cellOf(model, 0, row, 1)!.format;
  // The default itself and the same look under another index are no format.
  for (const row of [3, 4]) assert.equal(formatOf(row), undefined, `XF ${row - 1}`);
  // An XF that has one thing of the default and nothing else turns the other three off (14.56).
  assert.deepEqual(formatOf(5), { unset: ['fill', 'border', 'alignment'] });
  assert.deepEqual(formatOf(6), { unset: ['numberFormat', 'border', 'alignment'] });
  assert.deepEqual(formatOf(7), { unset: ['numberFormat', 'fill', 'alignment'] });
  assert.deepEqual(formatOf(8), { unset: ['numberFormat', 'fill', 'border'] });
  // An XF that sets one thing of its own shows exactly that thing, and turns off the rest of the
  // default (14.56).
  assert.deepEqual(formatOf(9), { numberFormat: '0.00', unset: ['fill', 'border', 'alignment'] });
  assert.deepEqual(formatOf(10), { fill: '#FF0000', unset: ['numberFormat', 'border', 'alignment'] });
  assert.deepEqual(formatOf(11), { border: 'left:medium#000000 right:medium#000000 top:medium#000000 bottom:medium#000000', unset: ['numberFormat', 'fill', 'alignment'] });
  assert.deepEqual(formatOf(12), { alignment: 'left', unset: ['numberFormat', 'fill', 'border'] });
  // The default's whole look with one thing changed shows the one thing that changed.
  assert.deepEqual(formatOf(13), { alignment: 'left' });
  // An empty cell whose XF adds nothing to the default is not a cell, and does not count (14.53).
  assert.equal(cellOf(model, 0, 14, 1), undefined);
  assert.equal(model.workbook.sheets[0]!.cells.length, 13);
});

// ---------------------------------------------------------------------------
// The workbook's default font (the owner's answer of 2026-12-19, 14.54)

test('the font a cell is compared with is the font of the default cell XF, not font 0 (14.54)', () => {
  // The shape of FormulaEvalTestData.xls: the style XFs come first, and the default cell XF (the
  // first cell XF, here XF 2) names font 5, not font 0. Font 0 is Arial 10, plain, with no colour
  // ("automatic"); font 5 is a bold red Calibri 11; font 6 says what font 5 says under another
  // number; font 7 is font 5 in italic. There is no font 4.
  const calibri = { name: 'Calibri', height: 220, weight: 0x02bc, colour: 10 } as const;
  const fonts = [font({}), font({}), font({}), font({}), font(calibri), font(calibri), font({ ...calibri, italic: true })];
  const xfs = [
    xf({ style: true }),          // 0: a style XF on font 0
    xf({ style: true, font: 5 }), // 1: a style XF on font 5
    xf({ font: 5 }),              // 2: the default cell XF
    xf({ font: 0 }),              // 3: font 0
    xf({ font: 6 }),              // 4: the default font under another number
    xf({ font: 7 }),              // 5: the default font in italic
  ];
  const model = readXls(buildXls({
    after: [...fonts, ...xfs],
    sheets: [{
      name: 'S',
      records: [
        number(0, 0, 2, 1), number(1, 0, 3, 2), number(2, 0, 4, 3), number(3, 0, 5, 4),
        blank(4, 0, 2), blank(5, 0, 3), blank(6, 0, 4),
      ],
    }],
  }), 'default-font.xls');
  const formatOf = (row: number) => cellOf(model, 0, row, 1)!.format;
  // A cell on the default font, or on the same font under another number, has no font of its own.
  assert.equal(formatOf(1), undefined, 'a cell on font 5, the default cell XF\'s font');
  assert.equal(formatOf(3), undefined, 'a cell on font 6, which says what font 5 says');
  // A cell on font 0 shows exactly what font 0 has that differs from font 5: not bold, Arial,
  // 10 pt. Italic is the same in both, so it is not written; font 0 sets no colour where font 5
  // is red, so the colour is turned off (14.56).
  assert.deepEqual(formatOf(2), { bold: false, font: 'Arial', size: 10, unset: ['colour'] });
  // A font that differs from the default font in one property shows that property and nothing else.
  assert.deepEqual(formatOf(4), { italic: true });
  // An empty cell on the default font, or on the same font under another number, is not a cell
  // (14.53); an empty cell on font 0 is one, for its format sets something.
  assert.equal(cellOf(model, 0, 5, 1), undefined);
  assert.deepEqual(cellOf(model, 0, 6, 1), { row: 6, column: 1, value: { kind: 'empty' }, format: { bold: false, font: 'Arial', size: 10, unset: ['colour'] } });
  assert.equal(cellOf(model, 0, 7, 1), undefined);
  assert.equal(model.workbook.sheets[0]!.cells.length, 5);
});

test('two workbooks that keep the same default font under different numbers give the same cells (14.49, 14.54)', () => {
  // One workbook keeps its default font in font 0, as most files do; the other keeps it in font 5,
  // as FormulaEvalTestData.xls does, and holds another font in font 0. In both, the cells name the
  // default cell XF (XF 0), a bold font and an italic font, and one empty cell names the default.
  const plain = font({ name: 'Arial', height: 200 });
  const bold = font({ name: 'Arial', height: 200, weight: 0x02bc });
  const italic = font({ name: 'Arial', height: 200, italic: true });
  const other = font({ name: 'Times New Roman', height: 240, colour: 12 });
  const records = [number(0, 0, 0, 1), number(0, 1, 1, 2), number(0, 2, 2, 3), blank(0, 3, 0)];
  const byZero = readXls(buildXls({
    after: [plain, bold, italic, xf({ font: 0 }), xf({ font: 1 }), xf({ font: 2 })],
    sheets: [{ name: 'S', records }],
  }), 'zero.xls');
  // Fonts 0 and 3 are another font, 1 is bold, 2 is italic and 5 is the default font.
  const byFive = readXls(buildXls({
    after: [other, bold, italic, other, plain, xf({ font: 5 }), xf({ font: 1 }), xf({ font: 2 })],
    sheets: [{ name: 'S', records }],
  }), 'five.xls');
  assert.deepEqual(byFive.workbook.sheets, byZero.workbook.sheets);
  assert.equal(cellOf(byFive, 0, 1, 1)!.format, undefined);
  assert.deepEqual(cellOf(byFive, 0, 1, 2)!.format, { bold: true });
  assert.deepEqual(cellOf(byFive, 0, 1, 3)!.format, { italic: true });
  assert.equal(cellOf(byFive, 0, 1, 4), undefined, 'an empty cell on the default font is not a cell');
  assert.equal(byFive.workbook.sheets[0]!.cells.length, 3);
});

test('a workbook whose default cell XF names font 0 gives what it gave before 14.54, and so does one whose default cell XF names a font the file does not hold', () => {
  // The shape of Simple.xls and of most real files: fifteen style XFs, then the default cell XF
  // (XF 15). Font 0 is Arial 10 and so are fonts 1, 2, 3 and 5; font 6 is a bold italic red
  // Verdana 12 and font 7 a Calibri 11 (the test's FONTS).
  const styleXfs = Array.from({ length: 15 }, () => xf({ style: true }));
  const read = (defaultFont: number) => readXls(buildXls({
    after: [...FONTS, ...FORMATS, ...styleXfs, xf({ font: defaultFont }), xf({ font: 6 }), xf({ font: 7, format: 2 }), xf({ font: 5 }), xf({ font: 0 })],
    sheets: [{
      name: 'S',
      records: [
        number(0, 0, 15, 1), number(1, 0, 16, 2), number(2, 0, 17, 3), number(3, 0, 18, 4), number(4, 0, 19, 5),
        blank(5, 0, 15), blank(6, 0, 18), blank(7, 0, 16),
      ],
    }],
  }), 'zero.xls');
  const onZero = read(0);
  const formatOf = (row: number) => cellOf(onZero, 0, row, 1)?.format;
  // What the reader gave before 14.54, when the default font was font 0 in every file.
  assert.equal(formatOf(1), undefined);
  assert.deepEqual(formatOf(2), { bold: true, italic: true, font: 'Verdana', size: 12, colour: '#FF0000' });
  assert.deepEqual(formatOf(3), { numberFormat: '0.00', font: 'Calibri', size: 11 });
  assert.equal(formatOf(4), undefined, 'font 5 says what font 0 says');
  assert.equal(formatOf(5), undefined);
  assert.equal(cellOf(onZero, 0, 6, 1), undefined);
  assert.equal(cellOf(onZero, 0, 7, 1), undefined);
  assert.deepEqual(cellOf(onZero, 0, 8, 1)!.format, { bold: true, italic: true, font: 'Verdana', size: 12, colour: '#FF0000' });
  assert.equal(onZero.workbook.sheets[0]!.cells.length, 6);
  // A default cell XF that names a font the file does not hold (there is no font 4, and the file
  // holds no font 99): the cells are compared with font 0, as before 14.54.
  for (const missing of [4, 99]) assert.deepEqual(read(missing).workbook.sheets, onZero.workbook.sheets, `the default cell XF names font ${missing}`);
});

// ---------------------------------------------------------------------------
// One cell at one place (the owner's answer of 2026-12-24, 14.55)
//
// The test's XFs (XFS above): 0 is the default cell XF and sets nothing, 1 is FULL, 2 a date, 3 the
// number format "0.00" on Calibri 11, 6 a pattern, 8 the left alignment.

const LEFT: CellFormat = { alignment: 'left' };
const CALIBRI: CellFormat = { numberFormat: '0.00', font: 'Calibri', size: 11 };

/** The cells of a one-sheet workbook of the test's styles. */
const cellsOf = (records: readonly Uint8Array[], after: readonly Uint8Array[] = STYLES): readonly SheetCell[] =>
  readXls(buildXls({ after, sheets: [{ name: 'S', records }] }), 'twice.xls').workbook.sheets[0]!.cells;

test('a BLANK and then a text at the same place are one cell: the text, with the text\'s format (14.55)', () => {
  // The shape of ex45698-22488.xls: a BLANK, then a LABELSST at the same place.
  const cells = cellsOf(
    [blank(0, 0, 1), labelSst(0, 0, 8, 0), blank(1, 0, 1), labelSst(1, 0, 0, 1), number(2, 0, 0, 7)],
    [...STYLES, ...sst([{ pieces: ['Observations'] }, { pieces: ['Code Insee'] }])],
  );
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'text', text: 'Observations' }, format: LEFT },
    // The text's XF sets nothing, so the text has no format: the BLANK's format is not the last one.
    { row: 2, column: 1, value: { kind: 'text', text: 'Code Insee' } },
    { row: 3, column: 1, value: { kind: 'number', number: 7 } },
  ]);
});

test('a MULBLANK and then texts at the same places are one cell a place (14.55)', () => {
  const cells = cellsOf([mulBlank(0, 0, [1, 8, 0]), label(0, 0, 0, 'a'), label(0, 1, 3, 'b'), label(0, 2, 8, 'c')]);
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'text', text: 'a' } },
    { row: 1, column: 2, value: { kind: 'text', text: 'b' }, format: CALIBRI },
    // The MULBLANK's third place names the XF that sets nothing, so it made no cell; the text is a
    // new cell.
    { row: 1, column: 3, value: { kind: 'text', text: 'c' }, format: LEFT },
  ]);
});

test('two values at the same place are one cell: the last value, with its own formula and its own format (14.55)', () => {
  const tokens = [0x1e, 0x05, 0x00];
  const cells = cellsOf([
    label(0, 0, 1, 'first'), label(0, 0, 8, 'second'),
    // A number shown as a date, then a text: the text, with the text's format.
    number(1, 0, 2, 46000), label(1, 0, 0, 'text'),
    // A formula, then a number: the number, with no formula.
    formula(2, 0, 0, { kind: 'number', value: 5 }, tokens), number(2, 0, 8, 6),
    // A number, then a formula: the formula and its result.
    number(3, 0, 1, 1), formula(3, 0, 0, { kind: 'boolean', value: true }, tokens),
  ]);
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'text', text: 'second' }, format: LEFT },
    { row: 2, column: 1, value: { kind: 'text', text: 'text' } },
    { row: 3, column: 1, value: { kind: 'number', number: 6 }, format: LEFT },
    { row: 4, column: 1, value: { kind: 'boolean', boolean: true }, formula: '5' },
  ]);
});

test('a text and then a BLANK at the same place keep the text, with the BLANK\'s format; a BLANK that sets nothing leaves the text with no format (14.55)', () => {
  const cells = cellsOf([
    label(0, 0, 8, 'kept'), blank(0, 0, 1),
    label(1, 0, 1, 'plain'), blank(1, 0, 0),
    label(2, 0, 8, 'pattern'), mulBlank(2, 0, [6]),
    // A number takes the BLANK's format, so the BLANK's date format makes it a date, and a plain
    // format after a date makes it a number again: the serial is the one the file stored.
    number(3, 0, 0, 46000), blank(3, 0, 2),
    number(4, 0, 2, 46001.5), blank(4, 0, 8),
  ]);
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'text', text: 'kept' }, format: FULL },
    { row: 2, column: 1, value: { kind: 'text', text: 'plain' } },
    { row: 3, column: 1, value: { kind: 'text', text: 'pattern' }, format: { fill: 'fine dots #FF0000 #FFFFFF' } },
    { row: 4, column: 1, value: { kind: 'date', stored: '46000' }, format: { numberFormat: 'yyyy-mm-dd' } },
    { row: 5, column: 1, value: { kind: 'number', number: 46001.5 }, format: LEFT },
  ]);
});

test('a formula and then a BLANK at the same place keep the value and the formula, with the BLANK\'s format (14.55)', () => {
  const tokens = [0x1e, 0x03, 0x00];
  const cells = cellsOf([
    formula(0, 0, 8, { kind: 'number', value: 3 }, tokens), blank(0, 0, 1),
    formula(1, 0, 0, { kind: 'string' }, tokens), ...stringRecords(['the cached text']), blank(1, 0, 8),
    formula(2, 0, 1, { kind: 'error', code: 0x1d }, tokens), mulBlank(2, 0, [0]),
  ]);
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'number', number: 3 }, formula: '3', format: FULL },
    { row: 2, column: 1, value: { kind: 'text', text: 'the cached text' }, formula: '3', format: LEFT },
    { row: 3, column: 1, value: { kind: 'error', error: '#NAME?' }, formula: '3' },
  ]);
});

test('two empty records at one place: the last format decides whether the place is a cell (14.55)', () => {
  const cells = cellsOf([
    blank(0, 0, 1), blank(0, 0, 8),
    blank(1, 0, 1), blank(1, 0, 0),
    blank(2, 0, 0), mulBlank(2, 0, [8]),
    // A place the BLANKs left with no cell, then a text: one cell, where the first BLANK put it.
    blank(3, 0, 1), blank(3, 0, 0), number(4, 0, 0, 1), label(3, 0, 0, 'back'),
  ]);
  assert.deepEqual(cells, [
    { row: 1, column: 1, value: { kind: 'empty' }, format: LEFT },
    { row: 3, column: 1, value: { kind: 'empty' }, format: LEFT },
    { row: 4, column: 1, value: { kind: 'text', text: 'back' } },
    { row: 5, column: 1, value: { kind: 'number', number: 1 } },
  ]);
});

test('a sheet that names no place twice is read as before: every cell, in the order the file writes it', () => {
  // Written out of order, as ex45698-22488.xls writes its sheets (a row after a later one), so the
  // reader looks its places up in its index; nothing is lost and nothing moves.
  const records: Uint8Array[] = [];
  for (let row = 2999; row >= 0; row--) records.push(number(row, row % 7, row % 2 === 0 ? 0 : 8, row));
  records.push(blank(5000, 0, 1), mulBlank(5001, 0, [0, 8]));
  const cells = cellsOf(records);
  const expected: SheetCell[] = [];
  for (let row = 2999; row >= 0; row--) {
    expected.push({ row: row + 1, column: (row % 7) + 1, value: { kind: 'number', number: row }, ...(row % 2 === 0 ? {} : { format: LEFT }) });
  }
  expected.push({ row: 5001, column: 1, value: { kind: 'empty' }, format: FULL }, { row: 5002, column: 2, value: { kind: 'empty' }, format: LEFT });
  assert.deepEqual(cells, expected);
});

test('a cell named again keeps the place in the list of its first record, in a sheet of thousands of cells written out of order (14.55)', () => {
  // Three thousand cells written from the last row up, then each written again as a text: the
  // index of the places grows past its first size, and every cell is found again.
  const records: Uint8Array[] = [];
  for (let row = 2999; row >= 0; row--) records.push(blank(row, 0, 1));
  for (let row = 0; row < 3000; row++) records.push(label(row, 0, 8, `row ${row + 1}`));
  const cells = cellsOf(records);
  assert.equal(cells.length, 3000);
  cells.forEach((cell, index) => {
    const row = 3000 - index;
    assert.deepEqual(cell, { row, column: 1, value: { kind: 'text', text: `row ${row}` }, format: LEFT });
  });
});

// ---------------------------------------------------------------------------
// The real look (the owner's answer of 2026-12-24, 14.56): each workbook keeps its own default look
// beside its cells (the default cell XF with its font), and a cell says also what it turns off in
// that default, so two cells are compared by what they really look like (compare/sheetLook.ts).
//
// Gap (v) of the round cannot happen in an XLS: a font record holds a weight and an italic flag,
// and "normal" is the one way to say "not bold", so a font that says it outright is a font that
// says nothing. The default cell XF always names a font with a name and a size, so a default that
// sets nothing cannot happen either.

/** A workbook of one sheet: its FONT, FORMAT and XF records, and its cell records. */
const xlsOf = (after: readonly Uint8Array[], records: readonly Uint8Array[], name: string) =>
  readXls(buildXls({ after: [...after], sheets: [{ name: 'S', records: [...records] }] }), name);
/** The look a cell really has, from its workbook's default and its own format. */
const xlsLook = (model: SheetModel, row: number, column: number) =>
  cellLook(model.workbook.defaultFormat, cellOf(model, 0, row, column)?.format);

const CALIBRI_11 = font({ name: 'Calibri', height: 220 });
const ARIAL_10 = font({ name: 'Arial', height: 200 });

test('(i) the default font changes from Calibri 11 to Arial 10: a cell on the default cell XF has two different looks (14.56)', () => {
  const before = xlsOf([CALIBRI_11, xf({ font: 0 })], [number(0, 0, 0, 1)], 'before.xls');
  const after = xlsOf([ARIAL_10, xf({ font: 0 })], [number(0, 0, 0, 1)], 'after.xls');
  assert.deepEqual(before.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.deepEqual(after.workbook.defaultFormat, { font: 'Arial', size: 10 });
  assert.equal(cellOf(before, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(after, 0, 1, 1)!.format, undefined);
  assert.ok(!sameLook(xlsLook(before, 1, 1), xlsLook(after, 1, 1)));
});

test('(ii) a cell that is Arial 10 in both files has the same look when the default changes from Calibri to Arial (14.56)', () => {
  const before = xlsOf([CALIBRI_11, ARIAL_10, xf({ font: 0 }), xf({ font: 1 })], [number(0, 0, 1, 1)], 'before.xls');
  const after = xlsOf([ARIAL_10, xf({ font: 0 })], [number(0, 0, 0, 1)], 'after.xls');
  assert.deepEqual(cellOf(before, 0, 1, 1)!.format, { font: 'Arial', size: 10 });
  assert.deepEqual(xlsLook(before, 1, 1), { font: 'Arial', size: 10 });
  assert.ok(sameLook(xlsLook(before, 1, 1), xlsLook(after, 1, 1)));
});

test('(iii) the default is bold on yellow and one cell is made plain: the plain cell turns the fill off and the looks differ (14.56)', () => {
  const after = [font({ name: 'Calibri', height: 220, weight: 0x02bc }), CALIBRI_11, xf({ font: 0, pattern: 1, foreground: 13 }), xf({ font: 1 })];
  const before = xlsOf(after, [number(0, 0, 0, 1), number(0, 1, 0, 2)], 'before.xls');
  const changed = xlsOf(after, [number(0, 0, 1, 1), number(0, 1, 0, 2), blank(0, 2, 1)], 'after.xls');
  assert.deepEqual(changed.workbook.defaultFormat, { bold: true, font: 'Calibri', size: 11, fill: '#FFFF00' });
  assert.deepEqual(cellOf(changed, 0, 1, 1)!.format, { bold: false, unset: ['fill'] });
  assert.deepEqual(xlsLook(changed, 1, 1), { font: 'Calibri', size: 11 });
  assert.ok(!sameLook(xlsLook(before, 1, 1), xlsLook(changed, 1, 1)), 'the cell made plain');
  assert.ok(sameLook(xlsLook(before, 1, 2), xlsLook(changed, 1, 2)), 'the cell left alone');
  // An empty cell that turns something off in the default is a cell (14.53, 14.56).
  assert.deepEqual(cellOf(changed, 0, 1, 3), { row: 1, column: 3, value: { kind: 'empty' }, format: { bold: false, unset: ['fill'] } });
});

test('(iv) a number format of the file\'s own whose code is "General", in any letter case, is no number format (14.56)', () => {
  const formats = [format(164, 'General'), format(165, 'general')];
  const model = xlsOf([CALIBRI_11, ...formats, xf({ font: 0 }), xf({ font: 0, format: 164 }), xf({ font: 0, format: 165 })],
    [number(0, 0, 0, 1), number(0, 1, 1, 1), number(0, 2, 2, 1), blank(0, 3, 1)], 'general.xls');
  assert.equal(cellOf(model, 0, 1, 2)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 3)!.format, undefined);
  assert.ok(sameLook(xlsLook(model, 1, 1), xlsLook(model, 1, 2)));
  assert.ok(sameLook(xlsLook(model, 1, 1), xlsLook(model, 1, 3)));
  // An empty cell on that format sets nothing, so it is not a cell (14.53).
  assert.equal(cellOf(model, 0, 1, 4), undefined);
  // A default cell XF whose number format is "General" is a default with no number format.
  const generalDefault = xlsOf([CALIBRI_11, ...formats, xf({ font: 0, format: 164 }), xf({ font: 0 })], [number(0, 0, 1, 1)], 'general-default.xls');
  assert.deepEqual(generalDefault.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.equal(cellOf(generalDefault, 0, 1, 1)!.format, undefined);
});

// ---------------------------------------------------------------------------
// The border of a merged range (the owner's answer of 2026-12-24, 14.65): its left and top sides
// from its top-left cell, its right side from its top-right cell and its bottom side from its
// bottom-left cell, as LibreOffice shows it. The file is the XLS proof of the round
// (review-shots/s14-e/r7-c2-make-xls.mjs), and every expected border is what LibreOffice 26.2 shows.

/** An A1 address as the record's row and column, each counted from 0. */
function zeroBased(address: string): [number, number] {
  const found = /^([A-Z]+)(\d+)$/.exec(address)!;
  let column = 0;
  for (const letter of found[1]!) column = column * 26 + letter.charCodeAt(0) - 64;
  return [Number(found[2]) - 1, column - 1];
}
/** A merged range ("B2:D4") as the record writes it: first row, last row, first column, last column. */
function rangeOf(ref: string): [number, number, number, number] {
  const [from, to = from] = ref.split(':');
  const [r0, c0] = zeroBased(from!);
  const [r1, c1] = zeroBased(to!);
  return [r0, r1, c0, c1];
}
// The palette indices of the colours: 8 black, 10 red, 12 blue, 11 green, 14 magenta.
const MERGE_XFS = [
  xf({ style: true }),
  xf({}),
  xf({ borders: [1, 0, 1, 0], borderColours: [8, 0, 8, 0] }),
  xf({ borders: [0, 1, 0, 0], borderColours: [0, 10, 0, 0] }),
  xf({ borders: [0, 0, 0, 1], borderColours: [0, 0, 0, 12] }),
  xf({ borders: [0, 1, 0, 1], borderColours: [0, 11, 0, 11] }),
  xf({ borders: [1, 1, 1, 1], borderColours: [8, 8, 8, 8] }),
  xf({ borders: [2, 0, 0, 0], borderColours: [14, 0, 0, 0] }),
];
function mergedXls(cells: readonly (readonly [string, number, number?])[], merges: readonly string[]): SheetModel {
  const records = cells.map(([address, xfIndex, value]) => (value === undefined
    ? blank(...zeroBased(address), xfIndex) : number(...zeroBased(address), xfIndex, value)));
  return readXls(buildXls({
    after: [font({}), font({}), font({}), font({}), font({}), ...MERGE_XFS],
    sheets: [{ name: 'S', records: [...records, mergedCells(merges.map(rangeOf))] }],
  }), 'merged.xls');
}
const xlsBorderAt = (model: SheetModel, address: string): string | null | 'no cell' => {
  const [row, column] = zeroBased(address);
  const cell = cellOf(model, 0, row + 1, column + 1);
  return cell === undefined ? 'no cell' : (cellLook(model.workbook.defaultFormat, cell.format).border ?? null);
};

test('14.65: a merged range of an XLS has its top-left cell\'s left and top, its top-right cell\'s right and its bottom-left cell\'s bottom, as LibreOffice shows it', () => {
  const model = mergedXls([
    ['B2', 2, 1], ['D2', 3], ['B4', 4],
    ['B10', 5, 2],
    ['B6', 1, 3], ['D7', 3],
    ['C14', 3],
    ['B16', 6, 5],
    ['B20', 6, 6], ['C20', 3],
    ['E2', 6, 7],
    ['H3', 4],
    ['K2', 7, 9], ['L3', 5],
    ['O2', 3, 10],
  ], ['B2:D4', 'B10:D12', 'B6:D8', 'B14:C14', 'B16:B18', 'B20:C21', 'E2:F2', 'H2:I3', 'K2:L3', 'N2:O2']);
  const black = '#000000', red = '#FF0000', blue = '#0000FF';
  assert.deepEqual(['B2', 'B10', 'B6', 'B14', 'B16', 'B20', 'E2', 'H2', 'K2', 'N2'].map((address) => [address, xlsBorderAt(model, address)]), [
    ['B2', `left:thin${black} right:thin${red} top:thin${black} bottom:thin${blue}`],
    ['B10', null],
    ['B6', null],
    ['B14', `right:thin${red}`],
    ['B16', `left:thin${black} right:thin${black} top:thin${black}`],
    ['B20', `left:thin${black} right:thin${red} top:thin${black}`],
    ['E2', `left:thin${black} top:thin${black} bottom:thin${black}`],
    ['H2', `bottom:thin${blue}`],
    ['K2', 'left:medium#FF00FF'],
    ['N2', `right:thin${red}`],
  ]);
  assert.deepEqual(['D2', 'B4', 'D7', 'C14', 'C20', 'H3', 'L3', 'O2'].map((address) => xlsBorderAt(model, address)), Array(8).fill('no cell'));
  // An empty top-left cell whose look then sets nothing is not a cell (14.53).
  const empty = mergedXls([['B10', 5]], ['B10:D12']);
  assert.equal(empty.workbook.sheets[0]!.cells.length, 0);
});

// ---------------------------------------------------------------------------
// One number format written two ways (the owner's answer of 2026-12-24, 14.64): the built-in formats
// 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as Excel and LibreOffice show them. The XLS reader
// reads the built-in formats from the XLSX reader's table; a FORMAT record of the file's own comes
// first, as LibreOffice 26.2 shows it (review-shots/s14-e-round7.md).

test('14.64: an XLS cell on the built-in format 14 or 22 is a date read as "m/d/yyyy" or "m/d/yyyy h:mm", and a FORMAT record of the file\'s own for the number is read with its own code', () => {
  const builtIn = xlsOf([CALIBRI_11, xf({ font: 0 }), xf({ font: 0, format: 14 }), xf({ font: 0, format: 22 })],
    [number(0, 0, 1, 46380.75), number(0, 1, 2, 46380.75)], 'built-in.xls');
  assert.deepEqual(cellOf(builtIn, 0, 1, 1)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(builtIn, 0, 1, 1)!.format, { numberFormat: 'm/d/yyyy' });
  assert.deepEqual(cellOf(builtIn, 0, 1, 2)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(builtIn, 0, 1, 2)!.format, { numberFormat: 'm/d/yyyy h:mm' });
  // LibreOffice shows 46380.75 on these two FORMAT records as 24/12/2026 and as 46380.75.
  const own = xlsOf([CALIBRI_11, format(14, 'dd/mm/yyyy'), format(22, '0.00'), xf({ font: 0 }), xf({ font: 0, format: 14 }), xf({ font: 0, format: 22 })],
    [number(0, 0, 1, 46380.75), number(0, 1, 2, 46380.75)], 'own.xls');
  assert.deepEqual(cellOf(own, 0, 1, 1)!.value, { kind: 'date', stored: '46380.75' });
  assert.deepEqual(cellOf(own, 0, 1, 1)!.format, { numberFormat: 'dd/mm/yyyy' });
  assert.deepEqual(cellOf(own, 0, 1, 2)!.value, { kind: 'number', number: 46380.75 });
  assert.deepEqual(cellOf(own, 0, 1, 2)!.format, { numberFormat: '0.00' });
  // An XLS file LibreOffice saves again gives such a cell a FORMAT record of its own, "[$-409]m/d/yyyy"
  // (index 168 in Basic_Expense_Template_2011.xls saved again, for its 221 cells on format 14),
  // which is the same number format.
  const saved = xlsOf([CALIBRI_11, format(168, '[$-409]m/d/yyyy'), xf({ font: 0 }), xf({ font: 0, format: 168 })], [number(0, 0, 1, 46380.75)], 'saved.xls');
  assert.ok(sameLook(xlsLook(builtIn, 1, 1), xlsLook(saved, 1, 1)));
});
