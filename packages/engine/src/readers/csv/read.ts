// The CSV and TSV reader (Stage 14 Part F: the plan's section 6.4 and Part F, and the owner's
// answers 14.9, 14.10, 14.11, 14.16, 14.41, 14.74 and 14.75).
//
// One reader for both formats. The ending says which format a file is (14.11) and the bytes say
// which character separates its fields. The file becomes a SheetModel of one sheet with no name (a
// CSV or a TSV has no sheet, so the place of a change names none: "Cell B7", 14.74), at position
// 1, with no properties, no default look and no date system. It is our own code on TextDecoder
// alone (14.16).
//
// - The encoding (14.10): UTF-8, or UTF-16LE or UTF-16BE when the file starts with that byte
//   order mark. The mark is not part of the text, and no other encoding is guessed.
// - The separator: when the first line is "sep=" and one character, that character, and row 1 is
//   the line after it (14.75). Otherwise the bytes decide (`detectSeparator`).
// - Every value is text exactly as the file holds it: nothing is turned into a number or a date,
//   and the first row is row 1 like any other (14.9).
// - A field that holds nothing is not a cell, quoted ("") or not. A row's number is its place
//   among the records: a blank line is a row with no cell, a line break inside quotes does not
//   start a row, and the file's last line break adds no row. Rows may have different lengths.
// - A row ends at CRLF, LF or CR, mixed in one file as they come. Inside a quoted field each of
//   the three is kept as one "\n".
// - Quotes follow RFC 4180 and are lenient: a file that breaks the rules is read, never refused.
//   The rule is at `closingQuote`.
// - The cells are counted against the cell limits while they are read (14.41: a cell is a field
//   that holds something). Past the limit no more cells are kept but the counting goes on, so the
//   message names the file's real number.
//
// The work grows with the size of the file and never with its square: each character is looked at
// a bounded number of times, whatever the quotes in it (see `closingQuote`).
//
// Like the XLSX, ODS and XLS readers, it reads a file in one step and takes no cancel signal and
// no progress callback: a Cancel of a first comparison ends the worker outright (worker/client.ts),
// and the reader is joined to the comparison in Part G.

import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { CellValue, Sheet, SheetCell, SheetModel } from '../../model/sheet.ts';
import { extensionOf } from '../../intake/detect.ts';
import { ReadRefusal } from '../refusal.ts';

const QUOTE = 0x22;
const CR = 0x0d;
const LF = 0x0a;
const SPACE = 0x20;
const TAB = 0x09;

/** The characters the bytes can choose as a separator, in the order a tie is settled by. */
const CANDIDATES = [',', '\t', ';', '|'] as const;

/**
 * The text of the file (14.10): UTF-8, or UTF-16LE or UTF-16BE when the file starts with that
 * byte order mark. The mark is not part of the text. A byte that is not valid in the encoding
 * becomes U+FFFD, as everywhere else in the engine.
 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return decodeFrom(bytes, 3, 'utf-8');
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decodeFrom(bytes, 2, 'utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeFrom(bytes, 2, 'utf-16be');
  return decodeFrom(bytes, 0, 'utf-8');
}

function decodeFrom(bytes: Uint8Array, skip: number, encoding: string): string {
  // ignoreBOM: the mark is skipped here, so a second one is a character of the file.
  return new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes.subarray(skip));
}

/**
 * The instruction of 14.75: a first line that is exactly "sep=" and one character. That character
 * is the separator and row 1 is the line after it. The character is one UTF-16 code unit that is
 * not a quote, a line break or half of a surrogate pair; any other first line is data.
 */
export function separatorInstruction(text: string): { readonly separator: string; readonly next: number } | undefined {
  if (text.length < 5 || !text.startsWith('sep=')) return undefined;
  const c = text.charCodeAt(4);
  if (c === QUOTE || c === CR || c === LF || (c >= 0xd800 && c <= 0xdfff)) return undefined;
  const separator = text[4] as string;
  if (text.length === 5) return { separator, next: 5 };
  const d = text.charCodeAt(5);
  if (d === LF) return { separator, next: 6 };
  if (d === CR) return { separator, next: text.charCodeAt(6) === LF ? 7 : 6 };
  return undefined;
}

/**
 * On the first record that is not blank, how many of each candidate separator stand outside
 * quotes (a quote turns "inside" on and off, so a doubled quote changes nothing), or undefined
 * when every record is blank. A record ends at a line break outside quotes; a blank record holds
 * only spaces and tabs. One scan, which stops at the end of that record.
 */
function firstRecordCounts(text: string): number[] | undefined {
  let comma = 0;
  let tab = 0;
  let semicolon = 0;
  let pipe = 0;
  let filled = false;
  let inside = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === QUOTE) { inside = !inside; filled = true; continue; }
    if (inside) { filled = true; continue; }
    if (c === CR || c === LF) {
      if (filled) break;
      comma = tab = semicolon = pipe = 0;
      continue;
    }
    if (c === 0x2c) comma++;
    else if (c === TAB) tab++;
    else if (c === 0x3b) semicolon++;
    else if (c === 0x7c) pipe++;
    if (c !== SPACE && c !== TAB) filled = true;
  }
  return filled ? [comma, tab, semicolon, pipe] : undefined;
}

/** The separator a CSV or a TSV is read with when the bytes give no sign: tab for a TSV, comma for a CSV. */
const defaultSeparator = (format: 'csv' | 'tsv') => (format === 'tsv' ? '\t' : ',');

/**
 * The separator the bytes decide when the file gives no instruction (14.11's sub-question): the
 * plan's first-line rule (section 5.2). On the first record that is not blank, the candidate that
 * splits it into the most fields; a tie goes to the ending's default when it is one of the tied,
 * else to the first of comma, tab, semicolon and pipe. When no candidate is on that record, the
 * ending's default. It was measured against two rules that look at the first 100 records, and
 * each of them is wrong on a file the first-line rule reads right (review-shots/s14-f.md).
 */
export function detectSeparator(text: string, format: 'csv' | 'tsv'): string {
  const first = firstRecordCounts(text);
  if (first === undefined) return defaultSeparator(format);
  const most = Math.max(...first);
  if (most === 0) return defaultSeparator(format);
  const tied = first.flatMap((count, k) => (count === most ? [k] : []));
  const fallback = CANDIDATES.indexOf(defaultSeparator(format) as (typeof CANDIDATES)[number]);
  return CANDIDATES[tied.includes(fallback) ? fallback : tied[0]!]!;
}

/** The cells of the text, the count of fields that hold something, and the used range. */
interface Parsed {
  readonly cells: SheetCell[];
  readonly count: number;
  readonly rows: number;
  readonly columns: number;
}

/** Whether a field may end at `at`: the separator `s`, a line break or the end, after any spaces. */
function endsField(text: string, at: number, s: number): boolean {
  const n = text.length;
  let e = at;
  if (s !== SPACE) while (e < n && text.charCodeAt(e) === SPACE) e++;
  if (e >= n) return true;
  const d = text.charCodeAt(e);
  return d === s || d === CR || d === LF;
}

/** The end of a run of quotes that starts at `from`. */
function runEnd(text: string, from: number): number {
  const n = text.length;
  let r = from;
  while (r < n && text.charCodeAt(r) === QUOTE) r++;
  return r;
}

/**
 * The quote that closes the quoted field opened at `open`, or -1 when no quote closes it before
 * the end of the text.
 *
 * The rule (RFC 4180, lenient; LibreOffice's own rule for its file of broken quotes, fdo48621):
 * inside a quoted field two quotes are one quote. A quote closes the field only when it is
 * followed by the separator, a line break or the end of the file, with nothing or only spaces in
 * between; the spaces stay in the value. Any other quote is a quote of the value, so
 * `"abc" d "ef"` is the text `abc" d "ef`. Within a run of quotes the pairs are taken from its
 * left, and a run of odd length closes the field when what follows it may end a field. A field
 * that no quote closes before the end of the file is read as if it had no quotes, to the next
 * separator or line break, so one stray quote never takes in the rest of the file.
 */
function closingQuote(text: string, open: number, s: number): number {
  let k = open + 1;
  for (;;) {
    const q = text.indexOf('"', k);
    if (q < 0) return -1;
    const r = runEnd(text, q);
    if ((r - q) % 2 === 1 && endsField(text, r, s)) return r - 1;
    k = r;
  }
}

/**
 * `closingQuote` for an opening quote that stands after one whose scan reached the end of the text
 * without a close. That scan saw every run of quotes after it, and none could close a field; the
 * one run it saw differently is the run that holds this opening quote, because the character
 * before an opening quote is never a quote. So only the run right after this opening quote, one
 * quote shorter, can close it, and nothing is scanned again.
 */
function closingQuoteAfterNone(text: string, open: number, s: number): number {
  const r = runEnd(text, open + 1);
  return (r - open - 1) % 2 === 1 && endsField(text, r, s) ? r - 1 : -1;
}

/** The value of a quoted field between its quotes: two quotes are one, and CRLF, LF and CR are one "\n". */
function unquote(text: string, from: number, to: number): string {
  let k = from;
  while (k < to) {
    const c = text.charCodeAt(k);
    if (c === QUOTE || c === CR) break;
    k++;
  }
  if (k === to) return text.slice(from, to);
  // A short field is built from its pieces; a long one goes through a buffer, so the work grows
  // with the field and not with the quotes in it.
  return to - from <= LONG_FIELD ? unquotePieces(text, from, k, to) : unquoteBuffer(text, from, to);
}

/** The length past which `unquote` builds a value through a buffer. */
const LONG_FIELD = 4096;

function unquotePieces(text: string, from: number, special: number, to: number): string {
  let out = text.slice(from, special);
  let k = special;
  while (k < to) {
    const c = text.charCodeAt(k);
    if (c === QUOTE) {
      out += '"';
      k += k + 1 < to && text.charCodeAt(k + 1) === QUOTE ? 2 : 1;
    } else if (c === CR) {
      out += '\n';
      k += k + 1 < to && text.charCodeAt(k + 1) === LF ? 2 : 1;
    } else {
      const piece = k;
      while (k < to) {
        const d = text.charCodeAt(k);
        if (d === QUOTE || d === CR) break;
        k++;
      }
      out += text.slice(piece, k);
    }
  }
  return out;
}

function unquoteBuffer(text: string, from: number, to: number): string {
  const out = new Uint16Array(to - from);
  let o = 0;
  for (let k = from; k < to; k++) {
    const c = text.charCodeAt(k);
    if (c === QUOTE) {
      out[o++] = QUOTE;
      if (k + 1 < to && text.charCodeAt(k + 1) === QUOTE) k++;
    } else if (c === CR) {
      out[o++] = LF;
      if (k + 1 < to && text.charCodeAt(k + 1) === LF) k++;
    } else out[o++] = c;
  }
  const parts: string[] = [];
  for (let at = 0; at < o; at += LONG_FIELD) {
    parts.push(String.fromCharCode.apply(null, out.subarray(at, Math.min(o, at + LONG_FIELD)) as unknown as number[]));
  }
  return parts.join('');
}

/** How many kept cells pass between two looks at whether repeated text is worth holding once. */
const HELD_CHECK = 65_536;

/**
 * Read the records of `text` from `start`, with `separator`. Only fields that hold something are
 * counted, and only the first `keep` of them are kept.
 *
 * Linear: each character is looked at a bounded number of times. A scan for a closing quote that
 * reaches the end of the text without one is never made again (`closingQuoteAfterNone`), so a
 * file of a million quotes that close nothing costs one scan and not a million.
 */
export function parseCsv(text: string, start: number, separator: string, keep: number): Parsed {
  const s = separator.charCodeAt(0);
  const n = text.length;
  const cells: SheetCell[] = [];
  // Repeated text is held once while it repeats: one value for each text, shared by its cells
  // (measured in the part's report: a million cells of repeated text held 65 MB in place of 126).
  // When fewer than a quarter of the cells so far found their text held already, the table is let
  // go, so text that does not repeat costs no more time than before.
  let held: Map<string, CellValue> | undefined = new Map();
  let found = 0;
  let count = 0;
  let rows = 0;
  let columns = 0;
  let row = 1;
  let column = 1;
  // From the first opening quote whose scan reached the end of the text with no close. n while none has.
  let noCloseAfter = n;
  let i = start;
  while (i < n) {
    let c = text.charCodeAt(i);
    // A field is quoted when it starts with a quote, or with spaces and then a quote: some writers
    // put a space after the separator, and LibreOffice reads such a field as quoted too (its bug
    // tdf80149). Those spaces are not part of the value. RFC 4180 does not allow them.
    let open = i;
    if (c === SPACE && s !== SPACE) {
      do open++; while (open < n && text.charCodeAt(open) === SPACE);
      c = open < n ? text.charCodeAt(open) : -1;
    }
    let value = '';
    let end = open;
    if (c === QUOTE) {
      let close: number;
      if (open > noCloseAfter) close = closingQuoteAfterNone(text, open, s);
      else {
        close = closingQuote(text, open, s);
        if (close < 0) noCloseAfter = open;
      }
      if (close >= 0) {
        end = close + 1;
        if (s !== SPACE) while (end < n && text.charCodeAt(end) === SPACE) end++;
        value = unquote(text, open + 1, close);
        if (end > close + 1) value += text.slice(close + 1, end);
      }
    }
    if (end === open) {
      // A field with no quotes, or one no quote closes: read as it stands, its spaces kept, to the
      // next separator or line break.
      while (end < n) {
        const d = text.charCodeAt(end);
        if (d === s || d === CR || d === LF) break;
        end++;
      }
      if (end > i) value = text.slice(i, end);
    }
    i = end;
    if (value.length > 0) {
      count++;
      if (count <= keep) {
        let shared = held?.get(value);
        if (shared !== undefined) found++;
        else {
          shared = { kind: 'text', text: value };
          held?.set(value, shared);
        }
        if (held !== undefined && count % HELD_CHECK === 0 && found * 4 < count) held = undefined;
        cells.push({ row, column, value: shared });
        if (row > rows) rows = row;
        if (column > columns) columns = column;
      }
    }
    if (i >= n) break;
    const d = text.charCodeAt(i);
    if (d === s) {
      column++;
      i++;
      continue;
    }
    i += d === CR && text.charCodeAt(i + 1) === LF ? 2 : 1;
    row++;
    column = 1;
  }
  return { cells, count, rows, columns };
}

/** Read a CSV or a TSV: `name`'s ending says which (14.11). */
export function readCsv(bytes: Uint8Array, name: string): SheetModel {
  const format = extensionOf(name) === 'tsv' ? 'tsv' : 'csv';
  const text = decodeCsv(bytes);
  const instruction = separatorInstruction(text);
  const separator = instruction?.separator ?? detectSeparator(text, format);
  const keep = Math.min(LIMITS.sheetCells, LIMITS.fileCells);
  const { cells, count, rows, columns } = parseCsv(text, instruction?.next ?? 0, separator, keep);
  if (count > LIMITS.fileCells) throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(count, LIMITS.fileCells));
  if (count > LIMITS.sheetCells) throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(count, LIMITS.sheetCells));
  const sheet: Sheet = cells.length === 0
    ? { name: '', position: 1, cells }
    : { name: '', position: 1, range: { rows, columns }, cells };
  const details: FileDetails = { name, sizeBytes: bytes.length, format };
  return { kind: 'sheet', format, workbook: { details, properties: {}, sheets: [sheet] } };
}
