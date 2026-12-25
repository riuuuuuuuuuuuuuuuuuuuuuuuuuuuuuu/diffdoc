// The shared formulas of an XLSX sheet (the owner's answer of 2026-12-24, 14.62: "In an XLSX, a cell
// that shares its formula with another cell keeps its own full formula: the shared text with its
// relative references moved to the cell, as Excel and LibreOffice show it. Nothing is calculated.").
//
// A sheet writes a formula once and lets other cells share it: the cell that holds the text says
// `<f t="shared" ref="B1:B4" si="0">A1*2</f>`, and a cell that shares it says only
// `<f t="shared" si="0"/>`. Each cell keeps the shared text with its relative references moved by the
// distance from the cell that holds the text, so B3 holds "A3*2". What LibreOffice 26.2 shows was
// measured on hand-written files (review-shots/s14-e-round7.md), and this file follows it:
// - the text of an index is the first one the sheet gives with a `ref` that holds its own cell; a
//   later cell that gives the same index with a text and a ref of its own still shares the first;
// - the distance is counted from the cell that holds the text, so a cell before it, or outside its
//   ref, still has the formula; a cell that shares the text and writes one of its own has the
//   shared formula;
// - a cell that names an index no cell gives a text for, or that names no index, keeps what it
//   writes: its own text, or the empty string. It is never damaged;
// - a relative reference moves and an absolute one ("$A$5", the "$" part of "$A5" and "A$5") does
//   not; a whole row ("5:5") moves only by rows and a whole column ("A:A") only by columns;
// - a reference that a move takes off the sheet (before column A or row 1, after column XFD or row
//   1,048,576) is written "#REF!" whole, with its sheet's name, as LibreOffice writes it into an
//   XLSX: "XFD5+1" one column on is "#REF!+1", "SUM(A10:XFD10)" one column on is "SUM(#REF!)";
// - the two ends of a range are never put in another order: "SUM(A5:A$7)" four rows on is
//   "SUM(A9:A$7)";
// - what is never moved: a string ("say ""A1"" now"), a sheet's name in quotes ('A1 B2'!), a
//   function's name (LOG10(, ATAN2(, BIN2DEC(), a defined name (rate_A1, _A1, A1.x), a number (1E5),
//   an error (#REF!), and what stands in brackets (Table1[Val], the [1] of an outside workbook);
// - a part the move did not change is kept as the file writes it; a part it changed is written in
//   capitals, as LibreOffice writes it.
//
// The scanner reads the text once, from left to right, one character at a time: no regular
// expression, so the time grows with the length of the text only. It never throws: what it does not
// know is kept as it is, and a text that ends inside a string or a bracket is kept to its end.
//
// The formulas are written out at the end of the sheet, because a cell may come before the text it
// shares, and before the cells of a merged range are dropped, because the text may stand in a
// covered cell. Until then a cell holds a mark that no XML text can hold (U+0000, which the parser
// refuses in every form). The characters written out for one file are counted BEFORE they are
// built, against LIMITS.zipUnpackedBytes: one long text shared by many cells would otherwise build
// far more text than the file holds, so a file over it is refused as unsafe.

import type { SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import { unsafe } from '../refusal.ts';

/** The last column (XFD) and the last row of a sheet, in Excel and in LibreOffice. */
export const LAST_COLUMN = 16384;
export const LAST_ROW = 1048576;

/** One end of a reference: a cell ("B$7"), a whole column ("A") or a whole row ("5"). */
interface End {
  /** The column counted from 1, or 0 for a whole row. */
  readonly column: number;
  readonly columnFixed: boolean;
  /** The row counted from 1, or 0 for a whole column. */
  readonly row: number;
  readonly rowFixed: boolean;
  /** The end as the text writes it. */
  readonly text: string;
}

/** A reference to a cell or a range, with the sheet or workbook named before it. */
interface Reference {
  /** What stands before it, with its "!" ("Sheet2!", "'A1 B2'!", "[1]Sheet1!"), or "". */
  readonly prefix: string;
  /** One end, or the two ends of a range. */
  readonly ends: readonly End[];
}

/** A shared formula's text, cut once into the parts that never move and the references. */
export interface SharedText {
  readonly text: string;
  readonly pieces: readonly (string | Reference)[];
  /** The length of the parts that never move. */
  readonly fixedLength: number;
  /** Whether any end of a reference is relative: a text with none is the same at every cell. */
  readonly moves: boolean;
}

const QUOTE = 34; // "
const APOSTROPHE = 39; // '
const HASH = 35; // #
const DOLLAR = 36; // $
const OPEN = 40; // (
const BANG = 33; // !
const COLON = 58; // :
const SQUARE_OPEN = 91; // [
const SQUARE_CLOSE = 93; // ]

const isDigit = (c: number): boolean => c >= 48 && c <= 57;
const isLetter = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
/** A character a name, a function's name, a sheet's name or a reference may hold. */
export const isWordChar = (c: number): boolean =>
  isLetter(c) || isDigit(c) || c === 95 /* _ */ || c === 46 /* . */ || c === 92 /* \ */ || c === 63 /* ? */ || c === DOLLAR || c >= 128;
/** A character a name, a sheet's name or a reference may start with. */
const isWordStart = (c: number): boolean => isLetter(c) || c === 95 || c === 92 || c === DOLLAR || c >= 128;

/** Where a run of word characters that starts at `at` ends. */
function afterWord(text: string, at: number): number {
  let i = at;
  while (i < text.length && isWordChar(text.charCodeAt(i))) i++;
  return i;
}

/** Where a string or a quoted name that opens at `at` ends: after its closing mark, or at the end of the text. A doubled mark is the mark itself. */
export function afterQuoted(text: string, at: number, mark: number): number {
  let i = at + 1;
  while (i < text.length) {
    if (text.charCodeAt(i) === mark) {
      if (text.charCodeAt(i + 1) === mark) { i += 2; continue; }
      return i + 1;
    }
    i++;
  }
  return text.length;
}

/** Where a bracket that opens at `at` ends, with the brackets inside it; "'" keeps the character after it (a table's column may be named "a]b"). */
export function afterBracket(text: string, at: number): number {
  let depth = 0;
  let i = at;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (c === APOSTROPHE) { i += 2; continue; }
    if (c === SQUARE_OPEN) depth++;
    else if (c === SQUARE_CLOSE && --depth === 0) return i + 1;
    i++;
  }
  return text.length;
}

/** Where an error ("#REF!", "#N/A", "#DIV/0!", "#NAME?") that starts at `at` ends. A "#" alone (a spill, "A1#") is one character. */
function afterError(text: string, at: number): number {
  let i = at + 1;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (isLetter(c) || isDigit(c) || c === 47 /* / */ || c === 95 /* _ */) i++;
    else break;
  }
  if (i > at + 1 && i < text.length && (text.charCodeAt(i) === BANG || text.charCodeAt(i) === 63 /* ? */)) i++;
  return i;
}

/** Where a number ("12", "1.5", "1E5", "2.5e-3") that starts at `at` ends. */
function afterNumber(text: string, at: number): number {
  let i = at;
  while (i < text.length && isDigit(text.charCodeAt(i))) i++;
  if (i < text.length && text.charCodeAt(i) === 46 /* . */) {
    i++;
    while (i < text.length && isDigit(text.charCodeAt(i))) i++;
  }
  const e = text.charCodeAt(i);
  if (e === 69 || e === 101) {
    let j = i + 1;
    const sign = text.charCodeAt(j);
    if (sign === 43 || sign === 45) j++;
    if (j < text.length && isDigit(text.charCodeAt(j))) {
      i = j;
      while (i < text.length && isDigit(text.charCodeAt(i))) i++;
    }
  }
  return i;
}

/** The column of letters [start, end), or 0 when it is not one of the sheet's columns. */
function columnOf(text: string, start: number, end: number): number {
  if (end - start < 1 || end - start > 3) return 0;
  let column = 0;
  for (let i = start; i < end; i++) {
    const c = text.charCodeAt(i);
    if (!isLetter(c)) return 0;
    column = column * 26 + ((c & 0xdf) - 64);
  }
  return column <= LAST_COLUMN ? column : 0;
}

/** The row of digits [start, end), or 0 when it is not one of the sheet's rows. */
function rowOf(text: string, start: number, end: number): number {
  if (end - start < 1 || end - start > 7) return 0;
  let row = 0;
  for (let i = start; i < end; i++) {
    const c = text.charCodeAt(i);
    if (!isDigit(c)) return 0;
    row = row * 10 + (c - 48);
  }
  return row >= 1 && row <= LAST_ROW ? row : 0;
}

/** The word [start, end) as a cell ("B7", "$B$7", "b$7"), or null. */
function cellEnd(text: string, start: number, end: number): End | null {
  let i = start;
  const columnFixed = text.charCodeAt(i) === DOLLAR;
  if (columnFixed) i++;
  const letters = i;
  while (i < end && isLetter(text.charCodeAt(i))) i++;
  const column = columnOf(text, letters, i);
  if (column === 0) return null;
  const rowFixed = text.charCodeAt(i) === DOLLAR;
  if (rowFixed) i++;
  const row = rowOf(text, i, end);
  if (row === 0) return null;
  return { column, columnFixed, row, rowFixed, text: text.slice(start, end) };
}

/** The word [start, end) as a whole column ("A", "$XFD"), or null. */
function columnEnd(text: string, start: number, end: number): End | null {
  const columnFixed = text.charCodeAt(start) === DOLLAR;
  const column = columnOf(text, columnFixed ? start + 1 : start, end);
  return column === 0 ? null : { column, columnFixed, row: 0, rowFixed: false, text: text.slice(start, end) };
}

/** The text [start, end) as a whole row ("5", "$5"), or null. */
function rowEnd(text: string, start: number, end: number): End | null {
  const rowFixed = text.charCodeAt(start) === DOLLAR;
  const row = rowOf(text, rowFixed ? start + 1 : start, end);
  return row === 0 ? null : { column: 0, columnFixed: false, row, rowFixed, text: text.slice(start, end) };
}

/** Whether a reference may end before `at`: the next character does not make it a name, a function, a table or a sheet. */
function endsAt(text: string, at: number): boolean {
  if (at >= text.length) return true;
  const c = text.charCodeAt(at);
  return !isWordChar(c) && c !== OPEN && c !== SQUARE_OPEN && c !== BANG;
}

/** Where a row ("5" or "$5") that starts at `at` ends, or -1. */
function afterRow(text: string, at: number): number {
  let i = at;
  if (text.charCodeAt(i) === DOLLAR) i++;
  const digits = i;
  while (i < text.length && isDigit(text.charCodeAt(i))) i++;
  return i > digits ? i : -1;
}

/** The reference that starts at `at`: a cell, a range of cells, a range of whole columns or of whole rows. */
function referenceAt(text: string, at: number): { ends: End[]; end: number } | null {
  if (at >= text.length) return null;
  const c = text.charCodeAt(at);
  if (isDigit(c) || (c === DOLLAR && isDigit(text.charCodeAt(at + 1)))) {
    // Whole rows: "5:5", "$5:6".
    const first = afterRow(text, at);
    if (first === -1 || text.charCodeAt(first) !== COLON) return null;
    const second = afterRow(text, first + 1);
    if (second === -1 || !endsAt(text, second)) return null;
    const a = rowEnd(text, at, first), b = rowEnd(text, first + 1, second);
    return a !== null && b !== null ? { ends: [a, b], end: second } : null;
  }
  if (!isWordStart(c)) return null;
  const first = afterWord(text, at);
  const cell = cellEnd(text, at, first);
  if (text.charCodeAt(first) === COLON && first + 1 < text.length && isWordStart(text.charCodeAt(first + 1))) {
    const second = afterWord(text, first + 1);
    if (endsAt(text, second)) {
      if (cell !== null) {
        const other = cellEnd(text, first + 1, second);
        if (other !== null) return { ends: [cell, other], end: second };
      } else {
        const a = columnEnd(text, at, first), b = columnEnd(text, first + 1, second);
        if (a !== null && b !== null) return { ends: [a, b], end: second };
      }
    }
  }
  return cell !== null && endsAt(text, first) ? { ends: [cell], end: first } : null;
}

/** Where the "!" after a sheet's name ("Sheet2!") or two ("Sheet1:Sheet2!") that start at `at` is, or -1. */
export function sheetsBang(text: string, at: number): number {
  if (at >= text.length) return -1;
  if (text.charCodeAt(at) === BANG) return at;
  if (!isWordStart(text.charCodeAt(at))) return -1;
  const first = afterWord(text, at);
  if (text.charCodeAt(first) === BANG) return first;
  if (text.charCodeAt(first) !== COLON || first + 1 >= text.length || !isWordStart(text.charCodeAt(first + 1))) return -1;
  const second = afterWord(text, first + 1);
  return text.charCodeAt(second) === BANG ? second : -1;
}

/** Cut a shared formula's text into the parts that never move and its references. */
export function parseShared(text: string): SharedText {
  const pieces: (string | Reference)[] = [];
  let fixedLength = 0;
  let moves = false;
  let pending = 0; // where the text not yet in a piece starts
  const literal = (end: number): void => {
    if (end > pending) { pieces.push(text.slice(pending, end)); fixedLength += end - pending; }
  };
  const take = (start: number, prefix: string, found: { ends: End[]; end: number }): number => {
    literal(start);
    pieces.push({ prefix, ends: found.ends });
    for (const end of found.ends) {
      if ((end.column !== 0 && !end.columnFixed) || (end.row !== 0 && !end.rowFixed)) moves = true;
    }
    pending = found.end;
    return found.end;
  };

  let at = 0;
  while (at < text.length) {
    const c = text.charCodeAt(at);
    if (c === QUOTE) { at = afterQuoted(text, at, QUOTE); continue; }
    if (c === APOSTROPHE) {
      // A sheet's name in quotes: "'A1 B2'!A5", "'[1]Sheet 1'!A1".
      const end = afterQuoted(text, at, APOSTROPHE);
      if (end < text.length && text.charCodeAt(end) === BANG) {
        const found = referenceAt(text, end + 1);
        if (found !== null) { at = take(at, text.slice(at, end + 1), found); continue; }
      }
      at = end;
      continue;
    }
    if (c === SQUARE_OPEN) {
      // An outside workbook ("[1]Sheet1!A1", "[1]!Name"), or a table's column, which never moves.
      const end = afterBracket(text, at);
      const bang = sheetsBang(text, end);
      if (bang !== -1) {
        const found = referenceAt(text, bang + 1);
        if (found !== null) { at = take(at, text.slice(at, bang + 1), found); continue; }
        at = bang + 1;
        continue;
      }
      at = end;
      continue;
    }
    if (c === HASH) { at = afterError(text, at); continue; }
    if (isDigit(c) || (c === DOLLAR && isDigit(text.charCodeAt(at + 1)))) {
      const found = referenceAt(text, at);
      if (found !== null) { at = take(at, '', found); continue; }
      at = isDigit(c) ? afterNumber(text, at) : at + 1;
      continue;
    }
    if (isWordStart(c)) {
      const end = afterWord(text, at);
      const next = text.charCodeAt(end);
      // A function's name or a table's name: never moved.
      if (next === OPEN || next === SQUARE_OPEN) { at = end; continue; }
      const bang = sheetsBang(text, at);
      if (bang !== -1) {
        const found = referenceAt(text, bang + 1);
        if (found !== null) { at = take(at, text.slice(at, bang + 1), found); continue; }
        at = bang + 1;
        continue;
      }
      const found = referenceAt(text, at);
      if (found !== null) { at = take(at, '', found); continue; }
      at = end;
      continue;
    }
    at++;
  }
  literal(text.length);
  return { text, pieces, fixedLength, moves };
}

/** A column's letters: 1 is "A", 16,384 is "XFD". */
function lettersOf(column: number): string {
  let out = '';
  for (let c = column; c > 0; c = Math.floor((c - 1) / 26)) out = String.fromCharCode(65 + ((c - 1) % 26)) + out;
  return out;
}

const lettersLength = (column: number): number => (column <= 26 ? 1 : column <= 702 ? 2 : 3);
const digitsLength = (row: number): number => {
  let length = 1;
  for (let r = row; r >= 10; r = Math.floor(r / 10)) length++;
  return length;
};

/** The column an end moves to: its own for a whole row or a fixed column; -1 when the move takes it off the sheet. */
function movedColumn(end: End, columns: number): number {
  if (end.column === 0 || end.columnFixed) return end.column;
  const column = end.column + columns;
  return column >= 1 && column <= LAST_COLUMN ? column : -1;
}

/** The row an end moves to: its own for a whole column or a fixed row; -1 when the move takes it off the sheet. */
function movedRow(end: End, rows: number): number {
  if (end.row === 0 || end.rowFixed) return end.row;
  const row = end.row + rows;
  return row >= 1 && row <= LAST_ROW ? row : -1;
}

/** An end at its new place, or its own text when the move did not change it. */
function endText(end: End, column: number, row: number): string {
  if (column === end.column && row === end.row) return end.text;
  let out = '';
  if (end.column !== 0) out += (end.columnFixed ? '$' : '') + lettersOf(column);
  if (end.row !== 0) out += (end.rowFixed ? '$' : '') + String(row);
  return out;
}

function endLength(end: End, column: number, row: number): number {
  if (column === end.column && row === end.row) return end.text.length;
  let length = 0;
  if (end.column !== 0) length += (end.columnFixed ? 1 : 0) + lettersLength(column);
  if (end.row !== 0) length += (end.rowFixed ? 1 : 0) + digitsLength(row);
  return length;
}

/**
 * The text a cell `rows` rows and `columns` columns from the cell that holds the shared text has.
 * A reference that the move takes off the sheet, at either end, is "#REF!" whole.
 */
export function moveShared(shared: SharedText, rows: number, columns: number): string {
  if (!shared.moves || (rows === 0 && columns === 0)) return shared.text;
  let out = '';
  for (const piece of shared.pieces) {
    if (typeof piece === 'string') { out += piece; continue; }
    const a = piece.ends[0]!, b = piece.ends[1];
    const ac = movedColumn(a, columns), ar = movedRow(a, rows);
    const bc = b === undefined ? 0 : movedColumn(b, columns), br = b === undefined ? 0 : movedRow(b, rows);
    if (ac < 0 || ar < 0 || bc < 0 || br < 0) { out += '#REF!'; continue; }
    out += piece.prefix + endText(a, ac, ar);
    if (b !== undefined) out += ':' + endText(b, bc, br);
  }
  return out;
}

/** The length of what moveShared gives, counted without building anything. */
export function movedLength(shared: SharedText, rows: number, columns: number): number {
  if (!shared.moves || (rows === 0 && columns === 0)) return shared.text.length;
  let length = shared.fixedLength;
  for (const piece of shared.pieces) {
    if (typeof piece === 'string') continue;
    const a = piece.ends[0]!, b = piece.ends[1];
    const ac = movedColumn(a, columns), ar = movedRow(a, rows);
    const bc = b === undefined ? 0 : movedColumn(b, columns), br = b === undefined ? 0 : movedRow(b, rows);
    if (ac < 0 || ar < 0 || bc < 0 || br < 0) { length += 5; continue; }
    length += piece.prefix.length + endLength(a, ac, ar);
    if (b !== undefined) length += 1 + endLength(b, bc, br);
  }
  return length;
}

/** The index a shared formula names (`si`): a whole number, "00" and "+0" being 0; undefined when it names none. */
export function sharedIndexOf(si: string | undefined): number | undefined {
  if (si === undefined || si.length === 0 || si.length > 10) return undefined;
  let i = 0;
  if (si.charCodeAt(0) === 43 /* + */) i = 1;
  if (i >= si.length) return undefined;
  let value = 0;
  for (; i < si.length; i++) {
    const c = si.charCodeAt(i);
    if (!isDigit(c)) return undefined;
    value = value * 10 + (c - 48);
  }
  return value;
}

/** Whether a shared formula's range (`ref`, "B1:B4", "b1", "$B$1:$B$4", or its two ends the other way round) holds a cell. */
export function rangeHolds(ref: string | undefined, row: number, column: number): boolean {
  if (ref === undefined) return false;
  const colon = ref.indexOf(':');
  const a = cellEnd(ref, 0, colon === -1 ? ref.length : colon);
  const b = colon === -1 ? a : cellEnd(ref, colon + 1, ref.length);
  if (a === null || b === null) return false;
  return row >= Math.min(a.row, b.row) && row <= Math.max(a.row, b.row)
    && column >= Math.min(a.column, b.column) && column <= Math.max(a.column, b.column);
}

/** The characters one file's shared formulas have written out, counted against LIMITS.zipUnpackedBytes. */
export interface FormulaBudget {
  characters: number;
}

/** The start of the mark a cell holds until the end of its sheet: no XML text can hold it. */
const MARK = '\u0000';

/** The shared formulas of one sheet: the first text given for each index, and the cells that use one. */
export class SharedFormulas {
  /** The first text given for each index, with the cell that holds it. */
  private readonly texts = new Map<number, { readonly text: string; readonly row: number; readonly column: number }>();
  private readonly parsed = new Map<number, SharedText>();
  /** One mark for each index, for the cells that write no text of their own: a million cells hold one string. */
  private readonly marks = new Map<number, string>();
  private readonly indexOfMark = new Map<string, number>();
  private noted = false;

  /**
   * A cell whose formula says t="shared": the formula it holds until the end of the sheet. It gives
   * the text of its index when it is the first to give one with a range that holds its own cell.
   */
  note(row: number, column: number, si: string | undefined, ref: string | undefined, text: string): string {
    const index = sharedIndexOf(si);
    // A cell that names no index keeps what it writes.
    if (index === undefined) return text;
    if (!this.texts.has(index) && rangeHolds(ref, row, column)) this.texts.set(index, { text, row, column });
    this.noted = true;
    // The cell's own text is kept with the mark: it is the cell's formula when no cell gives a text for the index.
    if (text !== '') return MARK + index + MARK + text;
    let mark = this.marks.get(index);
    if (mark === undefined) {
      mark = MARK + index;
      this.marks.set(index, mark);
      this.indexOfMark.set(mark, index);
    }
    return mark;
  }

  /**
   * Write out the formula of every cell that holds a mark. The characters are counted first, with
   * nothing built, and a file whose formulas would be over the bound is refused before any is built.
   */
  resolve(cells: SheetCell[], budget: FormulaBudget): void {
    if (!this.noted) return;
    for (const cell of cells) {
      const source = this.sourceOf(cell);
      if (source === undefined) continue;
      budget.characters += typeof source === 'string' ? source.length : movedLength(source.shared, source.rows, source.columns);
      if (budget.characters > LIMITS.zipUnpackedBytes) throw unsafe();
    }
    for (let k = 0; k < cells.length; k++) {
      const source = this.sourceOf(cells[k]!);
      if (source === undefined) continue;
      // The cell is the walk's own object, not yet in any model: its formula is written in place, so a
      // sheet of a million cells does not hold a second million objects while it is written out.
      (cells[k] as { formula?: string }).formula = typeof source === 'string' ? source : moveShared(source.shared, source.rows, source.columns);
    }
  }

  /**
   * Where the formula of a cell that holds a mark comes from: the shared text and the distance from
   * the cell that gives it, or the cell's own text when no cell gives a text for its index.
   * Undefined for a cell that holds no mark.
   */
  private sourceOf(cell: SheetCell): { shared: SharedText; rows: number; columns: number } | string | undefined {
    const mark = cell.formula;
    if (mark === undefined || mark.charCodeAt(0) !== 0) return undefined;
    let index = this.indexOfMark.get(mark);
    let own = '';
    if (index === undefined) {
      const second = mark.indexOf(MARK, 1);
      index = Number(mark.slice(1, second));
      own = mark.slice(second + 1);
    }
    const given = this.texts.get(index);
    if (given === undefined) return own;
    let shared = this.parsed.get(index);
    if (shared === undefined) {
      shared = parseShared(given.text);
      this.parsed.set(index, shared);
    }
    return { shared, rows: cell.row - given.row, columns: cell.column - given.column };
  }
}
