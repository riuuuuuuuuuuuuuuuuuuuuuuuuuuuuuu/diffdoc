// Random workbooks and random edits of them, for the proofs of the spreadsheet comparer (Stage 14
// Part G1): the replay (compare/sheetReplay.ts) on many random pairs, and the edits one at a time,
// each with the cards it must give. Used by the tests only.
//
// A workbook here is a grid of cells per sheet. A formula is kept as its references (a cell of its
// own sheet or of another sheet, or a range of one column), so each edit moves its references as a
// spreadsheet program does: an inserted row or column moves the references past it and grows a
// range it falls inside; a removed one makes a reference to it #REF! and shrinks a range; a moved
// row or column takes its references with it; a renamed sheet is renamed in every reference to it.
// The formula's stored result is never calculated, so an edit changes no stored result.

import type { CellFormat, CellValue, SheetModel } from '../model/sheet.ts';
import type { SpreadsheetFormat } from '../model/file.ts';
import { columnLetters } from '../model/location.ts';
import { book, type CellSpec } from './sheetFixture.ts';

/** A small fast generator of numbers from a seed (mulberry32), so every case can be run again. */
export class Random {
  private state: number;
  constructor(seed: number) { this.state = seed >>> 0; }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  between(a: number, b: number): number { return a + this.int(b - a + 1); }
  pick<T>(items: readonly T[]): T { return items[this.int(items.length)]!; }
  chance(p: number): boolean { return this.next() < p; }
}

/** A reference of a formula: a cell, or a range of one column. Rows and columns from 1; 0 is #REF!. */
export interface Ref {
  sheet?: string;
  row: number;
  column: number;
  /** The last row of a range of one column. */
  toRow?: number;
}

/** A formula: references joined by "+", times a number. */
export interface Formula {
  refs: Ref[];
  times: number;
}

export interface Cell {
  value: CellValue;
  formula?: Formula;
  format?: CellFormat;
}

export interface GenSheet {
  name: string;
  /** rows[r][c], from 0. */
  rows: (Cell | undefined)[][];
}

export interface GenBook {
  sheets: GenSheet[];
}

// Two of them hold only a space or only a punctuation mark, which the switches can leave empty.
const WORDS = ['apple', 'pear', 'fig', 'kiwi', 'plum', 'lime', 'date', 'nut', 'Apple', 'pear ', '  ', '-'];
const FORMATS: readonly CellFormat[] = [
  { bold: true }, { italic: true }, { fill: '#FFFF00' }, { numberFormat: '0.00' }, { font: 'Arial' },
  { size: 14 }, { colour: '#FF0000' }, { border: 'left:thin' }, { alignment: 'centre' }, { bold: true, fill: '#00FF00' },
];

function randomValue(random: Random, unique: () => string): CellValue {
  const roll = random.next();
  if (roll < 0.4) return { kind: 'text', text: random.pick(WORDS) };
  if (roll < 0.75) return { kind: 'number', number: random.between(1, 20) };
  if (roll < 0.8) return { kind: 'boolean', boolean: random.chance(0.5) };
  if (roll < 0.85) return { kind: 'date', stored: String(46000 + random.int(30)) };
  return { kind: 'text', text: unique() };
}

/** A new random workbook of one to three sheets. */
export function randomBook(random: Random, format: SpreadsheetFormat, unique: () => string): GenBook {
  const count = format === 'csv' || format === 'tsv' ? 1 : random.between(1, 3);
  const sheets: GenSheet[] = [];
  for (let s = 0; s < count; s++) {
    const height = random.between(1, 14);
    const width = random.between(1, 6);
    const rows: (Cell | undefined)[][] = [];
    for (let r = 0; r < height; r++) {
      const row: (Cell | undefined)[] = [];
      // An empty row now and then.
      const blank = random.chance(0.08);
      for (let c = 0; c < width; c++) {
        if (blank || random.chance(0.15)) { row.push(random.chance(0.1) && format !== 'csv' && format !== 'tsv' ? { value: { kind: 'empty' }, format: random.pick(FORMATS) } : undefined); continue; }
        const cell: Cell = { value: randomValue(random, unique) };
        if (format !== 'csv' && format !== 'tsv' && random.chance(0.2)) cell.format = random.pick(FORMATS);
        row.push(cell);
      }
      rows.push(row);
    }
    sheets.push({ name: format === 'csv' || format === 'tsv' ? '' : `S${s + 1}`, rows });
  }
  // A few formulas, to cells of the same sheet or another one.
  if (format !== 'csv' && format !== 'tsv') {
    for (const sheet of sheets) {
      for (const row of sheet.rows) {
        for (let c = 0; c < row.length; c++) {
          if (!random.chance(0.08)) continue;
          const target = random.pick(sheets);
          const height = Math.max(1, target.rows.length);
          const width = Math.max(1, ...target.rows.map((r) => r.length));
          const ref: Ref = { row: random.between(1, height), column: random.between(1, width) };
          if (target !== sheet) ref.sheet = target.name;
          if (random.chance(0.3)) { const a = random.between(1, height); const b = random.between(1, height); ref.row = Math.min(a, b); ref.toRow = Math.max(a, b); }
          row[c] = { value: { kind: 'number', number: random.between(1, 99) }, formula: { refs: [ref], times: random.between(1, 3) } };
        }
      }
    }
  }
  return { sheets };
}

export const clone = (b: GenBook): GenBook => structuredClone(b);

// ---------------------------------------------------------------------------
// The formulas' references moved by an edit, as a spreadsheet program moves them.

function eachRef(b: GenBook, f: (ref: Ref, own: GenSheet) => void): void {
  for (const sheet of b.sheets) for (const row of sheet.rows) for (const cell of row) for (const ref of cell?.formula?.refs ?? []) f(ref, sheet);
}

/** The refs that name `target`: its own sheet's refs with no sheet, and the refs naming it. */
const names = (ref: Ref, own: GenSheet, target: GenSheet): boolean => (ref.sheet === undefined ? own === target : ref.sheet === target.name);

/** How many references the edit made #REF!. */
export interface Effect { refsLost: number }

function insertLine(b: GenBook, target: GenSheet, axis: 'row' | 'column', at: number): void {
  eachRef(b, (ref, own) => {
    if (!names(ref, own, target) || ref.row === 0) return;
    if (axis === 'row') {
      if (ref.toRow === undefined) { if (ref.row >= at) ref.row++; return; }
      if (ref.row >= at) { ref.row++; ref.toRow++; } else if (ref.toRow >= at) ref.toRow++;
    } else if (ref.column >= at) ref.column++;
  });
}

function removeLine(b: GenBook, target: GenSheet, axis: 'row' | 'column', at: number, effect: Effect): void {
  // A reference in a cell of the removed line goes with its cell: it makes no card.
  const going = new Set<Ref>();
  target.rows.forEach((row, r) => row.forEach((cell, c) => {
    if ((axis === 'row' ? r + 1 : c + 1) === at) for (const ref of cell?.formula?.refs ?? []) going.add(ref);
  }));
  eachRef(b, (ref, own) => {
    if (!names(ref, own, target) || ref.row === 0) return;
    if (going.has(ref)) return;
    if (axis === 'column') {
      if (ref.column === at) { ref.row = 0; effect.refsLost++; } else if (ref.column > at) ref.column--;
      return;
    }
    if (ref.toRow === undefined) {
      if (ref.row === at) { ref.row = 0; effect.refsLost++; } else if (ref.row > at) ref.row--;
      return;
    }
    if (ref.row === at && ref.toRow === at) { ref.row = 0; effect.refsLost++; return; }
    if (ref.row > at) { ref.row--; ref.toRow--; } else if (ref.toRow >= at) ref.toRow--;
  });
}

/** A line taken out at `from` and put back so it is line `to` (each from 1, `to` counted after it was taken out). */
function moveLine(b: GenBook, target: GenSheet, axis: 'row' | 'column', from: number, to: number): void {
  const place = (line: number): number => {
    if (line === from) return to;
    const without = line > from ? line - 1 : line;
    return without >= to ? without + 1 : without;
  };
  eachRef(b, (ref, own) => {
    if (!names(ref, own, target) || ref.row === 0) return;
    if (axis === 'row') { ref.row = place(ref.row); if (ref.toRow !== undefined) ref.toRow = place(ref.toRow); }
    else ref.column = place(ref.column);
  });
}

// ---------------------------------------------------------------------------
// The edits.

export type EditKind =
  | 'insertRow' | 'removeRow' | 'moveRow' | 'insertColumn' | 'removeColumn' | 'moveColumn'
  | 'editCell' | 'formatCell' | 'emptyCell' | 'addSheet' | 'renameSheet' | 'moveSheet';

export const EDIT_KINDS: readonly EditKind[] = [
  'insertRow', 'removeRow', 'moveRow', 'insertColumn', 'removeColumn', 'moveColumn',
  'editCell', 'formatCell', 'emptyCell', 'addSheet', 'renameSheet', 'moveSheet',
];

export interface Edit {
  readonly kind: EditKind;
  readonly sheet: number;
  readonly text: string;
  /** The cards the edit must give, by label, in no order. */
  readonly expected: readonly string[];
  /** For a row taken out: the row, and how many rows the sheet had. */
  readonly removedRow?: { readonly row: number; readonly height: number };
}

const width = (sheet: GenSheet): number => Math.max(0, ...sheet.rows.map((r) => r.length));
const present = (cell: Cell | undefined): boolean =>
  cell !== undefined && (cell.formula !== undefined || (cell.value.kind !== 'empty' && !(cell.value.kind === 'text' && cell.value.text === '')));
const rowHolds = (sheet: GenSheet, r: number): boolean => (sheet.rows[r] ?? []).some(present);
const columnHolds = (sheet: GenSheet, c: number): boolean => sheet.rows.some((row) => present(row[c]));

/**
 * One random edit of `b`, made in place, with the cards it must give; undefined when the edit
 * cannot be made on this workbook (a column removed from a sheet of none, for example). `careful`
 * chooses only edits whose cards are certain: a line with a value of its own (an empty row
 * inserted between two others, or moved, may as well be read another way), a value that no other
 * cell holds.
 */
export function randomEdit(random: Random, b: GenBook, format: SpreadsheetFormat, unique: () => string, careful: boolean, kind?: EditKind): Edit | undefined {
  const delimited = format === 'csv' || format === 'tsv';
  const k = kind ?? random.pick(EDIT_KINDS);
  const s = random.int(b.sheets.length);
  const sheet = b.sheets[s]!;
  const h = sheet.rows.length;
  const w = width(sheet);
  const effect: Effect = { refsLost: 0 };
  const lost = (): string[] => Array.from({ length: effect.refsLost }, () => 'Cell changed');
  // A careful edit of a sheet that holds no value is left out: into an empty sheet a row and a column are as new as each other.
  if (careful && !sheet.rows.some((row) => row.some(present)) && k !== 'addSheet' && k !== 'moveSheet') return undefined;
  switch (k) {
    case 'insertRow': {
      const at = random.between(1, h + 1);
      if (careful && typedOrInserted(sheet, 'row', at, false)) return undefined;
      const row: (Cell | undefined)[] = Array.from({ length: Math.max(1, w) }, (_, c) => (c === 0 || !careful ? { value: { kind: 'text', text: unique() } } : undefined));
      insertLine(b, sheet, 'row', at);
      sheet.rows.splice(at - 1, 0, row);
      return { kind: k, sheet: s, text: `insert row ${at} in sheet ${s + 1}`, expected: ['Row added'] };
    }
    case 'removeRow': {
      if (h < 2) return undefined;
      const at = random.between(1, h);
      // A careful edit leaves every column that held a value with one, so the edit is a row's.
      // Nor a row whose values another row holds too: which of the two went is then anybody's guess.
      if (careful && (!rowHolds(sheet, at - 1) || emptiesALine(sheet, 'row', at - 1) || sameRowExists(sheet, at - 1) || typedOrInserted(sheet, 'row', at, true))) return undefined;
      removeLine(b, sheet, 'row', at, effect);
      sheet.rows.splice(at - 1, 1);
      return { kind: k, sheet: s, text: `remove row ${at} in sheet ${s + 1}`, expected: ['Row removed', ...lost()], removedRow: { row: at, height: h } };
    }
    case 'moveRow': {
      if (h < 3) return undefined;
      const from = random.between(1, h);
      const to = random.between(1, h);
      // A careful move passes over no empty row: a row moved past an empty one reads as well as the empty row taken out.
      if (from === to || (careful && (!rowHolds(sheet, from - 1) || sameRowExists(sheet, from - 1) || rangeEnd(b, sheet, from)
        || !Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => Math.min(from, to) - 1 + k).every((r) => rowHolds(sheet, r))))) return undefined;
      moveLine(b, sheet, 'row', from, to);
      const [row] = sheet.rows.splice(from - 1, 1);
      sheet.rows.splice(to - 1, 0, row!);
      return { kind: k, sheet: s, text: `move row ${from} to ${to} in sheet ${s + 1}`, expected: ['Row moved'] };
    }
    case 'insertColumn': {
      if (h === 0) return undefined;
      const at = random.between(1, w + 1);
      if (careful && typedOrInserted(sheet, 'column', at, false)) return undefined;
      // A careful column holds one value: at the end, past every column that holds one, it is no real
      // column and its value is a Cell added (14.85); put between others it is a Column added.
      const atEnd = !Array.from({ length: Math.max(0, w - (at - 1)) }, (_, k2) => at - 1 + k2).some((c) => columnHolds(sheet, c));
      insertLine(b, sheet, 'column', at);
      sheet.rows.forEach((row, r) => {
        while (row.length < at - 1) row.push(undefined);
        row.splice(at - 1, 0, r === 0 || !careful ? { value: { kind: 'text', text: unique() } } : undefined);
      });
      return { kind: k, sheet: s, text: `insert column ${columnLetters(at)} in sheet ${s + 1}`, expected: [careful && atEnd ? 'Cell added' : 'Column added'] };
    }
    case 'removeColumn': {
      if (w < 2) return undefined;
      const at = random.between(1, w);
      if (careful && (!columnHolds(sheet, at - 1) || emptiesALine(sheet, 'column', at - 1) || sameColumnExists(sheet, at - 1) || typedOrInserted(sheet, 'column', at, true))) return undefined;
      // At the end, past every column that holds a value, a column that is no real column (14.85) is
      // its cells: each value a Cell removed, and each property its own format set a Formatting changed.
      const atEnd = !Array.from({ length: Math.max(0, w - at) }, (_, k2) => at + k2).some((c) => columnHolds(sheet, c));
      const cells = !careful || !atEnd || realColumn(sheet, at - 1) ? undefined : sheet.rows.flatMap((row) => {
        const cell = row[at - 1];
        return [...(present(cell) ? ['Cell removed'] : []), ...Object.keys(cell?.format ?? {}).map(() => 'Formatting changed')];
      });
      removeLine(b, sheet, 'column', at, effect);
      for (const row of sheet.rows) if (row.length >= at) row.splice(at - 1, 1);
      return { kind: k, sheet: s, text: `remove column ${columnLetters(at)} in sheet ${s + 1}`, expected: [...(cells ?? ['Column removed']), ...lost()] };
    }
    case 'moveColumn': {
      if (w < 3) return undefined;
      const from = random.between(1, w);
      const to = random.between(1, w);
      if (from === to || (careful && (!columnHolds(sheet, from - 1) || sameColumnExists(sheet, from - 1)
        || !Array.from({ length: Math.abs(to - from) + 1 }, (_, k) => Math.min(from, to) - 1 + k).every((c) => columnHolds(sheet, c))))) return undefined;
      moveLine(b, sheet, 'column', from, to);
      for (const row of sheet.rows) {
        while (row.length < w) row.push(undefined);
        const [cell] = row.splice(from - 1, 1);
        row.splice(to - 1, 0, cell);
      }
      return { kind: k, sheet: s, text: `move column ${columnLetters(from)} to ${columnLetters(to)} in sheet ${s + 1}`, expected: ['Column moved'] };
    }
    case 'editCell': {
      if (h === 0 || w === 0) return undefined;
      const r = random.int(h);
      const c = random.int(w);
      const before = sheet.rows[r]![c];
      const had = present(before);
      const othersHold = sheet.rows[r]!.some((x, k2) => k2 !== c && present(x));
      // In a careful edit, a cell that no formula names, in a row that keeps a value of its own.
      if (careful && (named(b, sheet, r + 1, c + 1) || before?.formula !== undefined || !othersHold || !sheet.rows.some((row, r2) => r2 !== r && present(row[c])))) return undefined;
      const value: CellValue = careful ? { kind: 'text', text: unique() } : randomValue(random, unique);
      while (sheet.rows[r]!.length <= c) sheet.rows[r]!.push(undefined);
      sheet.rows[r]![c] = { value, ...(before?.format ? { format: before.format } : {}) };
      return { kind: k, sheet: s, text: `edit ${columnLetters(c + 1)}${r + 1} in sheet ${s + 1}`, expected: [had ? 'Cell changed' : 'Cell added'] };
    }
    case 'formatCell': {
      if (delimited || h === 0 || w === 0) return undefined;
      const r = random.int(h);
      const c = random.int(w);
      const before = sheet.rows[r]![c];
      if (careful && !present(before)) return undefined;
      const property = random.pick(SINGLE);
      const format: CellFormat = { ...(before?.format ?? {}), ...property.set(before?.format) };
      while (sheet.rows[r]!.length <= c) sheet.rows[r]!.push(undefined);
      sheet.rows[r]![c] = { value: before?.value ?? { kind: 'empty' }, ...(before?.formula ? { formula: before.formula } : {}), format };
      return { kind: k, sheet: s, text: `format ${columnLetters(c + 1)}${r + 1} (${property.name}) in sheet ${s + 1}`, expected: ['Formatting changed'] };
    }
    case 'emptyCell': {
      if (h === 0 || w === 0) return undefined;
      const r = random.int(h);
      const c = random.int(w);
      const before = sheet.rows[r]![c];
      if (!present(before)) return undefined;
      // A careful edit leaves the cell's row and its column each with a value, so the edit is a cell's.
      if (careful && (named(b, sheet, r + 1, c + 1) || !rowHolds({ name: '', rows: [sheet.rows[r]!.map((x, k2) => (k2 === c ? undefined : x))] }, 0)
        || !sheet.rows.some((row, r2) => r2 !== r && present(row[c])))) return undefined;
      // Emptying a cell (the Delete key) keeps its format.
      sheet.rows[r]![c] = before!.format ? { value: { kind: 'empty' }, format: before!.format } : undefined;
      return { kind: k, sheet: s, text: `empty ${columnLetters(c + 1)}${r + 1} in sheet ${s + 1}`, expected: ['Cell removed'] };
    }
    case 'addSheet': {
      if (delimited) return undefined;
      const name = `Added${unique()}`;
      const at = random.int(b.sheets.length + 1);
      b.sheets.splice(at, 0, { name, rows: [[{ value: { kind: 'text', text: unique() } }, { value: { kind: 'number', number: 7 } }]] });
      return { kind: k, sheet: at, text: `add sheet ${name} at ${at + 1}`, expected: ['Sheet added'] };
    }
    case 'renameSheet': {
      if (delimited) return undefined;
      if (careful && !sheet.rows.some((row) => row.some(present))) return undefined;
      const name = `Renamed${unique()}`;
      eachRef(b, (ref) => { if (ref.sheet === sheet.name) ref.sheet = name; });
      const old = sheet.name;
      sheet.name = name;
      return { kind: k, sheet: s, text: `rename sheet ${old} to ${name}`, expected: ['Sheet renamed'] };
    }
    case 'moveSheet': {
      if (b.sheets.length < 2) return undefined;
      const to = random.int(b.sheets.length);
      if (to === s) return undefined;
      const [moved] = b.sheets.splice(s, 1);
      b.sheets.splice(to, 0, moved!);
      return { kind: k, sheet: s, text: `move sheet ${s + 1} to ${to + 1}`, expected: ['Sheet moved'] };
    }
  }
}

/** One property of a look, set to another value than the cell has. */
const SINGLE: readonly { name: string; set: (f: CellFormat | undefined) => CellFormat }[] = [
  { name: 'bold', set: (f) => ({ bold: !(f?.bold ?? false) }) },
  { name: 'italic', set: (f) => ({ italic: !(f?.italic ?? false) }) },
  { name: 'fill', set: (f) => ({ fill: f?.fill === '#123456' ? '#654321' : '#123456' }) },
  { name: 'number format', set: (f) => ({ numberFormat: f?.numberFormat === '0.000' ? '0.0000' : '0.000' }) },
  { name: 'font', set: (f) => ({ font: f?.font === 'Courier' ? 'Georgia' : 'Courier' }) },
  { name: 'size', set: (f) => ({ size: f?.size === 9 ? 10 : 9 }) },
  { name: 'colour', set: (f) => ({ colour: f?.colour === '#0000FF' ? '#00FFFF' : '#0000FF' }) },
  { name: 'border', set: (f) => ({ border: f?.border === 'top:thick' ? 'bottom:thick' : 'top:thick' }) },
  { name: 'alignment', set: (f) => ({ alignment: f?.alignment === 'right' ? 'left' : 'right' }) },
];

/**
 * Whether a line inserted at `at` (or the line `at` removed) stands past every line that holds a
 * value and before a cell of the sheet that holds none (a format). A program that inserts (or
 * deletes) the line there moves that cell; typed (or cleared) there, nothing moves. The comparer
 * reads the second way (the review of 2026-12-29, rule 3a: lines typed or cleared at the end move
 * nothing), so the cards depend on how the edit was made and a careful edit leaves it alone.
 */
function typedOrInserted(sheet: GenSheet, axis: 'row' | 'column', at: number, removing: boolean): boolean {
  const first = removing ? at : at - 1;
  const lines = axis === 'row' ? sheet.rows.length : width(sheet);
  let cell = false;
  for (let k = first; k < lines; k++) {
    if (axis === 'row' ? rowHolds(sheet, k) : columnHolds(sheet, k)) return false;
    if (axis === 'row' ? (sheet.rows[k] ?? []).some((c) => c !== undefined) : sheet.rows.some((row) => row[k] !== undefined)) cell = true;
  }
  return cell;
}

/**
 * Whether a column (from 0) is a real column (14.85, and the review of 2026-12-29, section 4): two
 * values or more, and a heading or a value in at least half of the rows that hold one. Its heading
 * is a text in the row where most columns that hold a value have their first one (the topmost of
 * those rows on a tie), with a value under it in the column.
 */
function realColumn(sheet: GenSheet, column: number): boolean {
  const values = sheet.rows.filter((row) => present(row[column])).length;
  if (values < 2) return false;
  const rows = sheet.rows.filter((row) => row.some(present)).length;
  if (2 * values >= rows) return true;
  const firsts = new Map<number, number>();
  for (let c = 0; c < width(sheet); c++) {
    const first = sheet.rows.findIndex((row) => present(row[c]));
    if (first >= 0) firsts.set(first, (firsts.get(first) ?? 0) + 1);
  }
  let top = -1;
  let most = 0;
  for (const [row, count] of firsts) if (count > most || (count === most && row < top)) { top = row; most = count; }
  const heading = sheet.rows[top]?.[column];
  return present(heading) && heading!.value.kind === 'text' && sheet.rows.some((row, r) => r > top && present(row[column]));
}

/** Whether a line is the end of a range (a careful move leaves it alone: where a moved end goes is the program's choice). */
function rangeEnd(b: GenBook, target: GenSheet, row: number): boolean {
  let found = false;
  eachRef(b, (ref, own) => { if (names(ref, own, target) && ref.toRow !== undefined && (ref.row === row || ref.toRow === row)) found = true; });
  return found;
}

/** Whether taking out a row (or a column) leaves a column (or a row) that held a value with none. */
function emptiesALine(sheet: GenSheet, axis: 'row' | 'column', at: number): boolean {
  if (axis === 'row') {
    for (let c = 0; c < width(sheet); c++) if (present(sheet.rows[at]![c]) && !sheet.rows.some((row, r) => r !== at && present(row[c]))) return true;
    return false;
  }
  return sheet.rows.some((row) => present(row[at]) && !row.some((cell, c) => c !== at && present(cell)));
}

/** Whether a formula names this cell (so a careful edit leaves it alone). */
function named(b: GenBook, target: GenSheet, row: number, column: number): boolean {
  let found = false;
  eachRef(b, (ref, own) => {
    if (names(ref, own, target) && ref.column === column && row >= ref.row && row <= (ref.toRow ?? ref.row)) found = true;
  });
  return found;
}

const rowKey = (row: readonly (Cell | undefined)[]): string => JSON.stringify(row.map((c) => (present(c) ? [c!.value, c!.formula ?? null] : null)).filter((_, k, all) => all.slice(k).some((x) => x !== null)));

function sameRowExists(sheet: GenSheet, r: number): boolean {
  const key = rowKey(sheet.rows[r]!);
  return sheet.rows.some((row, k) => k !== r && rowKey(row) === key);
}

function sameColumnExists(sheet: GenSheet, c: number): boolean {
  const column = (k: number): string => rowKey(sheet.rows.map((row) => row[k]));
  const key = column(c);
  for (let k = 0; k < width(sheet); k++) if (k !== c && column(k) === key) return true;
  return false;
}

// ---------------------------------------------------------------------------
// A generated workbook as a SheetModel.

function refText(ref: Ref, format: SpreadsheetFormat): string {
  if (ref.row === 0) return format === 'ods' ? '[.#REF!]' : '#REF!';
  const cell = `${columnLetters(ref.column)}${ref.row}`;
  const end = ref.toRow !== undefined ? `${columnLetters(ref.column)}${ref.toRow}` : undefined;
  if (format === 'ods') {
    const sheet = ref.sheet !== undefined ? `$${/^[\p{L}\p{N}_]+$/u.test(ref.sheet) ? ref.sheet : `'${ref.sheet}'`}` : '';
    return `[${sheet}.${cell}${end !== undefined ? `:.${end}` : ''}]`;
  }
  return `${ref.sheet !== undefined ? `${ref.sheet}!` : ''}${cell}${end !== undefined ? `:${end}` : ''}`;
}

export function formulaText(f: Formula, format: SpreadsheetFormat): string {
  const body = `${f.refs.map((r) => (r.toRow !== undefined ? `SUM(${refText(r, format)})` : refText(r, format))).join('+')}*${f.times}`;
  return format === 'ods' ? `of:=${body}` : body;
}

export function toModel(b: GenBook, format: SpreadsheetFormat, extra: { defaultFormat?: CellFormat; dateSystem?: '1900' | '1904' } = {}): SheetModel {
  return book({
    format,
    ...(extra.defaultFormat ? { defaultFormat: extra.defaultFormat } : {}),
    ...(extra.dateSystem ? { dateSystem: extra.dateSystem } : {}),
    sheets: b.sheets.map((sheet) => ({
      name: sheet.name,
      rows: sheet.rows.map((row) => row.map((cell): CellSpec => {
        if (cell === undefined) return undefined;
        return { v: cell.value, ...(cell.formula ? { f: formulaText(cell.formula, format) } : {}), ...(cell.format ? { format: cell.format } : {}) };
      })),
    })),
  });
}
