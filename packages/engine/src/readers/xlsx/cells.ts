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
// The formula is kept as the file stores it: the text of `<f>`, with no leading "=" added and
// nothing calculated. A shared formula's follower stores no text of its own (only the index of the
// formula it shares), so its formula is the empty string: the cell is still a cell, and the
// comparer can tell that it holds a formula.
//
// The walk is written for a sheet of a million cells: one state object is reused from cell to
// cell, nothing is allocated per element, and the element's own attributes are read by name.

import type { CellValue, SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { damaged, unsafe } from '../refusal.ts';
import type { Tag } from '../xml.ts';
import type { StyleTable } from './styles.ts';

/** What one walk of a sheet part found. */
export interface SheetWalk {
  /** The cells the sheet holds, in file order. Empty when the walk only counts. */
  readonly cells: SheetCell[];
  /** How many cells the sheet holds. */
  readonly count: number;
  /** Merged ranges as flat quadruples (first row, first column, last row, last column). Empty when the walk only counts. */
  readonly merges: number[];
}

type MutableCell = { -readonly [K in keyof SheetCell]: SheetCell[K] };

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

/** A merged range ("A1:C3") as four numbers. A range the file cannot have is damaged. */
function addMerge(merges: number[], ref: string): void {
  // The work a merge range can cost is bounded by the cell limit, and so is the memory that holds
  // them: a file that declares more ranges than the limit is refused as unsafe.
  if (merges.length / 4 >= LIMITS.fileCells) throw unsafe();
  const [from, to = from] = ref.split(':');
  const a = addressOf(from!), b = addressOf(to!);
  merges.push(Math.min(a.row, b.row), Math.min(a.column, b.column), Math.max(a.row, b.row), Math.max(a.column, b.column));
}

/**
 * The cells of a merged range, less the one in its top-left corner: a merged range is read as one
 * cell in that corner. The work is bounded by the cell limit; a file whose ranges would need more
 * is refused as unsafe.
 */
export function dropCovered(cells: readonly SheetCell[], merges: readonly number[]): SheetCell[] {
  if (merges.length === 0) return cells as SheetCell[];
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

/** Walk one sheet part. `shared` is the shared-string table, or undefined when the walk only counts. */
export function walkSheet(pkg: Package, part: string, styles: StyleTable, shared: readonly string[] | undefined, keep: boolean): SheetWalk {
  const cells: SheetCell[] = [];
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
    const format = styles.formatOf(style);
    const holds = hasFormula || hasValue || hasInline;
    if (!holds && !format) return;
    count++;
    if (!keep) return;
    const kept: MutableCell = { row, column, value: holds ? valueOf(type, value, hasValue, hasInline, inline, style, styles, shared) : { kind: 'empty' } };
    if (hasFormula) kept.formula = formula;
    if (format) kept.format = format;
    cells.push(kept);
  };

  parsePart(pkg, part, {
    open(tag, elementDepth) {
      const local = tag.local;
      if (open) {
        if (local === 'f') { hasFormula = true; formula = ''; inFormula++; }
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
        hasFormula = false; hasValue = false; hasInline = false;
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
  return { cells, count, merges };
}
