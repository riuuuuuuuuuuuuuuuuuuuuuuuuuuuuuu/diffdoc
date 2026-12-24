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
// shared language's rule, model/sheet.ts). A formula is kept as the tokens the file stores and
// its cached result is the cell's value; nothing is ever calculated. A text cell is a LABELSST, a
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
// count is never lower than the cells the model holds.

import type { CellValue, DateSystem, SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import { notBiff8 } from './container.ts';
import { BIFF8, LAST_COLUMN, RECORD, SUBSTREAM, Stream } from './records.ts';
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
}

type MutableCell = { -readonly [K in keyof SheetCell]: SheetCell[K] };

/**
 * The slot of each place of a sheet whose cells do not come in order of place (14.55), in two typed
 * arrays (open addressing): a sheet of a million cells costs a few megabytes, where a Map of numbers
 * would cost many times that. A place is never negative, so -1 marks a free entry.
 */
class PlaceIndex {
  private places: Int32Array;
  private slots: Int32Array;
  private count = 0;

  constructor(expected: number) {
    let size = 1024;
    while (size < expected * 2) size *= 2;
    this.places = new Int32Array(size).fill(-1);
    this.slots = new Int32Array(size);
  }

  private find(place: number): number {
    const mask = this.places.length - 1;
    let at = Math.imul(place, 0x9e3779b1) & mask;
    while (this.places[at] !== -1 && this.places[at] !== place) at = (at + 1) & mask;
    return at;
  }

  get(place: number): number | undefined {
    const at = this.find(place);
    return this.places[at] === place ? this.slots[at] : undefined;
  }

  set(place: number, slot: number): void {
    if ((this.count + 1) * 2 > this.places.length) {
      const places = this.places;
      const slots = this.slots;
      this.places = new Int32Array(places.length * 2).fill(-1);
      this.slots = new Int32Array(places.length * 2);
      for (let k = 0; k < places.length; k++) {
        if (places[k] === -1) continue;
        const at = this.find(places[k]!);
        this.places[at] = places[k]!;
        this.slots[at] = slots[k]!;
      }
    }
    const at = this.find(place);
    if (this.places[at] !== place) this.count++;
    this.places[at] = place;
    this.slots[at] = slot;
  }
}

interface SheetEntry extends SheetRef {
  /** Where the sheet's BOF record starts in the stream. */
  readonly position: number;
  /** Whether a BOF record has been read at `position`. */
  read: boolean;
}

/** A formula whose cached result is text: the STRING record that holds it must come next. */
interface PendingResult {
  readonly row: number;
  readonly column: number;
  readonly xf: number;
  readonly tokensAt: number;
  readonly tokens: number;
  readonly shared: boolean;
}

/** A MERGECELLS record being read, with the ranges that may go on into CONTINUE records. */
interface OpenMerge {
  remaining: number;
  at: number;
  end: number;
}

/** The bytes of a shared formula's tokens, in the stream. */
interface SharedTokens {
  readonly at: number;
  readonly length: number;
}

/** The errors a cell can hold ([MS-XLS] 2.5.10, bErr), by the name the XLSX reader would read. */
const ERROR_NAMES: Readonly<Record<number, string>> = {
  0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!',
  0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A', 0x2b: '#GETTING_DATA',
};

const HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));

/** The eight scratch bytes an RK value's double is put together in. */
const scratch = new DataView(new ArrayBuffer(8));

/** The tokens of a formula, as lowercase hexadecimal: two digits a byte, nothing between them. */
function hex(bytes: Uint8Array, at: number, length: number): string {
  let text = '';
  for (let k = 0; k < length; k++) text += HEX[bytes[at + k]!];
  return text;
}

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
 * The shared formulas of one sheet: the SHRFMLA record that follows the FORMULA record of the
 * cell that holds the shared formula ([MS-XLS] 2.4.269), by that cell's row and column. Only the
 * record headers are walked, from the sheet's BOF to its EOF.
 */
function collectSharedFormulas(stream: Stream, start: number): Map<number, SharedTokens> {
  const found = new Map<number, SharedTokens>();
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
    } else if (id === RECORD.FORMULA && length >= 6) {
      master = (stream.u16(data) << 16) | stream.u16(data + 2);
    } else {
      if (id === RECORD.SHRFMLA && master !== undefined) {
        if (length < 10) throw damaged();
        const tokens = stream.u16(data + 8);
        if (length < 10 + tokens) throw damaged();
        found.set(master, { at: data + 10, length: tokens });
      }
      master = undefined;
    }
    at += 4 + length;
  }
  return found;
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
  /** One text for all the cells that hold the same formula. */
  const formulas = new Map<string, string>();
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
  // The cells of the sheet, in the order their first record came. An empty cell with no format in
  // it is a place an empty record left with no cell (14.55); `holes` is how many there are, and they
  // are taken out when the sheet ends.
  let kept: SheetCell[] = [];
  let holes = 0;
  // The latest place of a kept cell. A sheet that writes its cells in order of place is searched by
  // halves; only when a new cell comes before a place already kept is an index of the places made
  // (`places`), and it is used from then on.
  let lastPlace = -1;
  let places: PlaceIndex | null = null;
  let merged: number[] = [];
  let sharedFormulas = new Map<number, SharedTokens>();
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

  /** One number for a place of the sheet (counted from 0): a BIFF8 sheet has 256 columns. */
  const placeOf = (row: number, column: number): number => row * (LAST_COLUMN + 1) + column;

  const placeOfCell = (cell: SheetCell): number => placeOf(cell.row - 1, cell.column - 1);

  /** A place an empty record left with no cell: an empty cell with no format, taken out at the end. */
  const isHole = (cell: SheetCell): boolean => cell.value.kind === 'empty' && cell.format === undefined;

  /** Where in `kept` the cell at a place is, or undefined when the sheet has none there yet. */
  const slotOf = (place: number): number | undefined => {
    // Every kept cell is at a place no later than `lastPlace`, so a later place has none.
    if (place > lastPlace) return undefined;
    if (places !== null) return places.get(place);
    let low = 0;
    let high = kept.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (placeOfCell(kept[middle]!) < place) low = middle + 1;
      else high = middle;
    }
    return low < kept.length && placeOfCell(kept[low]!) === place ? low : undefined;
  };

  /** A new cell at a place the sheet has no cell at. */
  const add = (place: number, cell: SheetCell): void => {
    if (place <= lastPlace && places === null) {
      // The cells are no longer in order of place: from now on they are found through an index.
      places = new PlaceIndex(kept.length);
      for (let k = 0; k < kept.length; k++) places.set(placeOfCell(kept[k]!), k);
    }
    if (places !== null) places.set(place, kept.length);
    if (place > lastPlace) lastPlace = place;
    kept.push(cell);
  };

  /** A value record: it writes the value, the formula and the format, over any cell at its place (14.55). */
  const push = (row: number, column: number, value: CellValue, xf: number, formula?: string): void => {
    const cell: MutableCell = { row: row + 1, column: column + 1, value };
    if (formula !== undefined) cell.formula = formula;
    const format = styles.formatOf(xf);
    if (format !== undefined) cell.format = format;
    const place = placeOf(row, column);
    const slot = slotOf(place);
    if (slot === undefined) { add(place, cell); return; }
    if (isHole(kept[slot]!)) holes--;
    kept[slot] = cell;
  };

  /**
   * An empty record (a BLANK, or one place of a MULBLANK). On a place with no cell it is a cell when
   * its XF sets something. On an empty cell it is the last format written, so the place stays a
   * cell only when the XF sets something. On a value it never removes the value or its formula: the
   * value takes the empty record's format, or none when its XF sets nothing (14.55).
   */
  const pushEmpty = (row: number, column: number, xf: number): void => {
    const place = placeOf(row, column);
    const slot = slotOf(place);
    const sets = styles.setsAnything(xf);
    if (slot === undefined) {
      if (sets) add(place, { row: row + 1, column: column + 1, value: { kind: 'empty' }, format: styles.formatOf(xf)! });
      return;
    }
    const held = kept[slot]!;
    if (held.value.kind === 'empty') {
      const hole = isHole(held);
      if (!sets) {
        if (!hole) { kept[slot] = { row: row + 1, column: column + 1, value: { kind: 'empty' } }; holes++; }
        return;
      }
      if (hole) holes--;
      kept[slot] = { row: row + 1, column: column + 1, value: { kind: 'empty' }, format: styles.formatOf(xf)! };
      return;
    }
    // A number is a date or not by the format it is shown with, which is now the empty record's.
    const value = held.value.kind === 'number' ? numeric(held.value.number, xf)
      : held.value.kind === 'date' ? numeric(Number(held.value.stored), xf)
        : held.value;
    const cell: MutableCell = { row: held.row, column: held.column, value };
    if (held.formula !== undefined) cell.formula = held.formula;
    const format = styles.formatOf(xf);
    if (format !== undefined) cell.format = format;
    kept[slot] = cell;
  };

  /**
   * The formula as the file stores it: the cell's own tokens in lowercase hexadecimal. The tokens
   * of a shared formula are not in the cell: the cell holds one PtgExp, which names the cell whose
   * FORMULA record the SHRFMLA record follows, so the shared tokens are written after a colon.
   */
  const formulaText = (at: number, length: number, shared: boolean): string => {
    let text = hex(stream.bytes, at, length);
    if (shared && length === 5 && stream.u8(at) === 0x01) {
      const master = (stream.u16(at + 1) << 16) | stream.u16(at + 3);
      const found = sharedFormulas.get(master);
      if (found !== undefined) text += `:${hex(stream.bytes, found.at, found.length)}`;
    }
    const known = formulas.get(text);
    if (known !== undefined) return known;
    formulas.set(text, text);
    return text;
  };

  /** A number is a date when the cell's format shows one: the serial is kept as the file stored it. */
  const numeric = (value: number, xf: number): CellValue =>
    styles.isDate(xf) ? { kind: 'date', stored: String(value) } : { kind: 'number', number: value };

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
    if (keep) push(result.row, result.column, { kind: 'text', text: text! }, result.xf, formulaText(result.tokensAt, result.tokens, result.shared));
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
      cells[sheetIndex] = holes > 0 ? kept.filter((cell) => !isHole(cell)) : kept;
      merges[sheetIndex] = merged;
    }
  };

  const globalsRecord = (id: number, data: number, length: number): void => {
    switch (id) {
      case RECORD.BOUNDSHEET: {
        if (length < 8) throw damaged();
        const kind = (stream.u16(data + 4) >>> 8) & 0x07;
        // A Visual Basic module (6) is part of the macro project and not a sheet of the workbook;
        // a kind the format does not define is not one either.
        if (kind > 2) break;
        const position = stream.u32(data);
        const name = readSheetName(stream, data + 6, data + length);
        const entry: SheetEntry = { name, kind, position, read: false };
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
      default:
        // SUPBOOK and EXTERNSHEET (links to other workbooks) and every other record are skipped
        // by their length.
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
        if (value === undefined) {
          pending = { row, column, xf, tokensAt: data + 22, tokens, shared: (flags & 0x0008) !== 0 };
        } else if (keep) {
          push(row, column, value, xf, formulaText(data + 22, tokens, (flags & 0x0008) !== 0));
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
        // A row's height, a column's width, a drawing, a note, a shared formula's range and every
        // other record are skipped by their length.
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
    // A formula whose result is text is followed by the SHRFMLA record of a shared formula, when it
    // has one, and then by its STRING record, and by nothing else (the real template
    // `Basic_Expense_Template_2011.xls` writes FORMULA, SHRFMLA, STRING for three of its cells).
    // Once the STRING record has been read, the CONTINUE records that follow hold the rest of its
    // text, and the record after them closes it.
    const resultOpen = strings !== null && strings.kind === 'result';
    if (pending !== null && !resultOpen && (depth !== 1 || sheet === null || (id !== RECORD.STRING && id !== RECORD.SHRFMLA))) throw damaged();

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
            kept = [];
            holes = 0;
            lastPlace = -1;
            places = null;
            merged = [];
            sharedFormulas = keep ? collectSharedFormulas(stream, at) : new Map();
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
