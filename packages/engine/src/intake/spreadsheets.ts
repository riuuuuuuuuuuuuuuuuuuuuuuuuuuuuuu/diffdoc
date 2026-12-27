// The five spreadsheet formats at the front desk (Stage 14 Part B; the plan's Part B and the
// owner's answers of 2026-12-16 to 14.8, 14.11 and 14.13).
//
// Each format is recognised from its own bytes, under its own ending, and from nothing else:
//
// - **XLSX** is a zip whose file list holds `xl/workbook.xml` (the workbook part every XLSX has);
// - **ODS** is a zip whose first entry is a stored `mimetype` holding the spreadsheet media type;
// - **XLS** is a Compound File container holding a `Workbook` (or `Book`) stream whose first record
//   is a BIFF `BOF`;
// - **CSV** and **TSV** have no signature: their ending says what they are, and their bytes must be
//   text (14.11's sub-question: the ending decides the format and the bytes decide the delimiter,
//   which is the reader's own work in Part F), or start with a UTF-16 byte order mark (Part F,
//   14.10).
//
// Nothing here reads a cell, unpacks a part or opens a container with a library: the container is
// vouched for by `inspectContainer` and the one stream this needs is read by our own code. No
// reader exists yet, so a recognised spreadsheet is refused exactly as it was refused before it was
// recognised (`intake.ts`).
//
// `.xlsm`, `.xlsb`, `.xltx`, `.xlt` and `.xlw` are not here: they stay refused as unsupported (the
// owner's answer to 14.13).

import { SPREADSHEET_ENDINGS, SPREADSHEET_FORMATS, type SpreadsheetFormat } from '../model/file.ts';
import { extensionOf, isZip, looksBinary } from './detect.ts';
import { isCompoundFile, streamHead } from './cfb.ts';
import { leadingMimetype, zipNames } from './zip.ts';

/** The part that tells an XLSX package apart: its workbook (the plan's Part B). */
const XLSX_WORKBOOK_PART = 'xl/workbook.xml';

/**
 * The media type an OpenDocument Spreadsheet package's `mimetype` part holds (ODF 1.2 part 3,
 * 3.3), the same rule `zip.ts` uses for an OpenDocument Text package.
 */
export const ODS_MEDIA_TYPE = 'application/vnd.oasis.opendocument.spreadsheet';

/** The two names a BIFF workbook stream can have ([MS-XLS] 2.1.1: `Book` in an older file). */
const WORKBOOK_STREAMS = ['Workbook', 'Book'] as const;

/** The BOF record of BIFF5 and BIFF8, the first record of a workbook stream. */
const BOF = 0x0809;

/**
 * The spreadsheet formats the engine recognises and has no reader for yet (Stage 14 Part B).
 *
 * `NOT_READABLE_YET` is Stage 13's own list and is closed to other stages ("nothing else may add
 * to it or take from it"), so this stage keeps its own. A format leaves this list in the part that
 * builds its reader (Part C: XLSX, Part D: ODS, Part E: XLS, Part F: CSV and TSV).
 */
export const SPREADSHEET_FORMATS_WITHOUT_READER: readonly SpreadsheetFormat[] = [...SPREADSHEET_FORMATS];

/** Whether the bytes are a zip whose file list holds the XLSX workbook part. The whole zip is needed. */
function isXlsxPackage(bytes: Uint8Array): boolean {
  if (!isZip(bytes)) return false;
  return zipNames(bytes)?.includes(XLSX_WORKBOOK_PART) ?? false;
}

/** Whether the bytes are a zip whose first entry is a stored `mimetype` holding the ODS media type. */
function isOdsPackage(bytes: Uint8Array): boolean {
  if (!isZip(bytes)) return false;
  return (zipNames(bytes)?.includes('mimetype') ?? false) && leadingMimetype(bytes) === ODS_MEDIA_TYPE;
}

/**
 * Whether the bytes are a Compound File container holding a `Workbook` (or `Book`) stream whose
 * first record is a BIFF `BOF`. The container is vouched for by `inspectContainer` (inside
 * `streamHead`) before its directory is read, and only the first four bytes of that one stream
 * are taken out: its record id and its length.
 */
function isWorkbookContainer(bytes: Uint8Array): boolean {
  if (!isCompoundFile(bytes)) return false;
  const head = streamHead(bytes, WORKBOOK_STREAMS, 4);
  if (!head) return false;
  return new DataView(head.buffer, head.byteOffset, head.byteLength).getUint16(0, true) === BOF;
}

/** Whether the bytes are text: no NUL byte in the first 8,192 bytes, and not a zip. */
function isText(bytes: Uint8Array): boolean {
  return !looksBinary(bytes) && !isZip(bytes);
}

/**
 * Whether the bytes start with a UTF-16 byte order mark, little-endian (FF FE) or big-endian
 * (FE FF). A CSV or a TSV in UTF-16 has a zero byte beside every ASCII character, so the binary
 * check would refuse it; its mark lets it through (Stage 14 Part F, 14.10: the encodings a mark
 * names). A zero byte anywhere else is still not text.
 */
function startsWithUtf16Mark(bytes: Uint8Array): boolean {
  return (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
}

/** Whether a CSV or a TSV has text bytes: text, or text in UTF-16 behind its byte order mark. */
const isDelimitedText = (bytes: Uint8Array) => startsWithUtf16Mark(bytes) || isText(bytes);

/**
 * The spreadsheet format of a file, from its ending and its bytes, or undefined when the name does
 * not claim one of the five endings or the bytes are not that format (the plan's Part B: "a file
 * of each format is recognised under its own ending").
 *
 * `bytes` must be the whole file for XLSX and ODS (their file list sits at the end of the zip) and
 * for XLS (the container's directory can sit anywhere in it).
 */
export function recogniseSpreadsheet(bytes: Uint8Array, name: string): SpreadsheetFormat | undefined {
  const ending = extensionOf(name);
  if (!SPREADSHEET_ENDINGS.includes(ending)) return undefined;
  switch (ending) {
    case 'xlsx': return isXlsxPackage(bytes) ? 'xlsx' : undefined;
    case 'ods': return isOdsPackage(bytes) ? 'ods' : undefined;
    case 'xls': return isWorkbookContainer(bytes) ? 'xls' : undefined;
    case 'csv': return isDelimitedText(bytes) ? 'csv' : undefined;
    case 'tsv': return isDelimitedText(bytes) ? 'tsv' : undefined;
    default: return undefined;
  }
}
