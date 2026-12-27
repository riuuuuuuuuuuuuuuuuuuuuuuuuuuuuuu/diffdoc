// The CSV and TSV reader (Stage 14 Part F: the plan's section 6.4 and Part F, and the owner's
// answers 14.9, 14.10, 14.11, 14.16, 14.41, 14.74, 14.75 and 14.76).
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
//   the line after it (14.75). Otherwise the bytes of the first 100 records that are not blank
//   decide (14.76, `detectSeparator`).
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

/**
 * The characters the bytes can choose as a separator, in the order a tie on the first record is
 * settled by.
 */
const CANDIDATES = [',', '\t', ';', '|'] as const;

/** In place of a separator: any of the four candidates (`recordCounts`). No character is -1. */
const ANY = -1;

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

/** The records the separator is chosen from (14.76): at most this many that are not blank. */
const SEPARATOR_RECORDS = 100;

/** The place of a candidate separator in `CANDIDATES`, or -1 when the character is none of them. */
function candidateIndex(c: number): number {
  return c === 0x2c ? 0 : c === TAB ? 1 : c === 0x3b ? 2 : c === 0x7c ? 3 : -1;
}

/**
 * On each of the first records that are not blank, at most `SEPARATOR_RECORDS` of them, how many
 * of each candidate separator stand outside quotes: [comma, tab, semicolon, pipe], one list for
 * each record. A blank record holds only spaces and tabs, and is passed over.
 *
 * One scan, for the four candidates at once, with the reader's own rule for the quotes
 * (`closingQuote`, the stray quote and the line break included), as if each of the four were the
 * separator: a field starts at the start of a record or after any candidate, it is quoted when it
 * starts with a quote or with spaces and a quote, and a quote closes it only when a candidate, a
 * line break or the end follows, after nothing or only spaces. A field no quote closes is read as
 * if it had no quotes, to the next candidate or line break. So in `"a, b, c, d";2` the commas are
 * inside the quotes and the semicolon is the one candidate outside them; a scan for one candidate
 * at a time would read the quoted field as closing at no comma, and count the three commas.
 *
 * Linear, as the reader is: the scans for a closing quote share one `Walked`.
 */
function recordCounts(text: string): number[][] {
  const n = text.length;
  const records: number[][] = [];
  const walked: Walked = { from: 0, to: 0 };
  let counts = [0, 0, 0, 0];
  let filled = false;
  let i = 0;
  while (i < n) {
    let open = i;
    while (open < n && text.charCodeAt(open) === SPACE) open++;
    let end = open;
    if (open < n && text.charCodeAt(open) === QUOTE) {
      filled = true;
      const close = closingQuote(text, open, ANY, walked);
      if (close >= 0) {
        end = close + 1;
        while (end < n && text.charCodeAt(end) === SPACE) end++;
      }
    }
    if (end === open) {
      while (end < n) {
        const d = text.charCodeAt(end);
        if (d === CR || d === LF || candidateIndex(d) >= 0) break;
        if (d !== SPACE) filled = true;
        end++;
      }
    }
    i = end;
    if (i >= n) break;
    const d = text.charCodeAt(i);
    const k = candidateIndex(d);
    if (k >= 0) {
      counts[k]!++;
      if (d !== TAB) filled = true;
      i++;
      continue;
    }
    i += d === CR && text.charCodeAt(i + 1) === LF ? 2 : 1;
    if (filled) {
      records.push(counts);
      if (records.length === SEPARATOR_RECORDS) return records;
    }
    counts = [0, 0, 0, 0];
    filled = false;
  }
  if (filled) records.push(counts);
  return records;
}

/**
 * How many records hold the candidate at `k` the same number of times, at the count most of them
 * hold it (once or more), or 0 when no record holds it.
 */
function shareOf(records: readonly number[][], k: number): number {
  const tally = new Map<number, number>();
  let most = 0;
  for (const record of records) {
    const count = record[k]!;
    if (count === 0) continue;
    const t = (tally.get(count) ?? 0) + 1;
    tally.set(count, t);
    if (t > most) most = t;
  }
  return most;
}

/** The order a tie between shares is settled by (14.76), for both endings: tab, semicolon, pipe, comma. */
const SHARE_TIES = [1, 2, 3, 0] as const;

/** The separator a CSV or a TSV is read with when the bytes give no sign: tab for a TSV, comma for a CSV. */
const defaultSeparator = (format: 'csv' | 'tsv') => (format === 'tsv' ? '\t' : ',');

/**
 * The separator the bytes decide when the file gives no instruction (14.11's sub-question and
 * 14.76): it is chosen from the first 100 records that are not blank (`recordCounts`), so a title
 * or a comment above the table does not decide it.
 *
 * A candidate's share is the number of records that hold it at its most common count, once or
 * more, out of the records looked at: a separator stands the same number of times on most lines of
 * a table, and a comma or a semicolon in the text does not. The highest share wins when it is 60%
 * or more, and a tie goes to tab, then semicolon, then pipe, then comma, for both endings (a comma
 * is the one most often in the text of a value, as a decimal comma or in a name).
 *
 * When no share reaches 60%, the first record alone decides: the candidate on it the most times;
 * a tie goes to the ending's default when it is one of the tied, else to the first of comma, tab,
 * semicolon and pipe; and when no candidate is on it, or every record is blank, the ending's
 * default.
 */
export function detectSeparator(text: string, format: 'csv' | 'tsv'): string {
  const records = recordCounts(text);
  if (records.length === 0) return defaultSeparator(format);
  const shares = CANDIDATES.map((_, k) => shareOf(records, k));
  const best = Math.max(...shares);
  // 60% or more, counted in whole records: best / records >= 3 / 5.
  if (best > 0 && best * 5 >= records.length * 3) {
    for (const k of SHARE_TIES) if (shares[k] === best) return CANDIDATES[k];
  }
  const first = records[0]!;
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

/**
 * Whether a field may end at `at`: the separator `s`, a line break or the end, after any spaces.
 * With `s` = `ANY`, any of the four candidates is a separator (`recordCounts`).
 */
function endsField(text: string, at: number, s: number): boolean {
  const n = text.length;
  let e = at;
  if (s !== SPACE) while (e < n && text.charCodeAt(e) === SPACE) e++;
  if (e >= n) return true;
  const d = text.charCodeAt(e);
  return d === s || d === CR || d === LF || (s === ANY && candidateIndex(d) >= 0);
}

/** The end of a run of quotes that starts at `from`. */
function runEnd(text: string, from: number): number {
  const n = text.length;
  let r = from;
  while (r < n && text.charCodeAt(r) === QUOTE) r++;
  return r;
}

/**
 * The runs of quotes the last scan with no close walked over: every run of quotes that starts at
 * `from` or after it and before `to` leads that scan, and any other, to the same end with no close
 * (see `closingQuote`). `to` is the line break the scan stopped at, or the end of the text. Empty
 * (`from` = `to`) while no scan has ended so.
 */
interface Walked {
  from: number;
  to: number;
}

/** The first quote, CR or LF at `from` or after it; the length of the text when there is none. */
function nextQuoteOrBreak(text: string, from: number): number {
  const n = text.length;
  let k = from;
  while (k < n) {
    const c = text.charCodeAt(k);
    if (c === QUOTE || c === CR || c === LF) break;
    k++;
  }
  return k;
}

/**
 * The quote that closes the quoted field opened at `open`, or -1 when no quote closes it.
 *
 * The rule (RFC 4180, lenient; LibreOffice's own rule for its file of broken quotes, fdo48621):
 * inside a quoted field two quotes are one quote. A quote closes the field only when it is
 * followed by the separator, a line break or the end of the file, with nothing or only spaces in
 * between; the spaces stay in the value. Any other quote is a quote of the value, so
 * `"abc" d "ef"` is the text `abc" d "ef`. Within a run of quotes the pairs are taken from its
 * left, and a run of odd length closes the field when what follows it may end a field; a run of
 * odd length that does not is a stray quote, and a run of even length is only pairs.
 *
 * A stray quote and then a line break (LibreOffice's ReadCsvLine, sc/source/ui/docshell/impex.cxx:
 * "A single unescaped quote somewhere in a quote started field, most likely that was not meant to
 * have embedded linefeeds either"): when a line break comes and the LAST run of quotes the scan saw
 * was a stray one, no quote closes the field. A run of even length after the stray one clears it,
 * and when the last run was not a stray one (or the scan has seen none), the field goes on past the
 * line break. So `"Hi" she said` and then a line break is one field of its line, and the rows after
 * it are rows. The run that holds the opening quote counts as a run one quote shorter (it is `"""`
 * an opening quote and a pair).
 *
 * A field that no quote closes, at a stray line break or at the end of the file, is read as if it
 * had no quotes, to the next separator or line break, so one stray quote never takes in the rest
 * of the file.
 *
 * Linear. After a run of quotes the scan's state (stray or not) is that run's alone, so two scans
 * that reach the same run of quotes go on the same way from it, to the same end. A scan with no
 * close walks from the first whole run of quotes after its opening run to the line break it
 * stopped at, or to the end; `walked` keeps that stretch, and a later scan whose first whole run
 * is in it has no close either, and walks nothing more. A later scan's first whole run is never
 * before the stretch (its opening quote is a quote after the stretch's first run), so one stretch
 * is all that needs keeping, and the stretches walked never overlap. What a scan walks besides is
 * the rest of its own opening run and the gap of letters and line breaks after it, up to the next
 * quote, and no later scan opens in that gap. So each character is looked at a bounded number of
 * times, however the quotes and the line breaks fall.
 */
function closingQuote(text: string, open: number, s: number, walked: Walked): number {
  const n = text.length;
  // The rest of the opening quote's own run, one quote shorter than the run.
  let r = runEnd(text, open + 1);
  let stray = false;
  if ((r - open - 1) % 2 === 1) {
    if (endsField(text, r, s)) return r - 1;
    stray = true;
  }
  let k = r;
  let first = -1;
  for (;;) {
    k = nextQuoteOrBreak(text, k);
    if (k >= n) break;
    if (text.charCodeAt(k) !== QUOTE) {
      if (stray) break;
      k++;
      continue;
    }
    if (first < 0) {
      if (k >= walked.from && k < walked.to) return -1;
      first = k;
    }
    r = runEnd(text, k);
    if ((r - k) % 2 === 1) {
      if (endsField(text, r, s)) return r - 1;
      stray = true;
    } else stray = false;
    k = r;
  }
  if (first >= 0) {
    walked.from = first;
    walked.to = k;
  }
  return -1;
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
 * Linear: each character is looked at a bounded number of times. A stretch a scan for a closing
 * quote walked without finding one is never walked again (`closingQuote`, `Walked`), so a file of a
 * million quotes that close nothing costs about one scan and not a million.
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
  // The runs of quotes the last scan with no close walked over (closingQuote).
  const walked: Walked = { from: 0, to: 0 };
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
      const close = closingQuote(text, open, s, walked);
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
