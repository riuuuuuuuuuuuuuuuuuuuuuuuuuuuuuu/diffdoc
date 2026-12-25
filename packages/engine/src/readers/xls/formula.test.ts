// The formulas of an XLS file read as text, as Excel shows them (the owner's answer of 2026-12-24,
// 14.63; formula.ts). Every file is built by hand (fixture.ts): the tokens are written as
// [MS-XLS] 2.5.198 lays them out, so the reader is tested on bytes no library wrote. What
// LibreOffice shows for the same tokens is in review-shots/s14-e/r8-c7-probe-compare.txt.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readXls } from './read.ts';
import {
  REC, addinBook, arrayRecord, arrayValues, buildXls, characters, externName, externSheetOf, font, formula, nameRecord,
  otherBook, ptg, ptgExp, record, selfBook, shrfmla, stringRecords, tableRecord, Writer, xf,
} from './fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import type { SheetModel } from '../../model/sheet.ts';

const STYLES = [font({}), font({}), font({}), font({}), font({}), ...Array.from({ length: 15 }, () => xf({ style: true })), xf({})];

/** The sheets of the tests' workbook, in BOUNDSHEET order; the formulas are on the first, S. */
const NAMES = ['S', 'Jan', 'Feb', 'Mar', 'My Sheet'];
const SHEET: Readonly<Record<string, number>> = Object.fromEntries(NAMES.map((name, index) => [name, index]));

interface Book {
  /** The sheets, in order (NAMES by default). */
  readonly sheets?: readonly string[];
  /** The records of the globals after the styles: the links and the names. */
  readonly globals?: readonly Uint8Array[];
  /** The records of the first sheet. */
  readonly records: readonly Uint8Array[];
}

function read(book: Book): SheetModel {
  const [first, ...others] = book.sheets ?? NAMES;
  return readXls(buildXls({
    after: [...STYLES, ...(book.globals ?? [])],
    sheets: [{ name: first!, records: book.records }, ...others.map((name) => ({ name }))],
  }), 'formulas.xls');
}

/** The formula of each cell of the first sheet, by its place ("R1C1"). */
function formulas(book: Book): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const cell of read(book).workbook.sheets[0]!.cells) out[`R${cell.row}C${cell.column}`] = cell.formula;
  return out;
}

/** A number cell at row `row` (from 0) of column A, holding the formula of `tokens` and `extra`. */
const cell = (row: number, tokens: readonly number[], extra: readonly number[] = []): Uint8Array =>
  formula(row, 0, 15, { kind: 'number', value: 0 }, tokens, false, extra);

/** The text of one formula, in cell A1 of sheet S, with the links of `globals`. */
const textOf = (tokens: readonly number[], extra: readonly number[] = [], globals: readonly Uint8Array[] = []): string | undefined =>
  formulas({ globals, records: [cell(0, tokens, extra)] }).R1C1;

/** One XTI a sheet of this workbook (XTI 0 is S, 1 is Jan, ...), then the ones a test adds. */
const SELF_XTIS = NAMES.map((_, index) => [0, index, index] as const);
const links = (...more: (readonly [number, number, number])[]): Uint8Array[] =>
  [selfBook(NAMES.length), externSheetOf([...SELF_XTIS, ...more])];

const hexOf = (bytes: readonly number[]): string => bytes.map((value) => value.toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------------------
// The reviewer's three cases

test('14.63: Jan!A1 against Feb!A1 is a change, although the two files store the same tokens', () => {
  // The same token, PtgRef3d of XTI 0, names Jan in one file and Feb in the other: before 14.63 the
  // two formulas were the same tokens, and the change was missed.
  const tokens = ptg.ref3d(0, 0, 0);
  const jan = textOf(tokens, [], [selfBook(NAMES.length), externSheetOf([[0, SHEET.Jan!, SHEET.Jan!]])]);
  const feb = textOf(tokens, [], [selfBook(NAMES.length), externSheetOf([[0, SHEET.Feb!, SHEET.Feb!]])]);
  assert.equal(jan, 'Jan!$A$1');
  assert.equal(feb, 'Feb!$A$1');
  assert.notEqual(jan, feb);
});

test('14.63: a defined name is read by its name, so a name whose index moves is the same formula and another name is not', () => {
  const tax = (names: readonly string[], index: number) =>
    textOf([...ptg.name(index), ...ptg.int(2), ...ptg.mul], [], names.map((name) => nameRecord(name)));
  // A name added before Tax moves it from the second NAME record to the third: the tokens change,
  // the formula does not.
  assert.equal(tax(['Rate', 'Tax'], 2), 'Tax*2');
  assert.equal(tax(['Alpha', 'Rate', 'Tax'], 3), 'Tax*2');
  // The same index, another name: the formula changes.
  assert.equal(tax(['Rate', 'Total'], 2), 'Total*2');
});

test('14.63: the values of an array are part of the formula, although they are not in its tokens', () => {
  // The array's values follow the tokens (PtgExtraArray); before 14.63 only the tokens were kept,
  // so {1,2;3,4} against {1,2;3,5} was missed.
  const sum = (values: readonly (readonly number[])[]) => textOf([...ptg.array, ...ptg.funcVar(1, 0x0004)], arrayValues(values));
  assert.equal(sum([[1, 2], [3, 4]]), 'SUM({1,2;3,4})');
  assert.equal(sum([[1, 2], [3, 5]]), 'SUM({1,2;3,5})');
  assert.equal(textOf(ptg.array, arrayValues([['a', true], [{ error: 0x2a }, 1.5], ['b"c', false]])), '{"a",TRUE;#N/A,1.5;"b""c",FALSE}');
  assert.equal(textOf(ptg.array, arrayValues([[0.1]])), '{0.1}');
});

// ---------------------------------------------------------------------------
// The text, as Excel shows it

test('14.63: numbers have 15 significant digits, in plain digits or with an exponent of at least two digits', () => {
  const cases: [number, string][] = [
    [0.1, '0.1'], [0.30000000000000004, '0.3'], [1 / 3, '0.333333333333333'], [2 / 3, '0.666666666666667'],
    [1.0000000000000002, '1'], [123.456, '123.456'], [1234567.891, '1234567.891'], [100, '100'], [-0, '-0'], [-2.5, '-2.5'],
    [1e-7, '0.0000001'], [1.5e-10, '0.00000000015'], [2.5e-14, '0.000000000000025'], [1e-15, '1E-15'], [1.5e-16, '1.5E-16'],
    [1e15, '1000000000000000'], [1234567890123456, '1234567890123456'], [9007199254740991, '9007199254740991'],
    [1e16, '1E+16'], [123456789012345680, '1.23456789012346E+17'], [1e21, '1E+21'], [1e300, '1E+300'], [-1e21, '-1E+21'],
  ];
  for (const [value, text] of cases) assert.equal(textOf(ptg.num(value)), text, String(value));
  assert.equal(textOf(ptg.int(65535)), '65535');
  // A number Excel cannot hold (one below 2.2250738585072014E-308 but not 0) is not written as some
  // other number: the formula is kept as its tokens.
  assert.equal(textOf(ptg.num(5e-324)), hexOf(ptg.num(5e-324)));
  assert.equal(textOf(ptg.num(Number.NaN)), hexOf(ptg.num(Number.NaN)));
});

test('14.63: texts, booleans and errors', () => {
  assert.equal(textOf(ptg.str('a"b')), '"a""b"');
  assert.equal(textOf(ptg.str('')), '""');
  assert.equal(textOf(ptg.str('Ünï €')), '"Ünï €"');
  assert.equal(textOf(ptg.str('plain', true)), '"plain"');
  assert.equal(textOf(ptg.bool(true)), 'TRUE');
  assert.equal(textOf(ptg.bool(false)), 'FALSE');
  const errors: [number, string][] = [[0x00, '#NULL!'], [0x07, '#DIV/0!'], [0x0f, '#VALUE!'], [0x17, '#REF!'], [0x1d, '#NAME?'], [0x24, '#NUM!'], [0x2a, '#N/A']];
  for (const [code, text] of errors) assert.equal(textOf(ptg.err(code)), text);
  // An error the format does not define, and a boolean that is neither 0 nor 1, are not read.
  assert.equal(textOf(ptg.err(0x05)), '1c05');
  assert.equal(textOf(ptg.bool(true).map((v, k) => (k === 1 ? 2 : v))), '1d02');
});

test('14.63: a reference has a "$" where its token says it is absolute; a whole column and a whole row are written as LibreOffice writes them', () => {
  assert.equal(textOf(ptg.ref(0, 0)), 'A1');
  assert.equal(textOf(ptg.ref(0, 0, [false, false])), '$A$1');
  assert.equal(textOf(ptg.ref(0, 0, [false, true])), 'A$1');
  assert.equal(textOf(ptg.ref(0, 0, [true, false])), '$A1');
  assert.equal(textOf(ptg.ref(65535, 255, [false, false])), '$IV$65536');
  assert.equal(textOf(ptg.ref(9, 26)), 'AA10');
  assert.equal(textOf(ptg.area(0, 1, 0, 1)), 'A1:B2');
  assert.equal(textOf(ptg.area(0, 1, 0, 1, [false, false])), '$A$1:$B$2');
  assert.equal(textOf(ptg.area(0, 65535, 0, 0, [false, true])), 'A:A');
  assert.equal(textOf(ptg.area(0, 65535, 0, 1, [false, false])), '$A:$B');
  assert.equal(textOf(ptg.area(0, 65535, 2, 3, [false, false], [false, true])), '$C:D');
  assert.equal(textOf(ptg.area(0, 65535, 0, 0)), 'A1:A65536');
  assert.equal(textOf(ptg.area(0, 0, 0, 255, [false, false])), '$1:$1');
  assert.equal(textOf(ptg.area(3, 5, 0, 255, [false, false])), '$4:$6');
  assert.equal(textOf(ptg.area(0, 0, 0, 255, [true, false])), '$A1:$IV1');
  assert.equal(textOf(ptg.area(0, 0, 0, 255, [false, true])), 'A$1:IV$1');
  assert.equal(textOf(ptg.area(0, 65535, 0, 255, [false, false])), '$1:$65536');
  assert.equal(textOf(ptg.area(0, 65535, 0, 255, [false, true])), 'A:IV');
  assert.equal(textOf(ptg.refErr), '#REF!');
  assert.equal(textOf(ptg.areaErr), '#REF!');
  // An area whose corners are the wrong way round is not one Excel writes.
  assert.equal(textOf(ptg.area(1, 0, 0, 0)), hexOf(ptg.area(1, 0, 0, 0)));
  // A reference counted from the cell belongs to a shared formula, never to a cell's own.
  assert.equal(textOf(ptg.refN(0, 0)), hexOf(ptg.refN(0, 0)));
});

test('14.63: operators, parentheses only where the file stores them, no space the user typed, and the intersection as one space', () => {
  const { int, ref, area, str } = ptg;
  assert.equal(textOf([...int(1), ...int(2), ...int(3), ...ptg.mul, ...ptg.add]), '1+2*3');
  assert.equal(textOf([...int(1), ...int(2), ...ptg.add, ...ptg.paren, ...int(3), ...ptg.mul]), '(1+2)*3');
  // No parenthesis token, no parenthesis: the file decides.
  assert.equal(textOf([...int(1), ...int(2), ...ptg.add, ...int(3), ...ptg.mul]), '1+2*3');
  assert.equal(textOf([...ref(0, 0), ...ptg.percent, ...ptg.uminus]), '-A1%');
  assert.equal(textOf([...ref(0, 0), ...ptg.uplus]), '+A1');
  assert.equal(textOf([...int(2), ...int(3), ...ptg.pow, ...str('x'), ...ptg.concat, ...int(1), ...ptg.sub, ...int(4), ...ptg.div]), '2^3&"x"-1/4');
  assert.equal(textOf([...int(1), ...int(2), ...ptg.lt, ...int(3), ...ptg.le, ...int(4), ...ptg.eq, ...int(5), ...ptg.ge, ...int(6), ...ptg.gt, ...int(7), ...ptg.ne]),
    '1<2<=3=4>=5>6<>7');
  assert.equal(textOf([...area(0, 2, 0, 0), ...area(1, 1, 0, 2), ...ptg.isect]), 'A1:A3 A2:C2');
  assert.equal(textOf([...ref(0, 0), ...ref(1, 1), ...ptg.union, ...ptg.paren, ...ptg.funcVar(1, 0x0004)]), 'SUM((A1,B2))');
  assert.equal(textOf([...ref(0, 0), ...ref(1, 1), ...ptg.range]), 'A1:B2');
  // The spaces and the line breaks the user typed are not part of the formula.
  assert.equal(textOf([...int(1), ...ptg.attrSpace(0, 2), ...int(2), ...ptg.add]), '1+2');
  assert.equal(textOf([...ptg.attrSpace(2, 1), ...int(1), ...ptg.paren]), '(1)');
  assert.equal(textOf([...int(1), ...ptg.attrSpace(1, 1), ...int(2), ...ptg.add]), '1+2');
  // A reference's place in memory shows only the reference.
  const union = [...ref(0, 0), ...ref(1, 1), ...ptg.union];
  assert.equal(textOf([...ptg.memFunc(union.length), ...union, ...ptg.paren, ...ptg.funcVar(1, 0x0004)]), 'SUM((A1,B2))');
});

test('14.63: functions by the specification\'s table, with its fixed numbers of arguments', () => {
  const { int, ref, area, str } = ptg;
  assert.equal(textOf([...area(0, 4, 0, 0), ...ptg.funcVar(1, 0x0004)]), 'SUM(A1:A5)');
  assert.equal(textOf([...area(0, 4, 0, 0), ...ptg.attrSum]), 'SUM(A1:A5)');
  assert.equal(textOf([...ref(0, 0), ...int(2), ...ptg.func(0x001b)]), 'ROUND(A1,2)');
  assert.equal(textOf(ptg.func(0x0013)), 'PI()');
  assert.equal(textOf([...ptg.attrSemi, ...ptg.func(0x004a)]), 'NOW()');
  assert.equal(textOf(ptg.func(0x0022)), 'TRUE()');
  assert.equal(textOf([...ref(0, 0), ...ptg.attrIf(7), ...int(1), ...ptg.attrGoto(3), ...ptg.missing, ...ptg.attrGoto(3), ...ptg.funcVar(3, 0x0001)]),
    'IF(A1,1,)');
  assert.equal(textOf([...int(2), ...ptg.attrChoose([8, 12, 16]), ...str('a'), ...ptg.attrGoto(8), ...str('b'), ...ptg.attrGoto(4), ...ptg.funcVar(3, 0x0064)]),
    'CHOOSE(2,"a","b")');
  assert.equal(textOf([...ref(0, 0), ...area(0, 9, 1, 2, [false, false]), ...int(2), ...ptg.bool(false), ...ptg.funcVar(4, 0x0066)]),
    'VLOOKUP(A1,$B$1:$C$10,2,FALSE)');
  assert.equal(textOf([...area(0, 9, 0, 0), ...str('>5'), ...ptg.func(0x015a)]), 'COUNTIF(A1:A10,">5")');
  assert.equal(textOf([...ref(0, 0), ...ptg.funcVar(1, 0x0002)]), 'ISNA(A1)');
  // A function the table does not name, a fixed function called with another number of arguments,
  // a function of varying arguments called as a fixed one, and a command of a macro sheet are not read.
  for (const tokens of [
    [...ref(0, 0), ...ptg.func(0x0190)],
    [...ref(0, 0), ...int(1), ...ptg.funcVar(2, 0x0002)],
    [...ref(0, 0), ...ptg.func(0x0004)],
    [...ref(0, 0), ...ptg.funcVar(1, 0x8004)],
  ]) assert.equal(textOf(tokens), hexOf(tokens));
});

// ---------------------------------------------------------------------------
// What a formula names

test('14.63: a sheet of this workbook by its name, in quotes when Excel quotes it, and a deleted sheet as #REF!', () => {
  const sheets = ['S', 'Jan', 'Feb', 'Mar', 'My Sheet', 'A1', '2024', '2024Q1', 'Sheet.1', 'TRUE', 'R1C1', 'R2', 'C3', "O'Brien", 'IW1', 'Ünï', 'Total-2026', 'RC', 'Sheet_1', 'IV65536', 'rc1'];
  const expected = ['S', 'Jan', 'Feb', 'Mar', "'My Sheet'", "'A1'", "'2024'", "'2024Q1'", 'Sheet.1', "'TRUE'", "'R1C1'", "'R2'", "'C3'", "'O''Brien'", 'IW1', 'Ünï', "'Total-2026'", "'RC'", 'Sheet_1', "'IV65536'", "'rc1'"];
  const xtis = sheets.map((_, index) => [0, index, index] as const);
  const more: (readonly [number, number, number])[] = [[0, 1, 3], [0, 1, 4], [0, 0xffff, 0xffff], [0, 3, 1]];
  const records = [
    ...sheets.map((_, index) => cell(index, ptg.ref3d(index, 0, 0, [true, true]))),
    cell(sheets.length, ptg.ref3d(sheets.length, 0, 0, [true, true])),
    cell(sheets.length + 1, ptg.ref3d(sheets.length + 1, 0, 0, [true, true])),
    cell(sheets.length + 2, ptg.ref3d(sheets.length + 2, 0, 0, [true, true])),
    cell(sheets.length + 3, ptg.area3d(sheets.length + 2, 0, 1, 0, 1)),
    cell(sheets.length + 4, ptg.ref3d(sheets.length + 3, 0, 0, [true, true])),
    cell(sheets.length + 5, ptg.area3d(1, 0, 1, 0, 1)),
    cell(sheets.length + 6, ptg.refErr3d(1)),
    cell(sheets.length + 7, ptg.areaErr3d(sheets.length + 2)),
  ];
  const got = formulas({ sheets, globals: [selfBook(sheets.length), externSheetOf([...xtis, ...more])], records });
  sheets.forEach((_, index) => assert.equal(got[`R${index + 1}C1`], `${expected[index]}!A1`));
  const n = sheets.length;
  assert.equal(got[`R${n + 1}C1`], 'Jan:Mar!A1');
  assert.equal(got[`R${n + 2}C1`], "'Jan:My Sheet'!A1");
  assert.equal(got[`R${n + 3}C1`], '#REF!A1');
  assert.equal(got[`R${n + 4}C1`], '#REF!$A$1:$B$2');
  // Sheets the wrong way round are not a range Excel writes.
  assert.equal(got[`R${n + 5}C1`], hexOf(ptg.ref3d(n + 3, 0, 0, [true, true])));
  assert.equal(got[`R${n + 6}C1`], 'Jan!$A$1:$B$2');
  assert.equal(got[`R${n + 7}C1`], 'Jan!#REF!');
  assert.equal(got[`R${n + 8}C1`], '#REF!#REF!');
});

test('14.63: an XTI the EXTERNSHEET record does not hold, a file with two EXTERNSHEET records, and a link this reader does not follow keep the formula as its tokens', () => {
  const tokens = ptg.ref3d(0, 0, 0);
  // No EXTERNSHEET record.
  assert.equal(textOf(tokens, [], [selfBook(NAMES.length)]), hexOf(tokens));
  // XTI 9 of five.
  assert.equal(textOf(ptg.ref3d(9, 0, 0), [], links()), hexOf(ptg.ref3d(9, 0, 0)));
  // Two EXTERNSHEET records: their order is the writer's own, so neither is followed.
  assert.equal(textOf(tokens, [], [selfBook(NAMES.length), externSheetOf([[0, 1, 1]]), externSheetOf([[0, 2, 2]])]), hexOf(tokens));
  // A SUPBOOK record of an unused link (" ") and one of no sheet.
  assert.equal(textOf(tokens, [], [otherBook(' ', ['Sheet1']), externSheetOf([[0, 0, 0]])]), hexOf(tokens));
  assert.equal(textOf(tokens, [], [otherBook('\u0001Budget.xls', []), externSheetOf([[0, 0, 0]])]), hexOf(tokens));
  // An XTI that names no SUPBOOK record.
  assert.equal(textOf(tokens, [], [selfBook(NAMES.length), externSheetOf([[3, 1, 1]])]), hexOf(tokens));
});

test('14.63: another workbook by its file name, as the XLSX reader writes it (14.69); the folder is not read', () => {
  const globals = [
    selfBook(NAMES.length),
    otherBook('\u0001Budget.xls', ['Sheet1', 'Sheet 2']),
    externName('Total'),
    otherBook('\u0001\u0002Users\u0003me\u0003My Budget.xls', ['Sheet1']),
    otherBook('\u0001C:\\Data\\Q1.xls', ['Data']),
    externSheetOf([...SELF_XTIS, [1, 0, 0], [1, 1, 1], [2, 0, 0], [1, 0xfffe, 0xfffe], [3, 0, 0], [1, 0, 1]]),
  ];
  const n = NAMES.length;
  const got = formulas({
    globals,
    records: [
      cell(0, ptg.ref3d(n, 0, 0)), cell(1, ptg.ref3d(n + 1, 0, 0)), cell(2, ptg.ref3d(n + 2, 0, 0)),
      cell(3, ptg.nameX(n + 3, 1)), cell(4, ptg.ref3d(n + 4, 1, 1, [true, true])), cell(5, ptg.area3d(n, 0, 1, 0, 0)),
      cell(6, ptg.ref3d(n + 5, 0, 0)),
    ],
  });
  assert.equal(got.R1C1, '[Budget.xls]Sheet1!$A$1');
  assert.equal(got.R2C1, "'[Budget.xls]Sheet 2'!$A$1");
  assert.equal(got.R3C1, "'[My Budget.xls]Sheet1'!$A$1");
  assert.equal(got.R4C1, '[Budget.xls]!Total');
  assert.equal(got.R5C1, '[Q1.xls]Data!B2');
  assert.equal(got.R6C1, '[Budget.xls]Sheet1!$A$1:$A$2');
  // Two sheets of another workbook are not a reference Excel writes.
  assert.equal(got.R7C1, hexOf(ptg.ref3d(n + 5, 0, 0)));
});

test('14.63: defined names by their names, built-in names as Excel shows them, and a name local to another sheet with its sheet', () => {
  const globals = [
    ...links([0, 0xfffe, 0xfffe]),
    nameRecord('Rate'),
    nameRecord('', { builtIn: 0x06, sheet: 1 }),
    nameRecord('', { builtIn: 0x0d, sheet: 1, flags: 0x0001 }),
    nameRecord('_xlfn.IFERROR', { flags: 0x000f }),
    nameRecord('Local', { sheet: 2 }),
    nameRecord('Here', { sheet: 1 }),
    nameRecord('', { builtIn: 0x40 }),
  ];
  const n = NAMES.length;
  const got = formulas({
    globals,
    records: [
      cell(0, ptg.name(1)), cell(1, ptg.name(2)), cell(2, ptg.name(3)),
      cell(3, [...ptg.name(4), ...ptg.ref(0, 0), ...ptg.int(0), ...ptg.funcVar(3, 0x00ff)]),
      cell(4, ptg.name(5)), cell(5, ptg.name(6)), cell(6, ptg.name(7)), cell(7, ptg.name(8)), cell(8, ptg.name(0)),
      // A PtgNameX of this workbook: a name of the workbook, and a name local to Jan named with Jan.
      cell(9, ptg.nameX(n, 1)), cell(10, ptg.nameX(SHEET.Jan!, 5)),
      // ... and the two it is not read for: a local name with no sheet, a name local to another sheet than the one named.
      cell(11, ptg.nameX(n, 5)), cell(12, ptg.nameX(SHEET.Feb!, 5)),
    ],
  });
  assert.equal(got.R1C1, 'Rate');
  assert.equal(got.R2C1, 'Print_Area');
  assert.equal(got.R3C1, '_FilterDatabase');
  // A newer function keeps the name the file stores.
  assert.equal(got.R4C1, '_xlfn.IFERROR(A1,0)');
  assert.equal(got.R5C1, 'Jan!Local');
  // A name local to the sheet the formula is on is written with no sheet.
  assert.equal(got.R6C1, 'Here');
  // A built-in name whose index the format does not define, a NAME record the file does not hold, and index 0.
  assert.equal(got.R7C1, hexOf(ptg.name(7)));
  assert.equal(got.R8C1, hexOf(ptg.name(8)));
  assert.equal(got.R9C1, hexOf(ptg.name(0)));
  assert.equal(got.R10C1, 'Rate');
  assert.equal(got.R11C1, 'Jan!Local');
  assert.equal(got.R12C1, hexOf(ptg.nameX(n, 5)));
  assert.equal(got.R13C1, hexOf(ptg.nameX(SHEET.Feb!, 5)));
});

test('14.63: an add-in\'s function by its own name; a name stored as text is never a function the table names', () => {
  const globals = [selfBook(NAMES.length), addinBook(), externName('EOMONTH', { tokens: [] }), externName('MyFunc', { tokens: [] }),
    externSheetOf([...SELF_XTIS, [1, 0xfffe, 0xfffe], [1, 0, 0]])];
  const n = NAMES.length;
  const got = formulas({
    globals,
    records: [
      cell(0, [...ptg.nameX(n, 1), ...ptg.ref(0, 0), ...ptg.int(1), ...ptg.funcVar(3, 0x00ff)]),
      cell(1, [...ptg.nameX(n, 2), ...ptg.funcVar(1, 0x00ff)]),
      // The add-in's name with a sheet, a name that is not first, and a call whose first argument is no name.
      cell(2, [...ptg.nameX(n + 1, 1), ...ptg.funcVar(1, 0x00ff)]),
      cell(3, [...ptg.ref(0, 0), ...ptg.nameX(n, 1), ...ptg.funcVar(2, 0x00ff)]),
      cell(4, [...ptg.ref(0, 0), ...ptg.funcVar(1, 0x00ff)]),
    ],
  });
  assert.equal(got.R1C1, 'EOMONTH(A1,1)');
  assert.equal(got.R2C1, 'MyFunc()');
  assert.equal(got.R3C1, hexOf([...ptg.nameX(n + 1, 1), ...ptg.funcVar(1, 0x00ff)]));
  assert.equal(got.R4C1, hexOf([...ptg.ref(0, 0), ...ptg.nameX(n, 1), ...ptg.funcVar(2, 0x00ff)]));
  assert.equal(got.R5C1, hexOf([...ptg.ref(0, 0), ...ptg.funcVar(1, 0x00ff)]));
});

// ---------------------------------------------------------------------------
// The masters: shared formulas, array formulas and data tables

test('14.63: a shared formula counts its references from the cell, and a reference past the edge comes back from the other side, as LibreOffice shows it', () => {
  // The shapes of r8-c7-probe-compare.txt, with LibreOffice's own texts.
  const exp = (row: number, column: number, master: readonly [number, number]) =>
    formula(row, column, 15, { kind: 'number', value: 0 }, ptg.exp(master[0], master[1]), true);
  const records = [
    exp(200, 1, [200, 1]), shrfmla(200, 203, 1, 1, [...ptg.refN(-202, -3), ...ptg.refN(1, 1), ...ptg.add]),
    exp(201, 1, [200, 1]), exp(202, 1, [200, 1]), exp(203, 1, [200, 1]),
    exp(299, 254, [299, 254]), shrfmla(299, 299, 254, 255, [...ptg.refN(0, 5), ...ptg.refN(32000, 0), ...ptg.add, ...ptg.areaN(-1, 1, 3, 4), ...ptg.funcVar(1, 0x0004), ...ptg.add]),
    exp(299, 255, [299, 254]),
    exp(65529, 0, [65529, 0]), shrfmla(65529, 65530, 0, 0, [...ptg.refN(10, 0), ...ptg.ref(0, 0, [false, false]), ...ptg.add]),
    exp(65530, 0, [65529, 0]),
    // A reference with a "$" in a shared formula: only the parts without one are counted from the cell.
    exp(10, 3, [10, 3]), shrfmla(10, 11, 3, 3, [...ptg.refN(0, -1, [true, false]), ...ptg.refN(0, 0, [false, true]), ...ptg.add]),
    exp(11, 3, [10, 3]),
  ];
  const got = formulas({ records });
  assert.equal(got.R201C2, 'IU65535+C202');
  assert.equal(got.R202C2, 'IU65536+C203');
  assert.equal(got.R203C2, 'IU1+C204');
  assert.equal(got.R204C2, 'IU2+C205');
  assert.equal(got.R300C255, 'D300+IU32300+SUM(B299:C301)');
  assert.equal(got.R300C256, 'E300+IV32300+SUM(C299:D301)');
  assert.equal(got.R65530C1, 'A4+$A$1');
  assert.equal(got.R65531C1, 'A5+$A$1');
  // The first's row is counted from the cell and its column is the token's own (0xFF is IV); the
  // second's column is counted from the cell and its row is the token's own.
  assert.equal(got.R11C4, '$IV11+D$1');
  assert.equal(got.R12C4, '$IV12+D$1');
});

test('14.63: a shared formula whose reference is not counted from the cell, which the specification forbids, is kept as its tokens', () => {
  const exp = (row: number) => formula(row, 3, 15, { kind: 'number', value: 0 }, ptg.exp(310, 3), true);
  const relative = [...ptg.ref(0, 0, [false, false]), ...ptg.ref(5, 5, [true, true]), ...ptg.add];
  const sheetRelative = [...ptg.ref3d(1, 3, 2, [true, true])];
  const got = formulas({
    globals: links(),
    records: [exp(310), shrfmla(310, 311, 3, 3, relative), exp(311), formula(400, 0, 15, { kind: 'number', value: 0 }, ptg.exp(400, 0), true),
      shrfmla(400, 400, 0, 0, sheetRelative)],
  });
  assert.equal(got.R311C4, `${hexOf(ptg.exp(310, 3))}:${hexOf(relative)}`);
  assert.equal(got.R312C4, `${hexOf(ptg.exp(310, 3))}:${hexOf(relative)}`);
  assert.equal(got.R401C1, `${hexOf(ptg.exp(400, 0))}:${hexOf(sheetRelative)}`);
});

test('14.63: a cell reads a shared formula only when it and the cell its PtgExp names are in the shared formula\'s cells', () => {
  const tokens = [...ptg.refN(0, 1), ...ptg.int(1), ...ptg.add];
  const exp = (row: number, column: number, master: readonly [number, number]) =>
    formula(row, column, 15, { kind: 'number', value: 0 }, ptg.exp(master[0], master[1]), true);
  const got = formulas({
    records: [
      exp(0, 0, [0, 0]), shrfmla(0, 1, 0, 0, tokens), exp(1, 0, [0, 0]),
      // C1 is not in A1:A2, and E5 is a cell no SHRFMLA record follows.
      exp(0, 2, [0, 0]), exp(1, 4, [4, 4]),
      // A cell whose flag says it is not shared reads no shared formula.
      formula(2, 0, 15, { kind: 'number', value: 0 }, ptg.exp(0, 0), false),
    ],
  });
  assert.equal(got.R1C1, 'B1+1');
  assert.equal(got.R2C1, 'B2+1');
  assert.equal(got.R1C3, `${hexOf(ptg.exp(0, 0))}:${hexOf(tokens)}`);
  assert.equal(got.R2C5, hexOf(ptg.exp(4, 4)));
  assert.equal(got.R3C1, hexOf(ptg.exp(0, 0)));
});

test('14.63: an array formula is "{...}" in every cell of its range, with its arrays\' values', () => {
  const exp = formula;
  const tokens = [...ptg.area(0, 1, 0, 1), ...ptg.int(2), ...ptg.mul, ...ptg.array, ...ptg.add];
  const records: Uint8Array[] = [];
  for (const [row, column] of [[400, 0], [400, 1], [401, 0], [401, 1]] as const) {
    records.push(exp(row, column, 15, { kind: 'number', value: 0 }, ptg.exp(400, 0)));
    if (row === 400 && column === 0) records.push(arrayRecord(400, 401, 0, 1, tokens, arrayValues([[1, 2], [3, 4]])));
  }
  // An array formula whose result is text: FORMULA, ARRAY, STRING.
  records.push(formula(500, 0, 15, { kind: 'string' }, ptg.exp(500, 0)), arrayRecord(500, 500, 0, 0, [...ptg.str('a'), ...ptg.str('b'), ...ptg.concat]),
    ...stringRecords(['ab']));
  // An ARRAY record that follows a cell that is not the first of its range, and a cell outside the array.
  records.push(formula(600, 1, 15, { kind: 'number', value: 0 }, ptg.exp(600, 1)), arrayRecord(600, 600, 0, 1, ptg.int(1)),
    formula(402, 0, 15, { kind: 'number', value: 0 }, ptg.exp(400, 0)));
  const model = read({ records });
  const got: Record<string, string | undefined> = {};
  for (const c of model.workbook.sheets[0]!.cells) got[`R${c.row}C${c.column}`] = c.formula;
  for (const place of ['R401C1', 'R401C2', 'R402C1', 'R402C2']) assert.equal(got[place], '{A1:B2*2+{1,2;3,4}}', place);
  assert.equal(got.R501C1, '{"a"&"b"}');
  assert.deepEqual(model.workbook.sheets[0]!.cells.find((c) => c.row === 501)!.value, { kind: 'text', text: 'ab' });
  assert.equal(got.R601C2, hexOf(ptg.exp(600, 1)));
  assert.equal(got.R403C1, hexOf(ptg.exp(400, 0)));
});

test('14.63: a data table is "{TABLE(row input,column input)}" in every cell of its range, as Excel shows it', () => {
  const records: Uint8Array[] = [];
  const table = (firstRow: number, lastRow: number, firstColumn: number, lastColumn: number, flags: number, inputs: readonly [number, number, number, number]) => {
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        records.push(formula(row, column, 15, { kind: 'number', value: 0 }, ptg.tbl(firstRow, firstColumn)));
        if (row === firstRow && column === firstColumn) records.push(tableRecord(firstRow, lastRow, firstColumn, lastColumn, flags, inputs));
      }
    }
  };
  table(500, 502, 2, 2, 0x00, [0, 5, 0, 0]);
  table(510, 510, 2, 4, 0x04, [0, 6, 0, 0]);
  table(520, 521, 2, 3, 0x08, [0, 6, 0, 7]);
  table(530, 530, 2, 2, 0x18, [0, 6, 0, 7]);
  table(540, 540, 2, 2, 0x28, [0, 6, 0, 7]);
  // A PtgTbl that names no TABLE record.
  records.push(formula(550, 2, 15, { kind: 'number', value: 0 }, ptg.tbl(549, 2)));
  const got = formulas({ records });
  for (const row of [501, 502, 503]) assert.equal(got[`R${row}C3`], '{TABLE(,F1)}');
  for (const column of [3, 4, 5]) assert.equal(got[`R511C${column}`], '{TABLE(G1,)}');
  for (const place of ['R521C3', 'R521C4', 'R522C3', 'R522C4']) assert.equal(got[place], '{TABLE(G1,H1)}');
  assert.equal(got.R531C3, '{TABLE(#REF!,H1)}');
  assert.equal(got.R541C3, '{TABLE(G1,#REF!)}');
  assert.equal(got.R551C3, hexOf(ptg.tbl(549, 2)));
});

// ---------------------------------------------------------------------------
// Nothing guessed, nothing damaged, and the records' CONTINUE

test('14.63: a formula this reader cannot read is kept as its tokens, exactly as before 14.63, and nothing is refused', () => {
  const cases = [
    // An unknown token, an extended token, a token cut short, a stack that ends with two texts, an empty stack.
    [0x00],
    [0x18, 0x01, 0x00, 0x00, 0x00, 0x00],
    [0x1e, 0x01],
    [...ptg.int(1), ...ptg.int(2)],
    [...ptg.add],
    // A PtgExp inside a formula, and an operator with one operand.
    [...ptg.int(1), ...ptg.exp(0, 0), ...ptg.add],
    [...ptg.int(1), ...ptg.mul],
    // An array whose values are not there, and a value of a type the format does not define.
    [...ptg.array],
  ];
  for (const tokens of cases) assert.equal(textOf(tokens), hexOf(tokens), hexOf(tokens));
  assert.equal(textOf(ptg.array, [0, 0, 0, 0x00]), hexOf(ptg.array));
  assert.equal(textOf(ptg.array, [0, 0, 0, 0x01, 1, 2]), hexOf(ptg.array));
});

test('14.63: a formula nested thousands of times deep is read with no recursion', () => {
  // 8,000 parentheses around one number: 8,003 bytes of tokens, near the most a FORMULA record holds.
  const depth = 8000;
  const tokens = [...ptg.int(1), ...Array.from({ length: depth }, () => ptg.paren[0]!)];
  assert.equal(textOf(tokens), `${'('.repeat(depth)}1${')'.repeat(depth)}`);
  // A chain of 1,000 additions.
  const chain = [...ptg.int(0)];
  for (let k = 1; k <= 1000; k++) chain.push(...ptg.int(k), ...ptg.add);
  assert.equal(textOf(chain), Array.from({ length: 1001 }, (_, k) => k).join('+'));
});

test('14.63: the records a formula needs are read across their CONTINUE records', () => {
  // A FORMULA whose array goes on into a CONTINUE record, which starts with the flag of the text it
  // cuts in two: "abc" then "défg" stored with two bytes a character.
  const array = arrayValues([['abcdéfg', 7]]);
  const at = array.indexOf(0x02) + 4 + 3; // the type, the length, the flag, then three characters
  const head = new Writer().u16(0).u16(0).u16(15).f64(0).u16(0).u32(0).u16(ptg.array.length).raw(ptg.array).raw(array.slice(0, at)).done();
  const wideRest = new Writer().u8(1).raw(characters('défg', true)).raw(array.slice(at + 4)).done();
  const continued = [record(REC.FORMULA, head), record(REC.CONTINUE, wideRest)];
  assert.equal(formulas({ records: continued }).R1C1, '{"abcdéfg",7}');
  // A NAME record whose name goes on into a CONTINUE record.
  const name = nameRecord('LongName');
  const cut = 4 + 15 + 4;
  const nameHead = record(REC.NAME, name.subarray(4, cut));
  const nameRest = new Writer().u8(0).raw(name.subarray(cut)).done();
  assert.equal(textOf(ptg.name(1), [], [nameHead, record(REC.CONTINUE, nameRest)]), 'LongName');
  // A SUPBOOK record whose second sheet's name is in a CONTINUE record.
  const book = otherBook('\u0001Budget.xls', ['One', 'Two']);
  const bookCut = book.length - 'Two'.length - 3;
  const n = NAMES.length;
  assert.equal(textOf(ptg.ref3d(n, 0, 0), [], [
    selfBook(NAMES.length), record(REC.SUPBOOK, book.subarray(4, bookCut)), record(REC.CONTINUE, book.subarray(bookCut)),
    externSheetOf([...SELF_XTIS, [1, 1, 1]]),
  ]), '[Budget.xls]Two!$A$1');
  // A FORMULA whose text result follows its array's CONTINUE record: FORMULA, CONTINUE, STRING.
  const textResult = new Writer().u16(1).u16(0).u16(15).u8(0).u8(0).u8(0).u8(0).u16(0).u16(0xffff).u16(0).u32(0)
    .u16(ptg.array.length).raw(ptg.array).raw(arrayValues([['x']]).slice(0, 4)).done();
  const model = read({ records: [record(REC.FORMULA, textResult), record(REC.CONTINUE, arrayValues([['x']]).slice(4)), ...stringRecords(['x'])] });
  const only = model.workbook.sheets[0]!.cells[0]!;
  assert.equal(only.formula, '{"x"}');
  assert.deepEqual(only.value, { kind: 'text', text: 'x' });
});

test('14.63: an ARRAY record whose tokens do not fit it, a TABLE record cut short, and short records of the globals refuse nothing', () => {
  const tokens = [...ptg.area(0, 1, 0, 1), ...ptg.int(2), ...ptg.mul];
  const full = arrayRecord(0, 0, 0, 0, tokens);
  const cut = 4 + 14 + 3;
  const got = formulas({
    records: [
      formula(0, 0, 15, { kind: 'number', value: 0 }, ptg.exp(0, 0)), record(REC.ARRAY, full.subarray(4, cut)), record(REC.CONTINUE, full.subarray(cut)),
      formula(1, 0, 15, { kind: 'number', value: 0 }, ptg.exp(1, 0)), record(REC.ARRAY, full.subarray(4, 4 + 13)),
      formula(2, 0, 15, { kind: 'number', value: 0 }, ptg.exp(2, 0)), record(REC.TABLE, [1, 2, 3]),
    ],
  });
  assert.equal(got.R1C1, hexOf(ptg.exp(0, 0)));
  assert.equal(got.R2C1, hexOf(ptg.exp(1, 0)));
  assert.equal(got.R3C1, hexOf(ptg.exp(2, 0)));
  // A NAME, a SUPBOOK, an EXTERNNAME and an EXTERNSHEET record of one byte refuse nothing: the formulas
  // that need them are kept as their tokens, and the others are read.
  const twoCells = [cell(0, ptg.ref3d(1, 0, 0)), cell(1, ptg.name(1))];
  const short = (id: number) => formulas({ globals: [selfBook(NAMES.length), record(id, [1]), externSheetOf(SELF_XTIS)], records: twoCells });
  assert.deepEqual(short(REC.NAME), { R1C1: 'Jan!$A$1', R2C1: hexOf(ptg.name(1)) });
  assert.deepEqual(short(REC.SUPBOOK), { R1C1: 'Jan!$A$1', R2C1: hexOf(ptg.name(1)) });
  assert.deepEqual(short(REC.EXTERNNAME), { R1C1: 'Jan!$A$1', R2C1: hexOf(ptg.name(1)) });
  assert.deepEqual(short(REC.EXTERNSHEET), { R1C1: hexOf(ptg.ref3d(1, 0, 0)), R2C1: hexOf(ptg.name(1)) });
});

// ---------------------------------------------------------------------------
// The bound

test('14.63: the formulas\' text is counted before it is built, and the bytes of their tokens before they are walked, in one budget for the file against LIMITS.zipUnpackedBytes', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = limits.zipUnpackedBytes;
  // "Jan!$A$1" is 8 characters read from 7 bytes of tokens. Five cells of it, one on another sheet:
  // the tokens are walked once on each sheet (the other cells of a sheet use the text again), so
  // 2 x 7 bytes and 5 x 8 characters. One formula kept as its tokens: 2 bytes walked, 4 characters.
  const globals = links();
  const book = (cells: number) => buildXls({
    after: [...STYLES, ...globals],
    sheets: [
      { name: 'S', records: [...Array.from({ length: cells }, (_, row) => cell(row, ptg.ref3d(1, 0, 0))), cell(cells, [0x00, 0x00])] },
      { name: 'Jan', records: [cell(0, ptg.ref3d(1, 0, 0))] },
      ...NAMES.slice(2).map((name) => ({ name })),
    ],
  });
  const outcome = (bytes: Uint8Array): string => {
    try { readXls(bytes, 'budget.xls'); return 'read'; } catch (error) {
      if (error instanceof ReadRefusal) return error.refusal;
      throw error;
    }
  };
  try {
    limits.zipUnpackedBytes = 2 * 7 + 5 * 8 + 2 + 4;
    assert.equal(outcome(book(4)), 'read');
    limits.zipUnpackedBytes = 2 * 7 + 5 * 8 + 2 + 4 - 1;
    assert.equal(outcome(book(4)), MESSAGES.unsafe);
  } finally {
    limits.zipUnpackedBytes = saved;
  }
});

test('14.63: a shared formula is walked again in every cell that follows it, so its bytes count in every cell, although its text is one character', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = limits.zipUnpackedBytes;
  // 2,000 spaces and the number 7: 8,003 bytes of tokens, and the text "7".
  const tokens: number[] = [];
  for (let k = 0; k < 2000; k++) tokens.push(...ptg.attrSpace(0, 1));
  tokens.push(...ptg.int(7));
  const book = (cells: number) => buildXls({
    after: STYLES,
    sheets: [{
      name: 'S',
      records: Array.from({ length: cells }, (_, row) => [
        formula(row, 0, 15, { kind: 'number', value: 7 }, ptgExp(0, 0), true),
        ...(row === 0 ? [shrfmla(0, cells - 1, 0, 0, tokens)] : []),
      ]).flat(),
    }],
  });
  const outcome = (bytes: Uint8Array): string => {
    try {
      const model = readXls(bytes, 'walk.xls');
      return model.workbook.sheets[0]!.cells.map((c) => c.formula).join(' ');
    } catch (error) {
      if (error instanceof ReadRefusal) return error.refusal;
      throw error;
    }
  };
  try {
    limits.zipUnpackedBytes = 10 * (8003 + 1);
    assert.equal(outcome(book(10)), Array(10).fill('7').join(' '));
    assert.equal(outcome(book(11)), MESSAGES.unsafe);
  } finally {
    limits.zipUnpackedBytes = saved;
  }
});

test('14.63: a hostile file whose formulas would build far more text than it holds is refused as unsafe before the text over the bound is built', () => {
  // One sheet of another workbook has a name of 65,535 characters (its SUPBOOK record goes on into
  // CONTINUE records, each starting with the flag of the characters it holds), so each 7-byte
  // PtgRef3d to it is 65,552 characters of text. Four cells of 1,025 such references each (8,199
  // bytes of tokens, as many as a FORMULA record holds) would be about 269 million characters,
  // from a file of about 110 KB.
  const long = 'x'.repeat(65535);
  const path = '\u0001Budget.xls';
  const head = new Writer().u16(1).u16(path.length).u8(0).raw(characters(path, false)).u16(long.length).u8(0);
  const first = 8224 - head.length;
  const book = [record(REC.SUPBOOK, head.raw(characters(long.slice(0, first), false)).done())];
  for (let at = first; at < long.length; at += 8223) {
    book.push(record(REC.CONTINUE, new Writer().u8(0).raw(characters(long.slice(at, at + 8223), false)).done()));
  }
  const reference = ptg.ref3d(NAMES.length, 0, 0);
  const tokens = [...reference];
  for (let k = 1; k < 1025; k++) tokens.push(...reference, ...ptg.add);
  assert.equal(tokens.length, 8199);
  const bytes = buildXls({
    after: [...STYLES, selfBook(NAMES.length), ...book, externSheetOf([...SELF_XTIS, [1, 0, 0]])],
    sheets: [{ name: 'S', records: Array.from({ length: 4 }, (_, row) => cell(row, tokens)) }, ...NAMES.slice(1).map((name) => ({ name }))],
  });
  assert.ok(bytes.length < 200_000, String(bytes.length));
  // One such cell alone is read: the name is read across its CONTINUE records.
  const one = buildXls({
    after: [...STYLES, selfBook(NAMES.length), ...book, externSheetOf([...SELF_XTIS, [1, 0, 0]])],
    sheets: [{ name: 'S', records: [cell(0, reference)] }, ...NAMES.slice(1).map((name) => ({ name }))],
  });
  assert.equal(readXls(one, 'one.xls').workbook.sheets[0]!.cells[0]!.formula, `[Budget.xls]${long}!$A$1`);
  const heap = process.memoryUsage().heapUsed;
  assert.throws(() => readXls(bytes, 'bomb.xls'), (error: unknown) => error instanceof ReadRefusal && error.refusal === MESSAGES.unsafe);
  // Nothing near the text was built (a string of 200 million characters is at least 200 MB).
  assert.ok(process.memoryUsage().heapUsed - heap < 100_000_000);
});
