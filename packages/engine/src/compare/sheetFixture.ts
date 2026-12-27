// Workbooks written by hand for the tests of the spreadsheet comparer (Stage 14 Part G1). Used by
// the tests only, as readers/xls/fixture.ts is.

import type { CellFormat, CellValue, DateSystem, Sheet, SheetCell, SheetModel } from '../model/sheet.ts';
import type { SpreadsheetFormat } from '../model/file.ts';

/**
 * One cell as a test writes it: a text, a number, a boolean, nothing (null or undefined), or a cell
 * with its parts written out (a formula with its stored value, a date, an error, a format).
 */
export type CellSpec =
  | string | number | boolean | null | undefined
  | { readonly v?: CellValue | string | number | boolean; readonly f?: string; readonly format?: CellFormat };

/** A sheet as a test writes it: its name and its rows, each row its cells from column A. */
export interface SheetSpec {
  readonly name: string;
  readonly rows?: readonly (readonly CellSpec[])[];
  /** Cells at any place, for a sheet that spans far: [row, column, cell]. */
  readonly cells?: readonly (readonly [number, number, CellSpec])[];
}

export interface BookSpec {
  readonly format?: SpreadsheetFormat;
  readonly sheets: readonly SheetSpec[];
  readonly properties?: Record<string, string>;
  readonly dateSystem?: DateSystem;
  readonly defaultFormat?: CellFormat;
}

function valueOf(v: CellValue | string | number | boolean | undefined): CellValue {
  if (v === undefined) return { kind: 'empty' };
  if (typeof v === 'string') return { kind: 'text', text: v };
  if (typeof v === 'number') return { kind: 'number', number: v };
  if (typeof v === 'boolean') return { kind: 'boolean', boolean: v };
  return v;
}

function cellOf(row: number, column: number, spec: CellSpec): SheetCell | undefined {
  if (spec === null || spec === undefined) return undefined;
  if (typeof spec !== 'object') return { row, column, value: valueOf(spec) };
  return {
    row, column, value: valueOf(spec.v),
    ...(spec.f !== undefined ? { formula: spec.f } : {}),
    ...(spec.format !== undefined ? { format: spec.format } : {}),
  };
}

function sheetOf(spec: SheetSpec, position: number): Sheet {
  const cells: SheetCell[] = [];
  (spec.rows ?? []).forEach((row, r) => row.forEach((c, k) => {
    const cell = cellOf(r + 1, k + 1, c);
    if (cell) cells.push(cell);
  }));
  for (const [row, column, c] of spec.cells ?? []) {
    const cell = cellOf(row, column, c);
    if (cell) cells.push(cell);
  }
  let rows = 0;
  let columns = 0;
  for (const cell of cells) {
    if (cell.value.kind === 'empty' && cell.formula === undefined) continue;
    rows = Math.max(rows, cell.row);
    columns = Math.max(columns, cell.column);
  }
  return { name: spec.name, position, ...(rows > 0 ? { range: { rows, columns } } : {}), cells };
}

/** A workbook from its sheets. */
export function book(spec: BookSpec): SheetModel {
  const format = spec.format ?? 'xlsx';
  return {
    kind: 'sheet', format,
    workbook: {
      details: { name: `book.${format}`, sizeBytes: 1000, format },
      properties: spec.properties ?? {},
      ...(spec.dateSystem !== undefined ? { dateSystem: spec.dateSystem } : {}),
      ...(spec.defaultFormat !== undefined ? { defaultFormat: spec.defaultFormat } : {}),
      sheets: spec.sheets.map((s, k) => sheetOf(s, k + 1)),
    },
  };
}

/** A workbook of one sheet named "Sheet1" with these rows. */
export const oneSheet = (rows: readonly (readonly CellSpec[])[], format: SpreadsheetFormat = 'xlsx'): SheetModel =>
  book({ format, sheets: [{ name: format === 'csv' || format === 'tsv' ? '' : 'Sheet1', rows }] });
