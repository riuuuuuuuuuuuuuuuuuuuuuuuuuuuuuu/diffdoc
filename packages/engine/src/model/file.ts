// Formats, file details and the small value types shared by every model.

/**
 * The document formats (locked decision 2, Stage 12's code family, and Stage 13's ODT, RTF and
 * DOC). JPG and JPEG are one format. `code` is the Text & Code family's own format: the files the
 * line reader reads, one block per line (Stage 12 Part D).
 */
export const DOCUMENT_FORMATS = ['pdf', 'docx', 'txt', 'md', 'code', 'odt', 'rtf', 'doc'] as const;
export const RASTER_FORMATS = ['png', 'jpg', 'webp'] as const;

/**
 * The five spreadsheet formats (Stage 14 Part B, the owner's answer of 2026-12-16 to 14.11: each
 * format with its own, so a CSV and a TSV are not compared with each other). They are told apart
 * only under their own endings (14.11's sub-question: the ending decides the format, the bytes
 * decide the delimiter).
 */
export const SPREADSHEET_FORMATS = ['xlsx', 'xls', 'ods', 'csv', 'tsv'] as const;

/** The ending of each spreadsheet format: its own name, lower case. */
export const SPREADSHEET_ENDINGS: readonly string[] = SPREADSHEET_FORMATS;

export const NEW_FORMAT_ENDINGS: readonly string[] = ['odt', 'rtf', 'doc'];
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];
export type RasterFormat = (typeof RASTER_FORMATS)[number];
export type SpreadsheetFormat = (typeof SPREADSHEET_FORMATS)[number];
export type FileFormat = DocumentFormat | RasterFormat | SpreadsheetFormat | 'svg';

/**
 * The formats the engine recognises from their bytes but has no reader for yet.
 *
 * This is the one list: the front desk refuses a file of one of these formats exactly as it
 * refused it before the format was recognised, with the message it gave then, word for word. A
 * format leaves the list in the part that builds its reader (Part C: ODT, Part D: RTF, Part E:
 * DOC), and nothing else may add to it or take from it.
 *
 * Stage 13 Part F (the owner's answers of 2026-12-12): ODT, RTF and DOC are read now, so the list
 * is empty. The three formats are still told apart only under their own endings, and a name that
 * claims one of them on bytes that are not that format keeps the answer it had before Part F
 * (13.24, "the ending decides"); the front desk holds that rule in `intake.ts`.
 */
export const NOT_READABLE_YET: readonly FileFormat[] = [];

export interface Size { readonly width: number; readonly height: number }

/** A rectangle. Pixels on a picture, points (1/72 inch) on a document page. */
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** RGBA pixels, row by row. Same layout as the browser's ImageData, so it can move between workers. */
export interface Raster { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }

/**
 * SPEC 3.11 File details: shown side by side, never counted as changes.
 * Image dimensions, resolution and format are also reported as changes (3.8).
 */
export interface FileDetails {
  readonly name: string;
  /** Bytes. MB means 1,000,000 bytes (SPEC section 7). */
  readonly sizeBytes: number;
  readonly format: FileFormat;
  /** Documents only. */
  readonly pageCount?: number;
  /** Images, and SVG (its own size). */
  readonly dimensions?: Size;
  /** Images only, in DPI, where the file stores it. */
  readonly resolution?: { readonly x: number; readonly y: number };
}
