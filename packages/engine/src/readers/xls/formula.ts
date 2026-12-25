// The formulas of an XLS file, read as text, as Excel shows them (Stage 14 Part E; the owner's
// answer of 2026-12-24, 14.63: "An XLS formula is read as text, as Excel shows it ("SUM(A1:A5)"),
// with the names of its sheets and of its defined names and with the values of its arrays. This
// replaces the part of 14.5 that compares an XLS formula as its tokens. Nothing is calculated.").
//
// An XLS file stores a formula as tokens in reverse Polish order ([MS-XLS] 2.5.198): "SUM(A1:A5)"
// is an area token, then a function token that takes one argument. The text is put together on a
// stack, one token at a time from left to right: an operand pushes its text, an operator takes its
// operands off and pushes the text they make, and a function takes off its arguments. Nothing here
// calls itself, so the work and the stack grow with the number of tokens and with nothing else.
//
// The text is written as Excel shows it, with no "=": commas between the arguments, "{1,2;3,4}"
// for an array, a quote doubled inside a text ("a""b"), TRUE and FALSE, the error names (#REF!,
// #N/A, ...), and the intersection as one space. A reference has a "$" where its token says it is
// absolute; a whole column is "A:A" and a whole row "$1:$1", as LibreOffice writes them (measured:
// a column when both rows are absolute, a row when the four parts are absolute). Parentheses are
// written only where the file stores a parenthesis token, and the spaces the user typed (a space
// token) are left out. A number is written with 15 significant digits, as Excel and LibreOffice
// show it, in plain digits from 1E-14 to below 1E+15 and for a whole number below 2^53, and with
// an exponent of at least two digits otherwise ("1E+21", "1.5E-16").
//
// What a formula names:
// - a sheet of this workbook, by its name, quoted when Excel quotes it ("'My Sheet'!A1",
//   "Jan:Mar!A1"); a deleted sheet is "#REF!" ("#REF!A1");
// - another workbook, by its file name, as the XLSX reader writes it (14.69): the virtual path of
//   its SUPBOOK record after its last separator, "[Budget.xls]Sheet1!A1", and the whole name in
//   quotes when it needs them ("'[My Budget.xls]Sheet 1'!A1"); the linked file is never opened;
// - a defined name by its name, and a built-in name as Excel shows it ("Print_Area");
// - a function by the name the specification's table gives its number (functions.ts), with the
//   number of arguments the table fixes; an add-in's function and a newer function by the name the
//   file stores ("EOMONTH", "_xlfn.IFERROR").
//
// A shared formula (a SHRFMLA record) counts its relative references from the cell: a reference
// past the edge of the sheet comes back from the other side ([MS-XLS] 2.5.198.111), as
// LibreOffice shows it. An array formula (an ARRAY record) is "{SUM(...)}" in every cell of its
// range, and a data table (a TABLE record) is "{TABLE(A1,B1)}", as Excel shows them.
//
// Nothing is guessed. A formula is read only when every token is one this reader knows, in a place
// it may be: an unknown token, a token cut short, a function the table does not name or with
// another number of arguments, a stack that does not end with one text, a name or a sheet the file
// does not hold, and a reference whose meaning is not certain (a relative reference that is not
// counted from the cell in a shared formula, which the specification forbids) keep the formula as
// its tokens, in lowercase hexadecimal, exactly as before 14.63. Nothing here refuses a file as
// damaged: a record this reader cannot follow only keeps the formulas that use it as their tokens.
//
// The bound: the text of a formula can be far longer than its tokens (one token names a sheet whose
// name may be 65,535 characters long), so each formula's text is counted BEFORE it is built, in one
// budget for the whole file against LIMITS.zipUnpackedBytes; a file over it is refused as unsafe,
// with that text not built. A text kept as tokens counts too, and so does a text used again. The
// bytes each walk of the tokens may read count in the same budget, before the walk: a shared
// formula is walked again for every cell that follows it, and its tokens may write no character
// (spaces), so the time of a file grows with the budget and not with its cells times its tokens.
// The texts of the sheets, the names and the workbooks a formula uses are built once each.
//
// The records a formula needs may go on into CONTINUE records ([MS-XLS] 2.4.58): their bytes are
// read as one run, and where the characters of a text go on into the next record, that record
// starts with the flag that says how wide the rest of them are, as for the shared strings.

import { LIMITS } from '../../model/limits.ts';
import { unsafe } from '../refusal.ts';
import { needsQuotes } from '../xlsx/links.ts';
import type { FormulaBudget } from '../xlsx/sharedFormula.ts';
import { FUNCTIONS } from './functions.ts';
import { Stream } from './records.ts';
import { decode, type Segment } from './strings.ts';

/** Thrown inside the reading of one formula when the formula is kept as its tokens; never leaves this file. */
class Unreadable {}
const FAIL = new Unreadable();

/** The bytes of one record and of the CONTINUE records after it, read as one run. */
export class Joined {
  readonly bytes: Uint8Array;
  /** Where the data of each CONTINUE record starts in `bytes`, in order. */
  private readonly cuts: readonly number[];
  private readonly stream: Stream;

  constructor(source: Stream, segments: readonly Segment[]) {
    if (segments.length === 1) {
      const only = segments[0]!;
      this.bytes = source.bytes.subarray(only.at, only.at + only.length);
      this.cuts = [];
    } else {
      let total = 0;
      for (const segment of segments) total += segment.length;
      const bytes = new Uint8Array(total);
      const cuts: number[] = [];
      let at = 0;
      segments.forEach((segment, index) => {
        if (index > 0) cuts.push(at);
        bytes.set(source.bytes.subarray(segment.at, segment.at + segment.length), at);
        at += segment.length;
      });
      this.bytes = bytes;
      this.cuts = cuts;
    }
    this.stream = new Stream(this.bytes);
  }

  get length(): number {
    return this.bytes.length;
  }

  u8(at: number): number {
    if (at < 0 || at >= this.bytes.length) throw FAIL;
    return this.bytes[at]!;
  }

  u16(at: number): number {
    if (at < 0 || at + 2 > this.bytes.length) throw FAIL;
    return this.bytes[at]! | (this.bytes[at + 1]! << 8);
  }

  u32(at: number): number {
    if (at < 0 || at + 4 > this.bytes.length) throw FAIL;
    return this.stream.u32(at);
  }

  f64(at: number): number {
    if (at < 0 || at + 8 > this.bytes.length) throw FAIL;
    return this.stream.f64(at);
  }

  /**
   * `count` characters from `at`, one byte each or two: where they go on into a CONTINUE record,
   * that record starts with the flag of the characters that follow (0: one byte each, 1: two). A
   * character is never cut in two.
   */
  chars(at: number, count: number, wide: boolean): { readonly text: string; readonly end: number } {
    const parts: string[] = [];
    let cut = 0;
    // A record that starts where the characters start starts with their flag too.
    while (cut < this.cuts.length && this.cuts[cut]! < at) cut++;
    let remaining = count;
    while (remaining > 0) {
      const limit = cut < this.cuts.length ? this.cuts[cut]! : this.bytes.length;
      const width = wide ? 2 : 1;
      const take = Math.min(remaining, Math.floor((limit - at) / width));
      if (take > 0) {
        parts.push(decode(this.stream, at, take, wide));
        at += take * width;
        remaining -= take;
      }
      if (remaining === 0) break;
      if (at !== limit || cut >= this.cuts.length) throw FAIL;
      while (cut < this.cuts.length && this.cuts[cut] === at) cut++;
      const flag = this.u8(at);
      if (flag !== 0 && flag !== 1) throw FAIL;
      wide = flag === 1;
      at++;
    }
    return { text: parts.length === 1 ? parts[0]! : parts.join(''), end: at };
  }
}

/** What a formula's text is put together from: its length, or its text. */
interface Out<T> {
  leaf(text: string): T;
  join(parts: readonly T[]): T;
}

const LENGTH: Out<number> = {
  leaf: (text) => text.length,
  join: (parts) => {
    let sum = 0;
    for (const part of parts) sum += part;
    return sum;
  },
};

const TEXT: Out<string> = {
  leaf: (text) => text,
  // Joined with "+", which the engine keeps as a rope and flattens once, so a formula nested deep
  // costs no copy of its text at each level.
  join: (parts) => {
    let text = '';
    for (const part of parts) text += part;
    return text;
  },
};

/** The errors a formula can hold ([MS-XLS] 2.5.10, BErr), by the name Excel shows. */
const ERRORS: Readonly<Record<number, string>> = {
  0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!',
  0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A', 0x2b: '#GETTING_DATA',
};

/** The binary operators, by token ([MS-XLS] 2.5.198.25): the intersection is one space, the union a comma. */
const BINARY: readonly (string | undefined)[] = [
  undefined, undefined, undefined, '+', '-', '*', '/', '^', '&', '<', '<=', '=', '>=', '>', '<>', ' ', ',', ':',
];

/** The built-in names ([MS-XLS] 2.4.150, Lbl), by the index a built-in name of one character stores. */
const BUILT_IN_NAMES: readonly string[] = [
  'Consolidate_Area', 'Auto_Open', 'Auto_Close', 'Extract', 'Database', 'Criteria', 'Print_Area',
  'Print_Titles', 'Recorder', 'Data_Form', 'Auto_Activate', 'Auto_Deactivate', 'Sheet_Title', '_FilterDatabase',
];

/** The last row and the last column of a BIFF8 sheet, counted from 0. */
const LAST_ROW = 0xffff;
const LAST_COLUMN = 0xff;

/** The column's letters: 0 is A, 255 is IV. */
function columnName(column: number): string {
  return column < 26 ? String.fromCharCode(65 + column)
    : String.fromCharCode(64 + Math.floor(column / 26), 65 + (column % 26));
}

function cellText(row: number, column: number, rowAbsolute: boolean, columnAbsolute: boolean): string {
  return `${columnAbsolute ? '$' : ''}${columnName(column)}${rowAbsolute ? '$' : ''}${row + 1}`;
}

/** A corner of a reference: its row and column on the sheet, and whether each is absolute. */
interface Corner {
  readonly row: number;
  readonly column: number;
  readonly rowAbsolute: boolean;
  readonly columnAbsolute: boolean;
}

/**
 * An area's text. LibreOffice writes a whole row as "$1:$1" when the area holds every column and
 * its four parts are absolute, and a whole column as "A:A" when it holds every row and its two
 * rows are absolute (measured, round 8); anything else is its two corners. An area whose corners
 * are the wrong way round is not one Excel writes, and is not read.
 */
function areaText(first: Corner, last: Corner): string {
  if (first.row > last.row || first.column > last.column) throw FAIL;
  if (first.column === 0 && last.column === LAST_COLUMN && first.rowAbsolute && last.rowAbsolute
    && first.columnAbsolute && last.columnAbsolute) {
    return `$${first.row + 1}:$${last.row + 1}`;
  }
  if (first.row === 0 && last.row === LAST_ROW && first.rowAbsolute && last.rowAbsolute) {
    return `${first.columnAbsolute ? '$' : ''}${columnName(first.column)}:${last.columnAbsolute ? '$' : ''}${columnName(last.column)}`;
  }
  return `${cellText(first.row, first.column, first.rowAbsolute, first.columnAbsolute)}:${cellText(last.row, last.column, last.rowAbsolute, last.columnAbsolute)}`;
}

/**
 * A number, as Excel and LibreOffice show it in a formula: 15 significant digits, in plain digits
 * when its exponent is from -14 to 14 and for a whole number below 2^53 (LibreOffice writes those
 * whole), and otherwise with an exponent of at least two digits, as Excel writes one ("1E+21").
 */
export function numberText(value: number): string {
  // Not a number, an infinity and a number below the smallest Excel holds (a subnormal double) are
  // no number Excel shows, and are not written as some other number.
  if (!Number.isFinite(value) || (value !== 0 && Math.abs(value) < 2.2250738585072014e-308)) throw FAIL;
  if (Object.is(value, -0)) return '-0';
  if (Number.isInteger(value) && Math.abs(value) < 2 ** 53) return String(value);
  const [mantissa, power] = value.toExponential(14).split('e') as [string, string];
  const negative = mantissa.startsWith('-');
  const digits = mantissa.replace('-', '').replace('.', '').replace(/0+$/, '');
  const exponent = Number(power);
  let text: string;
  if (exponent > -15 && exponent < 15) {
    if (exponent >= 0) {
      const whole = digits.length > exponent + 1 ? digits.slice(0, exponent + 1) : digits.padEnd(exponent + 1, '0');
      const fraction = digits.slice(exponent + 1);
      text = fraction === '' ? whole : `${whole}.${fraction}`;
    } else {
      text = `0.${'0'.repeat(-exponent - 1)}${digits}`;
    }
  } else {
    text = `${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ''}E${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  }
  return negative ? `-${text}` : text;
}

const quotedText = (text: string): string => `"${text.replaceAll('"', '""')}"`;

const isLetter = (c: string): boolean => /\p{L}/u.test(c);
const isDigit = (c: string): boolean => /\p{Nd}/u.test(c);

/**
 * Whether Excel writes a sheet's name in quotes ("'My Sheet'!A1"), as Apache POI's
 * SheetNameFormatter models it: a name that starts with a digit, holds a character that is not a
 * letter, a digit, "." or "_", looks like a cell of an XLS sheet ("A1", "IV65536"), is TRUE or
 * FALSE, or starts like a reference in R1C1 form ("R", "R2", "RC", "RC1", "C", "C3").
 */
export function sheetNeedsQuotes(name: string): boolean {
  if (name === '') return false;
  if (isDigit(name[0]!)) return true;
  for (let i = 0; i < name.length; i++) {
    const c = name[i]!;
    if (!isLetter(c) && !isDigit(c) && c !== '.' && c !== '_') return true;
  }
  const cell = /^([A-Za-z]+)([0-9]+)$/.exec(name);
  if (cell !== null) {
    const letters = cell[1]!.toUpperCase();
    const digits = cell[2]!.replace(/^0+/, '');
    const columnFits = letters.length < 2 || (letters.length === 2 && letters <= 'IV');
    const rowFits = digits !== '' && digits.length <= 5 && Number(digits) <= LAST_ROW + 1;
    if (columnFits && rowFits) return true;
  }
  const upper = name.toUpperCase();
  if (upper === 'TRUE' || upper === 'FALSE') return true;
  const first = name[0]!;
  if (first === 'R' || first === 'r') {
    if (name.length === 1) return true;
    const second = name[1]!;
    if (second === 'C' || second === 'c') return name.length === 2 || isDigit(name[2]!);
    return isDigit(second);
  }
  if (first === 'C' || first === 'c') return name.length === 1 || isDigit(name[1]!);
  return false;
}

const doubled = (name: string): string => name.replaceAll("'", "''");

/** One XTI ([MS-XLS] 2.5.344): a supporting link and the first and last sheet it names. */
interface Xti {
  readonly book: number;
  readonly first: number;
  readonly last: number;
}

/** A defined name ([MS-XLS] 2.4.150): its text, the sheet it is local to (a BOUNDSHEET index, null for the workbook), and its text with that sheet. */
interface DefinedName {
  readonly text: string;
  readonly scope: number | null;
  withSheet?: string;
}

/** A supporting link ([MS-XLS] 2.4.271): this workbook, an add-in, another workbook, or one this reader does not follow. */
type Book =
  | { readonly kind: 'self'; readonly names: readonly Segment[][] }
  | { readonly kind: 'addin'; readonly names: readonly Segment[][] }
  | { readonly kind: 'other'; readonly file: string; readonly sheets: readonly string[]; readonly names: readonly Segment[][] }
  | { readonly kind: 'unknown' };

/** The records of the workbook globals a formula may use, kept by where they are and read when a formula first needs them. */
export class FormulaLinks {
  private readonly stream: Stream;
  /** The name of every sheet BOUNDSHEET names, in order (a module's too); undefined for one whose name cannot be read. */
  private readonly sheetNames: (string | undefined)[] = [];
  private readonly nameRecords: Segment[][] = [];
  private readonly bookRecords: { readonly segments: Segment[]; readonly names: Segment[][] }[] = [];
  private readonly externSheets: Segment[][] = [];
  private names: (DefinedName | null)[] | undefined;
  private books: Book[] | undefined;
  private xtis: (Xti | undefined)[] | undefined;
  /** The text before a reference's "!" for each sheet range, built once ("Jan:Mar!"); null when it cannot be read. */
  private readonly prefixes = new Map<string, string | null>();
  /** The text of each external name, built once; null when it cannot be read. */
  private readonly externNames = new Map<string, string | null>();

  constructor(stream: Stream) {
    this.stream = stream;
  }

  sheet(name: string | undefined): void {
    this.sheetNames.push(name);
  }

  name(segments: Segment[]): void {
    this.nameRecords.push(segments);
  }

  book(segments: Segment[]): void {
    this.bookRecords.push({ segments, names: [] });
  }

  /** An EXTERNNAME record belongs to the SUPBOOK record before it. */
  externName(segments: Segment[]): void {
    this.bookRecords[this.bookRecords.length - 1]?.names.push(segments);
  }

  externSheet(segments: Segment[]): void {
    this.externSheets.push(segments);
  }

  /** The defined name a PtgName names (1-based) or a PtgNameX of this workbook names. */
  private nameAt(index: number): DefinedName {
    if (this.names === undefined) this.readNames();
    const name = this.names![index - 1];
    if (name === undefined || name === null) throw FAIL;
    return name;
  }

  /** A name local to another sheet, with that sheet, as LibreOffice shows it ("Jan!Local"), built once. */
  private withSheet(name: DefinedName): string {
    if (name.withSheet === undefined) name.withSheet = `${this.sheetPrefix(name.scope!, name.scope!)}${name.text}`;
    return name.withSheet;
  }

  /** The text of the defined name a PtgName names (1-based), with its sheet when it is local to another sheet. */
  definedName(index: number, sheet: number): string {
    const name = this.nameAt(index);
    return name.scope === null || name.scope === sheet ? name.text : this.withSheet(name);
  }

  /**
   * The text of the name a PtgNameX names: one of this workbook, an add-in's function, or a name in
   * another workbook. [MS-XLS] 2.5.198.77 counts the name among the EXTERNNAME records after the
   * SUPBOOK; for this workbook's own link, which has none, LibreOffice and Apache POI count it among
   * the defined names, and so does this reader, only where the two read it the same way: a name of
   * the workbook with no sheet named, and a name local to the sheet the link names when that is
   * another sheet ("Jan!Local"). A link of this workbook that has EXTERNNAME records is not followed.
   */
  externalName(ixti: number, index: number, sheet: number): string {
    const xti = this.xti(ixti);
    const book = this.bookOf(xti.book);
    if (book.kind === 'self') {
      if (book.names.length > 0) throw FAIL;
      const name = this.nameAt(index);
      if (xti.first === 0xfffe && xti.last === 0xfffe && name.scope === null) return name.text;
      if (xti.first === xti.last && name.scope === xti.first && name.scope !== sheet) return this.withSheet(name);
      throw FAIL;
    }
    // An add-in's function and a name of another workbook are named with no sheet.
    if (xti.first !== 0xfffe || xti.last !== 0xfffe) throw FAIL;
    if (book.kind === 'addin') return this.externNameText(xti.book, book.names, index, false);
    if (book.kind === 'other') {
      // A name of another workbook, as the XLSX reader writes "[1]!Total" (14.69): "[Budget.xls]!Total".
      const key = `n${xti.book}:${index}`;
      let text = this.prefixes.get(key);
      if (text === undefined) {
        const name = this.externNameText(xti.book, book.names, index, true);
        text = needsQuotes(book.file) ? `'[${doubled(book.file)}]'!${name}` : `[${book.file}]!${name}`;
        this.prefixes.set(key, text);
      }
      if (text === null) throw FAIL;
      return text;
    }
    throw FAIL;
  }

  /** The text before a reference's "!" for the XTI a three-dimensional token names, with the "!". */
  prefix(ixti: number): string {
    const xti = this.xti(ixti);
    const book = this.bookOf(xti.book);
    if (book.kind === 'self') return this.sheetPrefix(xti.first, xti.last);
    if (book.kind !== 'other') throw FAIL;
    const key = `${xti.book}:${xti.first}:${xti.last}`;
    let text = this.prefixes.get(key);
    if (text === undefined) {
      text = null;
      // One sheet of another workbook; Excel writes no other kind of reference to one.
      if (xti.first === xti.last && xti.first < book.sheets.length) {
        const sheet = book.sheets[xti.first]!;
        text = needsQuotes(book.file) || sheetNeedsQuotes(sheet)
          ? `'[${doubled(book.file)}]${doubled(sheet)}'!`
          : `[${book.file}]${sheet}!`;
      }
      this.prefixes.set(key, text);
    }
    if (text === null) throw FAIL;
    return text;
  }

  /** "Jan!", "Jan:Mar!", "'My Sheet'!", or "#REF!" for a deleted sheet, for this workbook's sheets `first` to `last`. */
  private sheetPrefix(first: number, last: number): string {
    const key = `s:${first}:${last}`;
    let text = this.prefixes.get(key);
    if (text === undefined) {
      text = null;
      if (first === 0xffff || last === 0xffff) {
        // What Excel shows for a sheet that was deleted: "#REF!A1".
        text = '#REF!';
      } else if (first <= last && last < this.sheetNames.length) {
        const a = this.sheetNames[first];
        const b = this.sheetNames[last];
        if (a !== undefined && b !== undefined && a !== '' && b !== '') {
          const quoted = sheetNeedsQuotes(a) || (first !== last && sheetNeedsQuotes(b));
          const range = first === last ? (quoted ? doubled(a) : a) : (quoted ? `${doubled(a)}:${doubled(b)}` : `${a}:${b}`);
          text = quoted ? `'${range}'!` : `${range}!`;
        }
      }
      this.prefixes.set(key, text);
    }
    if (text === null) throw FAIL;
    return text;
  }

  private xti(ixti: number): Xti {
    if (this.xtis === undefined) this.readXtis();
    const xti = this.xtis![ixti];
    if (xti === undefined) throw FAIL;
    return xti;
  }

  private bookOf(index: number): Book {
    if (this.books === undefined) this.books = this.bookRecords.map((record) => this.readBook(record.segments, record.names));
    const book = this.books[index];
    if (book === undefined) throw FAIL;
    return book;
  }

  /**
   * The EXTERNSHEET record ([MS-XLS] 2.4.106): the number of XTIs, then six bytes each. A file
   * with more than one has an order of its own (LibreOffice puts the later record's first), so
   * none of them is followed.
   */
  private readXtis(): void {
    const xtis: (Xti | undefined)[] = [];
    if (this.externSheets.length === 1) {
      const data = new Joined(this.stream, this.externSheets[0]!);
      if (data.length >= 2) {
        const count = data.u16(0);
        for (let k = 0; k < count && 2 + 6 * k + 6 <= data.length; k++) {
          const at = 2 + 6 * k;
          xtis.push({ book: data.u16(at), first: data.u16(at + 2), last: data.u16(at + 4) });
        }
      }
    }
    this.xtis = xtis;
  }

  /**
   * One SUPBOOK record ([MS-XLS] 2.4.271): four bytes for this workbook (0x0401) or an add-in
   * (0x3A01); otherwise the virtual path of another workbook and the names of its sheets. A
   * workbook with no sheet named, an unused link (" "), a same-sheet link ("\0") and a DDE or OLE
   * link are not followed. The file's name is what follows the path's last separator: a control
   * character of the path's grammar ([MS-XLS] 2.5.277), "/" or "\".
   */
  private readBook(segments: Segment[], names: Segment[][]): Book {
    try {
      const data = new Joined(this.stream, segments);
      const sheets = data.u16(0);
      const count = data.u16(2);
      if (data.length === 4) {
        if (count === 0x0401) return { kind: 'self', names };
        if (count === 0x3a01) return { kind: 'addin', names };
        return { kind: 'unknown' };
      }
      if (count < 1 || count > 0xff || sheets === 0) return { kind: 'unknown' };
      const path = data.chars(5, count, (data.u8(4) & 0x01) !== 0);
      if (path.text === ' ' || path.text === '\u0000') return { kind: 'unknown' };
      let cut = -1;
      for (let i = 0; i < path.text.length; i++) {
        const c = path.text.charCodeAt(i);
        if ((c >= 1 && c <= 8) || c === 0x2f || c === 0x5c) cut = i;
      }
      const file = path.text.slice(cut + 1);
      if (file === '' || /[[\]\u0000-\u001f]/.test(file)) return { kind: 'unknown' };
      const sheetNames: string[] = [];
      let at = path.end;
      for (let k = 0; k < sheets; k++) {
        const length = data.u16(at);
        const sheet = data.chars(at + 3, length, (data.u8(at + 2) & 0x01) !== 0);
        sheetNames.push(sheet.text);
        at = sheet.end;
      }
      return { kind: 'other', file, sheets: sheetNames, names };
    } catch (error) {
      if (error === FAIL) return { kind: 'unknown' };
      throw error;
    }
  }

  /**
   * The name of an EXTERNNAME record ([MS-XLS] 2.4.105): its flags, four bytes (for a name of
   * another workbook, the sheet it is local to and two reserved), then its name in one byte of
   * length, a flag and the characters. A built-in name, a DDE or OLE item and a name local to a
   * sheet of another workbook are not followed.
   */
  private externNameText(book: number, names: readonly Segment[][], index: number, other: boolean): string {
    const key = `${book}:${index}`;
    let text = this.externNames.get(key);
    if (text === undefined) {
      text = null;
      const segments = names[index - 1];
      if (segments !== undefined) {
        try {
          const data = new Joined(this.stream, segments);
          const flags = data.u16(0);
          // Every flag is 0 for a name and for an add-in's function ([MS-XLS] 2.4.105).
          if (flags === 0 && (!other || data.u16(2) === 0)) {
            const name = data.chars(8, data.u8(6), (data.u8(7) & 0x01) !== 0).text;
            if (name !== '') text = name;
          }
        } catch (error) {
          if (error !== FAIL) throw error;
        }
      }
      this.externNames.set(key, text);
    }
    if (text === null) throw FAIL;
    return text;
  }

  /**
   * The defined names ([MS-XLS] 2.4.150, Lbl): the flags, the shortcut key, the length of the
   * name, the length of its formula, two reserved bytes, the sheet it is local to (1-based, 0 for
   * the workbook), four lengths of texts, then the name (a flag and the characters). A built-in
   * name of one character is the index of its name; a built-in name of more is its name.
   */
  private readNames(): void {
    const names: (DefinedName | null)[] = [];
    for (const segments of this.nameRecords) {
      let name: DefinedName | null = null;
      try {
        const data = new Joined(this.stream, segments);
        const flags = data.u16(0);
        const length = data.u8(3);
        const itab = data.u16(8);
        const written = data.chars(15, length, (data.u8(14) & 0x01) !== 0).text;
        const text = (flags & 0x0020) !== 0 && length === 1 ? BUILT_IN_NAMES[written.charCodeAt(0)] : written;
        if (text !== undefined && text !== '') name = { text, scope: itab === 0 ? null : itab - 1 };
      } catch (error) {
        if (error !== FAIL) throw error;
      }
      names.push(name);
    }
    this.names = names;
  }
}

/** How a formula's references are read: as a cell's (absolute) or as a shared formula's (counted from the cell). */
type Mode = 'cell' | 'shared';

/** One formula to read: its tokens and what follows them (its arrays), and the cell it is read for. */
interface Formula {
  readonly data: Joined;
  readonly start: number;
  readonly end: number;
  readonly mode: Mode;
  /** The cell, counted from 0, and its sheet as a BOUNDSHEET index. */
  readonly row: number;
  readonly column: number;
  readonly sheet: number;
}

/** The text of one formula, or its length. Throws FAIL when the formula is kept as its tokens. */
function run<T>(f: Formula, links: FormulaLinks, out: Out<T>): T {
  const { data, end } = f;
  const stack: T[] = [];
  // Whether each entry of the stack is a name, which an add-in's or a newer function's call takes first.
  const named: boolean[] = [];
  let at = f.start;
  // Where the next array's values are, after the tokens ([MS-XLS] 2.5.198.103, RgbExtra).
  let extra = end;

  const push = (value: T, name = false): void => {
    stack.push(value);
    named.push(name);
  };
  const pop = (): T => {
    if (stack.length === 0) throw FAIL;
    named.pop();
    return stack.pop()!;
  };
  const need = (count: number): void => {
    if (at + count > end) throw FAIL;
  };
  const call = (name: string, count: number): void => {
    if (stack.length < count) throw FAIL;
    const parts: T[] = [out.leaf(`${name}(`)];
    const first = stack.length - count;
    for (let k = first; k < stack.length; k++) {
      if (k > first) parts.push(out.leaf(','));
      parts.push(stack[k]!);
    }
    parts.push(out.leaf(')'));
    stack.length = first;
    named.length = first;
    push(out.join(parts));
  };

  /** A corner of a reference: the row and the column field of its token ([MS-XLS] RgceLoc, RgceLocRel). */
  const corner = (rowField: number, columnField: number, relativeToCell: boolean): Corner => {
    const rowRelative = (columnField & 0x8000) !== 0;
    const columnRelative = (columnField & 0x4000) !== 0;
    let row = rowField;
    let column = columnField & 0x3fff;
    if (relativeToCell) {
      // Counted from the cell, and back from the other side past an edge (RgceLocRel).
      if (rowRelative) row = (f.row + ((rowField << 16) >> 16)) & LAST_ROW;
      if (columnRelative) column = (f.column + ((columnField << 24) >> 24)) & LAST_COLUMN;
    } else if (f.mode === 'shared' && (rowRelative || columnRelative)) {
      // A relative reference a shared formula does not count from the cell: the specification
      // forbids it, and LibreOffice and Apache POI read it two different ways.
      throw FAIL;
    }
    if (column > LAST_COLUMN) throw FAIL;
    return { row, column, rowAbsolute: !rowRelative, columnAbsolute: !columnRelative };
  };
  const reference = (relativeToCell: boolean): string => {
    need(4);
    const c = corner(data.u16(at), data.u16(at + 2), relativeToCell);
    at += 4;
    return cellText(c.row, c.column, c.rowAbsolute, c.columnAbsolute);
  };
  const area = (relativeToCell: boolean): string => {
    need(8);
    const first = corner(data.u16(at), data.u16(at + 4), relativeToCell);
    const last = corner(data.u16(at + 2), data.u16(at + 6), relativeToCell);
    at += 8;
    return areaText(first, last);
  };
  const constant = (): T => {
    // One value of an array ([MS-XLS] 2.5.198.112, SerAr): its type, then eight bytes or a text.
    const type = data.u8(extra);
    extra++;
    if (type === 0x01) {
      const value = numberText(data.f64(extra));
      extra += 8;
      return out.leaf(value);
    }
    if (type === 0x02) {
      const count = data.u16(extra);
      const text = data.chars(extra + 3, count, (data.u8(extra + 2) & 0x01) !== 0);
      extra = text.end;
      return out.leaf(quotedText(text.text));
    }
    if (type === 0x04 || type === 0x10) {
      const value = data.u8(extra);
      if (extra + 8 > data.length) throw FAIL;
      extra += 8;
      if (type === 0x10) {
        const name = ERRORS[value];
        if (name === undefined) throw FAIL;
        return out.leaf(name);
      }
      if (value > 1) throw FAIL;
      return out.leaf(value === 1 ? 'TRUE' : 'FALSE');
    }
    throw FAIL;
  };

  while (at < end) {
    const ptg = data.u8(at);
    at++;
    if (ptg < 0x20) {
      const operator = BINARY[ptg];
      if (operator !== undefined) {
        const b = pop();
        const a = pop();
        push(out.join([a, out.leaf(operator), b]));
        continue;
      }
      switch (ptg) {
        case 0x12: push(out.join([out.leaf('+'), pop()])); break;
        case 0x13: push(out.join([out.leaf('-'), pop()])); break;
        case 0x14: push(out.join([pop(), out.leaf('%')])); break;
        case 0x15: push(out.join([out.leaf('('), pop(), out.leaf(')')])); break;
        case 0x16: push(out.leaf('')); break;
        case 0x17: {
          need(2);
          const text = data.chars(at + 2, data.u8(at), (data.u8(at + 1) & 0x01) !== 0);
          if (text.end > end) throw FAIL;
          at = text.end;
          push(out.leaf(quotedText(text.text)));
          break;
        }
        case 0x19: {
          need(1);
          const kind = data.u8(at);
          at++;
          if (kind === 0x04) {
            // CHOOSE's jump table: the count, then one offset more than the count.
            need(2);
            const count = data.u16(at);
            at += 2;
            need(2 * (count + 1));
            at += 2 * (count + 1);
            break;
          }
          need(2);
          at += 2;
          // The volatile mark, IF's and CHOOSE's jumps, the BASIC marks and the spaces the user typed show nothing.
          if (kind === 0x10) push(out.join([out.leaf('SUM('), pop(), out.leaf(')')]));
          else if (kind !== 0x01 && kind !== 0x02 && kind !== 0x08 && kind !== 0x20 && kind !== 0x21 && kind !== 0x40 && kind !== 0x41) throw FAIL;
          break;
        }
        case 0x1c: {
          need(1);
          const name = ERRORS[data.u8(at)];
          if (name === undefined) throw FAIL;
          at++;
          push(out.leaf(name));
          break;
        }
        case 0x1d: {
          need(1);
          const value = data.u8(at);
          if (value > 1) throw FAIL;
          at++;
          push(out.leaf(value === 1 ? 'TRUE' : 'FALSE'));
          break;
        }
        case 0x1e: {
          need(2);
          push(out.leaf(String(data.u16(at))));
          at += 2;
          break;
        }
        case 0x1f: {
          need(8);
          push(out.leaf(numberText(data.f64(at))));
          at += 8;
          break;
        }
        default:
          // PtgExp and PtgTbl inside a formula, the extended tokens and every unknown one.
          throw FAIL;
      }
      continue;
    }
    if (ptg >= 0x80) throw FAIL;
    switch ((ptg & 0x1f) | 0x20) {
      case 0x20: {
        // An array: seven unused bytes here, its values after the tokens (PtgExtraArray).
        need(7);
        at += 7;
        const columns = data.u8(extra) + 1;
        const rows = data.u16(extra + 1) + 1;
        extra += 3;
        const parts: T[] = [out.leaf('{')];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < columns; c++) {
            if (c > 0) parts.push(out.leaf(','));
            else if (r > 0) parts.push(out.leaf(';'));
            parts.push(constant());
          }
        }
        parts.push(out.leaf('}'));
        push(out.join(parts));
        break;
      }
      case 0x21: {
        need(2);
        const fn = FUNCTIONS.get(data.u16(at));
        at += 2;
        if (fn === undefined || fn.args < 0) throw FAIL;
        call(fn.name, fn.args);
        break;
      }
      case 0x22: {
        need(3);
        const count = data.u8(at) & 0x7f;
        const tab = data.u16(at + 1);
        at += 3;
        // A command-equivalent function belongs to a macro sheet's commands, not to a formula.
        if ((tab & 0x8000) !== 0) throw FAIL;
        if (tab === 0x00ff) {
          // An add-in's or a newer function: its name is the first argument.
          if (count < 1 || stack.length < count || !named[stack.length - count]) throw FAIL;
          const first = stack.length - count;
          const parts: T[] = [stack[first]!, out.leaf('(')];
          for (let k = first + 1; k < stack.length; k++) {
            if (k > first + 1) parts.push(out.leaf(','));
            parts.push(stack[k]!);
          }
          parts.push(out.leaf(')'));
          stack.length = first;
          named.length = first;
          push(out.join(parts));
          break;
        }
        const fn = FUNCTIONS.get(tab);
        if (fn === undefined || (fn.args >= 0 && fn.args !== count)) throw FAIL;
        call(fn.name, count);
        break;
      }
      case 0x23: {
        need(4);
        const name = links.definedName(data.u32(at), f.sheet);
        at += 4;
        push(out.leaf(name), true);
        break;
      }
      case 0x24: push(out.leaf(reference(false))); break;
      case 0x25: push(out.leaf(area(false))); break;
      case 0x26: {
        // A reference's place in memory, then the reference itself: only the reference is shown.
        need(6);
        at += 6;
        const count = data.u16(extra);
        extra += 2 + 8 * count;
        if (extra > data.length) throw FAIL;
        break;
      }
      case 0x27:
      case 0x28: need(6); at += 6; break;
      case 0x29: need(2); at += 2; break;
      case 0x2a: need(4); at += 4; push(out.leaf('#REF!')); break;
      case 0x2b: need(8); at += 8; push(out.leaf('#REF!')); break;
      case 0x2c:
        if (f.mode !== 'shared') throw FAIL;
        push(out.leaf(reference(true)));
        break;
      case 0x2d:
        if (f.mode !== 'shared') throw FAIL;
        push(out.leaf(area(true)));
        break;
      case 0x39: {
        need(6);
        const name = links.externalName(data.u16(at), data.u32(at + 2), f.sheet);
        at += 6;
        push(out.leaf(name), true);
        break;
      }
      case 0x3a: {
        need(2);
        const prefix = links.prefix(data.u16(at));
        at += 2;
        push(out.join([out.leaf(prefix), out.leaf(reference(false))]));
        break;
      }
      case 0x3b: {
        need(2);
        const prefix = links.prefix(data.u16(at));
        at += 2;
        push(out.join([out.leaf(prefix), out.leaf(area(false))]));
        break;
      }
      case 0x3c: {
        need(6);
        const prefix = links.prefix(data.u16(at));
        at += 6;
        push(out.join([out.leaf(prefix), out.leaf('#REF!')]));
        break;
      }
      case 0x3d: {
        need(10);
        const prefix = links.prefix(data.u16(at));
        at += 10;
        push(out.join([out.leaf(prefix), out.leaf('#REF!')]));
        break;
      }
      default:
        throw FAIL;
    }
  }
  if (stack.length !== 1) throw FAIL;
  return stack[0]!;
}

/** A record that follows the FORMULA record of the cell a PtgExp or a PtgTbl names. */
export type Master = FormulaMaster | TableMaster;

/** The cells a master's record names ([MS-XLS] 2.5.207, Ref): its first and last row and column, counted from 0. */
export type Range = readonly [firstRow: number, lastRow: number, firstColumn: number, lastColumn: number];

/** A SHRFMLA or an ARRAY record: where its tokens are in its data, and its cells. */
export interface FormulaMaster {
  readonly kind: 'shared' | 'array';
  readonly data: Joined;
  readonly start: number;
  readonly end: number;
  readonly range: Range;
  /** One number for each master of the file. */
  readonly id: number;
}

/** A TABLE record: its flags, its two input cells (the row and the column of each), and its cells. */
export interface TableMaster {
  readonly kind: 'table';
  readonly flags: number;
  readonly inputs: readonly [number, number, number, number];
  readonly range: Range;
  readonly id: number;
}

/** The masters of one sheet: SHRFMLA and ARRAY by the cell whose FORMULA record they follow, TABLE by its first cell. */
export interface Masters {
  readonly follow: ReadonlyMap<number, Master>;
  readonly tables: ReadonlyMap<number, Master>;
}

/** The cell a formula is read for: counted from 0, with its sheet as a BOUNDSHEET index. */
export interface FormulaCell {
  readonly row: number;
  readonly column: number;
  readonly sheet: number;
}

const HEX = Array.from({ length: 256 }, (_, value) => value.toString(16).padStart(2, '0'));

const inside = (row: number, column: number, range: Range): boolean =>
  row >= range[0] && row <= range[1] && column >= range[2] && column <= range[3];

function hex(bytes: Uint8Array, at: number, length: number): string {
  let text = '';
  for (let k = 0; k < length; k++) text += HEX[bytes[at + k]!];
  return text;
}

/** The formulas of one workbook: its links, the budget of its texts and the texts already built. */
export class FormulaReader {
  private readonly links: FormulaLinks;
  private readonly budget: FormulaBudget = { characters: 0 };
  /** The texts that do not depend on the cell, by the bytes they are read from. */
  private readonly texts = new Map<string, string>();
  /** How many formulas were kept as their tokens. */
  kept = 0;

  constructor(links: FormulaLinks) {
    this.links = links;
  }

  private charge(length: number): void {
    this.budget.characters += length;
    if (this.budget.characters > LIMITS.zipUnpackedBytes) throw unsafe();
  }

  /**
   * The bytes a walk of a formula's tokens may read, its tokens and the values of its arrays after
   * them, counted before the walk: a shared formula is walked once for every cell that follows it,
   * and tokens that write no character (spaces) would otherwise cost time the text does not show.
   */
  private walked(f: Formula): void {
    this.charge(f.data.length - f.start);
  }

  /** The text of a formula, counted and then built; undefined when it is kept as its tokens. */
  private read(f: Formula): string | undefined {
    this.walked(f);
    let length: number;
    try {
      length = run(f, this.links, LENGTH);
    } catch (error) {
      if (error === FAIL) return undefined;
      throw error;
    }
    this.charge(length);
    return run(f, this.links, TEXT);
  }

  /** A text built before, counted again for this cell. */
  private again(text: string): string {
    this.charge(text.length);
    return text;
  }

  /**
   * The text of the formula of a FORMULA record: `own` is the record's data (and its CONTINUE
   * records), `tokens` the length of its own tokens, `shared` its flag that says it belongs to a
   * shared formula. A cell whose tokens are one PtgExp reads the shared or the array formula of
   * the cell that token names; one PtgTbl reads the data table that starts there.
   */
  text(cell: FormulaCell, own: Joined, tokens: number, shared: boolean, masters: Masters): string {
    const first = tokens === 5 ? own.bytes[22] : undefined;
    // The cell a PtgExp or a PtgTbl names, as the key the masters are kept by.
    const named = first === undefined ? 0 : (own.u16(23) << 16) | own.u16(25);
    let master: Master | undefined;
    if (first === 0x01) {
      master = masters.follow.get(named);
      // The flag of the cell says which master it reads ([MS-XLS] 2.4.127, fShrFmla); the cell it
      // names must be in a shared formula's cells, and must be the first cell of an array formula.
      if (master !== undefined && (master.kind !== (shared ? 'shared' : 'array')
        || (master.kind === 'shared' ? !inside(own.u16(23), own.u16(25), master.range)
          : own.u16(23) !== master.range[0] || own.u16(25) !== master.range[2]))) master = undefined;
    } else if (first === 0x02) {
      master = masters.tables.get(named);
    }
    // A cell reads a master only when it is one of the master's cells.
    if (master !== undefined && !inside(cell.row, cell.column, master.range)) master = undefined;

    let text: string | undefined;
    if (master !== undefined && master.kind === 'shared') {
      text = this.read({ data: master.data, start: master.start, end: master.end, mode: 'shared', ...cell });
    } else if (master !== undefined) {
      // An array formula and a data table read the same text in every cell of their range.
      const key = `m${master.id}`;
      const known = this.texts.get(key);
      if (known !== undefined) return this.again(known);
      text = master.kind === 'table'
        ? this.table(master)
        : this.braced({ data: master.data, start: master.start, end: master.end, mode: 'cell', ...cell });
      if (text !== undefined) this.texts.set(key, text);
    } else if (first !== 0x01 && first !== 0x02) {
      // A cell's own tokens read the same text on one sheet (a name local to another sheet is written with that sheet).
      const key = `c${cell.sheet}:${hex(own.bytes, 22, tokens)}/${hex(own.bytes, 22 + tokens, own.length - 22 - tokens)}`;
      const known = this.texts.get(key);
      if (known !== undefined) return this.again(known);
      text = this.read({ data: own, start: 22, end: 22 + tokens, mode: 'cell', ...cell });
      if (text !== undefined) this.texts.set(key, text);
    }
    if (text !== undefined) return text;

    // Kept as its tokens, exactly as before 14.63: the cell's own tokens, and after a colon the
    // tokens of the shared formula its PtgExp names.
    this.kept++;
    let tokensText = hex(own.bytes, 22, tokens);
    if (shared && first === 0x01) {
      const found = masters.follow.get(named);
      if (found !== undefined && found.kind === 'shared') tokensText += `:${hex(found.data.bytes, found.start, found.end - found.start)}`;
    }
    const key = `x${tokensText}`;
    const known = this.texts.get(key);
    if (known !== undefined) return this.again(known);
    this.charge(tokensText.length);
    this.texts.set(key, tokensText);
    return tokensText;
  }

  /** An array formula: "{" and "}" around its text. */
  private braced(f: Formula): string | undefined {
    this.walked(f);
    let length: number;
    try {
      length = run(f, this.links, LENGTH);
    } catch (error) {
      if (error === FAIL) return undefined;
      throw error;
    }
    this.charge(length + 2);
    return `{${run(f, this.links, TEXT)}}`;
  }

  /**
   * A data table ([MS-XLS] 2.4.319): "{TABLE(row input,column input)}", as Excel shows it. A
   * table of one input names it on the side its flag says ("{TABLE(B1,)}" for a row input,
   * "{TABLE(,B1)}" for a column input); a deleted input is "#REF!".
   */
  private table(master: TableMaster): string | undefined {
    const [rowOfFirst, columnOfFirst, rowOfSecond, columnOfSecond] = master.inputs;
    const input = (row: number, column: number, deleted: boolean): string | undefined =>
      deleted ? '#REF!' : column > LAST_COLUMN ? undefined : cellText(row, column, false, false);
    const firstInput = input(rowOfFirst, columnOfFirst, (master.flags & 0x10) !== 0);
    let pair: [string | undefined, string | undefined];
    if ((master.flags & 0x08) !== 0) pair = [firstInput, input(rowOfSecond, columnOfSecond, (master.flags & 0x20) !== 0)];
    else if ((master.flags & 0x04) !== 0) pair = [firstInput, ''];
    else pair = ['', firstInput];
    if (pair[0] === undefined || pair[1] === undefined) return undefined;
    const text = `{TABLE(${pair[0]},${pair[1]})}`;
    this.charge(text.length);
    return text;
  }
}
