// The replay of a comparison of two spreadsheets (Stage 14 Part G1, the proofs of the brief): the
// cards and the pairing, applied to the old model, must give the new model, every value, formula
// and look. Used by the tests only.
//
// The replay starts from the old model and does what each card and the pairing say: a sheet, a row
// or a column paired goes where the pairing puts it, with its cells; an added one is taken from the
// new model (its card says it is new); a removed one is dropped (its card says it went); each cell
// card puts in the new cell's value and formula, each Formatting changed card the new cell's look
// for its property, and a whole file's Formatting changed card puts the new default's property on
// every cell that had the old default's. Then every place is compared with the new model. A place
// that differs is a card missing; a card that changed nothing, or that no rule asks for, is a card
// too many. Every problem is returned in words.

import type { ChangeCard, FormattingProperty } from '../model/change.ts';
import { formatLocation, type CellLocation } from '../model/location.ts';
import type { CellFormat, Sheet, SheetCell, SheetModel } from '../model/sheet.ts';
import type { CompareOptions } from './options.ts';
import type { SheetComparison } from './sheets.ts';
import { formulaMap, type LinePairing } from './sheetPairing.ts';
import { holdsNoValue, sameValue, showValue } from './sheetValues.ts';
import { cellLook, differingProperties, lookValue, withProperty } from './sheetLook.ts';
import { formulaKey, formulaMatches, notationOf, parseFormula, type FormulaPairing, type ParsedFormula, type SheetMap } from './sheetFormulas.ts';
import { compareProperties } from './properties.ts';

/** A card as words, to find it and to name it. */
const named = (card: ChangeCard): string => {
  const old = 'oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '';
  const property = card.label === 'Formatting changed' ? ` (${card.detail.property})` : '';
  return `${card.label}${property} · ${formatLocation(card.location)}${old}`;
};

/** The cards not yet accounted for, found by their words. */
class Cards {
  private readonly left = new Map<string, ChangeCard[]>();
  constructor(cards: readonly ChangeCard[]) {
    for (const card of cards) {
      const key = named(card);
      const list = this.left.get(key);
      if (list) list.push(card); else this.left.set(key, [card]);
    }
  }
  take(key: string): ChangeCard | undefined {
    const list = this.left.get(key);
    const card = list?.shift();
    if (list && list.length === 0) this.left.delete(key);
    return card;
  }
  rest(): string[] { return [...this.left.values()].flat().map(named); }
}

interface Place {
  /** What the replay has at this place. */
  /** `formula`: the formula's key, or for the old cell's own formula until a card replaces it, `old` and its sheet's map. */
  cell: { value: SheetCell['value'] | undefined; formula: string | undefined; old?: { formula: ParsedFormula; own: SheetMap }; hasFormula: boolean; system: SheetModel['workbook']['dateSystem']; look: CellFormat };
  /** The cell the new model has at this place, or undefined. */
  now: SheetCell | undefined;
  oldCell: SheetCell | undefined;
  row: number;
  column: number;
  oldRow: number;
  oldColumn: number;
}

/** Where each line went, read from the pairing itself: old line to new line and back, and the lines in no pair. */
function lines(pairing: LinePairing, problems: string[], what: string): { toNew: Map<number, number>; toOld: Map<number, number>; tail: number; last: { old: number; new: number } } {
  const toNew = new Map<number, number>();
  const toOld = new Map<number, number>();
  let previous = 0;
  for (const run of pairing.runs) {
    if (run.new < previous) problems.push(`${what}: the runs are not in the order of the new lines`);
    previous = run.new + run.length;
    for (let k = 0; k < run.length; k++) {
      if (toNew.has(run.old + k)) problems.push(`${what}: old line ${run.old + k} is paired twice`);
      if (toOld.has(run.new + k)) problems.push(`${what}: new line ${run.new + k} is paired twice`);
      toNew.set(run.old + k, run.new + k);
      toOld.set(run.new + k, run.old + k);
    }
  }
  for (const span of pairing.removed) for (let k = 0; k < span.length; k++) if (toNew.has(span.start + k)) problems.push(`${what}: old line ${span.start + k} is paired and removed`);
  for (const span of pairing.added) for (let k = 0; k < span.length; k++) if (toOld.has(span.start + k)) problems.push(`${what}: new line ${span.start + k} is paired and added`);
  // The runs that are not moved keep their order on both sides.
  let lastOld = 0;
  for (const run of pairing.runs) {
    if (run.moved) continue;
    if (run.old < lastOld) problems.push(`${what}: a run not moved at old line ${run.old} is out of order`);
    lastOld = run.old + run.length;
  }
  return { toNew, toOld, tail: pairing.last.new - pairing.last.old, last: pairing.last };
}

const inSpans = (spans: LinePairing['removed'], line: number): boolean => spans.some((s) => line >= s.start && line < s.start + s.length);

/**
 * Rule 3a of the review of 2026-12-29, read by the replay itself: past the last line lined up
 * (LinePairing.lined), the lines of each side in order, a moved line left out, stand at the same
 * place one by one, up to `last`. A line paired there is paired with the line at its place, and two
 * lines at the same place in no pair are a line in no pair and a line added or removed (or read as
 * cells, 14.85), never two empty lines: an empty line is in no pair only where a line added or
 * removed took its place.
 */
function tailCheck(pairing: LinePairing, map: ReturnType<typeof lines>, problems: string[], what: string): void {
  const { lined, last } = pairing;
  const movedOld = new Set<number>();
  const movedNew = new Set<number>();
  for (const run of pairing.runs) if (run.moved) for (let k = 0; k < run.length; k++) { movedOld.add(run.old + k); movedNew.add(run.new + k); }
  const valueOld = (line: number): boolean => inSpans(pairing.removed, line) || inSpans(pairing.asCells?.old ?? [], line);
  const valueNew = (line: number): boolean => inSpans(pairing.added, line) || inSpans(pairing.asCells?.new ?? [], line);
  let x = lined.old + 1;
  let y = lined.new + 1;
  for (;;) {
    while (movedOld.has(x)) x++;
    while (movedNew.has(y)) y++;
    if (x > last.old && y > last.new) return;
    if (x > last.old || y > last.new) { problems.push(`${what}: past the lines lined up, old line ${x} and new line ${y} stand at the same place, and only one is past the last line`); return; }
    const p = map.toNew.get(x);
    const q = map.toOld.get(y);
    if (p !== undefined && p !== y) problems.push(`${what}: old line ${x} is paired with new line ${p}, and its place is new line ${y}`);
    else if (q !== undefined && q !== x) problems.push(`${what}: new line ${y} is paired with old line ${q}, and its place is old line ${x}`);
    else if (p === undefined && !valueOld(x) && !valueNew(y)) problems.push(`${what}: old line ${x} and new line ${y} stand at the same place, neither added nor removed, in no pair`);
    x++;
    y++;
  }
}

/**
 * Where a line of one side is on the other: its pair, or past the last lined-up line its place
 * (`line`); `gone` when it was removed (or added), so its line's card speaks for its cells; `hole`
 * for an empty line past the lines the two sides lined up that is in no pair (LinePairing.lined),
 * which must hold no value; and `stray` for a line in no pair before them, which is a problem.
 */
type Where = { readonly kind: 'line'; readonly line: number } | { readonly kind: 'gone' | 'hole' | 'stray' };

function forward(map: ReturnType<typeof lines>, pairing: LinePairing, line: number): Where {
  const paired = map.toNew.get(line);
  if (paired !== undefined) return { kind: 'line', line: paired };
  if (inSpans(pairing.removed, line)) return { kind: 'gone' };
  if (line > map.last.old) return { kind: 'line', line: line + map.tail };
  return { kind: line > pairing.lined.old ? 'hole' : 'stray' };
}

function backward(map: ReturnType<typeof lines>, pairing: LinePairing, line: number): Where {
  const paired = map.toOld.get(line);
  if (paired !== undefined) return { kind: 'line', line: paired };
  if (inSpans(pairing.added, line)) return { kind: 'gone' };
  if (line > map.last.new) return { kind: 'line', line: line - map.tail };
  return { kind: line > pairing.lined.new ? 'hole' : 'stray' };
}

/**
 * The place of a cell on the other side, or undefined. A cell in a line removed or added is its
 * line's; a cell in an empty line in no pair must hold no value (as the switches given see it), or a
 * value went with no card.
 */
function placeOf(row: Where, column: Where, present: boolean, side: 'old' | 'new', at: { row: number; column: number }, problems: string[], what: string): { row: number; column: number } | undefined {
  if (row.kind === 'stray') problems.push(`${what} rows: ${side} line ${at.row} is in no pair and not ${side === 'old' ? 'removed' : 'added'}`);
  if (column.kind === 'stray') problems.push(`${what} columns: ${side} line ${at.column} is in no pair and not ${side === 'old' ? 'removed' : 'added'}`);
  if (row.kind !== 'line' || column.kind !== 'line') {
    if (row.kind !== 'gone' && column.kind !== 'gone' && (row.kind === 'hole' || column.kind === 'hole') && present) {
      problems.push(`${what}: ${side} cell ${at.row},${at.column} stands in a line in no pair and holds a value`);
    }
    return undefined;
  }
  return { row: row.line, column: column.line };
}

const isPresent = (cell: SheetCell | undefined, options: CompareOptions): boolean =>
  cell !== undefined && (cell.formula !== undefined || !holdsNoValue(cell.value, false, options));

const PROPERTIES: readonly FormattingProperty[] = ['number format', 'bold', 'italic', 'font', 'size', 'colour', 'fill colour', 'border', 'alignment'];

/**
 * The replay of a comparison: the problems, in words; none when the cards and the pairing, applied
 * to the old model, give the new model.
 */
export function replay(oldModel: SheetModel, newModel: SheetModel, result: SheetComparison, options: CompareOptions = {}): string[] {
  const problems: string[] = [];
  const cards = new Cards(result.cards);
  const take = (key: string, why: string): ChangeCard | undefined => {
    const card = cards.take(key);
    if (card === undefined) problems.push(`missing: ${key} (${why})`);
    return card;
  };

  // The file's properties, by the one function.
  for (const card of compareProperties(oldModel.workbook, newModel.workbook)) take(named(card), 'a property differs');

  // The whole file's look (14.81).
  const oldDefault = cellLook(undefined, oldModel.workbook.defaultFormat);
  const newDefault = cellLook(undefined, newModel.workbook.defaultFormat);
  const defaults = options.ignoreFormatting ? [] : differingProperties(oldDefault, newDefault);
  for (const property of defaults) {
    const card = take(`Formatting changed (${property}) · Whole file`, 'the default look differs');
    if (card && (card.oldValue !== lookValue(oldDefault, property) || card.newValue !== lookValue(newDefault, property))) problems.push(`the whole file's ${property} card says ${card.oldValue} to ${card.newValue}`);
  }

  const oldSheets = oldModel.workbook.sheets;
  const newSheets = newModel.workbook.sheets;
  const seenOld = new Set<number>();
  const seenNew = new Set<number>();
  for (const pair of result.pairing.sheets) {
    if (pair.old !== undefined) { if (seenOld.has(pair.old)) problems.push(`old sheet ${pair.old} is in two pairs`); seenOld.add(pair.old); }
    if (pair.new !== undefined) { if (seenNew.has(pair.new)) problems.push(`new sheet ${pair.new} is in two pairs`); seenNew.add(pair.new); }
  }
  if (seenOld.size !== oldSheets.length || seenNew.size !== newSheets.length) problems.push('a sheet is in no pair');

  const ordinalOf = (sheets: readonly Sheet[], k: number): number => sheets.slice(0, k).filter((s) => s.name === sheets[k]!.name).length + 1;
  const at = (sheets: readonly Sheet[], k: number, part: { row?: number; column?: number }): string => {
    const ordinal = ordinalOf(sheets, k);
    const location: CellLocation = { kind: 'cell', sheet: sheets[k]!.name, ...(ordinal > 1 ? { ordinal } : {}), ...part };
    return formatLocation(location);
  };

  // The maps for the formulas, as the comparer writes them (its lineMap is tested on its own).
  const byName = new Map<string, SheetMap | 'removed'>();
  for (const pair of result.pairing.sheets) {
    if (pair.old === undefined) continue;
    const key = oldSheets[pair.old]!.name.toLowerCase();
    if (byName.has(key)) continue;
    byName.set(key, pair.new === undefined ? 'removed' : { name: newSheets[pair.new]!.name, rows: formulaMap(pair.rows!), columns: formulaMap(pair.columns!) });
  }
  const formulas: FormulaPairing = { sheet: (name) => byName.get(name.toLowerCase()) };
  const notation = notationOf(oldModel.format);

  for (const pair of result.pairing.sheets) {
    if (pair.new === undefined) { take(`Sheet removed · ${at(oldSheets, pair.old!, {})}`, 'a sheet of the old file only'); continue; }
    if (pair.old === undefined) { take(`Sheet added · ${at(newSheets, pair.new, {})}`, 'a sheet of the new file only'); continue; }
    const a = oldSheets[pair.old]!;
    const b = newSheets[pair.new]!;
    const what = `sheet "${b.name}"`;
    if ((a.name !== b.name) !== pair.renamed) problems.push(`${what}: renamed is ${pair.renamed} for "${a.name}" and "${b.name}"`);
    if (pair.renamed) {
      const card = take(`Sheet renamed · ${at(newSheets, pair.new, {})}`, 'the names differ');
      if (card && (card.oldValue !== a.name || card.newValue !== b.name)) problems.push(`${what}: the rename card says ${card.oldValue} to ${card.newValue}`);
    }
    if (pair.moved) take(`Sheet moved · ${at(newSheets, pair.new, {})} from ${at(oldSheets, pair.old, {})}`, 'the pairing says moved');
    const rows = pair.rows!;
    const columns = pair.columns!;
    const rowMap = lines(rows, problems, `${what} rows`);
    const columnMap = lines(columns, problems, `${what} columns`);
    tailCheck(rows, rowMap, problems, `${what} rows`);
    tailCheck(columns, columnMap, problems, `${what} columns`);

    // The lines. A line added or removed is hidden when it holds nothing at all and Ignore spacing
    // is on (12.9), or when it holds a value and the switches given leave it none; it is Minor when
    // the three switches leave it none.
    const ALL: CompareOptions = { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true };
    const holds = (cells: readonly SheetCell[], seenWith: CompareOptions): boolean => cells.some((c) => isPresent(c, seenWith));
    const hidden = (cells: readonly SheetCell[]): boolean =>
      holds(cells, {}) ? !holds(cells, options) : options.ignoreSpacing === true;
    const lineCard = (cells: readonly SheetCell[], key: string, why: string): void => {
      if (hidden(cells)) return;
      const card = take(key, why);
      const minor = !holds(cells, ALL);
      if (card && (card.significance === 'Minor') !== minor) problems.push(`${key}: ${card.significance}, and the line ${minor ? 'holds no value the switches leave' : 'holds a value'}`);
    };
    const rowCells = (sheet: Sheet, row: number): SheetCell[] => sheet.cells.filter((c) => c.row === row);
    const columnCells = (sheet: Sheet, column: number): SheetCell[] => sheet.cells.filter((c) => c.column === column);
    // A line moved with the same number on both sides has no card (rule f of the review of 2026-12-29).
    for (const run of rows.runs) if (run.moved && run.old !== run.new) for (let k = 0; k < run.length; k++) take(`Row moved · ${at(newSheets, pair.new, { row: run.new + k })} from ${at(oldSheets, pair.old, { row: run.old + k })}`, 'a moved row');
    for (const run of columns.runs) if (run.moved && run.old !== run.new) for (let k = 0; k < run.length; k++) take(`Column moved · ${at(newSheets, pair.new, { column: run.new + k })} from ${at(oldSheets, pair.old, { column: run.old + k })}`, 'a moved column');
    for (const span of rows.added) for (let k = 0; k < span.length; k++) {
      const row = span.start + k;
      lineCard(rowCells(b, row), `Row added · ${at(newSheets, pair.new, { row })}`, 'a row of the new sheet only');
    }
    for (const span of rows.removed) for (let k = 0; k < span.length; k++) {
      const row = span.start + k;
      lineCard(rowCells(a, row), `Row removed · ${at(oldSheets, pair.old, { row })}`, 'a row of the old sheet only');
    }
    for (const span of columns.added) for (let k = 0; k < span.length; k++) {
      const column = span.start + k;
      lineCard(columnCells(b, column), `Column added · ${at(newSheets, pair.new, { column })}`, 'a column of the new sheet only');
    }
    for (const span of columns.removed) for (let k = 0; k < span.length; k++) {
      const column = span.start + k;
      lineCard(columnCells(a, column), `Column removed · ${at(oldSheets, pair.old, { column })}`, 'a column of the old sheet only');
    }

    // The places: every cell of a paired row and a paired column, on either side.
    const places = new Map<string, Place>();
    const own: SheetMap = byName.get(a.name.toLowerCase()) as SheetMap;
    for (const cell of a.cells) {
      const at = placeOf(forward(rowMap, rows, cell.row), forward(columnMap, columns, cell.column), isPresent(cell, options), 'old', cell, problems, what);
      if (at === undefined) continue;
      const { row, column } = at;
      const byPlace = cell.formula !== undefined && notation !== undefined && notationOf(newModel.format) === notation;
      const formula = cell.formula === undefined || byPlace ? undefined : `as written ${cell.formula}`;
      places.set(`${row},${column}`, {
        cell: {
          value: cell.value, formula, ...(byPlace ? { old: { formula: parseFormula(cell.formula!, notation!), own } } : {}),
          hasFormula: cell.formula !== undefined, system: oldModel.workbook.dateSystem, look: cellLook(oldModel.workbook.defaultFormat, cell.format),
        },
        now: undefined, oldCell: cell, row, column, oldRow: cell.row, oldColumn: cell.column,
      });
    }
    for (const cell of b.cells) {
      const at = placeOf(backward(rowMap, rows, cell.row), backward(columnMap, columns, cell.column), isPresent(cell, options), 'new', cell, problems, what);
      if (at === undefined) continue;
      const { row: oldRow, column: oldColumn } = at;
      const key = `${cell.row},${cell.column}`;
      const place = places.get(key);
      if (place) { place.now = cell; continue; }
      places.set(key, {
        cell: { value: undefined, formula: undefined, hasFormula: false, system: oldModel.workbook.dateSystem, look: oldDefault },
        now: cell, oldCell: undefined, row: cell.row, column: cell.column, oldRow, oldColumn,
      });
    }

    for (const place of places.values()) {
      const now = place.now;
      const nowFormula = now?.formula === undefined ? undefined
        : notation !== undefined && notationOf(newModel.format) === notation ? formulaKey(parseFormula(now.formula, notation)) : `as written ${now.formula}`;
      const cell = place.cell;
      const sameFormula = (): boolean => {
        if (cell.old === undefined) return cell.formula === nowFormula;
        // The old formula by its place, as the comparer reads it (compare/sheetFormulas.ts, formulaMatches).
        return now?.formula !== undefined && nowFormula !== undefined && !nowFormula.startsWith('as written')
          && formulaMatches(cell.old.formula, cell.old.own, formulas, parseFormula(now.formula, notation!));
      };
      const sameNow = (): boolean => sameValue(cell.value, cell.system, cell.hasFormula, now?.value, newModel.workbook.dateSystem, now?.formula !== undefined, options) && sameFormula();
      // The cell cards.
      if (!sameNow()) {
        const oldPresent = isPresent(place.oldCell, options);
        const nowPresent = isPresent(now, options);
        const shownOld = showValue(place.oldCell?.value, place.oldCell?.format?.numberFormat ?? oldModel.workbook.defaultFormat?.numberFormat, oldModel.workbook.dateSystem);
        const shownNew = showValue(now?.value, now?.format?.numberFormat ?? newModel.workbook.defaultFormat?.numberFormat, newModel.workbook.dateSystem);
        let card: ChangeCard | undefined;
        if (!oldPresent && nowPresent) card = take(`Cell added · ${at(newSheets, pair.new, { row: place.row, column: place.column })}`, 'a value where the old had none');
        else if (oldPresent && !nowPresent) card = take(`Cell removed · ${at(oldSheets, pair.old, { row: place.oldRow, column: place.oldColumn })}`, 'no value where the old had one');
        else card = take(`Cell changed · ${at(newSheets, pair.new, { row: place.row, column: place.column })}`, 'the value or the formula differs');
        if (card) {
          if (card.label !== 'Cell added' && card.oldValue !== shownOld) problems.push(`${named(card)}: old value "${card.oldValue}" where the old cell shows "${shownOld}"`);
          if (card.label !== 'Cell removed' && card.newValue !== shownNew) problems.push(`${named(card)}: new value "${card.newValue}" where the new cell shows "${shownNew}"`);
          cell.value = now?.value;
          cell.formula = nowFormula;
          delete cell.old;
          cell.hasFormula = now?.formula !== undefined;
          cell.system = newModel.workbook.dateSystem;
        }
      }
      if (!sameNow()) problems.push(`${what}: cell ${place.row},${place.column} still differs in its value or formula`);

      // The look.
      if (options.ignoreFormatting) continue;
      for (const property of defaults) {
        if (!differingProperties(cell.look, oldDefault, cell.value, cell.value).includes(property)) cell.look = withProperty(cell.look, property, newDefault);
      }
      const nowLook = cellLook(newModel.workbook.defaultFormat, now?.format);
      for (const property of differingProperties(cell.look, nowLook, cell.value, now?.value)) {
        const card = take(`Formatting changed (${property}) · ${at(newSheets, pair.new, { row: place.row, column: place.column })}`, 'the look differs');
        if (card) cell.look = withProperty(cell.look, property, nowLook);
      }
      if (differingProperties(cell.look, nowLook, cell.value, now?.value).length > 0) problems.push(`${what}: cell ${place.row},${place.column} still differs in its look`);
    }
  }
  for (const rest of cards.rest()) problems.push(`a card too many: ${rest}`);
  void PROPERTIES;
  return problems;
}
