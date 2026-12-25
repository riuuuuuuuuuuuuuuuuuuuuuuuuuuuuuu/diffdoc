// Test helpers: build XLS files (and broken ones) by hand. Used by tests only.
//
// Every byte is written here: the BIFF8 records of the `Workbook` stream, and the Compound File
// container that holds it (the DOC reader's own writer, `containerFixture.ts`). `cfb` never writes
// a file the reader is tested on, which is the point of the owner's answer 13.17: a file written
// by the library that reads it would not be an independent check, and the hostile shapes (a
// record that runs past the stream, a CONTINUE that does not fit, a bad MULRK range) can only be
// made by a writer of our own.
//
// The structures are written as [MS-XLS] 2.4 says each record is laid out.

import { buildContainer, type ContainerOptions, type StreamSpec } from '../doc/containerFixture.ts';

/** The record ids the builders write. */
export const REC = {
  FORMULA: 0x0006, EOF: 0x000a, EXTERNSHEET: 0x0017, NAME: 0x0018, DATEMODE: 0x0022, EXTERNNAME: 0x0023,
  FILEPASS: 0x002f, FONT: 0x0031, CONTINUE: 0x003c, BOUNDSHEET: 0x0085, PALETTE: 0x0092, MULRK: 0x00bd,
  MULBLANK: 0x00be, RSTRING: 0x00d6, XF: 0x00e0, MERGEDCELLS: 0x00e5, SST: 0x00fc, LABELSST: 0x00fd,
  SUPBOOK: 0x01ae, BLANK: 0x0201, NUMBER: 0x0203, LABEL: 0x0204, BOOLERR: 0x0205, STRING: 0x0207,
  ARRAY: 0x0221, TABLE: 0x0236, RK: 0x027e, FORMAT: 0x041e, SHRFMLA: 0x04bc, BOF: 0x0809,
} as const;

/** A growable little-endian byte writer. */
export class Writer {
  private readonly bytes: number[] = [];

  u8(value: number): this {
    this.bytes.push(value & 0xff);
    return this;
  }

  u16(value: number): this {
    return this.u8(value).u8(value >>> 8);
  }

  u32(value: number): this {
    return this.u16(value).u16(value >>> 16);
  }

  f64(value: number): this {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, value, true);
    return this.raw(new Uint8Array(view.buffer));
  }

  raw(bytes: ArrayLike<number>): this {
    for (let k = 0; k < bytes.length; k++) this.bytes.push(bytes[k]! & 0xff);
    return this;
  }

  get length(): number {
    return this.bytes.length;
  }

  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** The bytes of several records or pieces, one after the other. */
export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Writer();
  for (const part of parts) out.raw(part);
  return out.done();
}

/** One record. `declaredLength` writes a length the data does not have (a record that runs past the stream). */
export function record(id: number, data: ArrayLike<number>, declaredLength: number = data.length): Uint8Array {
  return new Writer().u16(id).u16(declaredLength).raw(data).done();
}

const needsWide = (text: string) => /[^\u0000-\u00ff]/.test(text);

/** The characters of a text: one byte each (Latin-1) or two bytes each (UTF-16LE). */
export function characters(text: string, wide: boolean): Uint8Array {
  const out = new Writer();
  for (let k = 0; k < text.length; k++) {
    const code = text.charCodeAt(k);
    if (wide) out.u16(code);
    else out.u8(code);
  }
  return out.done();
}

/** A ShortXLUnicodeString ([MS-XLS] 2.5.240): the length in one byte, the flag, the characters. */
export function shortString(text: string): Uint8Array {
  const wide = needsWide(text);
  return new Writer().u8(text.length).u8(wide ? 1 : 0).raw(characters(text, wide)).done();
}

/** An XLUnicodeString ([MS-XLS] 2.5.293): the length in two bytes, the flag, the characters. */
export function unicodeString(text: string): Uint8Array {
  const wide = needsWide(text);
  return new Writer().u16(text.length).u8(wide ? 1 : 0).raw(characters(text, wide)).done();
}

// ---------------------------------------------------------------------------
// The globals

/** A BOF record: the version (0x0600 is BIFF8) and the substream it opens. */
export function bof(substream: number, version = 0x0600): Uint8Array {
  return record(REC.BOF, new Writer().u16(version).u16(substream).u16(0x1cfe).u16(0x07cd).u32(0).u32(0).done());
}

export function eof(): Uint8Array {
  return record(REC.EOF, []);
}

/** A BOUNDSHEET record: where the sheet's BOF starts, its kind (0 worksheet, 1 macro sheet, 2 chart sheet, 6 module) and its name. */
export function boundsheet(position: number, name: string, kind = 0): Uint8Array {
  return record(REC.BOUNDSHEET, new Writer().u32(position).u16(kind << 8).raw(shortString(name)).done());
}

/** A FORMAT record: the index and the code. */
export function format(index: number, code: string): Uint8Array {
  return record(REC.FORMAT, new Writer().u16(index).raw(unicodeString(code)).done());
}

export interface FontOptions {
  /** In twentieths of a point (200 is 10 pt). */
  readonly height?: number;
  readonly italic?: boolean;
  readonly strikeout?: boolean;
  /** The colour index (0x7fff is "automatic"). */
  readonly colour?: number;
  /** 0x0190 is normal, 0x02bc is bold. */
  readonly weight?: number;
  readonly underline?: number;
  readonly name?: string;
  /** The whole flag word, when a test needs a flag of its own. */
  readonly flags?: number;
}

/** A FONT record ([MS-XLS] 2.4.122). */
export function font(options: FontOptions = {}): Uint8Array {
  const name = options.name ?? 'Arial';
  const wide = needsWide(name);
  const flags = options.flags ?? ((options.italic ? 0x0002 : 0) | (options.strikeout ? 0x0008 : 0));
  return record(REC.FONT, new Writer()
    .u16(options.height ?? 200).u16(flags).u16(options.colour ?? 0x7fff).u16(options.weight ?? 0x0190)
    .u16(0).u8(options.underline ?? 0).u8(0).u8(0).u8(0)
    .u8(name.length).u8(wide ? 1 : 0).raw(characters(name, wide)).done());
}

export interface XfOptions {
  readonly font?: number;
  readonly format?: number;
  /** A style XF (true) or a cell XF (false, the default). */
  readonly style?: boolean;
  /** The style XF a cell XF is based on (0 by default). */
  readonly parent?: number;
  /** The horizontal alignment: 0 general, 1 left, 2 centre, 3 right, 4 fill, 5 justify, 6 centre across. */
  readonly alignment?: number;
  readonly wrap?: boolean;
  readonly vertical?: number;
  /** The "apply" bits, low six: number format, font, alignment, border, fill, protection. */
  readonly apply?: number;
  /** The line styles of the left, right, top and bottom borders. */
  readonly borders?: readonly [number, number, number, number];
  /** The colour indices of the left, right, top and bottom borders. */
  readonly borderColours?: readonly [number, number, number, number];
  /** The fill pattern (0 none, 1 solid, 2 and up a pattern). */
  readonly pattern?: number;
  readonly foreground?: number;
  readonly background?: number;
}

/** An XF record ([MS-XLS] 2.4.353), 20 bytes. */
export function xf(options: XfOptions = {}): Uint8Array {
  const style = options.style ?? false;
  const parent = options.parent ?? (style ? 0xfff : 0);
  const lines = options.borders ?? [0, 0, 0, 0];
  const colours = options.borderColours ?? [0, 0, 0, 0];
  return record(REC.XF, new Writer()
    .u16(options.font ?? 0).u16(options.format ?? 0)
    .u16(0x0001 | (style ? 0x0004 : 0) | (parent << 4))
    .u16((options.alignment ?? 0) | (options.wrap ? 0x0008 : 0) | ((options.vertical ?? 2) << 4))
    .u16(((options.apply ?? 0) & 0x3f) << 10)
    .u16((lines[0] & 0x0f) | ((lines[1] & 0x0f) << 4) | ((lines[2] & 0x0f) << 8) | ((lines[3] & 0x0f) << 12))
    .u16((colours[0] & 0x7f) | ((colours[1] & 0x7f) << 7))
    .u32((colours[2] & 0x7f) | ((colours[3] & 0x7f) << 7) | (((options.pattern ?? 0) & 0x3f) << 26))
    .u16((options.foreground ?? 64) | ((options.background ?? 65) << 7))
    .done());
}

/** A PALETTE record: its colours, as red, green and blue. */
export function palette(colours: readonly (readonly [number, number, number])[]): Uint8Array {
  const out = new Writer().u16(colours.length);
  for (const [r, g, b] of colours) out.u8(r).u8(g).u8(b).u8(0);
  return record(REC.PALETTE, out.done());
}

/** A DATEMODE record: the 1904 date system when `f1904` is set. */
export function datemode(f1904: boolean): Uint8Array {
  return record(REC.DATEMODE, new Writer().u16(f1904 ? 1 : 0).done());
}

/** A FILEPASS record: the workbook is encrypted (the bytes are the shape of an RC4 header, and are never read). */
export function filepass(): Uint8Array {
  return record(REC.FILEPASS, new Writer().u16(1).u16(1).u32(0x00000001).u32(0).u32(0).u32(0).u32(0).u32(0).u32(0).u32(0).done());
}

/**
 * A SUPBOOK record whose fields name no link the reader follows (a count of 0x0401 sheets and a
 * path of no characters). A formula that names it is kept as its tokens (14.63).
 */
export function supbook(): Uint8Array {
  return record(REC.SUPBOOK, new Writer().u16(0x0401).u16(0).raw(unicodeString('other.xls')).done());
}

/** An EXTERNSHEET record of one XTI: the first SUPBOOK record, sheet 0 to sheet 0. */
export function externsheet(): Uint8Array {
  return record(REC.EXTERNSHEET, new Writer().u16(1).u16(0).u16(0).u16(0).done());
}

// ---------------------------------------------------------------------------
// What a formula names (14.63)

/** A SUPBOOK record of this workbook's own sheets ([MS-XLS] 2.4.271): the number of sheets, then 0x0401. */
export function selfBook(sheets: number): Uint8Array {
  return record(REC.SUPBOOK, new Writer().u16(sheets).u16(0x0401).done());
}

/** A SUPBOOK record of an add-in's functions: one sheet, then 0x3A01. */
export function addinBook(): Uint8Array {
  return record(REC.SUPBOOK, new Writer().u16(1).u16(0x3a01).done());
}

/**
 * A SUPBOOK record of another workbook: its virtual path ([MS-XLS] 2.5.277, where 0x01 starts a
 * path and 0x03 is the folder's separator), as a count, a flag and the characters, then the names
 * of its sheets, each an XLUnicodeString.
 */
export function otherBook(path: string, sheets: readonly string[]): Uint8Array {
  const wide = needsWide(path);
  const out = new Writer().u16(sheets.length).u16(path.length).u8(wide ? 1 : 0).raw(characters(path, wide));
  for (const sheet of sheets) out.raw(unicodeString(sheet));
  return record(REC.SUPBOOK, out.done());
}

/**
 * An EXTERNNAME record ([MS-XLS] 2.4.105) of an add-in's function or of a name in another
 * workbook: the flags, four bytes (the sheet the name is local to, and two reserved), the name as
 * a count in one byte, a flag and the characters, then its formula.
 */
export function externName(name: string, options: { readonly flags?: number; readonly sheet?: number; readonly tokens?: readonly number[] } = {}): Uint8Array {
  const wide = needsWide(name);
  const tokens = options.tokens ?? [0x1c, 0x17];
  return record(REC.EXTERNNAME, new Writer().u16(options.flags ?? 0).u16(options.sheet ?? 0).u16(0)
    .u8(name.length).u8(wide ? 1 : 0).raw(characters(name, wide)).u16(tokens.length).raw(tokens).done());
}

/** An EXTERNSHEET record of the XTIs given, each a SUPBOOK record's index and its first and last sheet. */
export function externSheetOf(xtis: readonly (readonly [number, number, number])[]): Uint8Array {
  const out = new Writer().u16(xtis.length);
  for (const [book, first, last] of xtis) out.u16(book).u16(first).u16(last);
  return record(REC.EXTERNSHEET, out.done());
}

export interface NameOptions {
  /** A built-in name ([MS-XLS] 2.4.150, fBuiltin): the name is written as the one character of its index. */
  readonly builtIn?: number;
  /** The sheet the name is local to: 1 for the first BOUNDSHEET record, 0 (the default) for the workbook. */
  readonly sheet?: number;
  readonly flags?: number;
  /** The name's formula (a #REF! by default). */
  readonly tokens?: readonly number[];
}

/**
 * A NAME record ([MS-XLS] 2.4.150, Lbl): the flags, the shortcut key, the name's length, its
 * formula's length, two reserved bytes, the sheet it is local to, four reserved bytes, the flag and
 * the characters of the name, then its formula.
 */
export function nameRecord(name: string, options: NameOptions = {}): Uint8Array {
  const text = options.builtIn !== undefined ? String.fromCharCode(options.builtIn) : name;
  const wide = needsWide(text);
  const tokens = options.tokens ?? [0x1c, 0x17];
  return record(REC.NAME, new Writer()
    .u16((options.flags ?? 0) | (options.builtIn !== undefined ? 0x0020 : 0)).u8(0).u8(text.length).u16(tokens.length).u16(0)
    .u16(options.sheet ?? 0).u32(0).u8(wide ? 1 : 0).raw(characters(text, wide)).raw(tokens).done());
}

/**
 * The tokens of a formula ([MS-XLS] 2.5.198), one helper a token. A reference token is of the
 * reference class (0x2_) or the value class (0x4_) as Excel writes it; a column of a reference
 * carries its two flags: the row is relative, the column is relative.
 */
const lo = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff];
const lo32 = (value: number): number[] => [...lo(value & 0xffff), ...lo(value >>> 16)];
const columnField = (column: number, rowRelative: boolean, columnRelative: boolean): number =>
  (column & 0x3fff) | (columnRelative ? 0x4000 : 0) | (rowRelative ? 0x8000 : 0);
const float = (value: number): number[] => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value, true);
  return [...new Uint8Array(view.buffer)];
};

/** Whether a reference's row and column are relative (no "$"): [row, column]. */
export type Relative = readonly [boolean, boolean];

export const ptg = {
  int: (value: number): number[] => [0x1e, ...lo(value)],
  num: (value: number): number[] => [0x1f, ...float(value)],
  str: (text: string, wide = needsWide(text)): number[] => [0x17, text.length, wide ? 1 : 0, ...characters(text, wide)],
  bool: (value: boolean): number[] => [0x1d, value ? 1 : 0],
  err: (code: number): number[] => [0x1c, code],
  missing: [0x16],
  add: [0x03], sub: [0x04], mul: [0x05], div: [0x06], pow: [0x07], concat: [0x08],
  lt: [0x09], le: [0x0a], eq: [0x0b], ge: [0x0c], gt: [0x0d], ne: [0x0e],
  isect: [0x0f], union: [0x10], range: [0x11], uplus: [0x12], uminus: [0x13], percent: [0x14], paren: [0x15],
  ref: (row: number, column: number, [r, c]: Relative = [true, true]): number[] =>
    [0x44, ...lo(row), ...lo(columnField(column, r, c))],
  area: (firstRow: number, lastRow: number, firstColumn: number, lastColumn: number,
    first: Relative = [true, true], last: Relative = first): number[] =>
    [0x25, ...lo(firstRow), ...lo(lastRow), ...lo(columnField(firstColumn, first[0], first[1])), ...lo(columnField(lastColumn, last[0], last[1]))],
  /** A reference counted from the cell (RgceLocRel): the row as a signed 16-bit offset, the column as a signed 8-bit one. */
  refN: (rowOffset: number, columnOffset: number, [r, c]: Relative = [true, true]): number[] =>
    [0x4c, ...lo(rowOffset & 0xffff), ...lo((columnOffset & 0xff) | (c ? 0x4000 : 0) | (r ? 0x8000 : 0))],
  areaN: (firstRow: number, lastRow: number, firstColumn: number, lastColumn: number): number[] =>
    [0x2d, ...lo(firstRow & 0xffff), ...lo(lastRow & 0xffff), ...lo((firstColumn & 0xff) | 0xc000), ...lo((lastColumn & 0xff) | 0xc000)],
  ref3d: (ixti: number, row: number, column: number, [r, c]: Relative = [false, false]): number[] =>
    [0x5a, ...lo(ixti), ...lo(row), ...lo(columnField(column, r, c))],
  area3d: (ixti: number, firstRow: number, lastRow: number, firstColumn: number, lastColumn: number): number[] =>
    [0x3b, ...lo(ixti), ...lo(firstRow), ...lo(lastRow), ...lo(columnField(firstColumn, false, false)), ...lo(columnField(lastColumn, false, false))],
  refErr: [0x4a, 0, 0, 0, 0],
  areaErr: [0x2b, 0, 0, 0, 0, 0, 0, 0, 0],
  refErr3d: (ixti: number): number[] => [0x5c, ...lo(ixti), 0, 0, 0, 0],
  areaErr3d: (ixti: number): number[] => [0x3d, ...lo(ixti), 0, 0, 0, 0, 0, 0, 0, 0],
  name: (index: number): number[] => [0x43, ...lo32(index)],
  nameX: (ixti: number, index: number): number[] => [0x59, ...lo(ixti), ...lo32(index)],
  func: (index: number): number[] => [0x41, ...lo(index)],
  funcVar: (count: number, index: number): number[] => [0x42, count, ...lo(index)],
  attrSum: [0x19, 0x10, 0, 0],
  attrSemi: [0x19, 0x01, 0, 0],
  attrIf: (skip: number): number[] => [0x19, 0x02, ...lo(skip)],
  attrGoto: (skip: number): number[] => [0x19, 0x08, ...lo(skip)],
  attrChoose: (offsets: readonly number[]): number[] => [0x19, 0x04, ...lo(offsets.length - 1), ...offsets.flatMap(lo)],
  attrSpace: (kind: number, count: number): number[] => [0x19, 0x40, kind, count],
  /** An array: seven unused bytes; its values are after the tokens (arrayValues). */
  array: [0x60, 0, 0, 0, 0, 0, 0, 0],
  /** A reference's place in memory (PtgMemFunc): the length of the tokens that follow and make it. */
  memFunc: (length: number): number[] => [0x29, ...lo(length)],
  exp: (row: number, column: number): number[] => ptgExp(row, column),
  tbl: (row: number, column: number): number[] => [0x02, ...lo(row), ...lo(column)],
};

/** One value of an array: a number, a text, a boolean, or an error by its code. */
export type ArrayValue = number | string | boolean | { readonly error: number };

/**
 * The values of an array, after a formula's tokens ([MS-XLS] 2.5.198.59, PtgExtraArray): the
 * columns less one, the rows less one, then each value (SerAr, 2.5.198.112) row by row.
 */
export function arrayValues(rows: readonly (readonly ArrayValue[])[]): number[] {
  const out = [rows[0]!.length - 1, ...lo(rows.length - 1)];
  for (const row of rows) {
    for (const value of row) {
      if (typeof value === 'number') out.push(0x01, ...float(value));
      else if (typeof value === 'string') out.push(0x02, ...unicodeString(value));
      else if (typeof value === 'boolean') out.push(0x04, value ? 1 : 0, 0, 0, 0, 0, 0, 0, 0);
      else out.push(0x10, value.error, 0, 0, 0, 0, 0, 0, 0);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The shared-string table

/** A piece of a string: its text, and whether its characters are stored with two bytes each. */
export type PieceInput = string | { readonly text: string; readonly wide?: boolean };

interface Piece {
  readonly text: string;
  readonly wide: boolean;
}

const pieceOf = (input: PieceInput): Piece =>
  typeof input === 'string' ? { text: input, wide: needsWide(input) } : { text: input.text, wide: input.wide ?? needsWide(input.text) };

/** One entry of the shared-string table, as the writer stores it. */
export interface SstEntry {
  /**
   * The pieces of the text. The first is stored in the record that holds the entry's fields; each
   * later piece starts a CONTINUE record with its own flag byte, so a piece may be stored with
   * two bytes a character although the one before it was stored with one.
   */
  readonly pieces: readonly PieceInput[];
  /** How many formatting runs (4 bytes each) follow the text. */
  readonly runs?: number;
  /** How many bytes of phonetic data follow the runs. */
  readonly extended?: number;
  /** What the entry's length field says, when it is not the length of the text. */
  readonly declaredLength?: number;
}

export interface SstOptions {
  /** The largest record data the writer writes (8224 by default, the most BIFF8 allows). */
  readonly maxRecord?: number;
  /** The first count the SST record declares (how many times the cells name a string). */
  readonly total?: number;
  /** The second count the SST record declares, when it is not the number of entries. */
  readonly declared?: number;
  /** How many bytes are cut off the end of the last record. */
  readonly cut?: number;
}

/**
 * The SST record and its CONTINUE records, as a writer that keeps the rules of the format writes
 * them: a string's fields are never cut in two and stay with its first character; the characters
 * of a string are cut between two characters only, and the record that holds the rest starts
 * with the flag of what follows; what follows the characters is cut anywhere.
 */
export function sst(entries: readonly SstEntry[], options: SstOptions = {}): Uint8Array[] {
  const max = options.maxRecord ?? 8224;
  if (max < 16) throw new Error('a record of fewer than 16 bytes cannot hold a string and its first character');
  const records: Uint8Array[] = [];
  let current = new Writer().u32(options.total ?? entries.length).u32(options.declared ?? entries.length);
  let limit = max;
  let first = true;
  const flush = (): void => {
    records.push(record(first ? REC.SST : REC.CONTINUE, current.done()));
    first = false;
    current = new Writer();
    limit = max;
  };
  const room = () => limit - current.length;

  for (const entry of entries) {
    const pieces = entry.pieces.map(pieceOf);
    if (pieces.length === 0) pieces.push({ text: '', wide: false });
    const length = entry.declaredLength ?? pieces.reduce((sum, piece) => sum + piece.text.length, 0);
    const runs = entry.runs ?? 0;
    const extended = entry.extended ?? 0;
    const head = new Writer().u16(length).u8((pieces[0]!.wide ? 1 : 0) | (runs > 0 ? 0x08 : 0) | (extended > 0 ? 0x04 : 0));
    if (runs > 0) head.u16(runs);
    if (extended > 0) head.u32(extended);
    const headBytes = head.done();
    const width = pieces[0]!.wide ? 2 : 1;
    const firstBytes = pieces[0]!.text.length * width;

    if (pieces.length > 1) {
      // Every piece but the last ends its record exactly.
      if (room() < headBytes.length + firstBytes) flush();
      limit = current.length + headBytes.length + firstBytes;
      current.raw(headBytes).raw(characters(pieces[0]!.text, pieces[0]!.wide));
      for (let k = 1; k < pieces.length; k++) {
        const piece = pieces[k]!;
        flush();
        limit = k + 1 < pieces.length ? 1 + piece.text.length * (piece.wide ? 2 : 1) : max;
        if (limit > max) throw new Error('a piece of a string is longer than a record');
        current.u8(piece.wide ? 1 : 0).raw(characters(piece.text, piece.wide));
      }
    } else {
      if (room() < headBytes.length + width) flush();
      current.raw(headBytes);
      const text = pieces[0]!.text;
      let at = 0;
      while (at < text.length) {
        const take = Math.min(text.length - at, Math.floor(room() / width));
        current.raw(characters(text.slice(at, at + take), pieces[0]!.wide));
        at += take;
        if (at < text.length) {
          flush();
          current.u8(pieces[0]!.wide ? 1 : 0);
        }
      }
    }

    let trailing = runs * 4 + extended;
    if (room() < trailing) flush();
    while (trailing > 0) {
      const take = Math.min(trailing, room());
      current.raw(new Uint8Array(take).fill(0x55));
      trailing -= take;
      if (trailing > 0) flush();
    }
  }
  flush();

  if (options.cut !== undefined && options.cut > 0) {
    const last = records[records.length - 1]!;
    if (options.cut >= last.length - 4) throw new Error('the cut takes the whole last record');
    records[records.length - 1] = record(last[0]! | (last[1]! << 8), last.subarray(4, last.length - options.cut));
  }
  return records;
}

/** A STRING record, and the CONTINUE records of a text that does not fit one record. */
export function stringRecords(pieces: readonly PieceInput[]): Uint8Array[] {
  const list = pieces.map(pieceOf);
  if (list.length === 0) list.push({ text: '', wide: false });
  const length = list.reduce((sum, piece) => sum + piece.text.length, 0);
  const out = [record(REC.STRING, new Writer().u16(length).u8(list[0]!.wide ? 1 : 0).raw(characters(list[0]!.text, list[0]!.wide)).done())];
  for (let k = 1; k < list.length; k++) {
    out.push(record(REC.CONTINUE, new Writer().u8(list[k]!.wide ? 1 : 0).raw(characters(list[k]!.text, list[k]!.wide)).done()));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The cells

/** A LABELSST record: a text cell that names an entry of the shared-string table. */
export function labelSst(row: number, column: number, xfIndex: number, index: number): Uint8Array {
  return record(REC.LABELSST, new Writer().u16(row).u16(column).u16(xfIndex).u32(index).done());
}

/** A LABEL record: a text cell that holds its text. */
export function label(row: number, column: number, xfIndex: number, text: string): Uint8Array {
  return record(REC.LABEL, new Writer().u16(row).u16(column).u16(xfIndex).raw(unicodeString(text)).done());
}

/**
 * An RSTRING record: a text cell whose string may carry formatting runs and phonetic data. The
 * length is in two bytes, then the flag, then the number of runs (two bytes) when the flag says
 * the string is rich and the size of the phonetic data (four bytes) when the flag says it has
 * some, then the characters, then the runs (four bytes each) and the phonetic data. The runs and
 * the phonetic data are never part of the text.
 */
export function rstring(
  row: number, column: number, xfIndex: number, text: string,
  options: { readonly runs?: number; readonly extended?: number; readonly wide?: boolean } = {},
): Uint8Array {
  const wide = options.wide ?? needsWide(text);
  const runs = options.runs ?? 0;
  const extended = options.extended ?? 0;
  const out = new Writer().u16(row).u16(column).u16(xfIndex).u16(text.length)
    .u8((wide ? 1 : 0) | (runs > 0 ? 0x08 : 0) | (extended > 0 ? 0x04 : 0));
  if (runs > 0) out.u16(runs);
  if (extended > 0) out.u32(extended);
  out.raw(characters(text, wide));
  for (let k = 0; k < runs * 4 + extended; k++) out.u8(0x55);
  return record(REC.RSTRING, out.done());
}

/** An RK record: a number cell whose value is an RK value. */
export function rk(row: number, column: number, xfIndex: number, value: number): Uint8Array {
  return record(REC.RK, new Writer().u16(row).u16(column).u16(xfIndex).u32(value).done());
}

/** A MULRK record: one RK cell a column. `last` is written as it is given, so a test can write a wrong one. */
export function mulRk(
  row: number, first: number, cells: readonly { readonly xf: number; readonly rk: number }[], last: number = first + cells.length - 1,
): Uint8Array {
  const out = new Writer().u16(row).u16(first);
  for (const cell of cells) out.u16(cell.xf).u32(cell.rk);
  return record(REC.MULRK, out.u16(last).done());
}

/** A NUMBER record: a number cell whose value is a double. */
export function number(row: number, column: number, xfIndex: number, value: number): Uint8Array {
  return record(REC.NUMBER, new Writer().u16(row).u16(column).u16(xfIndex).f64(value).done());
}

/** What a FORMULA record's cached result is. */
export type FormulaResult =
  | { readonly kind: 'number'; readonly value: number }
  /** The text is in the STRING record that follows. */
  | { readonly kind: 'string' }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'error'; readonly code: number }
  /** An empty text, with no STRING record. */
  | { readonly kind: 'empty' };

/**
 * A FORMULA record: the cell, its format, the cached result, the flags, a counter, the length of
 * the tokens, the tokens themselves, and what follows them (the values of its arrays, `extra`).
 * Nothing here is ever calculated: the tokens are bytes.
 */
export function formula(
  row: number, column: number, xfIndex: number, result: FormulaResult, tokens: ArrayLike<number>, shared = false,
  extra: ArrayLike<number> = [],
): Uint8Array {
  const out = new Writer().u16(row).u16(column).u16(xfIndex);
  if (result.kind === 'number') {
    out.f64(result.value);
  } else {
    const kind = result.kind === 'string' ? 0 : result.kind === 'boolean' ? 1 : result.kind === 'error' ? 2 : 3;
    const held = result.kind === 'boolean' ? (result.value ? 1 : 0) : result.kind === 'error' ? result.code : 0;
    // Byte 0 says what the result is, byte 2 holds it, and the last two bytes are 0xFFFF.
    out.u8(kind).u8(0).u8(held).u8(0).u16(0).u16(0xffff);
  }
  out.u16(shared ? 0x0008 : 0).u32(0).u16(tokens.length).raw(tokens).raw(extra);
  return record(REC.FORMULA, out.done());
}

/** The tokens of a shared formula's follower: one PtgExp, which names the cell that holds the shared formula. */
export function ptgExp(row: number, column: number): number[] {
  return [0x01, row & 0xff, row >>> 8, column & 0xff, column >>> 8];
}

/** A SHRFMLA record: the cells of a shared formula, its tokens, and what follows them. */
export function shrfmla(
  firstRow: number, lastRow: number, firstColumn: number, lastColumn: number, tokens: ArrayLike<number>, extra: ArrayLike<number> = [],
): Uint8Array {
  return record(REC.SHRFMLA, new Writer()
    .u16(firstRow).u16(lastRow).u8(firstColumn).u8(lastColumn).u16(0).u16(tokens.length).raw(tokens).raw(extra).done());
}

/** An ARRAY record ([MS-XLS] 2.4.4): the cells of an array formula, the flags, four unused bytes, its tokens and what follows them. */
export function arrayRecord(
  firstRow: number, lastRow: number, firstColumn: number, lastColumn: number, tokens: ArrayLike<number>, extra: ArrayLike<number> = [],
): Uint8Array {
  return record(REC.ARRAY, new Writer()
    .u16(firstRow).u16(lastRow).u8(firstColumn).u8(lastColumn).u16(0).u32(0).u16(tokens.length).raw(tokens).raw(extra).done());
}

/**
 * A TABLE record ([MS-XLS] 2.4.319): the cells of a data table, the flags (0x04 a row input,
 * 0x08 two inputs, 0x10 the first input deleted, 0x20 the second), a reserved byte, then the row
 * and the column of the first input and of the second.
 */
export function tableRecord(
  firstRow: number, lastRow: number, firstColumn: number, lastColumn: number, flags: number,
  inputs: readonly [number, number, number, number],
): Uint8Array {
  const out = new Writer().u16(firstRow).u16(lastRow).u8(firstColumn).u8(lastColumn).u8(flags).u8(0);
  for (const value of inputs) out.u16(value);
  return record(REC.TABLE, out.done());
}

/** A BOOLERR record: a cell that holds true or false, or an error code. */
export function boolErr(row: number, column: number, xfIndex: number, value: number, isError: boolean): Uint8Array {
  return record(REC.BOOLERR, new Writer().u16(row).u16(column).u16(xfIndex).u8(value).u8(isError ? 1 : 0).done());
}

/** A BLANK record: an empty cell with a format. */
export function blank(row: number, column: number, xfIndex: number): Uint8Array {
  return record(REC.BLANK, new Writer().u16(row).u16(column).u16(xfIndex).done());
}

/** A MULBLANK record: one empty cell with a format a column. `last` is written as it is given, so a test can write a wrong one. */
export function mulBlank(row: number, first: number, formats: readonly number[], last: number = first + formats.length - 1): Uint8Array {
  const out = new Writer().u16(row).u16(first);
  for (const formatIndex of formats) out.u16(formatIndex);
  return record(REC.MULBLANK, out.u16(last).done());
}

/** A MERGEDCELLS record: its ranges, each first row, last row, first column, last column. */
export function mergedCells(ranges: readonly (readonly [number, number, number, number])[]): Uint8Array {
  const out = new Writer().u16(ranges.length);
  for (const [firstRow, lastRow, firstColumn, lastColumn] of ranges) out.u16(firstRow).u16(lastRow).u16(firstColumn).u16(lastColumn);
  return record(REC.MERGEDCELLS, out.done());
}

/**
 * An RK value ([MS-XLS] 2.5.122) in each of its four encodings: a whole number or the high thirty
 * bits of a double, each with or without the hundredths flag.
 */
export function rkValue(options: { readonly whole?: number; readonly number?: number; readonly hundredths?: boolean }): number {
  const flag = options.hundredths ? 1 : 0;
  if (options.whole !== undefined) return (((options.whole << 2) | 0x02 | flag) >>> 0);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, options.number ?? 0, true);
  return ((view.getUint32(4, true) & 0xfffffffc) | flag) >>> 0;
}

// ---------------------------------------------------------------------------
// The stream and the container

/** One sheet of the workbook. */
export interface SheetSpec {
  readonly name: string;
  /** The kind BOUNDSHEET names: 0 a worksheet (the default), 1 a macro sheet, 2 a chart sheet, 6 a Visual Basic module. */
  readonly kind?: number;
  /** The substream the sheet's BOF opens (0x0010, a worksheet, by default). */
  readonly substream?: number;
  /** The records between the sheet's BOF and its EOF. */
  readonly records?: readonly Uint8Array[];
  /** Where BOUNDSHEET says the sheet starts, instead of where it really does. */
  readonly position?: number;
  /**
   * A BOUNDSHEET record made by hand, written instead of the one this writer makes. The position
   * the record must carry is passed in (the test writes the rest: a name of its own, a name whose
   * characters do not fit the record).
   */
  readonly boundsheet?: (position: number) => Uint8Array;
}

export interface WorkbookSpec {
  readonly sheets: readonly SheetSpec[];
  /** The records of the globals before the BOUNDSHEET records (a FILEPASS comes here). */
  readonly before?: readonly Uint8Array[];
  /** The records of the globals after the BOUNDSHEET records (the style tables, the shared strings). */
  readonly after?: readonly Uint8Array[];
  /** The version the first BOF names: 0x0600 (BIFF8) by default, 0x0500 for BIFF5. */
  readonly version?: number;
  /** The substream the first BOF opens (0x0005, the globals, by default). */
  readonly first?: number;
  /** The record that replaces the first BOF. */
  readonly firstRecord?: Uint8Array;
  /** Whether the globals end with an EOF record (they do by default). */
  readonly globalsEof?: boolean;
  /** Whether each sheet ends with an EOF record (they do by default). */
  readonly sheetEof?: boolean;
  /** Bytes appended to the stream after the last record. */
  readonly tail?: Uint8Array;
}

/** The BOUNDSHEET record of a sheet: the one a test made by hand, or the one this writer makes. */
function sheetRecord(sheet: SheetSpec, position: number): Uint8Array {
  return sheet.boundsheet ? sheet.boundsheet(position) : boundsheet(position, sheet.name, sheet.kind ?? 0);
}

/** Where each sheet's BOF starts in the stream `workbookStream(spec)` writes. */
export function sheetPositions(spec: WorkbookSpec): number[] {
  const first = spec.firstRecord ?? bof(spec.first ?? 0x0005, spec.version ?? 0x0600);
  const starts: number[] = [];
  let length = first.length;
  for (const part of spec.before ?? []) length += part.length;
  for (const sheet of spec.sheets) length += sheetRecord(sheet, 0).length;
  for (const part of spec.after ?? []) length += part.length;
  if (spec.globalsEof !== false) length += 4;
  for (const sheet of spec.sheets) {
    starts.push(length);
    length += bof(sheet.substream ?? 0x0010).length;
    for (const part of sheet.records ?? []) length += part.length;
    if (spec.sheetEof !== false) length += 4;
  }
  return starts;
}

/** The `Workbook` stream of a workbook: the globals, then one substream per sheet. */
export function workbookStream(spec: WorkbookSpec): Uint8Array {
  const first = spec.firstRecord ?? bof(spec.first ?? 0x0005, spec.version ?? 0x0600);
  const sheetStarts = sheetPositions(spec);

  const out = new Writer().raw(first);
  for (const part of spec.before ?? []) out.raw(part);
  spec.sheets.forEach((sheet, index) => out.raw(sheetRecord(sheet, sheet.position ?? sheetStarts[index]!)));
  for (const part of spec.after ?? []) out.raw(part);
  if (spec.globalsEof !== false) out.raw(eof());
  for (const sheet of spec.sheets) {
    out.raw(bof(sheet.substream ?? 0x0010));
    for (const part of sheet.records ?? []) out.raw(part);
    if (spec.sheetEof !== false) out.raw(eof());
  }
  if (spec.tail !== undefined) out.raw(spec.tail);
  return out.done();
}

export interface XlsFileSpec extends WorkbookSpec {
  /** The name of the workbook stream: `Workbook` by default, `Book` for a BIFF5 file. */
  readonly stream?: string;
  /** The other streams of the container. */
  readonly streams?: readonly StreamSpec[];
  /** Storages, filler entries, a FAT cycle, a broken header. */
  readonly container?: ContainerOptions;
}

/** A whole XLS file: the workbook stream and the other streams, in a Compound File container. */
export function buildXls(spec: XlsFileSpec): Uint8Array {
  return buildContainer(
    [{ name: spec.stream ?? 'Workbook', data: workbookStream(spec) }, ...(spec.streams ?? [])],
    spec.container ?? {},
  );
}
