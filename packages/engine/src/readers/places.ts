// One cell at one place of a sheet (the owner's answers of 2026-12-24: 14.55 for an XLS, and 14.59
// "14.55 holds for an XLSX too: one cell at one place, the last value written (with its formula)
// and the last format written, and an empty record never removes a value").
//
// A sheet may name the same place more than once: two records for one cell in an XLS, two `<c>`
// elements with the same address in an XLSX, the same row written twice, or a cell with no address
// after the sheet went back. The model holds one cell at each place, as LibreOffice shows it
// (measured with LibreOffice 26.2, review-shots/s14-e-round5.md and s14-e-round6.md):
// - a record that holds a value writes the value with its formula (a later value with no formula
//   leaves none), and the format of the style it names;
// - a record that holds no value never removes a value or its formula; it writes only its format,
//   and a number held there is a date or not by the format it is now shown with;
// - a record that names no style (an XLSX `<c>` with no `s`) writes no format: the place keeps the
//   format it had, and at a new place it has the reader's own default style;
// - an empty cell whose last format sets nothing is no cell (the shared language's rule).
//
// The XLS and XLSX readers share this code. It holds the cells in the order their first record
// came. A sheet whose cells come in order of place, as nearly every sheet's do, is searched by
// halves; only when a cell comes before a place already held is an index of the places made, in two
// typed arrays (open addressing), so a sheet of a million cells costs a few megabytes where a Map
// would cost many times that.

import type { CellFormat, CellValue, SheetCell } from '../model/sheet.ts';

type MutableCell = { -readonly [K in keyof SheetCell]: SheetCell[K] };

/** What the places need from a reader's style table. A style is a reader's own style number. */
export interface PlaceStyles {
  /** The format a style gives a cell, or undefined when it sets nothing; undefined is no style named. */
  formatOf(style: number | undefined): CellFormat | undefined;
  /** A value shown with a style: a number is a date or not by the style it is shown with. */
  retype(value: CellValue, style: number | undefined): CellValue;
}

/**
 * One number for a place (row and column counted from 1). An XLSX column is at most 18,278 (ZZZ)
 * and a row at most 9,999,999, so the number is below 2^39 and exact in a double.
 */
const keyOf = (row: number, column: number): number => row * 32768 + column;

/** The slot of each place of a sheet whose cells do not come in order of place. A key is never negative, so -1 marks a free entry. */
class PlaceIndex {
  private keys: Float64Array;
  private slots: Int32Array;
  private shift: number;
  private count = 0;

  constructor(expected: number) {
    let size = 1024;
    while (size < expected * 2) size *= 2;
    this.keys = new Float64Array(size).fill(-1);
    this.slots = new Int32Array(size);
    this.shift = 32 - Math.log2(size);
  }

  /** Fibonacci hashing on the key's two halves; the top bits of the product are the well-mixed ones. */
  private find(key: number): number {
    const mask = this.keys.length - 1;
    let at = Math.imul(key ^ (key / 4294967296), 0x9e3779b1) >>> this.shift;
    while (this.keys[at] !== -1 && this.keys[at] !== key) at = (at + 1) & mask;
    return at;
  }

  get(key: number): number | undefined {
    const at = this.find(key);
    return this.keys[at] === key ? this.slots[at] : undefined;
  }

  set(key: number, slot: number): void {
    if ((this.count + 1) * 2 > this.keys.length) {
      const keys = this.keys;
      const slots = this.slots;
      this.keys = new Float64Array(keys.length * 2).fill(-1);
      this.slots = new Int32Array(keys.length * 2);
      this.shift--;
      for (let k = 0; k < keys.length; k++) {
        if (keys[k] === -1) continue;
        const at = this.find(keys[k]!);
        this.keys[at] = keys[k]!;
        this.slots[at] = slots[k]!;
      }
    }
    const at = this.find(key);
    if (this.keys[at] !== key) this.count++;
    this.keys[at] = key;
    this.slots[at] = slot;
  }
}

/** The cells of one sheet, one at each place. */
export class SheetPlaces {
  private readonly kept: SheetCell[] = [];
  /** The style last named at each slot of `kept`; undefined when no record there named one. */
  private readonly styles: (number | undefined)[] = [];
  /** How many slots hold an empty cell with no format: places an empty record left with no cell. */
  private holes = 0;
  /** The latest key held: a later place has no cell yet. */
  private lastKey = -1;
  private index: PlaceIndex | null = null;
  private readonly source: PlaceStyles;

  constructor(source: PlaceStyles) {
    this.source = source;
  }

  /**
   * A record that holds a value: it writes the value and the formula over any cell at its place,
   * and the format of `style`. With no style named (undefined), the place keeps the style it had,
   * and the value is shown with it.
   */
  value(row: number, column: number, value: CellValue, formula: string | undefined, style: number | undefined): void {
    const key = keyOf(row, column);
    const slot = this.slotOf(key);
    let shown = style;
    let held = value;
    if (slot !== undefined && style === undefined) {
      shown = this.styles[slot];
      held = this.source.retype(value, shown);
    }
    const cell: MutableCell = { row, column, value: held };
    if (formula !== undefined) cell.formula = formula;
    const format = this.source.formatOf(shown);
    if (format !== undefined) cell.format = format;
    if (slot === undefined) { this.add(key, cell, shown); return; }
    if (this.isHole(this.kept[slot]!)) this.holes--;
    this.kept[slot] = cell;
    this.styles[slot] = shown;
  }

  /**
   * A record that holds no value. On a place with no cell it is a cell when its style sets
   * something. On an empty cell it is the last format written, so the place stays a cell only when
   * the style sets something. On a value it never removes the value or its formula: the value takes
   * the style's format, or none when the style sets nothing. With no style named it changes nothing.
   */
  empty(row: number, column: number, style: number | undefined): void {
    const key = keyOf(row, column);
    const slot = this.slotOf(key);
    if (slot !== undefined && style === undefined) return;
    const format = this.source.formatOf(style);
    if (slot === undefined) {
      if (format !== undefined) this.add(key, { row, column, value: { kind: 'empty' }, format }, style);
      return;
    }
    const held = this.kept[slot]!;
    this.styles[slot] = style;
    if (held.value.kind === 'empty' && held.formula === undefined) {
      const hole = this.isHole(held);
      if (format === undefined) {
        if (!hole) { this.kept[slot] = { row, column, value: { kind: 'empty' } }; this.holes++; }
        return;
      }
      if (hole) this.holes--;
      this.kept[slot] = { row, column, value: { kind: 'empty' }, format };
      return;
    }
    const cell: MutableCell = { row, column, value: this.source.retype(held.value, style) };
    if (held.formula !== undefined) cell.formula = held.formula;
    if (format !== undefined) cell.format = format;
    this.kept[slot] = cell;
  }

  /** The sheet's cells, in the order their first record came, with no place an empty record left empty. */
  cells(): SheetCell[] {
    return this.holes > 0 ? this.kept.filter((cell) => !this.isHole(cell)) : this.kept;
  }

  /** A place an empty record left with no cell: an empty cell with no formula and no format. */
  private isHole(cell: SheetCell): boolean {
    return cell.value.kind === 'empty' && cell.format === undefined && cell.formula === undefined;
  }

  /** Where in `kept` the cell at a place is, or undefined when the sheet has none there yet. */
  private slotOf(key: number): number | undefined {
    if (key > this.lastKey) return undefined;
    if (this.index !== null) return this.index.get(key);
    const kept = this.kept;
    let low = 0;
    let high = kept.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (keyOf(kept[middle]!.row, kept[middle]!.column) < key) low = middle + 1;
      else high = middle;
    }
    return low < kept.length && keyOf(kept[low]!.row, kept[low]!.column) === key ? low : undefined;
  }

  /** A new cell at a place the sheet has no cell at. */
  private add(key: number, cell: SheetCell, style: number | undefined): void {
    if (key <= this.lastKey && this.index === null) {
      // The cells are no longer in order of place: from now on they are found through an index.
      this.index = new PlaceIndex(this.kept.length);
      for (let k = 0; k < this.kept.length; k++) this.index.set(keyOf(this.kept[k]!.row, this.kept[k]!.column), k);
    }
    if (this.index !== null) this.index.set(key, this.kept.length);
    if (key > this.lastKey) this.lastKey = key;
    this.kept.push(cell);
    this.styles.push(style);
  }
}
