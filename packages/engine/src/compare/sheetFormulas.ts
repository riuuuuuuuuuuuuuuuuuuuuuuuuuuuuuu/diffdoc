// The references inside a formula, so a formula is compared by its place (Stage 14 Part G1, the
// note from Part E under Part G: "A formula must be compared by its place, so an inserted row does
// not make every formula below it a change").
//
// A formula is read as pieces: the text it writes, as written, and the references it holds. A
// reference is a cell, a range of cells, a range of whole columns or of whole rows, with or without
// a sheet's name (or a range of sheets). Nothing is calculated, and nothing that is not a reference
// is read as one:
// - a function's name ("LOG10(" is a function, although LOG10 is a cell of an XLSX sheet);
// - a defined name (in an XLS, "TAX2026" is a name: the column TAX is past IV, the last column of an
//   XLS sheet; in an XLSX it is the cell in column 13,570, row 2026, as Excel reads it);
// - a text in quotes ("B12");
// - a table's column (Table1[Price], [@Price]);
// - a reference to another workbook ([Budget.xlsx]Sheet1!A1, ['Budget2025.ods'#$Sheet1.A1]): it
//   names cells that this comparison does not pair, so it is compared as written;
// - an error (#REF!).
// An XLS formula kept as its tokens (14.73: lowercase hexadecimal, when its tokens cannot be read
// as text) holds no reference this can read, and is compared as written.
//
// The three notations: an XLSX and an XLS write A1 references (Sheet1!A1, 'My Sheet'!$B$2:C9,
// Sheet1:Sheet3!A1, A:C, 1:3), with the bounds of their own sheets; an ODS writes OpenFormula
// references, each in brackets ([.A1], [$'Sheet 2'.A1:.B9], [.A:.C], [.1:.3]).
//
// The old formula is rewritten through the pairing of the rows, the columns and the sheets
// (compare/sheetPairing.ts): a single reference follows its cell, wherever the cell went (a moved
// row too); each end of a range goes where its own line went, a moved line too, and an end on a
// removed line goes to the first paired line after it (the first end) or the last paired line
// before it (the last end), in the old sheet's order, so a range that a row was inserted into
// grows and a range whose last row was removed shrinks, as a spreadsheet program adjusts them;
// a reference to a removed cell, row,
// column or sheet is #REF!, which never equals anything; a line past the lines the comparison
// paired moves by the difference of the two sheets' lengths. Two formulas are the same when the
// rewritten old one equals the new one, piece by piece.

import type { SpreadsheetFormat } from '../model/file.ts';
import { columnLetters } from '../model/location.ts';
import { sheetNeedsQuotes } from '../readers/xls/formula.ts';

/** How a format writes its references. A CSV or a TSV has no formulas. */
export type Notation = 'xlsx' | 'xls' | 'ods';

export function notationOf(format: SpreadsheetFormat): Notation | undefined {
  return format === 'xlsx' || format === 'xls' || format === 'ods' ? format : undefined;
}

/** The last row and column of a sheet of each notation (Excel 2007 on, Excel 97 to 2003, LibreOffice 26). */
const BOUNDS: Record<Notation, { readonly rows: number; readonly columns: number }> = {
  xlsx: { rows: 1_048_576, columns: 16_384 },
  xls: { rows: 65_536, columns: 256 },
  ods: { rows: 1_048_576, columns: 16_384 },
};

/** One end of a reference: a row, a column, or both, each relative or absolute. */
export interface Corner {
  readonly row?: number;
  readonly column?: number;
  readonly rowAbsolute: boolean;
  readonly columnAbsolute: boolean;
}

/** The sheet a reference names: one sheet, or a range of sheets (Sheet1:Sheet3!A1). */
export interface SheetPart {
  readonly first: string;
  readonly last?: string;
  /** An ODS writes "$" before a sheet's name that stays when the formula is copied. */
  readonly absolute?: boolean;
}

/** A reference in a formula. `area` says which parts the corners have: a cell, whole columns or whole rows. */
export interface Reference {
  readonly text: string;
  readonly sheet?: SheetPart;
  readonly area: 'cell' | 'column' | 'row';
  readonly start: Corner;
  readonly end?: Corner;
}

/** A formula as pieces: a text as written, or a reference. */
export type Piece = string | Reference;

export interface ParsedFormula {
  readonly pieces: readonly Piece[];
}

// ---------------------------------------------------------------------------
// Reading a formula.

const isAsciiLetter = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isDigit = (c: number): boolean => c >= 48 && c <= 57;

/** A character of a word: a letter, a digit, "_", ".", "$", "\", "?", or any character past ASCII. */
const isWordChar = (c: number): boolean =>
  isAsciiLetter(c) || isDigit(c) || c === 95 || c === 46 || c === 36 || c === 92 || c === 63 || c >= 128;

/** A column's letters, as a number: A is 1, XFD is 16,384. */
function columnNumber(letters: string): number {
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + ((letters.charCodeAt(i) | 32) - 96);
  return n;
}

const CELL = /^(\$?)([A-Za-z]{1,3})(\$?)([0-9]+)$/;
const COLUMN = /^(\$?)([A-Za-z]{1,3})$/;
const ROW = /^(\$?)([0-9]+)$/;

/** A word read as a cell, a column or a row, inside the bounds, or undefined. */
function cornerOf(word: string, kind: 'cell' | 'column' | 'row', notation: Notation): Corner | undefined {
  const bounds = BOUNDS[notation];
  if (kind === 'cell') {
    const m = CELL.exec(word);
    if (m === null) return undefined;
    const column = columnNumber(m[2]!);
    const row = Number(m[4]);
    if (m[4]!.length > 7 || column > bounds.columns || row < 1 || row > bounds.rows) return undefined;
    return { row, column, rowAbsolute: m[3] === '$', columnAbsolute: m[1] === '$' };
  }
  if (kind === 'column') {
    const m = COLUMN.exec(word);
    if (m === null) return undefined;
    const column = columnNumber(m[2]!);
    if (column > bounds.columns) return undefined;
    return { column, rowAbsolute: false, columnAbsolute: m[1] === '$' };
  }
  const m = ROW.exec(word);
  if (m === null || m[2]!.length > 7) return undefined;
  const row = Number(m[2]);
  if (row < 1 || row > bounds.rows) return undefined;
  return { row, rowAbsolute: m[1] === '$', columnAbsolute: false };
}

/** The end of a word that starts at `at`. */
function wordEnd(text: string, at: number): number {
  let i = at;
  while (i < text.length && isWordChar(text.charCodeAt(i))) i++;
  return i;
}

/** Where a text in double quotes that opens at `at` ends (after its closing quote; "" is a quote inside it). */
function stringEnd(text: string, at: number): number {
  let i = at + 1;
  while (i < text.length) {
    if (text.charCodeAt(i) === 34) {
      if (text.charCodeAt(i + 1) === 34) { i += 2; continue; }
      return i + 1;
    }
    i++;
  }
  return text.length;
}

/** Where a name in single quotes that opens at `at` ends (after its closing quote; '' is a quote inside it). */
function quotedEnd(text: string, at: number): number {
  let i = at + 1;
  while (i < text.length) {
    if (text.charCodeAt(i) === 39) {
      if (text.charCodeAt(i + 1) === 39) { i += 2; continue; }
      return i + 1;
    }
    i++;
  }
  return -1;
}

/** Where a bracket that opens at `at` closes (after its "]"), with brackets inside it counted, or -1. */
function bracketEnd(text: string, at: number): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 91) depth++;
    else if (c === 93 && --depth === 0) return i + 1;
    else if (c === 39) {
      // A quote inside a structured reference escapes the next character ('[ or ']).
      i++;
    }
  }
  return -1;
}

/** A quoted name as it means: the quotes taken off and '' read as one quote. */
const unquote = (quoted: string): string => quoted.slice(1, -1).replaceAll("''", "'");

/**
 * The reference that starts at `at`, after any sheet's name (an A1 notation): a cell, a range of
 * cells, of columns or of rows. Returns the reference's corners and where it ends, or undefined.
 */
function a1Area(text: string, at: number, notation: Notation): { area: Reference['area']; start: Corner; end?: Corner; stop: number } | undefined {
  const firstEnd = wordEnd(text, at);
  if (firstEnd === at) return undefined;
  const first = text.slice(at, firstEnd);
  const next = text.charCodeAt(firstEnd);
  // A function's name, or a table's column.
  if (next === 40 || next === 91) return undefined;
  const cell = cornerOf(first, 'cell', notation);
  if (next === 58) {
    const secondEnd = wordEnd(text, firstEnd + 1);
    const second = text.slice(firstEnd + 1, secondEnd);
    const after = text.charCodeAt(secondEnd);
    if (second !== '' && after !== 40 && after !== 91 && after !== 33) {
      if (cell !== undefined) {
        const end = cornerOf(second, 'cell', notation);
        if (end !== undefined) return { area: 'cell', start: cell, end, stop: secondEnd };
      } else {
        const columnStart = cornerOf(first, 'column', notation);
        const columnEnd = columnStart && cornerOf(second, 'column', notation);
        if (columnStart && columnEnd) return { area: 'column', start: columnStart, end: columnEnd, stop: secondEnd };
        const rowStart = cornerOf(first, 'row', notation);
        const rowEnd = rowStart && cornerOf(second, 'row', notation);
        if (rowStart && rowEnd) return { area: 'row', start: rowStart, end: rowEnd, stop: secondEnd };
      }
    }
  }
  if (cell !== undefined) return { area: 'cell', start: cell, stop: firstEnd };
  return undefined;
}

/** A formula of an XLSX or an XLS, read as pieces. */
function parseA1(text: string, notation: Notation): Piece[] {
  const pieces: Piece[] = [];
  let plain = 0;
  const flush = (to: number): void => { if (to > plain) pieces.push(text.slice(plain, to)); };
  let i = 0;
  // Whether the character before `i` ends a word or a bracket, so a "[" there opens a table's column.
  const afterWord = (at: number): boolean => at > 0 && (isWordChar(text.charCodeAt(at - 1)) || text.charCodeAt(at - 1) === 93);
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (c === 34) { i = stringEnd(text, i); continue; }
    if (c === 91) {
      // A table's column (Table1[Price], [@Price], [[#This Row],[Price]]), or another workbook
      // ([Budget.xlsx]Sheet1!A1): both are kept as written.
      const end = bracketEnd(text, i);
      if (end < 0) { i = text.length; continue; }
      if (!afterWord(i)) {
        const nameEnd = wordEnd(text, end);
        if (text.charCodeAt(nameEnd) === 33) {
          const area = a1Area(text, nameEnd + 1, notation);
          i = area === undefined ? wordEnd(text, nameEnd + 1) : area.stop;
          continue;
        }
      }
      i = end;
      continue;
    }
    if (c === 39) {
      const end = quotedEnd(text, i);
      if (end < 0) { i = text.length; continue; }
      if (text.charCodeAt(end) !== 33) { i = end; continue; }
      const name = unquote(text.slice(i, end));
      const area = a1Area(text, end + 1, notation);
      if (name.startsWith('[') || area === undefined) {
        // Another workbook's sheet, or no reference after the sheet (a name of the sheet, #REF!).
        i = area === undefined ? Math.max(end + 1, wordEnd(text, end + 1)) : area.stop;
        continue;
      }
      const colon = name.indexOf(':');
      const sheet: SheetPart = colon < 0 ? { first: name } : { first: name.slice(0, colon), last: name.slice(colon + 1) };
      flush(i);
      pieces.push({ text: text.slice(i, area.stop), sheet, area: area.area, start: area.start, ...(area.end ? { end: area.end } : {}) });
      i = plain = area.stop;
      continue;
    }
    if (isWordChar(c) && !afterWordStart(text, i)) {
      const end = wordEnd(text, i);
      const next = text.charCodeAt(end);
      if (next === 40 || next === 91) { i = end; continue; }
      // A sheet's name, or a range of sheets, before "!".
      let sheet: SheetPart | undefined;
      let refStart = i;
      if (next === 33) {
        sheet = { first: text.slice(i, end) };
        refStart = end + 1;
      } else if (next === 58) {
        const lastEnd = wordEnd(text, end + 1);
        if (lastEnd > end + 1 && text.charCodeAt(lastEnd) === 33) {
          sheet = { first: text.slice(i, end), last: text.slice(end + 1, lastEnd) };
          refStart = lastEnd + 1;
        }
      }
      const area = a1Area(text, refStart, notation);
      if (area === undefined) {
        i = sheet === undefined ? end : Math.max(refStart, wordEnd(text, refStart));
        continue;
      }
      flush(i);
      pieces.push({ text: text.slice(i, area.stop), ...(sheet ? { sheet } : {}), area: area.area, start: area.start, ...(area.end ? { end: area.end } : {}) });
      i = plain = area.stop;
      continue;
    }
    i++;
  }
  flush(text.length);
  return pieces;
}

/** Whether `i` is inside a word that started before it (so it is not the start of a reference). */
const afterWordStart = (text: string, i: number): boolean => i > 0 && isWordChar(text.charCodeAt(i - 1));

/** A sheet's name in an ODS reference, from `at`: in quotes or plain, up to the ".". */
function odsSheetName(content: string, at: number): { name: string; stop: number } | undefined {
  if (content.charCodeAt(at) === 39) {
    const end = quotedEnd(content, at);
    if (end < 0) return undefined;
    return { name: unquote(content.slice(at, end)), stop: end };
  }
  let i = at;
  while (i < content.length && content[i] !== '.' && content[i] !== ':' && content[i] !== '\'') i++;
  return { name: content.slice(at, i), stop: i };
}

/** One part of an ODS reference ("$Sheet1.A1", ".A1", ".$A", ".$1"), or undefined. */
function odsPart(content: string, at: number, notation: Notation): { sheet?: string; absolute: boolean; corner: Corner; kind: Reference['area']; stop: number } | undefined {
  let i = at;
  let absolute = false;
  if (content[i] === '$') { absolute = true; i++; }
  let sheet: string | undefined;
  if (content[i] !== '.') {
    const name = odsSheetName(content, i);
    if (name === undefined || name.name === '') return undefined;
    sheet = name.name;
    i = name.stop;
  } else if (absolute) {
    return undefined;
  }
  if (content[i] !== '.') return undefined;
  i++;
  let stop = i;
  while (stop < content.length && content[stop] !== ':') stop++;
  const word = content.slice(i, stop);
  for (const kind of ['cell', 'column', 'row'] as const) {
    const corner = cornerOf(word, kind, notation);
    if (corner !== undefined) return { ...(sheet !== undefined ? { sheet } : {}), absolute, corner, kind, stop };
  }
  return undefined;
}

/** The inside of an ODS bracket read as a reference, or undefined (another workbook, an error, a name). */
function odsReference(content: string, text: string, notation: Notation): Reference | undefined {
  if (content.includes('#')) return undefined;
  const first = odsPart(content, 0, notation);
  if (first === undefined) return undefined;
  if (first.stop === content.length) {
    if (first.kind !== 'cell') return undefined;
    return { text, ...(first.sheet !== undefined ? { sheet: { first: first.sheet, ...(first.absolute ? { absolute: true } : {}) } } : {}), area: 'cell', start: first.corner };
  }
  if (content[first.stop] !== ':') return undefined;
  const second = odsPart(content, first.stop + 1, notation);
  if (second === undefined || second.stop !== content.length || second.kind !== first.kind) return undefined;
  if (first.sheet === undefined && second.sheet !== undefined) return undefined;
  const sheet: SheetPart | undefined = first.sheet === undefined ? undefined : {
    first: first.sheet,
    ...(second.sheet !== undefined && second.sheet !== first.sheet ? { last: second.sheet } : {}),
    ...(first.absolute ? { absolute: true } : {}),
  };
  return { text, ...(sheet ? { sheet } : {}), area: first.kind, start: first.corner, end: second.corner };
}

/** A formula of an ODS, read as pieces: each reference is in brackets. */
function parseOds(text: string, notation: Notation): Piece[] {
  const pieces: Piece[] = [];
  let plain = 0;
  let i = 0;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (c === 34) { i = stringEnd(text, i); continue; }
    if (c !== 91) { i++; continue; }
    // The bracket closes at the first "]" outside a quoted name.
    let end = i + 1;
    while (end < text.length && text.charCodeAt(end) !== 93) {
      if (text.charCodeAt(end) === 39) {
        const q = quotedEnd(text, end);
        if (q < 0) { end = text.length; break; }
        end = q;
      } else end++;
    }
    if (end >= text.length) { i = text.length; continue; }
    const whole = text.slice(i, end + 1);
    const reference = odsReference(text.slice(i + 1, end), whole, notation);
    if (reference !== undefined) {
      if (i > plain) pieces.push(text.slice(plain, i));
      pieces.push(reference);
      plain = end + 1;
    }
    i = end + 1;
  }
  if (text.length > plain) pieces.push(text.slice(plain));
  return pieces;
}

/** An XLS formula kept as its tokens (14.73): lowercase hexadecimal, and the shared tokens after a colon. */
const KEPT_TOKENS = /^[0-9a-f]+(?::[0-9a-f]*)?$/;

/** A formula read as pieces, in its notation. */
export function parseFormula(text: string, notation: Notation): ParsedFormula {
  if (notation === 'xls' && KEPT_TOKENS.test(text)) return { pieces: [text] };
  return { pieces: notation === 'ods' ? parseOds(text, notation) : parseA1(text, notation) };
}

/**
 * A formula's text with "_xlfn." and "_xlws." taken off the front of each function's name, outside
 * the texts in quotes: an XLSX writes them before a function newer than the file format
 * (_xlfn.XLOOKUP), and they are not part of the formula (the review of 2026-12-29, rule 3c).
 */
export function withoutPrefixes(text: string): string {
  if (!PREFIX_ANYWHERE.test(text)) return text;
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text.charCodeAt(i) === 34) {
      const end = stringEnd(text, i);
      out += text.slice(i, end);
      i = end;
      continue;
    }
    const quote = text.indexOf('"', i);
    const stop = quote === -1 ? text.length : quote;
    out += text.slice(i, stop).replace(PREFIX, '');
    i = stop;
  }
  return out;
}

const PREFIX = /_xl(?:fn|ws)\./gi;
const PREFIX_ANYWHERE = /_xl(?:fn|ws)\./i;

// ---------------------------------------------------------------------------
// The shape of a formula, for lining up rows and columns.

/**
 * A key that a formula and the same formula copied to another row share: each relative row is
 * written as its distance from the cell's own row, and each relative column as its distance from
 * the cell's own column after both are put through `column` (a column of the old sheet to its new
 * one, for lining up the rows once the columns are paired). Used only to line up rows and columns;
 * the cell pass compares the formulas by `rewrite`.
 */
export function formulaShape(formula: ParsedFormula, row: number, column: number, mapColumn?: (column: number) => number | undefined): string {
  if (formula.pieces.length === 1 && typeof formula.pieces[0] === 'string') return withoutPrefixes(formula.pieces[0]);
  const own = mapColumn ? mapColumn(column) : column;
  let key = '';
  for (const piece of formula.pieces) {
    if (typeof piece === 'string') { const plain = withoutPrefixes(piece); key += `${plain.length}'${plain}`; continue; }
    key += '\u0001';
    if (piece.sheet) key += `${piece.sheet.absolute ? '$' : ''}${piece.sheet.first}\u0002${piece.sheet.last ?? ''}\u0002`;
    // A reference to another sheet keeps its columns as written, counted from the cell's own column as written.
    const mapped = piece.sheet ? undefined : mapColumn;
    const base = piece.sheet ? column : own;
    const corner = (c: Corner): string => {
      let out = '';
      if (c.column !== undefined) {
        const at = mapped ? mapped(c.column) : c.column;
        out += at === undefined ? 'C?' : c.columnAbsolute ? `C$${at}` : `C${base === undefined ? '?' : at - base}`;
      }
      if (c.row !== undefined) out += c.rowAbsolute ? `R$${c.row}` : `R${c.row - row}`;
      return out;
    };
    key += corner(piece.start);
    if (piece.end) key += `:${corner(piece.end)}`;
  }
  return key;
}

// ---------------------------------------------------------------------------
// Rewriting the old formula through the pairing.

/** Where the lines of one axis of an old sheet went (compare/sheetPairing.ts gives it). */
export interface LineMap {
  /** The new line of an old line, wherever it went, or undefined when it was removed. */
  one(line: number): number | undefined;
  /** The new line a range's first end goes to: its own pair, else the first paired line after it in the old order. */
  first(line: number): number | undefined;
  /** The new line a range's last end goes to: its own pair, else the last paired line before it in the old order. */
  last(line: number): number | undefined;
  /**
   * The other new lines a reference to this old line may name and still be the same reference
   * (past the last line the two sheets lined up: as written, or moved by the lines put in or taken
   * out at the end as well), or none.
   */
  others?(line: number, end: 'one' | 'first' | 'last'): readonly number[];
}

/** What a sheet of the old file became: its new name and where its rows and columns went. */
export interface SheetMap {
  readonly name: string;
  readonly rows: LineMap;
  readonly columns: LineMap;
}

/** The pairing as the rewriting reads it. */
export interface FormulaPairing {
  /** What an old sheet became: its map, 'removed', or undefined when the old file has no sheet of this name. */
  sheet(name: string): SheetMap | 'removed' | undefined;
}

/** A reference the rewriting gives: a reference, or #REF! when what it named was removed. */
type Rewritten = Reference | 'ref';

const REF_TEXT = '#REF!';

function mapCorner(corner: Corner, rows: LineMap, columns: LineMap, end: 'one' | 'first' | 'last'): Corner | undefined {
  let row = corner.row;
  let column = corner.column;
  if (row !== undefined) {
    row = rows[end](row);
    if (row === undefined) return undefined;
  }
  if (column !== undefined) {
    column = columns[end](column);
    if (column === undefined) return undefined;
  }
  return { ...(row !== undefined ? { row } : {}), ...(column !== undefined ? { column } : {}), rowAbsolute: corner.rowAbsolute, columnAbsolute: corner.columnAbsolute };
}

function rewriteReference(reference: Reference, own: SheetMap, pairing: FormulaPairing): Rewritten | Reference {
  let map: SheetMap = own;
  let sheet: SheetPart | undefined;
  if (reference.sheet) {
    const first = pairing.sheet(reference.sheet.first);
    // A sheet the old file does not have: the reference is kept as written.
    if (first === undefined) return reference;
    if (first === 'removed') return 'ref';
    let last: string | undefined;
    if (reference.sheet.last !== undefined) {
      const lastMap = pairing.sheet(reference.sheet.last);
      if (lastMap === 'removed') return 'ref';
      last = lastMap === undefined ? reference.sheet.last : lastMap.name;
    }
    map = first;
    sheet = { first: first.name, ...(last !== undefined ? { last } : {}), ...(reference.sheet.absolute ? { absolute: true } : {}) };
  }
  const start = mapCorner(reference.start, map.rows, map.columns, reference.end ? 'first' : 'one');
  if (start === undefined) return 'ref';
  let end: Corner | undefined;
  if (reference.end) {
    end = mapCorner(reference.end, map.rows, map.columns, 'last');
    if (end === undefined) return 'ref';
    if ((start.row !== undefined && end.row !== undefined && start.row > end.row)
      || (start.column !== undefined && end.column !== undefined && start.column > end.column)) return 'ref';
  }
  return { text: reference.text, ...(sheet ? { sheet } : {}), area: reference.area, start, ...(end ? { end } : {}) };
}

/** A key of one piece, written so no two different pieces share it. */
function pieceKey(piece: Piece | 'ref'): string {
  if (piece === 'ref') return '\u0003';
  if (typeof piece === 'string') { const plain = withoutPrefixes(piece); return `${plain.length}'${plain}`; }
  const corner = (c: Corner): string =>
    `${c.column === undefined ? '' : `${c.columnAbsolute ? '$' : ''}C${c.column}`}${c.row === undefined ? '' : `${c.rowAbsolute ? '$' : ''}R${c.row}`}`;
  const sheet = piece.sheet ? `${piece.sheet.absolute ? '$' : ''}${piece.sheet.first.length}'${piece.sheet.first}${piece.sheet.last === undefined ? '' : `:${piece.sheet.last.length}'${piece.sheet.last}`}` : '';
  return `\u0001${sheet}\u0002${piece.area}${corner(piece.start)}${piece.end ? `:${corner(piece.end)}` : ''}`;
}

/** The key of a formula as it is: two formulas with the same key are the same formula. */
export function formulaKey(formula: ParsedFormula): string {
  return formula.pieces.map(pieceKey).join('');
}

/** A sheet's name as a reference writes it, with quotes when it needs them. */
function sheetText(part: SheetPart, notation: Notation): string {
  if (notation === 'ods') {
    const one = (name: string): string => (/^[\p{L}\p{N}_]+$/u.test(name) ? name : `'${name.replaceAll("'", "''")}'`);
    return `${part.absolute ? '$' : ''}${one(part.first)}`;
  }
  const names = part.last === undefined ? part.first : `${part.first}:${part.last}`;
  const quote = sheetNeedsQuotes(part.first) || (part.last !== undefined && sheetNeedsQuotes(part.last)) || names.includes("'");
  return quote ? `'${names.replaceAll("'", "''")}'` : names;
}

/** One end of a reference as A1 writes it ("$B$2", "C", "$3"). */
function cornerText(corner: Corner): string {
  const column = corner.column === undefined ? '' : `${corner.columnAbsolute ? '$' : ''}${columnLetters(corner.column)}`;
  const row = corner.row === undefined ? '' : `${corner.rowAbsolute ? '$' : ''}${corner.row}`;
  return column + row;
}

/** A reference written in its notation. */
function referenceText(reference: Reference, notation: Notation): string {
  if (notation === 'ods') {
    const sheet = reference.sheet ? sheetText(reference.sheet, notation) : '';
    const last = reference.sheet?.last !== undefined ? sheetText({ first: reference.sheet.last, ...(reference.sheet.absolute ? { absolute: true } : {}) }, notation) : '';
    return `[${sheet}.${cornerText(reference.start)}${reference.end ? `:${last}.${cornerText(reference.end)}` : ''}]`;
  }
  const sheet = reference.sheet ? `${sheetText(reference.sheet, notation)}!` : '';
  return `${sheet}${cornerText(reference.start)}${reference.end ? `:${cornerText(reference.end)}` : ''}`;
}

/** Whether a reference the rewriting gave is the one that was written (the same sheets, the same corners). */
function unchanged(before: Reference, after: Reference): boolean {
  return pieceKey(before) === pieceKey(after);
}

export interface RewrittenFormula {
  /** The key to compare with `formulaKey` of the new formula. */
  readonly key: string;
  /** The rewritten formula as text: each reference that did not move as written, each one that moved in its notation. */
  readonly text: string;
}

/**
 * The old formula with every reference moved to where its cells went: `own` is the map of the
 * sheet the formula stands on, and `pairing` gives the map of any sheet a reference names.
 */
export function rewrite(formula: ParsedFormula, notation: Notation, own: SheetMap, pairing: FormulaPairing): RewrittenFormula {
  let key = '';
  let text = '';
  for (const piece of formula.pieces) {
    if (typeof piece === 'string') {
      key += pieceKey(piece);
      text += piece;
      continue;
    }
    const after = rewriteReference(piece, own, pairing);
    if (after === 'ref') {
      key += pieceKey('ref');
      text += REF_TEXT;
      continue;
    }
    key += pieceKey(after);
    text += unchanged(piece, after) ? piece.text : referenceText(after, notation);
  }
  return { key, text };
}

/** The key of the sheet part of a reference, as pieceKey writes it. */
function sheetKey(part: SheetPart | undefined): string {
  return part ? `${part.absolute ? '$' : ''}${part.first.length}'${part.first}${part.last === undefined ? '' : `:${part.last.length}'${part.last}`}` : '';
}

/** The new lines an old line may become at one end of a reference: its own first, then the others. */
function accepted(lines: LineMap, line: number, end: 'one' | 'first' | 'last'): { primary: number | undefined; all: readonly number[]; others: boolean } {
  const primary = lines[end](line);
  const others = lines.others?.(line, end) ?? [];
  const all = primary === undefined ? others : [primary, ...others];
  return { primary, all, others: others.length > 0 };
}

/** Whether a reference of the new formula is the old reference moved to where its cells went. */
function sameReference(reference: Reference, own: SheetMap, pairing: FormulaPairing, now: Reference): boolean {
  let map: SheetMap = own;
  let sheet: SheetPart | undefined;
  if (reference.sheet) {
    const first = pairing.sheet(reference.sheet.first);
    // A sheet the old file does not have: the reference is kept as written.
    if (first === undefined) return pieceKey(reference) === pieceKey(now);
    if (first === 'removed') return false;
    let last: string | undefined;
    if (reference.sheet.last !== undefined) {
      const lastMap = pairing.sheet(reference.sheet.last);
      if (lastMap === 'removed') return false;
      last = lastMap === undefined ? reference.sheet.last : lastMap.name;
    }
    map = first;
    sheet = { first: first.name, ...(last !== undefined ? { last } : {}), ...(reference.sheet.absolute ? { absolute: true } : {}) };
  }
  if (sheetKey(sheet) !== sheetKey(now.sheet) || reference.area !== now.area || (reference.end === undefined) !== (now.end === undefined)) return false;
  const startEnd = reference.end ? 'first' : 'one';
  /** One axis of one corner: the line the new formula names is one the old line may become. */
  const fits = (lines: LineMap, old: number | undefined, line: number | undefined, end: 'one' | 'first' | 'last'): ReturnType<typeof accepted> | undefined | false => {
    if (old === undefined || line === undefined) return old === line ? undefined : false;
    const found = accepted(lines, old, end);
    return found.all.includes(line) ? found : false;
  };
  const corner = (c: Corner, n: Corner, end: 'one' | 'first' | 'last') => {
    if (c.rowAbsolute !== n.rowAbsolute || c.columnAbsolute !== n.columnAbsolute) return false;
    const row = fits(map.rows, c.row, n.row, end);
    const column = fits(map.columns, c.column, n.column, end);
    if (row === false || column === false) return false;
    return { row, column };
  };
  const start = corner(reference.start, now.start, startEnd);
  if (start === false) return false;
  if (!reference.end) return true;
  const end = corner(reference.end, now.end!, 'last');
  if (end === false) return false;
  // A range whose ends came out reversed is #REF! (as rewriteReference says), unless another reading of an end was taken.
  const reversed = (x: ReturnType<typeof accepted> | undefined, y: ReturnType<typeof accepted> | undefined): boolean =>
    x !== undefined && y !== undefined && !x.others && !y.others && x.primary !== undefined && y.primary !== undefined && x.primary > y.primary;
  return !reversed(start.row, end.row) && !reversed(start.column, end.column);
}

/** Two formulas' text pieces as one list: a text next to a text is one text. */
function joined(pieces: readonly Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (typeof piece === 'string' && typeof last === 'string') out[out.length - 1] = last + piece;
    else out.push(piece);
  }
  return out;
}

/**
 * Whether the new formula is the old one with every reference moved to where its cells went (the
 * comparison of a formula by its place): each text the same, "_xlfn." and "_xlws." left out, and
 * each reference's ends the new lines the pairing gives, or past the last line the two sheets lined
 * up one of the other lines the maps allow (LineMap.others).
 */
export function formulaMatches(formula: ParsedFormula, own: SheetMap, pairing: FormulaPairing, now: ParsedFormula): boolean {
  const before = joined(formula.pieces);
  const after = joined(now.pieces);
  if (before.length !== after.length) return false;
  for (let k = 0; k < before.length; k++) {
    const x = before[k]!;
    const y = after[k]!;
    if (typeof x === 'string' || typeof y === 'string') {
      if (typeof x !== 'string' || typeof y !== 'string' || withoutPrefixes(x) !== withoutPrefixes(y)) return false;
      continue;
    }
    if (!sameReference(x, own, pairing, y)) return false;
  }
  return true;
}
