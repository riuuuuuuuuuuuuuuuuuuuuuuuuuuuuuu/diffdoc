// The shared language for spreadsheets (Stage 14 Part B; the owner's answer of 2026-12-16 to 14.2,
// and the plan's section 3.1).
//
// Every reader of the five spreadsheet formats turns its file into a SheetModel: a workbook, its
// sheets in file order, and the cells of each sheet. It sits beside DocumentModel, ImageModel and
// SvgModel, and nothing in it is ever calculated: a formula is kept as its text (as the file stores
// it, or for an XLS as Excel shows the tokens the file stores, 14.63) and the value beside it is the
// value the file stored.
//
// A cell that is empty and has no format is not a cell: the used range is what the file really
// holds, so a sheet that only grew at the bottom does not carry a million empty rows.

import type { FileDetails, SpreadsheetFormat } from './file.ts';

/** What a cell holds, as the user sees it and as the file stored it. */
export type CellValue =
  /** The text a user sees. */
  | { readonly kind: 'text'; readonly text: string }
  /** The number as stored. */
  | { readonly kind: 'number'; readonly number: number }
  | { readonly kind: 'boolean'; readonly boolean: boolean }
  /** The error the file stores, for example "#NAME?". */
  | { readonly kind: 'error'; readonly error: string }
  /**
   * The date as the file stores it: an ISO 8601 string in an ODS, a serial number written as text in
   * an XLSX or an XLS. Never converted, because nothing is ever calculated.
   */
  | { readonly kind: 'date'; readonly stored: string }
  /** A cell that holds nothing but has a format, so it is a cell. */
  | { readonly kind: 'empty' };

/**
 * A property of a cell's format that a cell can turn off in its workbook's default look (the
 * owner's answer of 2026-12-24, 14.56). Bold and italic are not among them: a cell that is not bold
 * where the default is bold says `bold: false`.
 */
export type UnsetProperty = 'numberFormat' | 'font' | 'size' | 'colour' | 'fill' | 'border' | 'alignment';

/**
 * A cell's format, each property read from the file's own style tables (the plan's section 3.1):
 * the number format, bold, italic, font, size, colour, fill, border and alignment. A property the
 * file does not set is absent.
 *
 * A cell's format is its difference from its own workbook's default look (14.52, and
 * `Workbook.defaultFormat`), and it says also what it turns off in that default (14.56): so the
 * look a cell really has is the default, less what `unset` names, with the cell's own properties
 * over it (compare/sheetLook.ts).
 */
export interface CellFormat {
  /** The file's own number format, as text ("0.00", "yyyy-mm-dd"). */
  readonly numberFormat?: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  /** The font's name. */
  readonly font?: string;
  /** Points. */
  readonly size?: number;
  /** "#RRGGBB". */
  readonly colour?: string;
  /** The fill, as the file stores it ("#RRGGBB"). */
  readonly fill?: string;
  /** The border, as the file stores it. */
  readonly border?: string;
  /** The horizontal alignment ("left", "centre", "right"). */
  readonly alignment?: string;
  /**
   * The properties the workbook's default look sets and this cell does not (14.56), in the one
   * order the type lists them: number format, font, size, colour, fill, border, alignment. Absent
   * when the cell turns nothing off.
   */
  readonly unset?: readonly UnsetProperty[];
}

/** One cell of a sheet (the plan's section 3.1). */
export interface SheetCell {
  /** Counted from 1. */
  readonly row: number;
  /** Counted from 1; column 1 is A. */
  readonly column: number;
  readonly value: CellValue;
  /**
   * The formula **as text**: as the file stores it in an XLSX and an ODS, and as Excel shows it in an
   * XLS, whose tokens are read as text ("SUM(A1:A5)", with no "="; 14.63), and kept as its tokens
   * in lowercase hexadecimal only when they cannot be read. Never evaluated; the value beside it is
   * the one the file stored (14.5, 14.6). A cell of an XLSX that
   * shares its formula with another cell keeps its own full formula: the shared text with its
   * relative references moved to the cell, as Excel and LibreOffice show it (14.62). A formula of
   * an XLSX that uses another workbook names it by its file name, as Excel shows it
   * ("[Budget2026.xlsx]Sheet1!A1" where the file stores "[1]Sheet1!A1"; 14.69); so does a formula of
   * an ODS, which names it by its file name only and not by its whole address
   * ("of:=['Budget2025.ods'#$Sheet1.A1]" where the file stores
   * "of:=['file:///tmp/a/Budget2025.ods'#$Sheet1.A1]"), and one of an XLS ("[Budget.xls]Sheet1!A1").
   */
  readonly formula?: string;
  readonly format?: CellFormat;
}

/** The smallest rectangle that holds a cell that is not empty. */
export interface UsedRange {
  readonly rows: number;
  readonly columns: number;
}

/**
 * One sheet of a workbook (the plan's section 3.1). The copy LibreOffice keeps inside an ODS of a
 * linked workbook's sheet is not one (14.77): LibreOffice never shows it as a sheet.
 */
export interface Sheet {
  /** The name the user sees in the tab. */
  readonly name: string;
  /** Position in the file, counted from 1. */
  readonly position: number;
  /** Absent for a sheet with no cell at all. */
  readonly range?: UsedRange;
  /** Only the cells the file really holds: a cell that is empty and has no format is not here. */
  readonly cells: readonly SheetCell[];
}

/** The whole file (the plan's section 3.1): its properties, its sheets in file order, its details. */
export interface Workbook {
  readonly details: FileDetails;
  /** The file's own properties, for example its title and author. */
  readonly properties: Readonly<Record<string, string>>;
  /**
   * Which date system the file counts its dates from (Stage 14 Part C round 2, the owner's answer
   * of 2026-12-17, 14.43): the 1900 system, where day 1 is 1 January 1900, or the 1904 system,
   * where day 0 is 1 January 1904 and the same moment is 1,462 days lower. Absent for a format
   * whose dates are not counted from a day (a CSV, a TSV, an ODS, whose dates are written out).
   */
  readonly dateSystem?: DateSystem;
  /**
   * The workbook's own default look, the look of a cell that nothing styles (14.52, 14.56): in an
   * XLSX the first cell style, in an XLS the default cell XF with its font, in an ODS the default
   * style of the family with the named style "Default" over it. Every property it sets is written,
   * bold and italic only when they are on. Absent when it sets nothing. Each cell's format is its
   * difference from this default.
   */
  readonly defaultFormat?: CellFormat;
  readonly sheets: readonly Sheet[];
}

/** What a spreadsheet reader turns its file into. */
export interface SheetModel {
  readonly kind: 'sheet';
  readonly format: SpreadsheetFormat;
  readonly workbook: Workbook;
}

/**
 * The two date systems a spreadsheet can count its dates from (the owner's answer of 2026-12-17,
 * 14.43). In the 1900 system day 1 is 1 January 1900; in the 1904 system day 0 is 1 January 1904,
 * so the same moment is 1,462 days lower.
 */
export type DateSystem = '1900' | '1904';
