// The shared language a spreadsheet needs (Stage 14 Part B; the owner's answers of 2026-12-16 to
// 14.1 to 14.5, 14.12, 14.17 to 14.19 and 14.25, and of the evening to 14.35 and 14.36; Stage 14
// Part G, the owner's answers of 2026-12-28 to 14.78 to 14.84, of which 14.78 replaces 14.34).
//
// Nothing here reads a file: Part B is the language only. The cards are typed by the catalogue, so
// the compile-time half of this file (the `@ts-expect-error` lines) is checked by `npm run
// typecheck` and the rest by `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, CONTENT_TYPES, type ChangeLabel, type LocationKind } from './catalogue.ts';
import type { ChangeCard, CellDetail, FormattingProperty } from './change.ts';
import { columnLetters, formatLocation, type CellLocation } from './location.ts';
import { LIMITS } from './limits.ts';
import { MESSAGES } from './messages.ts';
import type { SheetModel, Sheet, SheetCell, Workbook, CellFormat, CellValue } from './sheet.ts';
import { SPREADSHEET_FORMATS } from './file.ts';

// ---------------------------------------------------------------------------
// The three labels, the content type and the location form (14.1, 14.3 and 14.4).

test('the three cell labels are in the catalogue, each with the Cell content type and the cell location', () => {
  assert.deepEqual(CATALOGUE['Cell added'], { type: 'Added', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] });
  assert.deepEqual(CATALOGUE['Cell removed'], { type: 'Removed', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] });
  assert.deepEqual(CATALOGUE['Cell changed'], { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] });
  assert.equal((Object.keys(CATALOGUE) as ChangeLabel[]).filter((label) => label.startsWith('Cell ')).length, 3);
});

test('14.78, 14.79 and 14.35: exactly fourteen labels may carry a cell location, and exactly thirteen the Cell content type', () => {
  // 14.78 replaces 14.34: a whole row, column or sheet added, removed or moved is one change with a
  // label of its own, and 14.79 adds "Sheet renamed". Each has the content type "Cell" and the cell
  // location (the row, the column or the sheet form of 14.4).
  for (const [label, type] of [
    ['Row added', 'Added'], ['Row removed', 'Removed'], ['Row moved', 'Modified'],
    ['Column added', 'Added'], ['Column removed', 'Removed'], ['Column moved', 'Modified'],
    ['Sheet added', 'Added'], ['Sheet removed', 'Removed'], ['Sheet renamed', 'Modified'], ['Sheet moved', 'Modified'],
  ] as const) {
    assert.deepEqual(CATALOGUE[label], { type, section: '3.12', contentTypes: ['Cell'], locations: ['cell'] }, label);
  }
  // The rows of a table are a table's rows only again, as before 14.34.
  assert.deepEqual(CATALOGUE['Table row added'], { type: 'Added', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] });
  assert.deepEqual(CATALOGUE['Table row removed'], { type: 'Removed', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] });
  assert.deepEqual(CATALOGUE['Table row moved'], { type: 'Modified', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] });
  assert.deepEqual(CATALOGUE['Table row changed'], { type: 'Modified', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] });
  // 14.35: a change of a cell's formatting only is a "Formatting changed" card at the cell's
  // location, with its own content type, Formatting; 14.81: the whole file's look is one at Whole file.
  assert.deepEqual(CATALOGUE['Formatting changed'], { type: 'Modified', section: '3.2', contentTypes: ['Formatting'], locations: ['page', 'underHeading', 'startOfDocument', 'line', 'cell', 'wholeFile'] });
  // Nothing else was widened.
  const sheetLabels = ['Cell added', 'Cell removed', 'Cell changed', 'Row added', 'Row removed', 'Row moved',
    'Column added', 'Column removed', 'Column moved', 'Sheet added', 'Sheet removed', 'Sheet renamed', 'Sheet moved'];
  const withCellLocation = [...sheetLabels, 'Formatting changed'];
  const withCellContent = sheetLabels;
  const labels = Object.keys(CATALOGUE) as ChangeLabel[];
  for (const label of labels) {
    const spec: { contentTypes: readonly string[]; locations: readonly string[] } = CATALOGUE[label];
    assert.equal(spec.locations.includes('cell'), withCellLocation.includes(label), `${label}: the cell location`);
    assert.equal(spec.contentTypes.includes('Cell'), withCellContent.includes(label), `${label}: the Cell content type`);
  }
  assert.equal(withCellLocation.length, 14);
  assert.equal(withCellContent.length, 13);
});

test('the content type and the location form are the ones the answers name', () => {
  assert.ok(CONTENT_TYPES.includes('Cell'));
  assert.deepEqual([...CONTENT_TYPES], ['Text', 'Formatting', 'Image', 'Table', 'Page', 'Metadata', 'SVG element', 'Cell']);
  const kinds: LocationKind[] = ['page', 'line', 'underHeading', 'startOfDocument', 'header', 'footer',
    'tableRow', 'area', 'svgElement', 'wholeFile', 'section', 'cell'];
  const cellLocations: readonly string[] = CATALOGUE['Cell changed'].locations;
  assert.deepEqual(kinds.filter((kind) => cellLocations.includes(kind)), ['cell']);
});

test('a cell location is written the way 14.4 says', () => {
  const cell: CellLocation = { kind: 'cell', sheet: 'Sales', row: 7, column: 2 };
  assert.equal(formatLocation(cell), 'Sheet "Sales", cell B7');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', row: 12 }), 'Sheet "Sales", row 12');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', column: 3 }), 'Sheet "Sales", column C');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales' }), 'Sheet "Sales"');
  // Two sheets of one file can share a name: the second one carries its position.
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', ordinal: 2, row: 7, column: 2 }), 'Sheet "Sales" (2nd), cell B7');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', ordinal: 1, row: 7, column: 2 }), 'Sheet "Sales", cell B7');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', ordinal: 3 }), 'Sheet "Sales" (3rd)');
  // The A1 letters every spreadsheet program writes.
  assert.equal(columnLetters(1), 'A');
  assert.equal(columnLetters(26), 'Z');
  assert.equal(columnLetters(27), 'AA');
  assert.equal(columnLetters(52), 'AZ');
  assert.equal(columnLetters(703), 'AAA');
  assert.equal(columnLetters(16384), 'XFD');
});

test('a Cell changed card carries its values and, beside them, the formula only (14.35)', () => {
  const card: ChangeCard = {
    type: 'Modified', label: 'Cell changed', contentType: 'Cell', significance: 'Major',
    location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
    oldValue: '1,400', newValue: '1,450',
    detail: { formula: { old: '=SUM(B2:B6)', new: '=SUM(B2:B7)' } },
  };
  assert.equal(card.label, 'Cell changed');
  const detail: CellDetail = card.detail;
  assert.deepEqual(detail.formula, { old: '=SUM(B2:B6)', new: '=SUM(B2:B7)' });
  // 14.6: the formula is the same and only the stored value differs.
  const recalculated: CellDetail = { formula: { old: '=SUM(B2:B6)', new: '=SUM(B2:B6)' } };
  assert.equal(recalculated.formula!.old, recalculated.formula!.new);
  // 14.35: "Cell changed" is for the value and the formula only; a number format is not in its
  // detail any more (it is a "Formatting changed" card at the cell's location).
  assert.equal('numberFormat' in detail, false);
});

test("14.78, 14.79, 14.81 and 14.35: the cards a sheet's rows, columns and sheets, and a cell's format, write", () => {
  const cards: ChangeCard[] = [
    // One card for a whole row, column or sheet added, removed or moved (14.78), at the form of the
    // cell location that names it, with the content type "Cell"; a move links both places.
    { type: 'Added', label: 'Row added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 12 }, newValue: 'Ada | 36' },
    { type: 'Removed', label: 'Row removed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 12 }, oldValue: 'Ada | 36' },
    {
      type: 'Modified', label: 'Row moved', contentType: 'Cell', significance: 'Major',
      location: { kind: 'cell', sheet: 'Sales', row: 30 }, oldLocation: { kind: 'cell', sheet: 'Sales', row: 12 },
    },
    { type: 'Added', label: 'Column added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', column: 3 } },
    { type: 'Removed', label: 'Column removed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', column: 3 } },
    {
      type: 'Modified', label: 'Column moved', contentType: 'Cell', significance: 'Major',
      location: { kind: 'cell', sheet: 'Sales', column: 2 }, oldLocation: { kind: 'cell', sheet: 'Sales', column: 3 },
    },
    { type: 'Added', label: 'Sheet added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Q4' } },
    { type: 'Removed', label: 'Sheet removed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Q3' } },
    // 14.79: a renamed sheet and a sheet at another place among the tabs, one change each.
    { type: 'Modified', label: 'Sheet renamed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales 2026' }, oldValue: 'Sales', newValue: 'Sales 2026' },
    {
      type: 'Modified', label: 'Sheet moved', contentType: 'Cell', significance: 'Major',
      location: { kind: 'cell', sheet: 'Sales' }, oldLocation: { kind: 'cell', sheet: 'Sales' },
      detail: { oldPosition: 1, newPosition: 3 },
    },
    // A cell's formatting alone (14.35): Formatting changed at the cell's location, content type
    // Formatting, Minor.
    {
      type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
      location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
      detail: { property: 'bold', text: '1,450' },
    },
    // 14.81: the whole file's standard look, one card for the whole file.
    {
      type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
      location: { kind: 'wholeFile' }, oldValue: 'Calibri', newValue: 'Arial',
      detail: { property: 'font', text: '' },
    },
  ];
  assert.equal(cards.length, 12);
  assert.equal(formatLocation(cards[0]!.location), 'Sheet "Sales", row 12');
  assert.equal(formatLocation(cards[2]!.oldLocation!), 'Sheet "Sales", row 12');
  assert.equal(formatLocation(cards[3]!.location), 'Sheet "Sales", column C');
  assert.equal(formatLocation(cards[6]!.location), 'Sheet "Q4"');
  assert.equal(formatLocation(cards[11]!.location), 'Whole file');
  // A CSV or a TSV has no sheet (14.74): its row and its column name none.
  assert.equal(formatLocation({ kind: 'cell', sheet: '', row: 12 }), 'Row 12');
  assert.equal(formatLocation({ kind: 'cell', sheet: '', column: 3 }), 'Column C');
  // A row of a Word table keeps its own location and its own content type.
  const wordRow: ChangeCard = { type: 'Added', label: 'Table row added', contentType: 'Table', significance: 'Major', location: { kind: 'tableRow', table: 2, row: 5 }, newValue: 'Q4 | 1,400' };
  assert.equal(formatLocation(wordRow.location), 'Table 2, row 5');
});

test('14.84: a Cell changed card says what each value is, and holds the words of a text and the three texts of a formula', () => {
  const card: ChangeCard = {
    type: 'Modified', label: 'Cell changed', contentType: 'Cell', significance: 'Major',
    location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
    oldValue: '12', newValue: '12',
    detail: { kinds: { old: 'number', new: 'text' } },
  };
  assert.deepEqual(card.label === 'Cell changed' && card.detail.kinds, { old: 'number', new: 'text' });
  const text: CellDetail = { kinds: { old: 'text', new: 'text' }, words: [{ op: 'same', text: 'Total ' }, { op: 'removed', text: 'Q3' }, { op: 'added', text: 'Q4' }] };
  assert.equal(text.words!.length, 3);
  // A program inserted a row above and did not adjust the formula: the text is the same and the
  // rewritten one is not, so the formula points at other cells.
  const pointsElsewhere: CellDetail = { kinds: { old: 'number', new: 'number' }, formula: { old: 'B12*2', new: 'B12*2', rewritten: 'B13*2' } };
  assert.equal(pointsElsewhere.formula!.rewritten, 'B13*2');
});

test('14.40 and 14.83: a Formatting changed card may name "number format", "fill colour", "border" and "alignment", and the six other names are unchanged', () => {
  // The ten names a card may carry: the six of 3.2, the two of 14.40 and the two of 14.83.
  const names: readonly FormattingProperty[] = ['bold', 'italic', 'underline', 'font', 'size', 'colour', 'number format', 'fill colour', 'border', 'alignment'];
  assert.deepEqual([...names], ['bold', 'italic', 'underline', 'font', 'size', 'colour', 'number format', 'fill colour', 'border', 'alignment']);
  // A cell's number format (1000 against 1,000) and its fill colour, each a Formatting changed card
  // at the cell's location, with the content type Formatting and Minor (14.35).
  const numberFormat: ChangeCard = {
    type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
    location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
    oldValue: '1000', newValue: '1,000',
    detail: { property: 'number format', text: '1,400' },
  };
  const fill: ChangeCard = {
    type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
    location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
    oldValue: 'none', newValue: '#FFFF00',
    detail: { property: 'fill colour', text: '1,400' },
  };
  assert.equal(numberFormat.label === 'Formatting changed' && numberFormat.detail.property, 'number format');
  assert.equal(fill.label === 'Formatting changed' && fill.detail.property, 'fill colour');
  // 14.83: a cell's border or alignment alone, each a Formatting changed card at the cell, Minor.
  for (const property of ['border', 'alignment'] as const) {
    const card: ChangeCard = {
      type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
      location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 }, detail: { property, text: '1,400' },
    };
    assert.equal(card.label === 'Formatting changed' && card.detail.property, property);
  }
  // The six other names still work at a cell, and in a document.
  for (const property of names.slice(0, 6)) {
    const card: ChangeCard = {
      type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
      location: { kind: 'line', line: 3 }, detail: { property, text: 'deadline' },
    };
    assert.equal(card.label === 'Formatting changed' && card.detail.property, property);
  }
});

/** Cards that must not compile (checked by `npm run typecheck`). */
export const invalid: ChangeCard[] = [
  // @ts-expect-error: Cell changed is Modified, not Added
  { type: 'Added', label: 'Cell changed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 1, column: 1 }, detail: {} },
  // @ts-expect-error: a cell card cannot carry a page location
  { type: 'Added', label: 'Cell added', contentType: 'Cell', significance: 'Major', location: { kind: 'page', page: 1 }, newValue: 'x' },
  // @ts-expect-error: the cell content type is not Table
  { type: 'Added', label: 'Cell added', contentType: 'Table', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 1, column: 1 }, newValue: 'x' },
  // @ts-expect-error: no label outside the catalogue
  { type: 'Modified', label: 'Cell moved', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 1, column: 1 } },
  // @ts-expect-error: an Added change has no old value
  { type: 'Added', label: 'Cell added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 1, column: 1 }, oldValue: 'x' },
  // @ts-expect-error: 14.78: a sheet's row has labels of its own, so Table row changed is not a sheet's row
  { type: 'Modified', label: 'Table row changed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 12 }, detail: { cells: [] } },
  // @ts-expect-error: 14.78 replaces 14.34: Table row added is a table's row only again
  { type: 'Added', label: 'Table row added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 12 }, newValue: 'x' },
  // @ts-expect-error: 14.78: a Row moved card links both places
  { type: 'Modified', label: 'Row moved', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 30 } },
  // @ts-expect-error: 14.78: a Row added card has no old value
  { type: 'Added', label: 'Row added', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 12 }, oldValue: 'x' },
  // @ts-expect-error: 14.78: a sheet's row is not a table row
  { type: 'Added', label: 'Row added', contentType: 'Cell', significance: 'Major', location: { kind: 'tableRow', table: 1, row: 12 } },
  // @ts-expect-error: 14.35: Formatting changed at a cell keeps its own content type, Formatting
  { type: 'Modified', label: 'Formatting changed', contentType: 'Cell', significance: 'Minor', location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 }, detail: { property: 'bold', text: 'x' } },
  // @ts-expect-error: 14.35: a Cell changed card holds no number format
  { type: 'Modified', label: 'Cell changed', contentType: 'Cell', significance: 'Major', location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 }, detail: { numberFormat: { old: '#,##0', new: '#,##0.00' } } },
  // @ts-expect-error: 14.40 and 14.83 name ten properties; a width is not one of them
  { type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor', location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 }, detail: { property: 'width', text: 'x' } },
  // @ts-expect-error: 14.40 names the two new properties in full ("number format", not "numberFormat")
  { type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor', location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 }, detail: { property: 'numberFormat', text: 'x' } },
];

// ---------------------------------------------------------------------------
// The spreadsheet's own model (14.2 and the plan's section 3.1).

test('a SheetModel holds a workbook, its sheets in file order, and the cells each sheet really has', () => {
  const format: CellFormat = { numberFormat: '#,##0.00', bold: true, font: 'Calibri', size: 11, colour: '#FF0000', fill: '#FFFF00', border: 'thin', alignment: 'right' };
  const values: CellValue[] = [
    { kind: 'text', text: 'Total' },
    { kind: 'number', number: 1400 },
    { kind: 'boolean', boolean: true },
    { kind: 'error', error: '#NAME?' },
    { kind: 'date', stored: '2026-12-16' },
    { kind: 'empty' },
  ];
  const cells: SheetCell[] = [
    { row: 1, column: 1, value: values[0]! },
    { row: 1, column: 2, value: values[1]!, formula: '=SUM(B2:B6)', format },
    { row: 2, column: 2, value: values[2]! },
    { row: 3, column: 2, value: values[3]! },
    { row: 4, column: 2, value: values[4]! },
    // A cell that is empty but has a format is a cell; one that is empty and has no format is not.
    { row: 5, column: 2, value: values[5]!, format: { bold: true } },
  ];
  const sheet: Sheet = { name: 'Sales', position: 1, range: { rows: 5, columns: 2 }, cells };
  const workbook: Workbook = {
    details: { name: 'budget.xlsx', sizeBytes: 9112, format: 'xlsx' },
    properties: { title: 'Budget', creator: 'Ada' },
    sheets: [sheet],
  };
  const model: SheetModel = { kind: 'sheet', format: 'xlsx', workbook };
  assert.equal(model.kind, 'sheet');
  assert.equal(model.workbook.sheets[0]!.name, 'Sales');
  assert.equal(model.workbook.sheets[0]!.cells.length, 6);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 5, columns: 2 });
  // The formula is kept as the file stores it, and nothing in the model is ever calculated.
  assert.equal(model.workbook.sheets[0]!.cells[1]!.formula, '=SUM(B2:B6)');
  assert.deepEqual(model.workbook.sheets[0]!.cells[1]!.value, { kind: 'number', number: 1400 });
  // The five formats are the ones the model can carry.
  assert.deepEqual([...SPREADSHEET_FORMATS], ['xlsx', 'xls', 'ods', 'csv', 'tsv']);
});

// ---------------------------------------------------------------------------
// The limits (14.17 to 14.19) and the wording (14.12 and 14.25).

test('the limits of 14.17 to 14.19 are in LIMITS, and one cell message serves both cell limits (14.36)', () => {
  assert.equal(LIMITS.sheetCells, 1_000_000);
  assert.equal(LIMITS.fileCells, 1_000_000);
  assert.equal(LIMITS.sheetCount, 200);
  // 14.36: one message serves both limits; both are 1,000,000, so a sheet over the limit is always
  // a file over the limit. The wording is 14.25's.
  assert.equal(MESSAGES.spreadsheetTooManyCells(1_200_000, LIMITS.fileCells),
    'This spreadsheet has 1,200,000 cells. DiffDoc compares spreadsheets up to 1,000,000 cells.');
  assert.equal(MESSAGES.spreadsheetTooManyCells(1_000_001, LIMITS.sheetCells),
    'This spreadsheet has 1,000,001 cells. DiffDoc compares spreadsheets up to 1,000,000 cells.');
  // There is no second cell message.
  const cellMessages = Object.entries(MESSAGES).filter(([key]) => /cells/i.test(key)).map(([key]) => key);
  assert.deepEqual(cellMessages, ['spreadsheetTooManyCells']);
  // Raising a limit changes the message with it (locked decision 5).
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    limits.fileCells = 2_000_000;
    assert.equal(MESSAGES.spreadsheetTooManyCells(2_400_000, LIMITS.fileCells),
      'This spreadsheet has 2,400,000 cells. DiffDoc compares spreadsheets up to 2,000,000 cells.');
  } finally {
    Object.assign(limits, saved);
  }
});

test('14.36: the message of a file with too many sheets, word for word, reading N and LIMITS.sheetCount', () => {
  assert.equal(MESSAGES.spreadsheetTooManySheets(250),
    'This spreadsheet has 250 sheets. DiffDoc compares spreadsheets up to 200 sheets.');
  assert.equal(MESSAGES.spreadsheetTooManySheets(201),
    'This spreadsheet has 201 sheets. DiffDoc compares spreadsheets up to 200 sheets.');
  // The limit is read from LIMITS, so raising it changes the message with it (locked decision 5).
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    limits.sheetCount = 500;
    assert.equal(MESSAGES.spreadsheetTooManySheets(512),
      'This spreadsheet has 512 sheets. DiffDoc compares spreadsheets up to 500 sheets.');
  } finally {
    Object.assign(limits, saved);
  }
});

test('the password sentences of 14.12 are in the shared language, word for word', () => {
  assert.equal(MESSAGES.passwordProtectedXlsx, "This XLSX file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedXls, "This XLS file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedOds, "This ODS file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedCsv, "This CSV file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedTsv, "This TSV file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  // The sentences of the formats that exist keep their words.
  assert.equal(MESSAGES.passwordProtectedWord, "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedOdt, "This ODT file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
});

test('the sentences that name the formats the site compares are unchanged in this part', () => {
  // 14.22, 14.23 and 14.24 change the COMPARES sentence, the pairing refusal and the About
  // sentence. They are the owner's, and putting them in would change the message of six
  // answer-key pairs and of an existing test, so they wait for the part that turns the readers on.
  assert.equal(MESSAGES.unsupportedFormat('pptx'),
    "DiffDoc doesn't support .pptx files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.");
  assert.equal(MESSAGES.cannotPair,
    "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.");
  assert.equal(MESSAGES.aboutFormats,
    'It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files.');
});
