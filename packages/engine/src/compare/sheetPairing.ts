// Which sheet, row and column is which (Stage 14 Part G1).
//
// The pairing is plain data, so Part H can draw its views from it: each sheet of the old file with
// its sheet of the new file, and in each pair of sheets each row with its row and each column with
// its column, the moved ones too.
//
// The sheets: by name, and among sheets of one name by their place; a sheet left over is the same
// sheet renamed when at least half of its cells hold the same at the same row and column, or half of
// its rows are rows of the other, the best match first; the rest are added and removed. A sheet is
// moved only when its place among the sheets of both files changed: the fewest sheets moved that
// leave the others in the same order. A CSV or a TSV has one sheet, with no name, and the two are
// always a pair.
//
// The columns are paired first, from their headers and their values (compare/sheetAlign.ts), and
// the rows then on the paired columns only, so a column inserted does not make every row differ.
// A line is a row or a column that holds a value or a formula; the lines between two such lines are
// an empty run. Past the last such line of each side, the lines pair by their place, so a sheet
// whose formats run on below its last value is not lined up there.
//
// The work grows with the cells, never with the rectangle they span: a sheet that holds A1 and
// XFD1048576 is two cells, two lines and one empty run on each axis.

import type { CompareOptions } from './options.ts';
import type { Sheet, SheetCell, SheetModel } from '../model/sheet.ts';
import { EMPTY_KEY, alignLines, heaviestInOrder, type Aligned, type Features, type Side } from './sheetAlign.ts';
import { holdsNoValue, valueHash } from './sheetValues.ts';
import { formulaShape, notationOf, parseFormula, type LineMap, type Notation, type ParsedFormula } from './sheetFormulas.ts';
import { Mixer } from './sheetHash.ts';

// ---------------------------------------------------------------------------
// The pairing, as plain data.

/** Lines (rows or columns) counted from 1: `length` lines from `old` are `length` lines from `new`. */
export interface LineRun {
  readonly old: number;
  readonly new: number;
  readonly length: number;
  /** The lines stand at another place among the other paired lines (Row moved, Column moved). */
  readonly moved: boolean;
}

/** Lines in a row: `length` lines from `start`. */
export interface LineSpan {
  readonly start: number;
  readonly length: number;
}

/** How the lines of one axis of two sheets pair. */
export interface LinePairing {
  /** The paired lines, in the order of the new lines. */
  readonly runs: readonly LineRun[];
  /** The old lines in no pair, in order. */
  readonly removed: readonly LineSpan[];
  /** The new lines in no pair, in order. */
  readonly added: readonly LineSpan[];
  /**
   * The last line the two sides lined up: the last pair of lines that hold a value and are not
   * moved, or 0 and 0. Past it the lines of each side, a moved line left out, stand at the same
   * place one by one: a line moves as that line did, by the lines put in or taken out above it and
   * by the lines moved past it, and lines typed or cleared at the end move nothing (the review of
   * 2026-12-29, rule 3a). An empty line past it whose place on the other side is taken by a line
   * added or removed is in no pair, and neither added nor removed: a row typed under a list stands
   * where an empty row stood.
   */
  readonly lined: { readonly old: number; readonly new: number };
  /**
   * The lines from which every line pairs by its place: old `last.old + k` with new `last.new + k`,
   * for k of 1 or more (`last.new - last.old` is the shift of the lines past `last`).
   */
  readonly last: { readonly old: number; readonly new: number };
  /** How many lines were paired by their place, because the lines around them could not be compared (14.7). */
  readonly byPlace: number;
  /**
   * The columns past `lined` that hold a value on one side and are no real column (14.85), in order:
   * each is paired by its place with an empty column of the other side, so its values are cells
   * added (or removed), or, when that place is taken, it is in no pair and its every value stands in
   * a row added (or removed). The formulas read them as lines added (or removed) at the end.
   */
  readonly asCells?: { readonly old: readonly LineSpan[]; readonly new: readonly LineSpan[] };
}

/** One pair of sheets, or a sheet of one file alone. */
export interface SheetPair {
  /** The sheet's index in the old file's sheets, or undefined for a sheet added. */
  readonly old?: number;
  /** The sheet's index in the new file's sheets, or undefined for a sheet removed. */
  readonly new?: number;
  /** The two have different names (Sheet renamed). */
  readonly renamed: boolean;
  /** The sheet stands at another place among the paired sheets (Sheet moved). */
  readonly moved: boolean;
  /** Present for a pair. */
  readonly rows?: LinePairing;
  readonly columns?: LinePairing;
}

export interface WorkbookPairing {
  /** The pairs and the sheets alone, in no order the views rely on. */
  readonly sheets: readonly SheetPair[];
}

// ---------------------------------------------------------------------------
// What the comparison reads of each cell.

/**
 * A sheet, read once for the comparison. A cell is named by its index in the sheet's cells, and what
 * the comparison reads of it is kept in arrays by that index, so a sheet of a million cells makes no
 * object for each cell.
 */
export interface SheetIndex {
  readonly sheet: Sheet;
  readonly cells: readonly SheetCell[];
  /** Position among the sheets of its file that share its name, counted from 1. */
  readonly ordinal: number;
  readonly notation: Notation | undefined;
  /** Each cell's value key (compare/sheetValues.ts, valueHash): 0 for no value. */
  readonly key: Float64Array;
  /** Each cell's formula's shape as the file writes it, as a key (compare/sheetFormulas.ts, formulaShape): 0 for none. */
  readonly shape: Float64Array;
  /** 1 for a cell that holds a value or a formula. */
  readonly present: Uint8Array;
  /** The formula of each cell that has one, read as pieces. */
  readonly formula: ReadonlyMap<number, ParsedFormula>;
  /** The cells of each row, by their column. */
  readonly byRow: ReadonlyMap<number, readonly number[]>;
  /** The rows that hold any cell, in order. */
  readonly rows: readonly number[];
  /** The cells of each column that hold a value or a formula, by their row. */
  readonly presentByColumn: ReadonlyMap<number, readonly number[]>;
  /** The columns that hold a value or a formula, in order. */
  readonly presentColumns: readonly number[];
  /** The rows that hold a value or a formula, in order. */
  readonly presentRows: readonly number[];
  readonly presentCount: number;
}

const mixer = new Mixer();

export function indexSheet(sheet: Sheet, ordinal: number, model: SheetModel, options: CompareOptions, signal?: AbortSignal): SheetIndex {
  const notation = notationOf(model.format);
  const system = model.workbook.dateSystem;
  const cells = sheet.cells;
  const n = cells.length;
  const key = new Float64Array(n);
  const shape = new Float64Array(n);
  const present = new Uint8Array(n);
  const formula = new Map<number, ParsedFormula>();
  const byRow = new Map<number, number[]>();
  // The lists of the first columns are kept in an array as well, so most cells find theirs without a lookup.
  const presentByColumn = new Map<number, number[]>();
  const nearColumns: (number[] | undefined)[] = [];
  let presentCount = 0;
  let lastRow = -1;
  let lastList: number[] = [];
  for (let i = 0; i < n; i++) {
    if ((i & 8191) === 8191) signal?.throwIfAborted();
    const cell = cells[i]!;
    const text = cell.formula;
    if (text !== undefined) {
      const parsed = notation !== undefined ? parseFormula(text, notation) : { pieces: [text] };
      formula.set(i, parsed);
      shape[i] = mixer.reset().text(formulaShape(parsed, cell.row, cell.column)).value;
      present[i] = 1;
    } else if (!holdsNoValue(cell.value, false, options)) {
      present[i] = 1;
    }
    key[i] = valueHash(cell.value, system, text !== undefined, options);
    // The cells of one row usually come together, so the row's list is kept at hand.
    if (cell.row !== lastRow) {
      let list = byRow.get(cell.row);
      if (list === undefined) byRow.set(cell.row, (list = []));
      lastRow = cell.row;
      lastList = list;
    }
    lastList.push(i);
    if (present[i] === 1) {
      presentCount++;
      let column = cell.column < 4096 ? nearColumns[cell.column] : presentByColumn.get(cell.column);
      if (column === undefined) {
        presentByColumn.set(cell.column, (column = []));
        if (cell.column < 4096) nearColumns[cell.column] = column;
      }
      column.push(i);
    }
  }
  // The cells of a sheet are not always in row order (the note from Part E).
  const byColumn = (x: number, y: number): number => cells[x]!.column - cells[y]!.column;
  const byRowOrder = (x: number, y: number): number => cells[x]!.row - cells[y]!.row;
  // The cancel signal is read every 8,192 cells looked at here as well.
  let looked = 0;
  const tick = (cells: number): void => {
    looked += cells;
    if (looked >= 8192) { looked = 0; signal?.throwIfAborted(); }
  };
  for (const list of byRow.values()) {
    tick(list.length);
    if (!isSorted(list, (i) => cells[i]!.column)) list.sort(byColumn);
  }
  for (const list of presentByColumn.values()) {
    tick(list.length);
    if (!isSorted(list, (i) => cells[i]!.row)) list.sort(byRowOrder);
  }
  const numbers = (keys: Iterable<number>): number[] => Array.from(keys).sort((x, y) => x - y);
  const rows = numbers(byRow.keys());
  signal?.throwIfAborted();
  const presentRows: number[] = [];
  for (const row of rows) {
    const list = byRow.get(row)!;
    tick(list.length);
    if (list.some((i) => present[i] === 1)) presentRows.push(row);
  }
  return {
    sheet, cells, ordinal, notation, key, shape, present, formula, byRow, rows,
    presentByColumn, presentColumns: numbers(presentByColumn.keys()), presentRows, presentCount,
  };
}

function isSorted<T>(list: readonly T[], by: (item: T) => number): boolean {
  for (let k = 1; k < list.length; k++) if (by(list[k - 1]!) > by(list[k]!)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// The lines of one axis as tokens.

interface Token {
  readonly start: number;
  readonly length: number;
  /** The line (for a token of one line) that holds a value or a formula; undefined for an empty run. */
  readonly line?: number;
}

/** The tokens of an axis: each line that holds a value or a formula, and each run of lines between them. */
function tokensOf(lines: readonly number[], signal: AbortSignal | undefined): Token[] {
  const tokens: Token[] = [];
  let next = 1;
  let seen = 0;
  for (const line of lines) {
    if ((++seen & 8191) === 0) signal?.throwIfAborted();
    if (line > next) tokens.push({ start: next, length: line - next });
    tokens.push({ start: line, length: 1, line });
    next = line + 1;
  }
  return tokens;
}

/** A stretch of lines between two neighbours: empty lines, or one line with a value. */
interface Span { readonly start: number; readonly length: number; readonly empty: boolean }

/**
 * The pairing of an axis from the tokens' alignment. The lines that hold a value are paired as the
 * alignment paired them. The empty lines are settled here, between each two neighbours the
 * alignment kept in order (the lines paired and not moved), on the lines it left there:
 * - when the old and the new side have as many lines there, and one side holds no value there, the
 *   lines keep their places, one by one: a row emptied, or an empty row filled in, is the same row
 *   (the brief's rule that one old and one new row standing alone between the same neighbours are
 *   the same row, for an empty row too);
 * - else the empty lines pair in order, and an empty line left over is added or removed (an empty
 *   row inserted between two full rows is a Row added, 12.9);
 * - after the last neighbour (the last line lined up), the lines that hold a value and are in no
 *   pair are added or removed, and the lines of each side, a moved line left out, pair one by one,
 *   so an empty line moves as the last line lined up did, by the lines put in or taken out above it,
 *   and by the lines moved past it (LinePairing.lined); an empty line whose place is taken by a line
 *   added or removed is in no pair (past each side's last line every line is empty). Empty rows at
 *   the bottom are nothing, and a row typed under a list moves no row past it (the review of
 *   2026-12-29, rule 3a).
 */
function linePairing(oldTokens: readonly Token[], newTokens: readonly Token[], aligned: Aligned, oldLast: number, newLast: number, signal: AbortSignal | undefined): LinePairing {
  let seen = 0;
  const tick = (): void => { if ((++seen & 8191) === 0) signal?.throwIfAborted(); };
  const runs: LineRun[] = [];
  const removed: LineSpan[] = [];
  const added: LineSpan[] = [];
  // The lines that hold a value, as the alignment paired them, and its neighbours kept in order.
  const anchors: [number, number][] = [];
  oldTokens.forEach((t, i) => {
    tick();
    const j = aligned.oldPartner[i]!;
    if (t.line === undefined || j === -1) return;
    const u = newTokens[j]!;
    if (u.line === undefined) return;
    const moved = aligned.moved[i] === 1;
    runs.push({ old: t.start, new: u.start, length: 1, moved });
    if (!moved) anchors.push([i, j]);
  });
  /**
   * The lines between two neighbours, as spans in order: its empty lines and its lines with a value
   * in no pair (a line with a value paired elsewhere, a moved one, is not among them). Spans, so an
   * empty stretch of a million rows is one span and costs nothing more.
   */
  const between = (tokens: readonly Token[], from: number, to: number, partner: Int32Array): { spans: Span[]; lines: number; values: number } => {
    const spans: Span[] = [];
    let lines = 0;
    let values = 0;
    for (let k = from; k < to; k++) {
      tick();
      const t = tokens[k]!;
      if (t.line !== undefined && partner[k] !== -1) continue;
      spans.push({ start: t.start, length: t.length, empty: t.line === undefined });
      lines += t.length;
      if (t.line !== undefined) values++;
    }
    return { spans, lines, values };
  };
  /** Pairs the lines of two lists of spans in order, as far as the shorter goes; returns what is left of each. */
  const pairInOrder = (olds: readonly Span[], news: readonly Span[]): [Span[], Span[]] => {
    let i = 0;
    let j = 0;
    let usedOld = 0;
    let usedNew = 0;
    while (i < olds.length && j < news.length) {
      tick();
      const x = olds[i]!;
      const y = news[j]!;
      const length = Math.min(x.length - usedOld, y.length - usedNew);
      runs.push({ old: x.start + usedOld, new: y.start + usedNew, length, moved: false });
      usedOld += length;
      usedNew += length;
      if (usedOld === x.length) { i++; usedOld = 0; }
      if (usedNew === y.length) { j++; usedNew = 0; }
    }
    const rest = (spans: readonly Span[], k: number, used: number): Span[] =>
      spans.slice(k).map((span, n) => (n === 0 ? { start: span.start + used, length: span.length - used, empty: span.empty } : span));
    return [rest(olds, i, usedOld), rest(news, j, usedNew)];
  };
  for (let a = 0; a < anchors.length; a++) {
    tick();
    const fromOld = a === 0 ? 0 : anchors[a - 1]![0] + 1;
    const fromNew = a === 0 ? 0 : anchors[a - 1]![1] + 1;
    const before = between(oldTokens, fromOld, anchors[a]![0], aligned.oldPartner);
    const after = between(newTokens, fromNew, anchors[a]![1], aligned.newPartner);
    if (before.lines === 0 && after.lines === 0) continue;
    if (before.lines === after.lines && (before.values === 0 || after.values === 0)) {
      // As many lines on both sides, one side with no value: the lines keep their places.
      pairInOrder(before.spans, after.spans);
      continue;
    }
    for (const span of before.spans) if (!span.empty) removed.push({ start: span.start, length: span.length });
    for (const span of after.spans) if (!span.empty) added.push({ start: span.start, length: span.length });
    const [oldRest, newRest] = pairInOrder(before.spans.filter((x) => x.empty), after.spans.filter((x) => x.empty));
    for (const span of oldRest) removed.push({ start: span.start, length: span.length });
    for (const span of newRest) added.push({ start: span.start, length: span.length });
  }
  // Past the last line lined up: the lines of each side in order, a line moved elsewhere left out
  // (it was taken out there and put in at its new place), pair one by one, so a line there moves as
  // the last line lined up did, and by the lines moved past it. Two empty lines are a pair; a line
  // with a value in no pair is added or removed, and the empty line at its place on the other side is
  // in no pair. Past each side's last line every line is empty.
  const lastAnchor = anchors[anchors.length - 1];
  const lined = lastAnchor === undefined ? { old: 0, new: 0 } : { old: oldTokens[lastAnchor[0]]!.start, new: newTokens[lastAnchor[1]]!.start };
  const before = between(oldTokens, lastAnchor === undefined ? 0 : lastAnchor[0] + 1, oldTokens.length, aligned.oldPartner);
  const after = between(newTokens, lastAnchor === undefined ? 0 : lastAnchor[1] + 1, newTokens.length, aligned.newPartner);
  for (const span of before.spans) if (!span.empty) removed.push({ start: span.start, length: span.length });
  for (const span of after.spans) if (!span.empty) added.push({ start: span.start, length: span.length });
  const olds = before.spans;
  const news = after.spans;
  if (before.lines < after.lines) olds.push({ start: oldLast + 1, length: after.lines - before.lines, empty: true });
  if (after.lines < before.lines) news.push({ start: newLast + 1, length: before.lines - after.lines, empty: true });
  let endOld = lined.old;
  let endNew = lined.new;
  for (let i = 0, j = 0, usedOld = 0, usedNew = 0; i < olds.length && j < news.length;) {
    tick();
    const x = olds[i]!;
    const y = news[j]!;
    const length = Math.min(x.length - usedOld, y.length - usedNew);
    if (x.empty && y.empty) runs.push({ old: x.start + usedOld, new: y.start + usedNew, length, moved: false });
    usedOld += length;
    usedNew += length;
    endOld = x.start + usedOld - 1;
    endNew = y.start + usedNew - 1;
    if (usedOld === x.length) { i++; usedOld = 0; }
    if (usedNew === y.length) { j++; usedNew = 0; }
  }
  // As many lines on both sides up to `last`, a line moved left out; the lines after it only moved ones.
  return {
    runs: mergeRuns(runs, tick), removed: mergeSpans(removed, tick), added: mergeSpans(added, tick),
    lined, last: { old: Math.max(endOld, oldLast), new: Math.max(endNew, newLast) }, byPlace: aligned.byPlace,
  };
}

/** Spans sorted and apart, with the lines of the spans before each, to count the lines below a line. */
interface Counted { readonly spans: readonly LineSpan[]; readonly before: readonly number[]; readonly total: number }

function counted(spans: LineSpan[], tick: () => void): Counted {
  const merged = mergeSpans(spans, tick);
  const before: number[] = [];
  let total = 0;
  for (const span of merged) { before.push(total); total += span.length; }
  return { spans: merged, before, total };
}

/**
 * Past the last line lined up (LinePairing.lined): the rank of an old line among the old lines there
 * that are not skipped (counting the line itself, or when it is skipped the line after it), and the
 * new line of a rank among the new lines there that are not skipped. With the moved lines skipped on
 * both sides, a line and the line of its rank stand at the same place (the walk of linePairing).
 */
function tailRanks(lined: LinePairing['lined'], oldSkip: Counted, newSkip: Counted): { rank(line: number): number; lineOf(rank: number): number } {
  return {
    rank: (line) => line - lined.old - countBelow(oldSkip.spans, oldSkip.before, line, false),
    lineOf(rank) {
      // The fewest lines skipped that stand at or above it.
      let lo = 0;
      let hi = newSkip.total;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (countBelow(newSkip.spans, newSkip.before, lined.new + rank + mid, true) <= mid) hi = mid; else lo = mid + 1;
      }
      return lined.new + rank + lo;
    },
  };
}

/** The lines moved past `lined` on each side, as spans. */
function movedPast(pairing: LinePairing, tick: () => void): { old: Counted; new: Counted } {
  const old: LineSpan[] = [];
  const neu: LineSpan[] = [];
  for (const run of pairing.runs) {
    tick();
    if (!run.moved) continue;
    if (run.old > pairing.lined.old) old.push({ start: run.old, length: run.length });
    if (run.new > pairing.lined.new) neu.push({ start: run.new, length: run.length });
  }
  return { old: counted(old, tick), new: counted(neu, tick) };
}

/** The runs in the order of the new lines, a run that goes on where the one before it ends joined to it. */
function mergeRuns(runs: LineRun[], tick: () => void): LineRun[] {
  runs.sort((x, y) => { tick(); return x.new - y.new; });
  const merged: LineRun[] = [];
  for (const run of runs) {
    tick();
    const last = merged[merged.length - 1];
    if (last !== undefined && !last.moved && !run.moved && last.old + last.length === run.old && last.new + last.length === run.new) {
      merged[merged.length - 1] = { ...last, length: last.length + run.length };
    } else merged.push(run);
  }
  return merged;
}

function mergeSpans(spans: LineSpan[], tick: () => void): LineSpan[] {
  spans.sort((x, y) => { tick(); return x.start - y.start; });
  const out: LineSpan[] = [];
  for (const span of spans) {
    tick();
    const last = out[out.length - 1];
    if (last !== undefined && last.start + last.length === span.start) out[out.length - 1] = { start: last.start, length: last.length + span.length };
    else out.push(span);
  }
  return out;
}

/**
 * The side of an axis for the alignment: its tokens' keys and first lines, their values asked when
 * needed, and how many tokens of the whole sheet hold a value, counted once, the first time it is
 * asked (a sheet whose lines all pair exactly never counts).
 */
function sideOf(tokens: readonly Token[], key: (line: number) => number, features: (line: number) => Features, signal: AbortSignal | undefined): Side {
  const keys = new Float64Array(tokens.length);
  const lines = new Float64Array(tokens.length);
  for (let k = 0; k < tokens.length; k++) {
    if ((k & 8191) === 8191) signal?.throwIfAborted();
    const token = tokens[k]!;
    keys[k] = token.line === undefined ? EMPTY_KEY : key(token.line);
    lines[k] = token.start;
  }
  let counts: Map<number, number> | undefined;
  const build = (): Map<number, number> => {
    const out = new Map<number, number>();
    const here = new Set<number>();
    let seen = 0;
    const add = (v: number): void => {
      if ((++seen & 8191) === 0) signal?.throwIfAborted();
      if (here.has(v)) return;
      here.add(v);
      out.set(v, (out.get(v) ?? 0) + 1);
    };
    for (const token of tokens) {
      if (token.line === undefined) continue;
      const f = features(token.line);
      here.clear();
      for (const v of f.typed) add(v);
      for (const v of f.results) add(v);
      if (f.heading !== undefined) add(f.heading);
    }
    return out;
  };
  return {
    keys,
    lines,
    features: (k) => { const line = tokens[k]!.line; return line === undefined ? NO_FEATURES : features(line); },
    count: (value) => (counts ??= build()).get(value) ?? 0,
  };
}

const NO_FEATURES: Features = { typed: [], results: [], formulas: [] };

/** Values a column holds, at most about this many of them, for telling columns apart (step 4 of compare/sheetAlign.ts). */
const COLUMN_VALUES = 2048;

/**
 * The row of a sheet's headings: the row where most columns have their first value (the topmost of
 * two such rows), or undefined for a sheet with no value.
 */
function headingRow(index: SheetIndex, columns: readonly number[], signal: AbortSignal | undefined): number | undefined {
  const firsts = new Map<number, number>();
  let seen = 0;
  for (const column of columns) {
    if ((++seen & 8191) === 0) signal?.throwIfAborted();
    const first = index.cells[index.presentByColumn.get(column)![0]!]!.row;
    firsts.set(first, (firsts.get(first) ?? 0) + 1);
  }
  let best: number | undefined;
  let most = 0;
  for (const [row, count] of firsts) if (count > most || (count === most && row < best!)) { best = row; most = count; }
  return best;
}

/**
 * The columns of two sheets, paired from their headings and their values. A column's key is all its
 * values and formulas in order, its rows left out (so an empty row inserted changes no column). What
 * tells it apart: its heading (a text in the row where most columns have their first value, with a
 * value under it; the review's rule e of 2026-12-29), its values and its formulas' shapes, of a long
 * column only the values whose key falls on one of every M keys, with the same M on both sides, so
 * the same values are taken from both.
 */
function pairColumns(a: SheetIndex, b: SheetIndex, signal: AbortSignal | undefined, skipOld: ReadonlySet<number> = NO_LINES, skipNew: ReadonlySet<number> = NO_LINES): LinePairing {
  let tallest = 0;
  for (const index of [a, b]) for (const column of index.presentByColumn.values()) tallest = Math.max(tallest, column.length);
  const every = Math.max(1, Math.ceil(tallest / COLUMN_VALUES));
  const mix = new Mixer();
  const columnsOf = (index: SheetIndex, skip: ReadonlySet<number>): readonly number[] =>
    skip.size === 0 ? index.presentColumns : index.presentColumns.filter((column) => !skip.has(column));
  const sideFor = (index: SheetIndex, skip: ReadonlySet<number>): [Token[], Side, number] => {
    const columns = columnsOf(index, skip);
    const tokens = tokensOf(columns, signal);
    const top = headingRow(index, columns, signal);
    const side = sideOf(tokens,
      (column) => {
        mix.reset();
        let seen = 0;
        for (const i of index.presentByColumn.get(column)!) {
          // One column may hold every cell of the sheet, so the stop is looked at by the cells.
          if ((++seen & 8191) === 0) signal?.throwIfAborted();
          mix.num(index.key[i]!);
          const shape = index.shape[i]!;
          if (shape !== 0) mix.num(shape);
        }
        return mix.value;
      },
      (column) => {
        const typed: number[] = [];
        const formulas: number[] = [];
        let heading: number | undefined;
        const list = index.presentByColumn.get(column)!;
        let seen = 0;
        for (let k = 0; k < list.length; k++) {
          if ((++seen & 8191) === 0) signal?.throwIfAborted();
          const i = list[k]!;
          const key = index.key[i]!;
          const shape = index.shape[i]!;
          const cell = index.cells[i]!;
          if (cell.row === top && cell.value.kind === 'text' && key !== 0 && k < list.length - 1) heading = mix.reset().int(1).num(key).value;
          if (key !== 0 && key % every === 0) typed.push(mix.reset().int(2).num(key).value);
          if (shape !== 0 && shape % every === 0) formulas.push(mix.reset().int(3).num(shape).value);
        }
        return heading === undefined ? { typed, results: NO_VALUES, formulas } : { typed, results: NO_VALUES, formulas, heading };
      }, signal);
    return [tokens, side, columns.at(-1) ?? 0];
  };
  const [oldTokens, oldSide, oldLast] = sideFor(a, skipOld);
  const [newTokens, newSide, newLast] = sideFor(b, skipNew);
  const aligned = alignLines(oldSide, newSide, 'columns', signal);
  return linePairing(oldTokens, newTokens, aligned, oldLast, newLast, signal);
}

const NO_VALUES: readonly number[] = [];
const NO_LINES: ReadonlySet<number> = new Set();

/** Whether a line stands in one of the spans, sorted by their start. */
function inSpans(spans: readonly LineSpan[], line: number): boolean {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const span = spans[mid]!;
    if (line < span.start) hi = mid - 1;
    else if (line >= span.start + span.length) lo = mid + 1;
    else return true;
  }
  return false;
}

/** Whether every value of a column stands in one of the rows (`tick` looks at the stop by the cells). */
const onlyInRows = (index: SheetIndex, column: number, rows: readonly LineSpan[], tick?: () => void): boolean =>
  (index.presentByColumn.get(column) ?? []).every((i) => { tick?.(); return inSpans(rows, index.cells[i]!.row); });

/**
 * The columns of one side added (or removed) at its end, past the last column it pairs that holds a
 * value and past every other column that holds one, whose every value stands in a row added (or
 * removed): those values are the row's, so the column is no column added (or removed). Such a column
 * holds no value in any row the two sides share, and past the others it moves no column, so it is
 * read as an empty column and pairs by its place.
 */
function rowsOnly(index: SheetIndex, columns: readonly LineSpan[], runs: readonly LineRun[], side: 'old' | 'new', rows: readonly LineSpan[]): Set<number> {
  const out = new Set<number>();
  if (columns.length === 0 || rows.length === 0) return out;
  let lastPaired = 0;
  for (const run of runs) {
    const start = side === 'old' ? run.old : run.new;
    for (let k = run.length - 1; k >= 0; k--) {
      if (index.presentByColumn.has(start + k)) { lastPaired = Math.max(lastPaired, start + k); break; }
    }
  }
  // From the last column that holds a value back, while each is such a column.
  const present = index.presentColumns;
  for (let k = present.length - 1; k >= 0; k--) {
    const column = present[k]!;
    if (column <= lastPaired || !inSpans(columns, column) || !onlyInRows(index, column, rows)) break;
    out.add(column);
  }
  return out;
}

/**
 * Whether the second pairing keeps what the first one saw: each column read as empty pairs by its
 * place (it is in no span of lines of one side only) and its values still stand in rows of that
 * side only.
 */
function keptAsEmpty(index: SheetIndex, skipped: ReadonlySet<number>, columns: readonly LineSpan[], rows: readonly LineSpan[]): boolean {
  for (const column of skipped) if (inSpans(columns, column) || !onlyInRows(index, column, rows)) return false;
  return true;
}

/**
 * Whether a column of one side is a real column (14.85, and the review of 2026-12-29, section 4):
 * it holds two values or more, and it has a heading (a text in the row where most columns have their
 * first value, with a value under it, rule 2e) or a value in at least half of the rows that hold one.
 */
function realColumn(index: SheetIndex, column: number, top: number | undefined): boolean {
  const list = index.presentByColumn.get(column) ?? NO_CELLS;
  if (list.length < 2) return false;
  if (2 * list.length >= index.presentRows.length) return true;
  if (top === undefined) return false;
  for (let k = 0; k < list.length - 1; k++) {
    const i = list[k]!;
    const row = index.cells[i]!.row;
    if (row > top) break;
    if (row === top) return index.cells[i]!.value.kind === 'text' && index.key[i] !== 0;
  }
  return false;
}

const NO_CELLS: readonly number[] = [];

/**
 * 14.85: a column added past the last column the two sides lined up (so no column after it moved
 * because of it) that is no real column is not a Column added: it pairs by its place with the empty
 * old column there, and each of its values is a Cell added at its place. When that place is taken
 * by a real column removed, and every value of the column stands in a row added, it is in no pair:
 * the rows' cards hold its values (a value typed under the list is a Row added, test p). The same
 * for a column removed. A column of one side alone at the same place as one of the other side, both
 * no real column, pair with each other. A column added between others stays one, and so does a
 * real column. Undefined when no column is read this way.
 */
function columnsAsCells(a: SheetIndex, b: SheetIndex, columns: LinePairing, rows: LinePairing, signal: AbortSignal | undefined): { columns: LinePairing; paired: boolean } | undefined {
  const { lined } = columns;
  const tailRemoved = columns.removed.filter((span) => span.start > lined.old);
  const tailAdded = columns.added.filter((span) => span.start > lined.new);
  if (tailRemoved.length === 0 && tailAdded.length === 0) return undefined;
  const map = lineMap(columns, signal);
  const oldTop = headingRow(a, a.presentColumns, signal);
  const newTop = headingRow(b, b.presentColumns, signal);
  let seen = 0;
  const tick = (): void => { if ((++seen & 8191) === 0) signal?.throwIfAborted(); };
  // The place of a column past `lined` on the other side (the walk of linePairing).
  const moved = movedPast(columns, tick);
  const toNew = tailRanks(lined, moved.old, moved.new);
  const toOld = tailRanks({ old: lined.new, new: lined.old }, moved.new, moved.old);
  const lines = (spans: readonly LineSpan[]): number[] => {
    const out: number[] = [];
    for (const span of spans) for (let k = 0; k < span.length; k++) { tick(); out.push(span.start + k); }
    return out;
  };
  const removedSet = new Set(lines(tailRemoved));
  const addedSet = new Set(lines(tailAdded));
  const cellsOld = new Set([...removedSet].filter((column) => !realColumn(a, column, oldTop)));
  const cellsNew = new Set([...addedSet].filter((column) => !realColumn(b, column, newTop)));
  if (cellsOld.size === 0 && cellsNew.size === 0) return undefined;
  const runs: LineRun[] = [...columns.runs];
  const goneOld = new Set<number>();
  const goneNew = new Set<number>();
  let paired = false;
  const pair = (old: number, line: number): void => {
    runs.push({ old, new: line, length: 1, moved: false });
    goneOld.add(old);
    goneNew.add(line);
    paired = true;
  };
  /** Whether an old column is empty and in no pair (its place is free). */
  const freeOld = (old: number): boolean => old >= 1 && old <= columns.last.old && !removedSet.has(old) && !goneOld.has(old) && map.one(old) === undefined;
  const freeNew = (line: number): boolean => line >= 1 && line <= columns.last.new && !addedSet.has(line) && !goneNew.has(line) && map.back(line) === undefined;
  for (const column of cellsNew) {
    tick();
    const old = toOld.lineOf(toOld.rank(column));
    if (freeOld(old) || (cellsOld.has(old) && !goneOld.has(old))) pair(old, column);
  }
  for (const column of cellsOld) {
    tick();
    if (goneOld.has(column)) continue;
    const line = toNew.lineOf(toNew.rank(column));
    if (freeNew(line)) pair(column, line);
  }
  // A column whose place is taken stays in no pair only when the rows' cards hold all its values.
  for (const column of cellsNew) if (!goneNew.has(column) && onlyInRows(b, column, rows.added, tick)) goneNew.add(column);
  for (const column of cellsOld) if (!goneOld.has(column) && onlyInRows(a, column, rows.removed, tick)) goneOld.add(column);
  if (goneOld.size === 0 && goneNew.size === 0) return undefined;
  const spansOf = (set: ReadonlySet<number>): LineSpan[] => mergeSpans([...set].map((start) => ({ start, length: 1 })), tick);
  /** The spans less the lines gone, the spans with no line gone kept as they are. */
  const without = (spans: readonly LineSpan[], gone: ReadonlySet<number>, after: number): LineSpan[] => {
    const out: LineSpan[] = [];
    for (const span of spans) {
      // The lines gone are past `lined`, and so are the spans that hold them.
      if (span.start <= after) { out.push(span); continue; }
      let start = span.start;
      for (let line = span.start; line < span.start + span.length; line++) {
        if (!gone.has(line)) continue;
        if (line > start) out.push({ start, length: line - start });
        start = line + 1;
      }
      if (span.start + span.length > start) out.push({ start, length: span.start + span.length - start });
    }
    return out;
  };
  return {
    columns: {
      ...columns,
      runs: mergeRuns(runs, tick),
      removed: without(columns.removed, goneOld, lined.old),
      added: without(columns.added, goneNew, lined.new),
      // Only the columns that hold a value: an empty column paired with one is no line added or removed.
      asCells: { old: spansOf(new Set([...goneOld].filter((column) => cellsOld.has(column)))), new: spansOf(new Set([...goneNew].filter((column) => cellsNew.has(column)))) },
    },
    paired,
  };
}

/** Whether every paired column stands at the same column on both sides. */
function sameColumns(columns: LinePairing): boolean {
  return columns.runs.every((run) => run.old === run.new && !run.moved) && columns.last.old === columns.last.new;
}

/**
 * The rows of two sheets, paired on the paired columns only. A row's key is its values and formulas
 * in the paired columns, each with its column on the new side; an old formula's shape has its
 * columns put through the pairing of the columns, so a formula of a row after a column was inserted
 * keeps its key.
 */
function pairRows(a: SheetIndex, b: SheetIndex, columns: LinePairing, signal: AbortSignal | undefined): LinePairing {
  const toNew = lineMap(columns, signal).one;
  const identity = sameColumns(columns);
  const newColumns = new Set<number>();
  let seen = 0;
  for (const run of columns.runs) {
    for (let k = 0; k < run.length; k++) {
      if ((++seen & 8191) === 0) signal?.throwIfAborted();
      newColumns.add(run.new + k);
    }
  }
  const NONE: readonly number[] = [];
  const mix = new Mixer();
  /** The column on the new side of a cell, or undefined for a column in no pair. */
  const columnOf = (index: SheetIndex, i: number, old: boolean): number | undefined => {
    const column = index.cells[i]!.column;
    return old ? toNew(column) : newColumns.has(column) ? column : undefined;
  };
  /** The key of a cell's formula's shape, its columns on the new side. */
  const shapeOf = (index: SheetIndex, i: number, old: boolean): number => {
    if (!old || identity) return index.shape[i]!;
    const formula = index.formula.get(i);
    if (formula === undefined) return 0;
    const cell = index.cells[i]!;
    return mix.reset().text(formulaShape(formula, cell.row, cell.column, toNew)).value;
  };
  /** The cells of a row in the paired columns, each with its column on the new side, in that order. */
  const cellsOf = (index: SheetIndex, row: number, old: boolean): [number, number][] => {
    const out: [number, number][] = [];
    let seen = 0;
    for (const i of index.byRow.get(row) ?? NONE) {
      // One row may hold every cell of the sheet, so the stop is looked at by the cells.
      if ((++seen & 8191) === 0) signal?.throwIfAborted();
      if (index.present[i] !== 1) continue;
      const column = columnOf(index, i, old);
      if (column !== undefined) out.push([column, i]);
    }
    if (old && !isSorted(out, (x) => x[0])) out.sort((x, y) => x[0] - y[0]);
    return out;
  };
  const sideFor = (index: SheetIndex, old: boolean): [Token[], Side, number] => {
    const lines: number[] = [];
    const keys: number[] = [];
    const key = new Mixer();
    const rows = index.presentRows;
    let seen = 0;
    for (let k = 0; k < rows.length; k++) {
      if ((k & 8191) === 8191) signal?.throwIfAborted();
      const row = rows[k]!;
      key.reset();
      let any = false;
      let previous = 0;
      let ordered = true;
      for (const i of index.byRow.get(row) ?? NONE) {
        // One row may hold every cell of the sheet, so the stop is looked at by the cells too.
        if ((++seen & 8191) === 0) signal?.throwIfAborted();
        if (index.present[i] !== 1) continue;
        const column = columnOf(index, i, old);
        if (column === undefined) continue;
        if (column < previous) { ordered = false; break; }
        previous = column;
        any = true;
        key.int(column).num(index.key[i]!).num(shapeOf(index, i, old));
      }
      if (!ordered) {
        key.reset();
        const sorted = cellsOf(index, row, old);
        for (const [column, i] of sorted) {
          if ((++seen & 8191) === 0) signal?.throwIfAborted();
          key.int(column).num(index.key[i]!).num(shapeOf(index, i, old));
        }
        any = sorted.length > 0;
      }
      if (!any) continue;
      lines.push(row);
      keys.push(key.value);
    }
    const keyOf = new Map<number, number>();
    lines.forEach((row, k) => {
      if ((k & 8191) === 8191) signal?.throwIfAborted();
      keyOf.set(row, keys[k]!);
    });
    const tokens = tokensOf(lines, signal);
    const side = sideOf(tokens,
      (row) => keyOf.get(row)!,
      (row) => {
        const typed: number[] = [];
        const results: number[] = [];
        const formulas: number[] = [];
        let seen = 0;
        for (const [column, i] of cellsOf(index, row, old)) {
          if ((++seen & 8191) === 0) signal?.throwIfAborted();
          const formula = index.formula.has(i);
          // A typed value and a result of the same value in the same column are the same value.
          if (index.key[i] !== 0) (formula ? results : typed).push(mix.reset().int(column).int(1).num(index.key[i]!).value);
          if (formula) {
            // The shape first: shapeOf uses the same mixer, so it must not run while a value is being mixed.
            const shape = shapeOf(index, i, old);
            formulas.push(mix.reset().int(column).int(2).num(shape).value);
          }
        }
        return { typed, results, formulas };
      }, signal);
    return [tokens, side, lines.at(-1) ?? 0];
  };
  const [oldTokens, oldSide, oldLast] = sideFor(a, true);
  const [newTokens, newSide, newLast] = sideFor(b, false);
  const aligned = alignLines(oldSide, newSide, 'rows', signal);
  return linePairing(oldTokens, newTokens, aligned, oldLast, newLast, signal);
}

/** The rows and the columns of two sheets. */
export function pairLines(a: SheetIndex, b: SheetIndex, signal?: AbortSignal): { rows: LinePairing; columns: LinePairing } {
  const lines = pairRowsAndColumns(a, b, signal);
  // 14.85: a column past the end that is no real column is cells. When such a column is paired, the
  // rows are paired again on the paired columns, so a value typed under the list there is a Row added.
  const cells = columnsAsCells(a, b, lines.columns, lines.rows, signal);
  if (cells === undefined) return lines;
  return { rows: cells.paired ? pairRows(a, b, cells.columns, signal) : lines.rows, columns: cells.columns };
}

function pairRowsAndColumns(a: SheetIndex, b: SheetIndex, signal: AbortSignal | undefined): { rows: LinePairing; columns: LinePairing } {
  const columns = pairColumns(a, b, signal);
  const rows = pairRows(a, b, columns, signal);
  // A column at the end that holds only the values of a row added (or removed) is that row's: the
  // columns are paired again with it read as empty, and the rows on them.
  const skipOld = rowsOnly(a, columns.removed, columns.runs, 'old', rows.removed);
  const skipNew = rowsOnly(b, columns.added, columns.runs, 'new', rows.added);
  if (skipOld.size === 0 && skipNew.size === 0) return { rows, columns };
  const again = pairColumns(a, b, signal, skipOld, skipNew);
  const rowsAgain = pairRows(a, b, again, signal);
  // The second pairing is taken only when it reads those columns as the first one saw them.
  if (!keptAsEmpty(a, skipOld, again.removed, rowsAgain.removed) || !keptAsEmpty(b, skipNew, again.added, rowsAgain.added)) return { rows, columns };
  return { rows: rowsAgain, columns: again };
}

// ---------------------------------------------------------------------------
// Where an old line went.

/**
 * The map of an axis's lines, old to new (compare/sheetFormulas.ts reads it for the formulas):
 * a line follows its pair; a range's first end that stands on no paired line goes to the first
 * paired line after it in the old sheet, and its last end to the last paired line before it, each
 * where that line stands in the new sheet (a moved line too); and a line past the lined-up lines
 * goes by the difference of the two sides' last lines.
 */
export function lineMap(pairing: LinePairing, signal?: AbortSignal): LineMap & { back(line: number): number | undefined } {
  let compared = 0;
  const byOld = [...pairing.runs].sort((x, y) => {
    if ((++compared & 65535) === 0) signal?.throwIfAborted();
    return x.old - y.old;
  });
  const byNew = pairing.runs;
  const shift = pairing.last.new - pairing.last.old;
  /** The last run that starts at or before `line`, by `at`. */
  const runAt = (runs: readonly LineRun[], line: number, at: (run: LineRun) => number): number => {
    let lo = 0;
    let hi = runs.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (at(runs[mid]!) <= line) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return found;
  };
  return {
    one(line) {
      if (line > pairing.last.old) return line + shift;
      const k = runAt(byOld, line, (r) => r.old);
      if (k < 0) return undefined;
      const run = byOld[k]!;
      return line < run.old + run.length ? run.new + (line - run.old) : undefined;
    },
    first(line) {
      if (line > pairing.last.old) return line + shift;
      // A paired line goes where its pair is, a moved one too; else the first paired line after it.
      const k = runAt(byOld, line, (r) => r.old);
      const run = k < 0 ? undefined : byOld[k]!;
      if (run !== undefined && line < run.old + run.length) return run.new + (line - run.old);
      const next = byOld[k + 1];
      return next === undefined ? pairing.last.new + 1 : next.new;
    },
    last(line) {
      if (line > pairing.last.old) return line + shift;
      // A paired line goes where its pair is; else the last paired line before it.
      const k = runAt(byOld, line, (r) => r.old);
      if (k < 0) return undefined;
      const run = byOld[k]!;
      return run.new + Math.min(line - run.old, run.length - 1);
    },
    back(line) {
      if (line > pairing.last.new) return line - shift;
      const k = runAt(byNew, line, (r) => r.new);
      if (k < 0) return undefined;
      const run = byNew[k]!;
      return line < run.new + run.length ? run.old + (line - run.new) : undefined;
    },
  };
}

/**
 * The lines of spans counted below a line (or at it too, with `atToo`): the spans sorted by their
 * start and apart, and `before[k]` the lines of the spans before span k.
 */
function countBelow(spans: readonly LineSpan[], before: readonly number[], line: number, atToo: boolean): number {
  let lo = 0;
  let hi = spans.length;
  const limit = atToo ? line + 1 : line;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid]!.start < limit) lo = mid + 1; else hi = mid;
  }
  if (lo === 0) return 0;
  const span = spans[lo - 1]!;
  return before[lo - 1]! + Math.min(span.length, limit - span.start);
}

/**
 * The map of an axis for the formulas (compare/sheetFormulas.ts): the lines as lineMap gives them,
 * and past the last line the two sides lined up (LinePairing.lined) every line goes to its place
 * (the walk of linePairing: by the lines put in or taken out above it and the lines moved past it),
 * as a value typed under a list leaves the references below it. A reference there may also be
 * written as it was, or moved by the lines removed at the end, or by the lines added at the end, or
 * by both, as a program writes it when the rows were deleted or inserted there (B1000 becomes B1001
 * when a row is inserted under the list, B998 when two are deleted); an end that stands on a line
 * removed at the end may only be written as it was or have shrunk, as a deleted row shrinks a range
 * (the review of 2026-12-29, rule 3b). Inside the lined-up lines nothing else is allowed: SUM(B2:B10) against
 * SUM(B2:B11) after a row typed at row 11 is still a change.
 */
export function formulaMap(pairing: LinePairing, signal?: AbortSignal): LineMap {
  const map = lineMap(pairing, signal);
  const { lined } = pairing;
  let seen = 0;
  const tick = (): void => { if ((++seen & 8191) === 0) signal?.throwIfAborted(); };
  // A column read as cells (14.85) is a line added or removed at the end for the formulas too.
  const endRemoved = pairing.removed.filter((span) => span.start > lined.old).concat(pairing.asCells?.old ?? []);
  const endAdded = pairing.added.filter((span) => span.start > lined.new).concat(pairing.asCells?.new ?? []);
  const moved = movedPast(pairing, tick);
  const removedSpans = counted([...endRemoved], tick);
  /**
   * The readings of a line past `lined`: the lines moved past it left out on both sides, and the
   * lines removed at the end taken out too (`deleted`: a row deleted, not cleared), and the lines
   * added at the end left out too (`inserted`: a row inserted, not typed).
   */
  const readings = {
    plain: tailRanks(lined, moved.old, moved.new),
    deleted: tailRanks(lined, counted([...moved.old.spans, ...endRemoved], tick), moved.new),
    inserted: tailRanks(lined, moved.old, counted([...moved.new.spans, ...endAdded], tick)),
    both: tailRanks(lined, counted([...moved.old.spans, ...endRemoved], tick), counted([...moved.new.spans, ...endAdded], tick)),
  };
  const isRemoved = (line: number): boolean => countBelow(removedSpans.spans, removedSpans.before, line, true) > countBelow(removedSpans.spans, removedSpans.before, line, false);
  const isMoved = (line: number): boolean => countBelow(moved.old.spans, moved.old.before, line, true) > countBelow(moved.old.spans, moved.old.before, line, false);
  /** Where a line past `lined` stands: a moved line at its own pair, any other at its place, a line removed or added at the end standing where it stood. */
  const tail = (line: number): number | undefined => (isMoved(line) ? map.one(line) : readings.plain.lineOf(readings.plain.rank(line)));
  return {
    one: (line) => (line <= lined.old ? map.one(line) : tail(line)),
    first: (line) => (line <= lined.old ? map.first(line) : tail(line)),
    last: (line) => (line <= lined.old ? map.last(line) : tail(line)),
    others(line, end) {
      if (line <= lined.old || isMoved(line)) return [];
      if (!isRemoved(line)) return [line, ...[readings.inserted, readings.deleted, readings.both].map((reading) => reading.lineOf(reading.rank(line)))];
      // An end on a line removed at the end: as written (the line was cleared), or, deleted, a single
      // reference is #REF! and a range shrinks: its first end to the next line, its last to the line
      // before, with the lines added at the end counted where they stand. Nothing else: moved by the
      // lines added at the end, shrunk or not, it is a change (rule 3b).
      const out = [line];
      if (end === 'one') return out;
      const rank = readings.deleted.rank(line) - (end === 'last' ? 1 : 0);
      if (rank > 0) out.push(readings.deleted.lineOf(rank));
      else if (lined.new > 0) out.push(lined.new);
      return out;
    },
  };
}

// ---------------------------------------------------------------------------
// The sheets.

/** A sheet's ordinal among its file's sheets of the same name, for each sheet. */
function ordinals(sheets: readonly Sheet[]): number[] {
  const seen = new Map<string, number>();
  return sheets.map((sheet) => {
    const n = (seen.get(sheet.name) ?? 0) + 1;
    seen.set(sheet.name, n);
    return n;
  });
}

/** The work the renamed sheets may cost, in cells looked at. */
const RENAME_WORK = 20_000_000;

/** How alike two sheets left over are: the larger of the share of cells the same at the same place and the share of rows the same. */
function likeness(a: SheetIndex, b: SheetIndex, signal: AbortSignal | undefined): number {
  const larger = Math.max(a.presentCount, b.presentCount);
  if (larger === 0) return 0;
  let seen = 0;
  const tick = (): void => { if ((++seen & 8191) === 0) signal?.throwIfAborted(); };
  const cellKey = (index: SheetIndex, i: number): number => mixer.reset().num(index.key[i]!).num(index.shape[i]!).value;
  const at = (index: SheetIndex, i: number): number => index.cells[i]!.row * 16_385 + index.cells[i]!.column;
  const place = new Map<number, number>();
  for (const column of b.presentByColumn.values()) for (const i of column) { tick(); place.set(at(b, i), cellKey(b, i)); }
  let same = 0;
  for (const column of a.presentByColumn.values()) for (const i of column) { tick(); if (place.get(at(a, i)) === cellKey(a, i)) same++; }
  const rowKeys = (index: SheetIndex): number[] => index.presentRows.map((row) => {
    mixer.reset();
    for (const i of index.byRow.get(row)!) {
      tick();
      if (index.present[i] === 1) mixer.int(index.cells[i]!.column).num(index.key[i]!).num(index.shape[i]!);
    }
    return mixer.value;
  });
  const newRows = new Map<number, number>();
  for (const key of rowKeys(b)) { tick(); newRows.set(key, (newRows.get(key) ?? 0) + 1); }
  let rows = 0;
  for (const key of rowKeys(a)) {
    tick();
    const left = newRows.get(key) ?? 0;
    if (left > 0) { rows++; newRows.set(key, left - 1); }
  }
  const rowShare = rows / Math.max(1, Math.max(a.presentRows.length, b.presentRows.length));
  return Math.max(same / larger, rowShare);
}

/** The sheets of two workbooks, paired, with each sheet read once. */
export function pairSheets(
  oldModel: SheetModel, newModel: SheetModel, options: CompareOptions, signal?: AbortSignal,
): { pairs: SheetPair[]; oldIndex: SheetIndex[]; newIndex: SheetIndex[] } {
  const oldSheets = oldModel.workbook.sheets;
  const newSheets = newModel.workbook.sheets;
  const oldOrdinals = ordinals(oldSheets);
  const newOrdinals = ordinals(newSheets);
  const oldIndex = oldSheets.map((sheet, k) => indexSheet(sheet, oldOrdinals[k]!, oldModel, options, signal));
  const newIndex = newSheets.map((sheet, k) => indexSheet(sheet, newOrdinals[k]!, newModel, options, signal));
  const oldPartner = new Int32Array(oldSheets.length).fill(-1);
  const newPartner = new Int32Array(newSheets.length).fill(-1);
  const delimited = (model: SheetModel): boolean => model.format === 'csv' || model.format === 'tsv';
  if ((delimited(oldModel) || delimited(newModel)) && oldSheets.length === 1 && newSheets.length === 1) {
    oldPartner[0] = 0;
    newPartner[0] = 0;
  } else {
    // By name, and among sheets of one name by their place.
    const byName = new Map<string, number[]>();
    newSheets.forEach((sheet, k) => { const list = byName.get(sheet.name); if (list) list.push(k); else byName.set(sheet.name, [k]); });
    const used = new Map<string, number>();
    oldSheets.forEach((sheet, k) => {
      const list = byName.get(sheet.name);
      const at = used.get(sheet.name) ?? 0;
      if (list === undefined || at >= list.length) return;
      used.set(sheet.name, at + 1);
      oldPartner[k] = list[at]!;
      newPartner[list[at]!] = k;
    });
    // The sheets left over: renamed when alike enough, the best match first.
    const olds = oldSheets.map((_, k) => k).filter((k) => oldPartner[k] === -1);
    const news = newSheets.map((_, k) => k).filter((k) => newPartner[k] === -1);
    let work = 0;
    for (const i of olds) for (const j of news) work += oldIndex[i]!.presentCount + newIndex[j]!.presentCount;
    if (olds.length > 0 && news.length > 0 && work <= RENAME_WORK) {
      const found: [number, number, number][] = [];
      for (const i of olds) {
        for (const j of news) {
          signal?.throwIfAborted();
          const score = likeness(oldIndex[i]!, newIndex[j]!, signal);
          if (score >= 0.5) found.push([i, j, score]);
        }
      }
      found.sort((x, y) => y[2] - x[2] || x[0] - y[0] || x[1] - y[1]);
      for (const [i, j] of found) {
        if (oldPartner[i] !== -1 || newPartner[j] !== -1) continue;
        oldPartner[i] = j;
        newPartner[j] = i;
      }
    }
  }
  // Moved: the fewest sheets that leave the others in the same order.
  const olds: number[] = [];
  const news: number[] = [];
  for (let i = 0; i < oldSheets.length; i++) if (oldPartner[i] !== -1) { olds.push(i); news.push(oldPartner[i]!); }
  const inOrder = new Set(heaviestInOrder(olds, news, olds.map(() => 1), newSheets.length, true).map((k) => olds[k]!));
  const pairs: SheetPair[] = [];
  for (let i = 0; i < oldSheets.length; i++) {
    const j = oldPartner[i]!;
    if (j === -1) { pairs.push({ old: i, renamed: false, moved: false }); continue; }
    signal?.throwIfAborted();
    const lines = pairLines(oldIndex[i]!, newIndex[j]!, signal);
    pairs.push({ old: i, new: j, renamed: oldSheets[i]!.name !== newSheets[j]!.name, moved: !inOrder.has(i), rows: lines.rows, columns: lines.columns });
  }
  for (let j = 0; j < newSheets.length; j++) if (newPartner[j] === -1) pairs.push({ new: j, renamed: false, moved: false });
  return { pairs, oldIndex, newIndex };
}
