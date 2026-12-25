// The records of the `Workbook` stream, walked once (Stage 14 Part E; docs/STAGE14_PLAN.md section
// 6.3 and Part E).
//
// The same walk serves two callers: the reader that keeps the cells, and the count that runs
// before anything is kept. With `keep` off, no cell object is made, no value is built, no text is
// decoded and no merged range is kept; only the counts are returned.
//
// The stream is a run of substreams: the workbook globals (the sheets, the style tables and the
// shared-string table), then one substream per sheet. A substream opens with a BOF record and
// closes with its EOF record, and a substream may hold another (a chart drawn on a worksheet has
// its own BOF and EOF), so the walk counts the depth and reads cell records at depth 1 only: a
// chart's own FORMULA record is never a cell.
//
// A cell is a cell when it holds a value or a formula, or when it is empty but has a format that
// sets something (a BLANK or MULBLANK cell). An empty cell with no format is not a cell (the
// shared language's rule, model/sheet.ts). A formula is read as text, as Excel shows it (the
// owner's answer of 2026-12-24, 14.63; formula.ts), and its cached result is the cell's value;
// nothing is ever calculated. The records a formula's text needs are kept by where they are as the
// walk passes them (the defined names, the links and the sheets' names in the globals, and each
// sheet's SHRFMLA, ARRAY and TABLE records in a walk of the sheet's record headers when its BOF is
// read), and only when the walk keeps the cells. A text cell is a LABELSST, a
// LABEL or an RSTRING record; an RSTRING's formatting runs and phonetic data are never part of its
// text.
//
// A sheet may name the same cell twice (the real file `ex45698-22488.xls` writes a BLANK and then a
// LABELSST at 57 places). The model holds one cell at a place (the owner's answer of 2026-12-24,
// 14.55): the last value written, with its formula, and the last format written. An empty record
// (a BLANK, or one place of a MULBLANK) never removes a value: written after a value it gives that
// value its own format, and when its XF sets nothing the value is left with no format. This is what
// LibreOffice shows for such a file. The cell stays where its first record put it in the list, so
// the cells keep the order they had. The limits still count the records that make a cell, so the
// count is never lower than the cells the model holds. The XLSX reader follows the same rule
// (14.59), so the two share the code that holds one cell at one place (readers/places.ts).

import type { CellValue, DateSystem, SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { SheetPlaces, type PlaceStyles } from '../places.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import { notBiff8 } from './container.ts';
import { BIFF8, LAST_COLUMN, RECORD, SUBSTREAM, Stream } from './records.ts';
import { FormulaLinks, FormulaReader, Joined, type Master, type Masters, type Range } from './formula.ts';
import { decode, readFormatCode, readSharedStrings, readStringRecord, type Segment } from './strings.ts';
import { StyleTables } from './styles.ts';

/** One sheet of the workbook, as BOUNDSHEET names it. */
export interface SheetRef {
  /** The name the user sees in the tab. */
  readonly name: string;
  /** The kind BOUNDSHEET names: 0 a worksheet or dialog sheet, 1 a macro sheet, 2 a chart sheet. */
  readonly kind: number;
}

/** What one walk of the stream found. */
export interface Walked {
  /** The sheets of the workbook, in the order BOUNDSHEET lists them. */
  readonly sheets: readonly SheetRef[];
  readonly dateSystem: DateSystem;
  readonly styles: StyleTables;
  /** The shared-string table; empty when the walk only counts. */
  readonly shared: readonly string[];
  /** How many entries the shared-string table holds. */
  readonly sharedCount: number;
  /** How many cells the file holds. */
  readonly fileCells: number;
  /** How many cells the largest sheet holds. */
  readonly sheetCells: number;
  /** The cells of each sheet, in file order; empty when the walk only counts. */
  readonly cells: readonly (readonly SheetCell[])[];
  /** The merged ranges of each sheet, as the XLSX reader keeps them; empty when the walk only counts. */
  readonly merges: readonly (readonly number[])[];
  /** How many formulas were kept as their tokens because they could not be read as text (14.63); 0 when the walk only counts. */
  readonly formulasKeptAsTokens: number;
}

interface SheetEntry extends SheetRef {
  /** Where the sheet's BOF record starts in the stream. */
  readonly position: number;
  /** Which BOUNDSHEET record names the sheet, counted from 0 among all of them: the index a formula names a sheet by. */
  readonly bound: number;
  /** Whether a BOF record has been read at `position`. */
  read: boolean;
}

/** A formula whose cached result is text: the STRING record that holds it must come next. */
interface PendingResult {
  readonly row: number;
  readonly column: number;
  readonly xf: number;
  /** The formula's text; undefined when the walk only counts. */
  readonly formula: string | undefined;
}

/** A MERGECELLS record being read, with the ranges that may go on into CONTINUE records. */
interface OpenMerge {
  remaining: number;
  at: number;
  end: number;
}

/** The errors a cell can hold ([MS-XLS] 2.5.10, bErr), by the name the XLSX reader would read. */
const ERROR_NAMES: Readonly<Record<number, string>> = {
  0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!',
  0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A', 0x2b: '#GETTING_DATA',
};

/** The eight scratch bytes an RK value's double is put together in. */
const scratch = new DataView(new ArrayBuffer(8));

/** A sheet with no SHRFMLA, ARRAY or TABLE record. */
const NO_MASTERS: Masters = { follow: new Map(), tables: new Map() };

/**
 * The number an RK value stands for ([MS-XLS] 2.5.122): the low two bits are flags, and the other
 * thirty bits are either a signed whole number or the high thirty bits of a double. Bit 0 says the
 * number is a hundredth.
 */
function rkNumber(rk: number): number {
  let value: number;
  if ((rk & 0x02) !== 0) {
    value = (rk | 0) >> 2;
  } else {
    // The other thirty bits are the high thirty bits of a double, stored little end first.
    scratch.setUint32(0, 0, true);
    scratch.setUint32(4, rk & 0xfffffffc, true);
    value = scratch.getFloat64(0, true);
  }
  return (rk & 0x01) !== 0 ? value / 100 : value;
}

function booleanOf(value: number): boolean {
  if (value === 0) return false;
  if (value === 1) return true;
  throw damaged();
}

function errorName(code: number): string {
  const name = ERROR_NAMES[code];
  if (name === undefined) throw damaged();
  return name;
}

/**
 * The first record of the stream must be the BOF of the workbook globals, and it must say BIFF8.
 * A BOF of another version is a format this reader does not read; a stream that does not open
 * with the globals is not a workbook.
 */
export function checkWorkbookStart(stream: Stream): void {
  if (stream.length < 4 || stream.u16(0) !== RECORD.BOF) throw damaged();
  const length = stream.u16(2);
  if (length < 4 || 4 + length > stream.length) throw damaged();
  if (stream.u16(4) !== BIFF8) throw notBiff8();
  if (stream.u16(6) !== SUBSTREAM.GLOBALS) throw damaged();
}

/**
 * A FILEPASS record means the workbook is encrypted: the file is refused with the XLS password
 * sentence before anything else is read (14.12). The records of the globals are walked by their
 * headers only, up to the EOF that closes the globals, so no cell and no string is read first.
 */
export function refuseEncrypted(stream: Stream): void {
  let depth = 0;
  for (let at = 0; at + 4 <= stream.length;) {
    const id = stream.u16(at);
    const length = stream.u16(at + 2);
    if (at + 4 + length > stream.length) throw damaged();
    if (id === RECORD.BOF) {
      depth++;
    } else if (id === RECORD.EOF) {
      if (depth === 0) throw damaged();
      depth--;
      if (depth === 0) return;
    } else if (id === RECORD.FILEPASS && depth === 1) {
      throw new ReadRefusal(MESSAGES.passwordProtectedXls);
    }
    at += 4 + length;
  }
}

/**
 * The data of a record and of the CONTINUE records right after it ([MS-XLS] 2.4.58), as segments
 * of the stream. Only the headers that follow are looked at; a record that runs past the end of
 * the stream is left to the walk, which refuses it when it gets there.
 */
function segmentsFrom(stream: Stream, data: number, length: number): Segment[] {
  const segments: Segment[] = [{ at: data, length }];
  for (let at = data + length; at + 4 <= stream.length && stream.u16(at) === RECORD.CONTINUE;) {
    const size = stream.u16(at + 2);
    if (at + 4 + size > stream.length) break;
    segments.push({ at: at + 4, length: size });
    at += 4 + size;
  }
  return segments;
}

/** The cells a SHRFMLA, ARRAY or TABLE record names ([MS-XLS] 2.5.207, Ref): two rows, then two columns of one byte each. */
const rangeAt = (stream: Stream, data: number): Range =>
  [stream.u16(data), stream.u16(data + 2), stream.u8(data + 4), stream.u8(data + 5)];

/**
 * The masters of one sheet's formulas ([MS-XLS] 2.4.269 ShrFmla, 2.4.4 Array, 2.4.319 Table): a
 * SHRFMLA and an ARRAY record by the row and column of the FORMULA record they follow (the cell a
 * PtgExp names), a TABLE record by its first cell (the cell a PtgTbl names). Only the record
 * headers are walked, from the sheet's BOF to its EOF; a CONTINUE record belongs to the record
 * before it. A SHRFMLA record too short for its tokens is a damaged file, as before 14.63; an ARRAY
 * or a TABLE record that cannot be read leaves its cells' formulas as their tokens.
 */
function collectMasters(stream: Stream, start: number, ids: { next: number }): Masters {
  const follow = new Map<number, Master>();
  const tables = new Map<number, Master>();
  let depth = 0;
  let master: number | undefined;
  for (let at = start; at + 4 <= stream.length;) {
    const id = stream.u16(at);
    const length = stream.u16(at + 2);
    if (at + 4 + length > stream.length) throw damaged();
    const data = at + 4;
    if (id === RECORD.BOF) {
      depth++;
      master = undefined;
    } else if (id === RECORD.EOF) {
      depth--;
      if (depth <= 0) break;
      master = undefined;
    } else if (depth !== 1) {
      master = undefined;
    } else if (id === RECORD.CONTINUE) {
      // The rest of the record before it.
    } else if (id === RECORD.FORMULA && length >= 6) {
      master = (stream.u16(data) << 16) | stream.u16(data + 2);
    } else {
      if (id === RECORD.SHRFMLA && master !== undefined) {
        if (length < 10) throw damaged();
        const tokens = stream.u16(data + 8);
        if (length < 10 + tokens) throw damaged();
        follow.set(master, {
          kind: 'shared', data: new Joined(stream, segmentsFrom(stream, data, length)), start: 10, end: 10 + tokens,
          range: rangeAt(stream, data), id: ids.next++,
        });
      } else if (id === RECORD.ARRAY && master !== undefined && length >= 14 && 14 + stream.u16(data + 12) <= length) {
        follow.set(master, {
          kind: 'array', data: new Joined(stream, segmentsFrom(stream, data, length)), start: 14, end: 14 + stream.u16(data + 12),
          range: rangeAt(stream, data), id: ids.next++,
        });
      } else if (id === RECORD.TABLE && length >= 16) {
        tables.set((stream.u16(data) << 16) | stream.u8(data + 4), {
          kind: 'table', flags: stream.u8(data + 6),
          inputs: [stream.u16(data + 8), stream.u16(data + 10), stream.u16(data + 12), stream.u16(data + 14)],
          range: rangeAt(stream, data), id: ids.next++,
        });
      }
      master = undefined;
    }
    at += 4 + length;
  }
  return { follow, tables };
}

/**
 * The sheet name of a BOUNDSHEET record: a ShortXLUnicodeString ([MS-XLS] 2.5.240) whose fields
 * start at `at` and must end before `end`: the count in one byte, the flag, then that many
 * characters. The other seven bits of the flag are reserved and MUST be ignored (POI reads a
 * sheet name the same way), and what follows the characters in the record is not part of the
 * name. A name whose characters do not fit the record is a damaged file.
 */
function readSheetName(stream: Stream, at: number, end: number): string {
  if (end - at < 2) throw damaged();
  const count = stream.u8(at);
  const wide = (stream.u8(at + 1) & 0x01) !== 0;
  const cursor = at + 2;
  if (end - cursor < count * (wide ? 2 : 1)) throw damaged();
  return decode(stream, cursor, count, wide);
}

/** Walk the `Workbook` stream once. */
export function walkWorkbook(source: Uint8Array, keep: boolean): Walked {
  const stream = new Stream(source);
  const styles = new StyleTables();
  const sheets: SheetEntry[] = [];
  const byPosition = new Map<number, SheetEntry>();
  const cells: SheetCell[][] = [];
  const merges: number[][] = [];
  // What the formulas' text is read from (14.63), only when the walk keeps the cells.
  const links = keep ? new FormulaLinks(stream) : null;
  const reader = links === null ? null : new FormulaReader(links);
  const masterIds = { next: 0 };
  let boundSheets = 0;
  let shared: string[] = [];
  let sharedCount = 0;
  let sharedRead = false;
  let dateSystem: DateSystem = '1900';
  let fileCells = 0;
  let sheetCells = 0;

  // Where the walk is.
  let depth = 0;
  let globals = false;
  let sheet: SheetEntry | null = null;
  let sheetIndex = -1;
  let visited = 0;
  // The sheet being read.
  let sheetCount = 0;
  // The cells of the sheet, one at each place (14.55), in the order their first record came.
  let places = null as SheetPlaces | null;
  let merged: number[] = [];
  let masters = NO_MASTERS;
  // A string being read across CONTINUE records: the shared-string table, or a formula's result.
  // (The three are written as `null as ...` so that the type checker keeps their real type here,
  // although they are assigned inside the functions below.)
  let strings = null as { kind: 'sst' | 'result'; segments: Segment[] } | null;
  let pending = null as PendingResult | null;
  let merge = null as OpenMerge | null;

  const countCell = (): void => {
    sheetCount++;
    // The backstop of the keeping walk: the count that ran first has already refused such a file.
    if (keep && (sheetCount > LIMITS.sheetCells || fileCells + sheetCount > LIMITS.fileCells)) {
      throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(fileCells + sheetCount,
        sheetCount > LIMITS.sheetCells ? LIMITS.sheetCells : LIMITS.fileCells));
    }
  };

  /** A value record: it writes the value, the formula and the format, over any cell at its place (14.55). */
  const push = (row: number, column: number, value: CellValue, xf: number, formula?: string): void => {
    places!.value(row + 1, column + 1, value, formula, xf);
  };

  /** An empty record (a BLANK, or one place of a MULBLANK): it writes its format and never removes a value (14.55). */
  const pushEmpty = (row: number, column: number, xf: number): void => {
    places!.empty(row + 1, column + 1, xf);
  };

  /** A number is a date when the cell's format shows one: the serial is kept as the file stored it. */
  const numeric = (value: number, xf: number): CellValue =>
    styles.isDate(xf) ? { kind: 'date', stored: String(value) } : { kind: 'number', number: value };

  /** What the places need from the XF table: every XLS record names an XF. */
  const placeStyles: PlaceStyles = {
    formatOf: (xf) => (xf === undefined ? undefined : styles.formatOf(xf)),
    // A number is a date or not by the format it is shown with.
    retype: (value, xf) => (xf === undefined ? value
      : value.kind === 'number' ? numeric(value.number, xf)
        : value.kind === 'date' ? numeric(Number(value.stored), xf)
          : value),
  };

  const closeStrings = (): void => {
    if (strings === null) return;
    const open = strings;
    strings = null;
    if (open.kind === 'sst') {
      const table = readSharedStrings(stream, open.segments, keep);
      sharedCount = table.count;
      shared = table.strings;
      return;
    }
    const text = readStringRecord(stream, open.segments, keep);
    const result = pending!;
    pending = null;
    if (keep) push(result.row, result.column, { kind: 'text', text: text! }, result.xf, result.formula);
  };

  const readMerges = (): void => {
    if (merge === null) return;
    while (merge.remaining > 0) {
      if (merge.end - merge.at < 8) {
        // The rest of the ranges is in a CONTINUE record; a range itself is never cut in two.
        if (merge.end === merge.at) return;
        throw damaged();
      }
      const firstRow = stream.u16(merge.at);
      const lastRow = stream.u16(merge.at + 2);
      const firstColumn = stream.u16(merge.at + 4);
      const lastColumn = stream.u16(merge.at + 6);
      if (firstRow > lastRow || firstColumn > lastColumn || lastColumn > LAST_COLUMN) throw damaged();
      if (keep) {
        // The work a merged range can cost is bounded by the cell limit, and so is the memory.
        if (merged.length / 4 >= LIMITS.fileCells) throw unsafe();
        merged.push(firstRow + 1, firstColumn + 1, lastRow + 1, lastColumn + 1);
      }
      merge.at += 8;
      merge.remaining--;
    }
    merge = null;
  };

  const closeMerge = (): void => {
    if (merge !== null && merge.remaining > 0) throw damaged();
    merge = null;
  };

  const finishSheet = (): void => {
    fileCells += sheetCount;
    if (sheetCount > sheetCells) sheetCells = sheetCount;
    if (keep) {
      cells[sheetIndex] = places!.cells();
      merges[sheetIndex] = merged;
    }
  };

  const globalsRecord = (id: number, data: number, length: number): void => {
    switch (id) {
      case RECORD.BOUNDSHEET: {
        if (length < 8) throw damaged();
        const kind = (stream.u16(data + 4) >>> 8) & 0x07;
        // A formula names a sheet by its place among all the BOUNDSHEET records.
        const bound = boundSheets++;
        // A Visual Basic module (6) is part of the macro project and not a sheet of the workbook;
        // a kind the format does not define is not one either. A formula that names one is kept as its tokens.
        if (kind > 2) {
          links?.sheet(undefined);
          break;
        }
        const position = stream.u32(data);
        const name = readSheetName(stream, data + 6, data + length);
        links?.sheet(name);
        const entry: SheetEntry = { name, kind, position, bound, read: false };
        sheets.push(entry);
        if (!byPosition.has(position)) byPosition.set(position, entry);
        // The sheets are known before any sheet is read, so a file with too many sheets is refused
        // before a single cell (14.18, 14.36).
        if (sheets.length > LIMITS.sheetCount) throw new ReadRefusal(MESSAGES.spreadsheetTooManySheets(sheets.length));
        break;
      }
      case RECORD.SST: {
        if (sharedRead) break;
        sharedRead = true;
        strings = { kind: 'sst', segments: [{ at: data, length }] };
        break;
      }
      case RECORD.FORMAT: {
        styles.addFormat(stream.u16(data), readFormatCode(stream, data, length));
        break;
      }
      case RECORD.XF: {
        if (length < 20) throw damaged();
        styles.addXf(stream, data);
        break;
      }
      case RECORD.FONT: {
        if (length < 16) throw damaged();
        const nameLength = stream.u8(data + 14);
        const wide = (stream.u8(data + 15) & 0x01) !== 0;
        if (length < 16 + nameLength * (wide ? 2 : 1)) throw damaged();
        styles.addFont(stream, data, length);
        break;
      }
      case RECORD.PALETTE: {
        if (length < 2) throw damaged();
        styles.addPalette(stream, data, length);
        break;
      }
      case RECORD.DATEMODE: {
        if (length < 2) throw damaged();
        if (stream.u16(data) === 1) dateSystem = '1904';
        break;
      }
      case RECORD.FILEPASS: {
        throw new ReadRefusal(MESSAGES.passwordProtectedXls);
      }
      // What a formula's text names (14.63): kept by where they are, with their CONTINUE records,
      // and read only when a formula needs them. They never refuse a file.
      case RECORD.NAME: {
        links?.name(segmentsFrom(stream, data, length));
        break;
      }
      case RECORD.SUPBOOK: {
        links?.book(segmentsFrom(stream, data, length));
        break;
      }
      case RECORD.EXTERNNAME: {
        links?.externName(segmentsFrom(stream, data, length));
        break;
      }
      case RECORD.EXTERNSHEET: {
        links?.externSheet(segmentsFrom(stream, data, length));
        break;
      }
      default:
        // Every other record is skipped by its length.
        break;
    }
  };

  const sheetRecord = (id: number, data: number, length: number): void => {
    const end = data + length;
    switch (id) {
      case RECORD.LABELSST: {
        if (length < 10) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        countCell();
        if (keep) {
          const index = stream.u32(data + 6);
          if (index >= shared.length) throw damaged();
          push(row, column, { kind: 'text', text: shared[index]! }, stream.u16(data + 4));
        }
        break;
      }
      case RECORD.LABEL: {
        if (length < 9) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const count = stream.u16(data + 6);
        const wide = (stream.u8(data + 8) & 0x01) !== 0;
        if (length < 9 + count * (wide ? 2 : 1)) throw damaged();
        countCell();
        if (keep) push(row, column, { kind: 'text', text: decode(stream, data + 9, count, wide) }, stream.u16(data + 4));
        break;
      }
      case RECORD.RSTRING: {
        // A text cell whose string may carry formatting runs and phonetic data: the row, the
        // column, the format, the length in two bytes, the flag, then the number of runs (two
        // bytes) when the flag says the string is rich and the size of the phonetic data (four
        // bytes) when the flag says it has some, then the characters. The runs and the phonetic
        // data follow the characters; they are never part of the text and are not looked at.
        if (length < 9) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const count = stream.u16(data + 6);
        const flags = stream.u8(data + 8);
        const wide = (flags & 0x01) !== 0;
        let cursor = data + 9;
        if ((flags & 0x08) !== 0) {
          if (end - cursor < 2) throw damaged();
          cursor += 2;
        }
        if ((flags & 0x04) !== 0) {
          if (end - cursor < 4) throw damaged();
          cursor += 4;
        }
        if (end - cursor < count * (wide ? 2 : 1)) throw damaged();
        countCell();
        if (keep) push(row, column, { kind: 'text', text: decode(stream, cursor, count, wide) }, stream.u16(data + 4));
        break;
      }
      case RECORD.RK: {
        if (length < 10) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const xf = stream.u16(data + 4);
        const value = rkNumber(stream.u32(data + 6));
        if (!Number.isFinite(value)) throw damaged();
        countCell();
        if (keep) push(row, column, numeric(value, xf), xf);
        break;
      }
      case RECORD.MULRK: {
        // The row, the first column, one (format, RK value) pair a column, and the last column.
        if (length < 12 || (length - 6) % 6 !== 0) throw damaged();
        const row = stream.u16(data);
        const first = stream.u16(data + 2);
        const last = stream.u16(end - 2);
        const entries = (length - 6) / 6;
        if (last < first || last - first + 1 !== entries || last > LAST_COLUMN) throw damaged();
        for (let k = 0; k < entries; k++) {
          const xf = stream.u16(data + 4 + 6 * k);
          const value = rkNumber(stream.u32(data + 6 + 6 * k));
          if (!Number.isFinite(value)) throw damaged();
          countCell();
          if (keep) push(row, first + k, numeric(value, xf), xf);
        }
        break;
      }
      case RECORD.NUMBER: {
        if (length < 14) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const xf = stream.u16(data + 4);
        const value = stream.f64(data + 6);
        if (!Number.isFinite(value)) throw damaged();
        countCell();
        if (keep) push(row, column, numeric(value, xf), xf);
        break;
      }
      case RECORD.FORMULA: {
        // The row, the column, the format, the cached result (8 bytes), the flags (2), a counter
        // (4), the length of the tokens (2) and the tokens.
        if (length < 22) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const xf = stream.u16(data + 4);
        const tokens = stream.u16(data + 20);
        if (length < 22 + tokens) throw damaged();
        countCell();
        const flags = stream.u16(data + 14);
        let value: CellValue | undefined;
        if (stream.u16(data + 12) === 0xffff) {
          // Not a number: the first byte says what it is and the third holds it.
          const kind = stream.u8(data + 6);
          if (kind === 0) value = undefined;
          else if (kind === 1) value = { kind: 'boolean', boolean: booleanOf(stream.u8(data + 8)) };
          else if (kind === 2) value = { kind: 'error', error: errorName(stream.u8(data + 8)) };
          else if (kind === 3) value = { kind: 'text', text: '' };
          else throw damaged();
        } else {
          const number = stream.f64(data + 6);
          if (!Number.isFinite(number)) throw damaged();
          value = numeric(number, xf);
        }
        // The text of the formula (14.63), from the record and the CONTINUE records that hold the
        // rest of its arrays, and from the masters collected when the sheet's BOF was read.
        const formula = reader === null ? undefined
          : reader.text({ row, column, sheet: sheet!.bound }, new Joined(stream, segmentsFrom(stream, data, length)),
            tokens, (flags & 0x0008) !== 0, masters);
        if (value === undefined) {
          pending = { row, column, xf, formula };
        } else if (keep) {
          push(row, column, value, xf, formula);
        }
        break;
      }
      case RECORD.STRING: {
        // The result of the formula before it, and of no other record.
        if (pending === null) throw damaged();
        strings = { kind: 'result', segments: [{ at: data, length }] };
        break;
      }
      case RECORD.BOOLERR: {
        if (length < 8) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const held = stream.u8(data + 6);
        const isError = stream.u8(data + 7);
        let value: CellValue;
        if (isError === 0) value = { kind: 'boolean', boolean: booleanOf(held) };
        else if (isError === 1) value = { kind: 'error', error: errorName(held) };
        else throw damaged();
        countCell();
        if (keep) push(row, column, value, stream.u16(data + 4));
        break;
      }
      case RECORD.BLANK: {
        if (length < 6) throw damaged();
        const row = stream.u16(data);
        const column = stream.u16(data + 2);
        if (column > LAST_COLUMN) throw damaged();
        const xf = stream.u16(data + 4);
        // A BLANK whose XF sets nothing is not a cell, and it is not counted; it still gives a cell
        // already at its place the format it writes (14.55).
        if (styles.setsAnything(xf)) countCell();
        if (keep) pushEmpty(row, column, xf);
        break;
      }
      case RECORD.MULBLANK: {
        // The row, the first column, one format a column, and the last column.
        if (length < 8 || (length - 6) % 2 !== 0) throw damaged();
        const row = stream.u16(data);
        const first = stream.u16(data + 2);
        const last = stream.u16(end - 2);
        const entries = (length - 6) / 2;
        if (last < first || last - first + 1 !== entries || last > LAST_COLUMN) throw damaged();
        for (let k = 0; k < entries; k++) {
          const xf = stream.u16(data + 4 + 2 * k);
          if (styles.setsAnything(xf)) countCell();
          if (keep) pushEmpty(row, first + k, xf);
        }
        break;
      }
      case RECORD.MERGEDCELLS: {
        if (length < 2) throw damaged();
        merge = { remaining: stream.u16(data), at: data + 2, end };
        readMerges();
        break;
      }
      case RECORD.FILEPASS: {
        throw new ReadRefusal(MESSAGES.passwordProtectedXls);
      }
      default:
        // A row's height, a column's width, a drawing, a note, and every other record are skipped
        // by their length; a formula's SHRFMLA, ARRAY and TABLE records were read when the sheet's
        // BOF was (collectMasters).
        break;
    }
  };

  for (let at = 0; at + 4 <= stream.length;) {
    const id = stream.u16(at);
    const length = stream.u16(at + 2);
    // A record that runs past the end of the stream is a damaged file.
    if (at + 4 + length > stream.length) throw damaged();
    const data = at + 4;
    const end = data + length;
    const continues = id === RECORD.CONTINUE && depth === 1;
    if (!continues) {
      closeStrings();
      closeMerge();
    }
    // A formula whose result is text is followed by the SHRFMLA, ARRAY or TABLE record of its
    // shared formula, array formula or data table, when it has one, and then by its STRING record,
    // and by nothing else (the real template `Basic_Expense_Template_2011.xls` writes FORMULA,
    // SHRFMLA, STRING for three of its cells); a CONTINUE record holds the rest of the record
    // before it. Once the STRING record has been read, the CONTINUE records that follow hold the
    // rest of its text, and the record after them closes it.
    const resultOpen = strings !== null && strings.kind === 'result';
    if (pending !== null && !resultOpen && (depth !== 1 || sheet === null || (id !== RECORD.STRING && id !== RECORD.SHRFMLA
      && id !== RECORD.ARRAY && id !== RECORD.TABLE && id !== RECORD.CONTINUE))) throw damaged();

    if (id === RECORD.BOF) {
      depth++;
      // The first BOF opens the globals (checked before the walk); a BOF at depth 1 after it opens
      // a sheet, and one deeper opens something inside a sheet, which is never read.
      if (depth === 1 && at === 0) {
        globals = true;
      } else if (depth === 1) {
        const found = byPosition.get(at);
        if (found !== undefined && !found.read) {
          found.read = true;
          visited++;
          sheetIndex = sheets.indexOf(found);
          sheet = found.kind === 0 && length >= 4 && stream.u16(data + 2) === SUBSTREAM.WORKSHEET ? found : null;
          if (sheet !== null) {
            sheetCount = 0;
            places = new SheetPlaces(placeStyles);
            merged = [];
            masters = keep ? collectMasters(stream, at, masterIds) : NO_MASTERS;
          }
        } else {
          sheet = null;
        }
      }
    } else if (id === RECORD.EOF) {
      if (depth === 0) throw damaged();
      depth--;
      if (depth === 0) {
        if (globals) globals = false;
        if (sheet !== null) {
          finishSheet();
          sheet = null;
        }
        // Every sheet the workbook names has been read: whatever follows (the zeros a stream is
        // padded with) is not part of it.
        if (visited === sheets.length) {
          return {
            sheets: sheets.map(({ name, kind }) => ({ name, kind })),
            dateSystem, styles, shared, sharedCount, fileCells, sheetCells, cells, merges,
            formulasKeptAsTokens: reader?.kept ?? 0,
          };
        }
      }
    } else if (depth === 1) {
      if (continues) {
        if (strings !== null) strings.segments.push({ at: data, length });
        else if (merge !== null) {
          merge.at = data;
          merge.end = end;
          readMerges();
        }
      } else if (globals) {
        globalsRecord(id, data, length);
      } else if (sheet !== null) {
        sheetRecord(id, data, length);
      }
    }
    at = end;
  }
  // The stream ended before the workbook did: a sheet the workbook names is not in it.
  throw damaged();
}
