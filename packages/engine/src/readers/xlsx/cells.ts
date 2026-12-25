// One sheet part of an XLSX file, walked once (Stage 14 Part C, the plan's Part C: "the cells
// (value, formula as written, cached value, style index, merged cells as one cell in the top-left
// corner)").
//
// The same walk serves two callers: the reader that keeps the cells, and the exact count that runs
// before anything is kept when the cheap bound says the file may be over the cell limit. With
// `keep` off, no cell object is made and no value is built; only the count is returned.
//
// A cell is a cell when it holds a value, a formula or an inline string, or when it is empty but
// has a format that sets something. An empty cell with no format is not a cell (the shared
// language's rule, model/sheet.ts), so a sheet that only grew at the bottom holds nothing there.
//
// A sheet may name the same place more than once: two `<c>` with the same address, the same row
// written twice, or a cell with no address after the sheet went back. The model holds one cell at
// a place, as for an XLS (the owner's answer of 2026-12-24, 14.59): the last value written, with
// its formula, and the last format written, and a cell with no value never removes a value. A `<c>`
// with no `s` names no style, so it writes no format and the place keeps the one it had; that is
// what LibreOffice shows (measured with LibreOffice 26.2, review-shots/s14-e-round6.md). The two
// readers share that code (readers/places.ts). The count is of the `<c>` elements that make a cell,
// so it is never lower than the cells the model holds.
//
// The formula is kept as the file stores it: the text of `<f>`, with no leading "=" added and
// nothing calculated. A cell that shares its formula with another cell (`<f t="shared" si="0"/>`)
// keeps its own full formula: the shared text with its relative references moved to the cell, as
// Excel and LibreOffice show it (the owner's answer of 2026-12-24, 14.62; sharedFormula.ts). The
// shared text may come after the cell, so the formulas are written out at the end of the sheet,
// and before the cells a merged range covers are dropped (read.ts), because the shared text may
// stand in a covered cell. 14.59 holds for them as for every formula: the cell at a place has the
// formula of the last value written there.
//
// The walk is written for a sheet of a million cells: one state object is reused from cell to
// cell, nothing is allocated per element, and the element's own attributes are read by name.

import type { CellFormat, CellValue, SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import { cellLook } from '../../compare/sheetLook.ts';
import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { SheetPlaces, type PlaceStyles } from '../places.ts';
import { damaged, unsafe } from '../refusal.ts';
import type { Tag } from '../xml.ts';
import { linkFormulas, type LinkNames } from './links.ts';
import { SharedFormulas, type FormulaBudget } from './sharedFormula.ts';
import { formatDifference, type StyleTable } from './styles.ts';

/** What one walk of a sheet part found. */
export interface SheetWalk {
  /** The cells the sheet holds, in file order. Empty when the walk only counts. */
  readonly cells: SheetCell[];
  /** How many cells the sheet holds. */
  readonly count: number;
  /** Merged ranges as flat quadruples (first row, first column, last row, last column). Empty when the walk only counts. */
  readonly merges: number[];
}

/**
 * An attribute of a row or a cell by its own name. The address (`r`), the type (`t`), the style
 * index (`s`) and a merged range (`ref`) are written without a prefix by every spreadsheet
 * program, so they are read straight from the element: a sheet of a million cells asks for three
 * of them a cell, and walking the element's attributes each time would cost more than the parse.
 */
const own = (tag: Tag, name: string): string | undefined => tag.attributes[name]?.value;

const ADDRESS = /^([A-Za-z]{1,3})([1-9]\d{0,6})$/;
const WHOLE_NUMBER = /^\d+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** The row and column of an A1 address ("B7" is row 7, column 2). */
function addressOf(ref: string): { row: number; column: number } {
  const found = ADDRESS.exec(ref);
  if (!found) throw damaged();
  let column = 0;
  for (const letter of found[1]!.toUpperCase()) column = column * 26 + (letter.charCodeAt(0) - 64);
  return { row: Number(found[2]), column };
}

function rowOf(text: string): number {
  if (!WHOLE_NUMBER.test(text) || Number(text) < 1) throw damaged();
  return Number(text);
}

function numberOf(raw: string): number {
  const text = raw.trim();
  const number = NUMBER.test(text) ? Number(text) : Number.NaN;
  if (!Number.isFinite(number)) throw damaged();
  return number;
}

/** What a cell holds, as the shared language says it. */
function valueOf(
  type: string | undefined,
  raw: string,
  hasValue: boolean,
  hasInline: boolean,
  inline: string,
  style: number | undefined,
  styles: StyleTable,
  shared: readonly string[] | undefined,
): CellValue {
  if (hasInline) return { kind: 'text', text: inline };
  // A formula with no stored result: the file holds no value, and nothing is ever calculated.
  if (!hasValue) return { kind: 'empty' };
  switch (type) {
    case 's': {
      if (shared === undefined || !WHOLE_NUMBER.test(raw)) throw damaged();
      const index = Number(raw);
      if (index >= shared.length) throw damaged();
      return { kind: 'text', text: shared[index]! };
    }
    case 'str': case 'inlineStr': return { kind: 'text', text: raw };
    case 'b':
      if (raw === '1') return { kind: 'boolean', boolean: true };
      if (raw === '0') return { kind: 'boolean', boolean: false };
      throw damaged();
    case 'e': return { kind: 'error', error: raw };
    case 'd': return { kind: 'date', stored: raw };
    case 'n': case undefined: {
      // A number shown as a date or a time is kept as the serial the file stored, never converted.
      if (styles.isDate(style)) return { kind: 'date', stored: raw };
      return { kind: 'number', number: numberOf(raw) };
    }
    default: throw damaged();
  }
}

/**
 * What the places need from the style table (14.59). A number is a date or not by the style it is
 * shown with; a date the file stored as a serial is a number again on a style that shows none. A
 * date written as text (`t="d"`) stays a date.
 */
function placeStylesOf(styles: StyleTable): PlaceStyles {
  return {
    formatOf: (style) => styles.formatOf(style),
    retype: (value, style) => {
      if (value.kind === 'number') return styles.isDate(style) ? { kind: 'date', stored: String(value.number) } : value;
      if (value.kind === 'date' && !styles.isDate(style) && NUMBER.test(value.stored.trim())) return { kind: 'number', number: Number(value.stored) };
      return value;
    },
  };
}

/** A merged range ("A1:C3") as four numbers. A range the file cannot have is damaged. */
function addMerge(merges: number[], ref: string): void {
  // The work a merge range can cost is bounded by the cell limit, and so is the memory that holds
  // them: a file that declares more ranges than the limit is refused as unsafe.
  if (merges.length / 4 >= LIMITS.fileCells) throw unsafe();
  const [from, to = from] = ref.split(':');
  const a = addressOf(from!), b = addressOf(to!);
  merges.push(Math.min(a.row, b.row), Math.min(a.column, b.column), Math.max(a.row, b.row), Math.max(a.column, b.column));
}

/** One place of a sheet as one number: rows and columns are bounded by the A1 address (seven digits, three letters). */
const placeKey = (row: number, column: number) => row * 32768 + column;

const SIDES = ['left', 'right', 'top', 'bottom'] as const;
type Side = (typeof SIDES)[number];
type Sides = Readonly<Record<Side, readonly string[]>>;
const NO_SIDES: Sides = { left: [], right: [], top: [], bottom: [] };

/** The tokens of each side in a border the XLSX and XLS readers write ("left:thin#000000 right:thin"), in file order. */
function sidesOf(border: string): Sides {
  const out: Record<Side, string[]> = { left: [], right: [], top: [], bottom: [] };
  for (const token of border.split(' ')) {
    const side = token.slice(0, token.indexOf(':'));
    if (side === 'left' || side === 'right' || side === 'top' || side === 'bottom') out[side].push(token);
  }
  return out;
}

const sameTokens = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((token, k) => token === b[k]);

/** A look as one text, so that two equal looks are found to be one (`unset` is written in one order by every reader). */
const lookKey = (f: CellFormat) => JSON.stringify([
  f.numberFormat, f.bold, f.italic, f.font, f.size, f.colour, f.fill, f.border, f.alignment, f.unset,
]);

/**
 * The border of each merged range as LibreOffice shows it (the owner's answer of 2026-12-24, 14.65):
 * "its left and top sides from its top-left cell, its right side from its top-right cell and its
 * bottom side from its bottom-left cell". A side the named cell does not have is no side, so the
 * top-left cell's own right and bottom do not count when the range has more than one column or row
 * (for one column the top-right cell is the top-left one, and for one row the bottom-left cell is).
 * Measured with LibreOffice 26.2 on XLSX and XLS files made by hand (review-shots/s14-e-round7.md).
 *
 * A cell's border is its own, else the workbook's default one unless the cell turns it off, and a
 * place no cell stands on has the default's (14.52). The range's new look is put back as a
 * difference from the default (formatDifference), and equal looks are one object: `looks` holds
 * them for the whole file, found again from the cells' own formats. When no cell stands at the
 * top-left and a side is found, the range becomes one empty cell there with that border, written
 * where the first corner cell that gave it stood; that corner cell is covered, so the number of
 * cells never goes up. An empty top-left cell whose look then sets nothing is not a cell (14.53).
 *
 * Two corners are found by their place for each range, in one pass over the cells: the ranges are
 * never walked for them.
 */
function mergedBorders(
  cells: readonly SheetCell[],
  merges: readonly number[],
  defaultFormat: CellFormat | undefined,
  looks: Map<string, CellFormat>,
): SheetCell[] {
  // The corners every range needs, then one pass over the cells to find them.
  const wanted = new Map<number, number>();
  for (let at = 0; at < merges.length; at += 4) {
    const firstRow = merges[at]!, firstColumn = merges[at + 1]!, lastRow = merges[at + 2]!, lastColumn = merges[at + 3]!;
    if (firstRow === lastRow && firstColumn === lastColumn) continue;
    wanted.set(placeKey(firstRow, firstColumn), -1);
    wanted.set(placeKey(firstRow, lastColumn), -1);
    wanted.set(placeKey(lastRow, firstColumn), -1);
  }
  if (wanted.size === 0) return cells as SheetCell[];
  for (let index = 0; index < cells.length; index++) {
    const cell = cells[index]!;
    const key = placeKey(cell.row, cell.column);
    if (wanted.get(key) === -1) wanted.set(key, index);
  }
  const indexAt = (row: number, column: number): number => wanted.get(placeKey(row, column)) ?? -1;
  // A file has few borders, so each is split into its sides once.
  const parsed = new Map<string, Sides>();
  const sidesAt = (index: number): Sides => {
    const format = index < 0 ? undefined : cells[index]!.format;
    const border = format?.border ?? (format?.unset?.includes('border') ? undefined : defaultFormat?.border);
    if (border === undefined) return NO_SIDES;
    let sides = parsed.get(border);
    if (sides === undefined) { sides = sidesOf(border); parsed.set(border, sides); }
    return sides;
  };

  let seeded = false;
  const intern = (format: CellFormat | undefined): CellFormat | undefined => {
    if (format === undefined) return undefined;
    if (!seeded) {
      seeded = true;
      const seen = new Set<CellFormat>();
      for (const cell of cells) {
        const own = cell.format;
        if (own === undefined || seen.has(own)) continue;
        seen.add(own);
        const key = lookKey(own);
        if (!looks.has(key)) looks.set(key, own);
      }
    }
    const key = lookKey(format);
    const known = looks.get(key);
    if (known !== undefined) return known;
    looks.set(key, format);
    return format;
  };
  // A file's ranges give few new looks: each is worked out once for a top-left format and the sides
  // of the two other corners, found by the objects themselves (one Sides object for each border).
  const results = new Map<CellFormat | undefined, Map<Sides, Map<Sides, { format: CellFormat | undefined }>>>();
  const newFormat = (topLeft: CellFormat | undefined, own: Sides, right: Sides, bottom: Sides): CellFormat | undefined => {
    let byRight = results.get(topLeft);
    if (byRight === undefined) { byRight = new Map(); results.set(topLeft, byRight); }
    let byBottom = byRight.get(right);
    if (byBottom === undefined) { byBottom = new Map(); byRight.set(right, byBottom); }
    const known = byBottom.get(bottom);
    if (known !== undefined) return known.format;
    const tokens = [...own.left, ...right.right, ...own.top, ...bottom.bottom];
    const look: { -readonly [K in keyof CellFormat]: CellFormat[K] } = { ...cellLook(defaultFormat, topLeft) };
    if (tokens.length > 0) look.border = tokens.join(' ');
    else delete look.border;
    const format = intern(formatDifference(look, defaultFormat));
    byBottom.set(bottom, { format });
    return format;
  };

  /** The cells with what changes: a top-left cell's new form, or null when it is no cell any more; and a new cell written before a corner's index. */
  const out: (SheetCell | null)[] = cells.slice();
  let changed = false;
  const added = new Map<number, SheetCell>();
  for (let at = 0; at < merges.length; at += 4) {
    const firstRow = merges[at]!, firstColumn = merges[at + 1]!, lastRow = merges[at + 2]!, lastColumn = merges[at + 3]!;
    if (firstRow === lastRow && firstColumn === lastColumn) continue;
    const topLeft = indexAt(firstRow, firstColumn);
    const topRight = indexAt(firstRow, lastColumn);
    const bottomLeft = indexAt(lastRow, firstColumn);
    const own = sidesAt(topLeft);
    const right = sidesAt(topRight);
    const bottom = sidesAt(bottomLeft);
    // The same sides as the top-left cell already has: nothing changes, not even the order it writes them in.
    if (sameTokens(right.right, own.right) && sameTokens(bottom.bottom, own.bottom)) continue;
    const format = newFormat(topLeft < 0 ? undefined : cells[topLeft]!.format, own, right, bottom);
    if (topLeft >= 0) {
      const cell = cells[topLeft]!;
      const empty = cell.value.kind === 'empty' && cell.formula === undefined;
      const next: { -readonly [K in keyof SheetCell]: SheetCell[K] } = { row: cell.row, column: cell.column, value: cell.value };
      if (cell.formula !== undefined) next.formula = cell.formula;
      if (format !== undefined) next.format = format;
      out[topLeft] = empty && format === undefined ? null : next;
      changed = true;
    } else if (format !== undefined) {
      // The side came from a corner cell, so one stands: the new cell is written where the first of them stood.
      const anchor = topRight < 0 ? bottomLeft : bottomLeft < 0 ? topRight : Math.min(topRight, bottomLeft);
      if (anchor >= 0) { added.set(anchor, { row: firstRow, column: firstColumn, value: { kind: 'empty' }, format }); changed = true; }
    }
  }
  if (!changed) return cells as SheetCell[];
  const kept: SheetCell[] = [];
  for (let index = 0; index < out.length; index++) {
    if (added.size > 0) {
      const before = added.get(index);
      if (before !== undefined) kept.push(before);
    }
    const cell = out[index]!;
    if (cell !== null) kept.push(cell);
  }
  return kept;
}

/**
 * The cells of a merged range, less the one in its top-left corner: a merged range is read as one
 * cell in that corner, with the border LibreOffice shows for the range (14.65, `mergedBorders`).
 * The work is bounded by the cell limit; a file whose ranges would need more is refused as unsafe.
 * `defaultFormat` is the workbook's default look (14.56), and `looks` the looks of the file's merged
 * ranges, one object for each look, kept for the whole file.
 */
export function dropCovered(
  given: readonly SheetCell[],
  merges: readonly number[],
  defaultFormat?: CellFormat,
  looks: Map<string, CellFormat> = new Map(),
): SheetCell[] {
  if (merges.length === 0) return given as SheetCell[];
  const cells = mergedBorders(given, merges, defaultFormat, looks);
  const rows = [...new Set(cells.map((cell) => cell.row))].sort((x, y) => x - y);
  const inRow = new Map<number, number[]>();
  cells.forEach((cell, index) => {
    const list = inRow.get(cell.row);
    if (list) list.push(index);
    else inRow.set(cell.row, [index]);
  });
  const lower = (row: number) => { let lo = 0, hi = rows.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid]! < row) lo = mid + 1; else hi = mid; } return lo; };
  const upper = (row: number) => { let lo = 0, hi = rows.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid]! <= row) lo = mid + 1; else hi = mid; } return lo; };

  const dropped = new Set<number>();
  let work = 0;
  for (let at = 0; at < merges.length; at += 4) {
    const firstRow = merges[at]!, firstColumn = merges[at + 1]!, lastRow = merges[at + 2]!, lastColumn = merges[at + 3]!;
    const from = lower(firstRow), to = upper(lastRow);
    work += to - from;
    for (let k = from; k < to; k++) {
      const list = inRow.get(rows[k]!)!;
      work += list.length;
      if (work > LIMITS.fileCells) throw unsafe();
      for (const index of list) {
        const cell = cells[index]!;
        if (cell.column < firstColumn || cell.column > lastColumn) continue;
        if (cell.row === firstRow && cell.column === firstColumn) continue;
        dropped.add(index);
      }
    }
  }
  return dropped.size === 0 ? cells as SheetCell[] : cells.filter((_, index) => !dropped.has(index));
}

/**
 * Walk one sheet part. `shared` is the shared-string table, or undefined when the walk only counts.
 * `budget` counts the characters the file's shared formulas and its links write out
 * (sharedFormula.ts, links.ts): one for the whole file, so the bound is the file's. `links` is the
 * file name of each workbook the formulas link to, or undefined when the workbook lists none, and
 * then no formula is scanned for one (14.69).
 */
export function walkSheet(
  pkg: Package,
  part: string,
  styles: StyleTable,
  shared: readonly string[] | undefined,
  keep: boolean,
  budget: FormulaBudget = { characters: 0 },
  links?: LinkNames,
): SheetWalk {
  const places = keep ? new SheetPlaces(placeStylesOf(styles)) : null;
  const formulas = keep ? new SharedFormulas() : null;
  const merges: number[] = [];
  let count = 0;
  let rowNumber = 0;
  let nextColumn = 1;
  let inRow = false;
  // The one cell being read: its fields are set when `<c>` opens and read when it closes.
  let open = false;
  let depth = 0;
  let row = 0;
  let column = 0;
  let type: string | undefined;
  let style: number | undefined;
  let hasFormula = false;
  // The `<f>` says t="shared", with the index it names and its range (14.62).
  let sharedFormula = false;
  let sharedIndex: string | undefined;
  let sharedRange: string | undefined;
  let hasValue = false;
  let hasInline = false;
  let formula = '';
  let value = '';
  let inline = '';
  let inFormula = 0;
  let inValue = 0;
  let inText = 0;
  let phonetic = 0;

  const finish = (): void => {
    const holds = hasFormula || hasValue || hasInline;
    // A cell with no value whose style sets nothing is not counted; it still writes its style over
    // a cell already at its place (14.59).
    if (holds || styles.formatOf(style) !== undefined) count++;
    if (places === null) return;
    if (!holds) { places.empty(row, column, style); return; }
    let written = hasFormula ? formula : undefined;
    if (written !== undefined && sharedFormula && formulas !== null) written = formulas.note(row, column, sharedIndex, sharedRange, written);
    places.value(row, column, valueOf(type, value, hasValue, hasInline, inline, style, styles, shared), written, style);
  };

  parsePart(pkg, part, {
    open(tag, elementDepth) {
      const local = tag.local;
      if (open) {
        if (local === 'f') {
          hasFormula = true; formula = ''; inFormula++;
          if (formulas !== null) {
            sharedFormula = own(tag, 't') === 'shared';
            sharedIndex = own(tag, 'si');
            sharedRange = own(tag, 'ref');
          }
        }
        else if (local === 'v') { hasValue = true; value = ''; inValue++; }
        else if (local === 'is') { hasInline = true; inline = ''; }
        else if (local === 'rPh') phonetic++;
        else if (local === 't' && hasInline && phonetic === 0) inText++;
        return;
      }
      if (local === 'row') {
        const r = own(tag, 'r');
        rowNumber = r === undefined ? rowNumber + 1 : rowOf(r);
        nextColumn = 1;
        inRow = true;
        return;
      }
      if (local === 'c' && inRow) {
        const ref = own(tag, 'r');
        if (ref === undefined) { row = rowNumber; column = nextColumn; }
        else { const address = addressOf(ref); row = address.row; column = address.column; }
        nextColumn = column + 1;
        type = own(tag, 't');
        const s = own(tag, 's');
        if (s !== undefined && !WHOLE_NUMBER.test(s)) throw damaged();
        style = s === undefined ? undefined : Number(s);
        hasFormula = false; hasValue = false; hasInline = false; sharedFormula = false;
        formula = ''; value = ''; inline = '';
        inFormula = 0; inValue = 0; inText = 0; phonetic = 0;
        depth = elementDepth;
        open = true;
        return;
      }
      if (keep && local === 'mergeCell') {
        const ref = own(tag, 'ref');
        if (ref !== undefined) addMerge(merges, ref);
      }
    },
    text(piece) {
      if (!open) return;
      if (inFormula > 0) formula += piece;
      else if (inValue > 0) value += piece;
      else if (inText > 0) inline += piece;
    },
    close(tag, elementDepth) {
      if (open) {
        if (elementDepth === depth) { open = false; finish(); return; }
        const local = tag.local;
        if (local === 'f') inFormula--;
        else if (local === 'v') inValue--;
        else if (local === 'rPh') phonetic--;
        else if (local === 't' && inText > 0) inText--;
        return;
      }
      if (tag.local === 'row') inRow = false;
    },
  });
  const cells = places === null ? [] : places.cells();
  // The formulas of the cells that share one, written out now that every text of the sheet is known.
  formulas?.resolve(cells, budget);
  // Then a linked workbook's number becomes its file name in every formula, the shared ones with
  // the others (14.69).
  if (links !== undefined) linkFormulas(cells, links, budget);
  return { cells, count, merges };
}
