// The XLS reader: bytes in, SheetModel out (Stage 14 Part E, docs/STAGE14_PLAN.md, the plan's
// Part E and section 6.3, and the owner's answers of 2026-12-16, 2026-12-17 and 2026-12-18).
//
// Our own reader on what the engine already ships: the container check of Stage 13
// (`inspectContainer`, with the owner's answers 14.15 and 14.33), `cfb` 1.2.2, and a walk of the
// BIFF8 records of the `Workbook` stream that is ours. No new dependency (14.16).
//
// The streams it takes out are two and no other: `Workbook`, and the `\005SummaryInformation`
// stream the DOC reader takes out (14.50). A macro storage and its `Module1`, `_VBA_PROJECT`,
// `dir` and `__SRP_*` streams, the `\005DocumentSummaryInformation` stream, `MsoDataStore`, `Ctls`
// and `ObjectPool` are never taken out, so nothing in them can ever run or be read. A formula is
// read as text, as Excel shows the tokens the file stores (14.63, formula.ts), and is never
// calculated.
//
// The bounds (14.17, 14.18, 14.36 and 14.41):
// - more than LIMITS.sheetCount sheets is refused as the BOUNDSHEET records are read, before a
//   single cell;
// - the entries of the shared-string table are checked against LIMITS.sharedStringEntries before
//   the table is walked; a file over it is refused with the unsafe message;
// - the cells of the file are checked against LIMITS.fileCells, and one sheet's cells against
//   LIMITS.sheetCells, BEFORE the cells are kept: the first walk of the stream keeps no cell, no
//   value, no text and no merged range, and the second keeps them.
//
// The date system (14.43, 14.44): the reader records whether the workbook counts its dates from
// 1900 or from 1904 (the DATEMODE record), and a date cell keeps the serial the file stored, as
// the XLSX reader does. Whether two such cells are the same moment is `compare/sheetDates.ts`,
// which the comparer of Part G uses.
//
// The properties (14.50): the `\005SummaryInformation` stream is read by the DOC reader's own
// code (`readers/doc/properties.ts`), which gives the title, the subject, the author, the keywords
// and the description, as for a Word file. A file with no such stream gives no properties.
//
// A workbook saved by Excel 95 or older is refused with the owner's sentence (14.51).
//
// The front desk does not send XLS files here yet: Part E builds the reader, and the part that
// turns the format on at the front desk is the one that also has the comparer (Part G).

import type { CellFormat, Sheet, SheetModel } from '../../model/sheet.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal } from '../refusal.ts';
import { readSummaryInformation } from '../doc/properties.ts';
import { dropCovered } from '../xlsx/cells.ts';
import { openWorkbook, type ContainerHooks } from './container.ts';
import { Stream } from './records.ts';
import { checkWorkbookStart, refuseEncrypted, walkWorkbook } from './walk.ts';

/** The smallest rectangle that holds a cell: its last row and its last column. */
function usedRange(cells: readonly { row: number; column: number }[]): { rows: number; columns: number } | undefined {
  if (cells.length === 0) return undefined;
  let rows = 0;
  let columns = 0;
  for (const cell of cells) {
    if (cell.row > rows) rows = cell.row;
    if (cell.column > columns) columns = cell.column;
  }
  return { rows, columns };
}

/**
 * Read one XLS file.
 *
 * `hooks` are for the tests: `onOpen` is called immediately before the bytes are given to `cfb`,
 * and `onStream` with the name of every stream the reader takes out of the container.
 */
export function readXls(bytes: Uint8Array, name: string, hooks?: ContainerHooks): SheetModel {
  const opened = openWorkbook(bytes, hooks);
  const source = opened.workbook;
  const stream = new Stream(source);
  // 14.12: a password-protected XLS says so in a FILEPASS record, which comes before everything
  // else in the stream. DiffDoc never decrypts and never asks for a password.
  refuseEncrypted(stream);
  checkWorkbookStart(stream);

  // The count, keeping nothing. It refuses a file with too many sheets and a shared-string table
  // over its cap as soon as it knows them.
  const counted = walkWorkbook(source, false);
  // One message serves both cell limits, and it names the file's own count (14.36).
  if (counted.fileCells > LIMITS.fileCells) {
    throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.fileCells));
  }
  if (counted.sheetCells > LIMITS.sheetCells) {
    throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.sheetCells));
  }

  // Keep the cells. The bounds were checked above; the checks inside the walk are the backstop
  // that keeps a file inside the limits whatever the count saw.
  const kept = walkWorkbook(source, true);
  const defaultFormat = kept.styles.defaultFormat();
  // 14.65: the looks the file's merged ranges are given, one object for each look.
  const looks = new Map<string, CellFormat>();
  const sheets: Sheet[] = kept.sheets.map((ref, index) => {
    // A merged range is read as one cell in its top-left corner, with the border LibreOffice shows
    // for it (14.65), as the XLSX reader reads it.
    const cells = dropCovered(kept.cells[index] ?? [], kept.merges[index] ?? [], defaultFormat, looks);
    const range = usedRange(cells);
    return { name: ref.name, position: index + 1, cells, ...(range ? { range } : {}) };
  });

  // 14.50: the document properties, by the DOC reader's own code and from the stream it takes out.
  const properties = readSummaryInformation(opened.summary).properties;

  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'xls' };
  return {
    kind: 'sheet',
    format: 'xls',
    workbook: {
      details, properties, dateSystem: kept.dateSystem,
      // 14.56: the workbook's own default look, beside the cells whose formats are differences from it.
      ...(defaultFormat !== undefined ? { defaultFormat } : {}),
      sheets,
    },
  };
}
