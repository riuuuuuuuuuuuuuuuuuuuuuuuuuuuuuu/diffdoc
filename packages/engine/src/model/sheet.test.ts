// The shared language a spreadsheet needs (Stage 14 Part B; the owner's answers of 2026-12-16 to
// 14.1 to 14.5, 14.12, 14.17 to 14.19 and 14.25).
//
// Nothing here reads a file: Part B is the language only. The cards are typed by the catalogue, so
// the compile-time half of this file (the `@ts-expect-error` lines) is checked by `npm run
// typecheck` and the rest by `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE, CONTENT_TYPES, type ChangeLabel, type LocationKind } from './catalogue.ts';
import type { ChangeCard, CellDetail } from './change.ts';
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
  // No other label was widened: the three are the only labels that may carry a Cell or a cell.
  const labels = Object.keys(CATALOGUE) as ChangeLabel[];
  for (const label of labels) {
    const spec: { contentTypes: readonly string[]; locations: readonly string[] } = CATALOGUE[label];
    const isCell = label.startsWith('Cell ');
    assert.equal(spec.contentTypes.includes('Cell'), isCell, `${label}: the Cell content type`);
    assert.equal(spec.locations.includes('cell'), isCell, `${label}: the cell location`);
  }
  assert.equal(labels.filter((label) => label.startsWith('Cell ')).length, 3);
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

test('a Cell changed card carries its values and, beside them, the formula and the number format', () => {
  const card: ChangeCard = {
    type: 'Modified', label: 'Cell changed', contentType: 'Cell', significance: 'Major',
    location: { kind: 'cell', sheet: 'Sales', row: 7, column: 2 },
    oldValue: '1,400', newValue: '1,450',
    detail: { formula: { old: '=SUM(B2:B6)', new: '=SUM(B2:B7)' }, numberFormat: { old: '#,##0', new: '#,##0.00' } },
  };
  assert.equal(card.label, 'Cell changed');
  const detail: CellDetail = card.detail;
  assert.deepEqual(detail.formula, { old: '=SUM(B2:B6)', new: '=SUM(B2:B7)' });
  // 14.6: the formula is the same and only the stored value differs.
  const recalculated: CellDetail = { formula: { old: '=SUM(B2:B6)', new: '=SUM(B2:B6)' } };
  assert.equal(recalculated.formula!.old, recalculated.formula!.new);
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

test('the limits of 14.17 to 14.19 are in LIMITS, and the cell message reads its number from them', () => {
  assert.equal(LIMITS.sheetCells, 1_000_000);
  assert.equal(LIMITS.fileCells, 1_000_000);
  assert.equal(LIMITS.sheetCount, 200);
  assert.equal(MESSAGES.spreadsheetTooManyCells(1_200_000, LIMITS.fileCells),
    'This spreadsheet has 1,200,000 cells. DiffDoc compares spreadsheets up to 1,000,000 cells.');
  assert.equal(MESSAGES.spreadsheetTooManyCells(1_000_001, LIMITS.sheetCells),
    'This spreadsheet has 1,000,001 cells. DiffDoc compares spreadsheets up to 1,000,000 cells.');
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
