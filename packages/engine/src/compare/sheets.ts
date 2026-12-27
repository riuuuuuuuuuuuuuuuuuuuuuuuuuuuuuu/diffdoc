// The comparer of two spreadsheets (Stage 14 Part G1; the plan's Part G and the owner's answers
// 14.1 to 14.84).
//
// In: two SheetModels, the options and the cancel signal. Out: the cards, and the pairing itself
// (compare/sheetPairing.ts) as plain data, because Part H draws its views from it.
//
// - A sheet, a row or a column that is added, removed or moved is one card with a label of its own
//   (14.78), and a sheet whose tab got another name is "Sheet renamed" (14.79); the cells inside a
//   renamed or moved sheet, row or column are still compared. An added or removed row, column or
//   sheet brings no card for its cells.
// - Each paired cell (a paired row and a paired column) is compared by its value (compare/
//   sheetValues.ts: numbers at 15 digits, dates as moments, the text switches on a text cell with no
//   formula) and its formula, by its place (compare/sheetFormulas.ts). One "Cell changed" card for
//   a cell whose value or formula changed (14.5), also when only the stored result of the same
//   formula differs (14.6); "Cell added" and "Cell removed" for a cell that holds a value or a
//   formula on one side only. A cell with only a format holds no value.
// - A change is Minor only when it is a text cell's text, with no formula on either side, that
//   differs in spacing, capitals or punctuation alone (SPEC section 4), and for a row or a column
//   that holds nothing: an empty row added or removed is Minor and is hidden by Ignore spacing
//   (12.9).
// - A cell's look is its own format over its own file's default look (14.56, compare/sheetLook.ts),
//   and each property in which two paired cells' looks differ is one "Formatting changed", Minor,
//   at the cell, and none with Ignore formatting on (14.35, 14.40, 14.83). An added or removed row
//   or column brings none. Each property in which the two files' default looks differ is one
//   "Formatting changed" at Whole file (14.81), and a cell that has its own file's default for that
//   property on both sides gets no card for it: the whole file's card says it.
// - The groups of 14.80 are display only (RES-4): every card is still there and still counted.
// - The order: the file's properties, the whole file's look, then the sheets in the new file's
//   order (a removed sheet at its old place), and in each sheet its own card, its columns, and its
//   rows one by one, each row's cells left to right (a removed row or column at its old place), a
//   cell's Formatting changed cards right after its own card, in the order of LOOK_PROPERTIES.

import type { ChangeCard, FormattingProperty, GroupId } from '../model/change.ts';
import type { CellLocation } from '../model/location.ts';
import type { CellFormat, SheetModel } from '../model/sheet.ts';
import { onlyMinorDifferences, type CompareOptions } from './options.ts';
import { diffWords } from './words.ts';
import { compareProperties } from './properties.ts';
import { cellLook, differingProperties, LOOK_PROPERTIES, lookValue } from './sheetLook.ts';
import { sameValue, showValue } from './sheetValues.ts';
import { formulaKey, rewrite, type FormulaPairing, type SheetMap } from './sheetFormulas.ts';
import {
  lineMap, pairSheets, type LineSpan, type SheetIndex, type SheetPair, type WorkbookPairing,
} from './sheetPairing.ts';

export type { WorkbookPairing, SheetPair, LinePairing, LineRun, LineSpan } from './sheetPairing.ts';

export interface SheetComparison {
  readonly cards: ChangeCard[];
  readonly pairing: WorkbookPairing;
}

/** A card with where it goes in the order of its sheet. */
interface Placed {
  card: ChangeCard;
  /** 0 the sheet's own card, 1 a column's card, 2 a row's card or a cell's. */
  readonly tier: number;
  /** The place among the lines of its tier (a removed line just after the line it followed). */
  readonly at: number;
  /** In a row, the place of the cell (a row's own card first). */
  readonly within: number;
  /** What the groups of 14.80 read. */
  readonly kind: 'rowMoved' | 'columnMoved' | 'rowAdded' | 'rowRemoved' | 'columnAdded' | 'columnRemoved' | 'cell' | 'format' | 'other';
  /** The line the card is on: a row for a row's card or a cell's, a column for a column's. */
  readonly line?: number;
  /** For a cell's card: the formula is the same and only its stored result differs (14.6). */
  readonly recalculated?: boolean;
  /** For a Formatting changed card: its property with its old and new values, for the groups. */
  readonly change?: string;
}

/** The place of a sheet, row or column for a card. */
function where(index: SheetIndex, part: { readonly row?: number; readonly column?: number }): CellLocation {
  return {
    kind: 'cell', sheet: index.sheet.name, ...(index.ordinal > 1 ? { ordinal: index.ordinal } : {}),
    ...(part.row !== undefined ? { row: part.row } : {}), ...(part.column !== undefined ? { column: part.column } : {}),
  };
}

/** What a cell shows, for a card. */
function shown(index: SheetIndex, i: number, model: SheetModel): string {
  const cell = index.cells[i]!;
  return showValue(cell.value, cell.format?.numberFormat ?? model.workbook.defaultFormat?.numberFormat, model.workbook.dateSystem);
}

const NONE: readonly number[] = [];

/** A row's values, left to right, for a Row added or Row removed card. */
function rowText(index: SheetIndex, row: number, model: SheetModel): string {
  return (index.byRow.get(row) ?? NONE).filter((i) => index.present[i] === 1).map((i) => shown(index, i, model)).join(' | ');
}

/** A column's values, top to bottom, for a Column added or Column removed card. */
function columnText(index: SheetIndex, column: number, model: SheetModel): string {
  return (index.presentByColumn.get(column) ?? NONE).map((i) => shown(index, i, model)).join(' | ');
}

/** Whether a text is only spacing and punctuation: an added or removed cell of it is Minor. */
const onlyMinor = (text: string): boolean => onlyMinorDifferences('', text);

/** The lines of spans, each with whether a span's line holds a value. */
function* linesOf(spans: readonly LineSpan[]): Generator<number> {
  for (const span of spans) for (let k = 0; k < span.length; k++) yield span.start + k;
}

/** The old sheet's maps, by name, for the formulas (a sheet's name is read in any letter case, as Excel does). */
function formulaPairing(
  pairs: readonly SheetPair[], oldIndex: readonly SheetIndex[], newIndex: readonly SheetIndex[],
): { pairing: FormulaPairing; maps: Map<number, SheetMap> } {
  const maps = new Map<number, SheetMap>();
  const byName = new Map<string, SheetMap | 'removed'>();
  for (const pair of pairs) {
    if (pair.old === undefined) continue;
    const name = oldIndex[pair.old]!.sheet.name;
    let found: SheetMap | 'removed' = 'removed';
    if (pair.new !== undefined) {
      const map: SheetMap = { name: newIndex[pair.new]!.sheet.name, rows: lineMap(pair.rows!), columns: lineMap(pair.columns!) };
      maps.set(pair.old, map);
      found = map;
    }
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, found);
  }
  return { pairing: { sheet: (name) => byName.get(name.toLowerCase()) }, maps };
}

interface Context {
  readonly oldModel: SheetModel;
  readonly newModel: SheetModel;
  readonly options: CompareOptions;
  readonly signal: AbortSignal | undefined;
  readonly formulas: FormulaPairing;
  /** The two files' default looks, whole (sheetLook.ts). */
  readonly oldDefault: CellFormat;
  readonly newDefault: CellFormat;
  /** The properties in which the two default looks differ (14.81): one Formatting changed for the whole file each. */
  readonly defaults: readonly FormattingProperty[];
}

/** The place of a cell's card in its row: its column, and after the cell's own card its formatting cards in their order. */
const within = (column: number, k = 0): number => column * 16 + k;

/**
 * The card of one paired cell's value and formula, or undefined when the two hold the same. A cell
 * is its index in its sheet's cells, or -1 for no cell.
 */
function cellCard(
  ctx: Context, oldIndex: SheetIndex, newIndex: SheetIndex, map: SheetMap,
  oi: number, ni: number, newRow: number, newColumn: number, oldRow: number, oldColumn: number,
): Placed | undefined {
  const { oldModel, newModel, options } = ctx;
  const oldPresent = oi >= 0 && oldIndex.present[oi] === 1;
  const newPresent = ni >= 0 && newIndex.present[ni] === 1;
  if (!oldPresent && !newPresent) return undefined;
  const at = newRow * 2;
  if (!oldPresent) {
    const cell = newIndex.cells[ni]!;
    const minor = cell.value.kind === 'text' && cell.formula === undefined && onlyMinor(cell.value.text);
    return {
      tier: 2, at, within: within(newColumn), kind: 'cell', line: newRow,
      card: {
        type: 'Added', label: 'Cell added', contentType: 'Cell', significance: minor ? 'Minor' : 'Major',
        location: where(newIndex, { row: newRow, column: newColumn }), newValue: shown(newIndex, ni, newModel),
      },
    };
  }
  if (!newPresent) {
    const cell = oldIndex.cells[oi]!;
    const minor = cell.value.kind === 'text' && cell.formula === undefined && onlyMinor(cell.value.text);
    return {
      tier: 2, at, within: within(newColumn), kind: 'cell', line: newRow,
      card: {
        type: 'Removed', label: 'Cell removed', contentType: 'Cell', significance: minor ? 'Minor' : 'Major',
        location: where(oldIndex, { row: oldRow, column: oldColumn }), oldValue: shown(oldIndex, oi, oldModel),
      },
    };
  }
  const a = oldIndex.cells[oi]!;
  const b = newIndex.cells[ni]!;
  const sameValues = sameValue(
    a.value, oldModel.workbook.dateSystem, a.formula !== undefined,
    b.value, newModel.workbook.dateSystem, b.formula !== undefined, options,
  );
  let sameFormula = a.formula === undefined && b.formula === undefined;
  let rewritten: string | undefined;
  if (a.formula !== undefined && b.formula !== undefined) {
    const oldFormula = oldIndex.formula.get(oi)!;
    const newFormula = newIndex.formula.get(ni)!;
    if (oldIndex.notation !== undefined && oldIndex.notation === newIndex.notation) {
      const moved = rewrite(oldFormula, oldIndex.notation, map, ctx.formulas);
      sameFormula = moved.key === formulaKey(newFormula);
      if (moved.text !== a.formula) rewritten = moved.text;
    } else {
      sameFormula = a.formula === b.formula;
    }
  }
  if (sameValues && sameFormula) return undefined;
  const oldValue = shown(oldIndex, oi, oldModel);
  const newValue = shown(newIndex, ni, newModel);
  const texts = a.value.kind === 'text' && b.value.kind === 'text';
  const minor = texts && a.formula === undefined && b.formula === undefined && onlyMinorDifferences(oldValue, newValue);
  const formula = a.formula !== undefined || b.formula !== undefined
    ? {
      formula: {
        ...(a.formula !== undefined ? { old: a.formula } : {}),
        ...(b.formula !== undefined ? { new: b.formula } : {}),
        ...(rewritten !== undefined ? { rewritten } : {}),
      },
    }
    : {};
  return {
    tier: 2, at, within: within(newColumn), kind: 'cell', line: newRow, recalculated: sameFormula && a.formula !== undefined,
    card: {
      type: 'Modified', label: 'Cell changed', contentType: 'Cell', significance: minor ? 'Minor' : 'Major',
      location: where(newIndex, { row: newRow, column: newColumn }), oldValue, newValue,
      detail: {
        kinds: { old: a.value.kind, new: b.value.kind },
        ...(a.value.kind === 'text' && b.value.kind === 'text' ? { words: diffWords(a.value.text, b.value.text, options, ctx.signal) } : {}),
        ...formula,
      },
    },
  };
}

/**
 * The Formatting changed cards of one paired cell (14.35, 14.40, 14.83): one for each property in
 * which the two looks differ, each look the cell's own format over its own file's default (14.56),
 * and no cell (or a cell with no format) has its file's default look. Minor, and none with Ignore
 * formatting on. A property in which the two defaults differ (14.81) is the whole file's card, so a
 * cell that has its own file's default for it on both sides gets no card for it.
 */
function formatCards(ctx: Context, oldIndex: SheetIndex, newIndex: SheetIndex, oi: number, ni: number, newRow: number, newColumn: number): Placed[] {
  if (ctx.options.ignoreFormatting) return [];
  const a = oi >= 0 ? oldIndex.cells[oi] : undefined;
  const b = ni >= 0 ? newIndex.cells[ni] : undefined;
  // Two cells with no format of their own have their files' defaults: only the whole file's cards differ.
  if (a?.format === undefined && b?.format === undefined) return [];
  const { oldModel, newModel } = ctx;
  const x = cellLook(oldModel.workbook.defaultFormat, a?.format);
  const y = cellLook(newModel.workbook.defaultFormat, b?.format);
  const properties = differingProperties(x, y, a?.value, b?.value);
  if (properties.length === 0) return [];
  const out: Placed[] = [];
  const text = b !== undefined ? shown(newIndex, ni, newModel) : a !== undefined ? shown(oldIndex, oi, oldModel) : '';
  for (const property of properties) {
    if (ctx.defaults.includes(property)
      && !differingProperties(x, ctx.oldDefault, a?.value, a?.value).includes(property)
      && !differingProperties(y, ctx.newDefault, b?.value, b?.value).includes(property)) continue;
    const oldValue = lookValue(x, property);
    const newValue = lookValue(y, property);
    out.push({
      tier: 2, at: newRow * 2, within: within(newColumn, 1 + LOOK_PROPERTIES.indexOf(property)), kind: 'format', line: newRow,
      change: JSON.stringify([property, oldValue, newValue]),
      card: {
        type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
        location: where(newIndex, { row: newRow, column: newColumn }), oldValue, newValue, detail: { property, text },
      },
    });
  }
  return out;
}

/** The cards of the cells of one pair of sheets: every paired row's cells in the paired columns. */
function cellCards(ctx: Context, oldIndex: SheetIndex, newIndex: SheetIndex, pair: SheetPair, map: SheetMap): Placed[] {
  const rows = lineMap(pair.rows!);
  const columns = lineMap(pair.columns!);
  const out: Placed[] = [];
  const oldCells = oldIndex.cells;
  const newCells = newIndex.cells;
  /** The cell's card and its formatting cards. */
  const add = (oi: number, ni: number, newRow: number, newColumn: number, oldRow: number, oldColumn: number): void => {
    const placed = cellCard(ctx, oldIndex, newIndex, map, oi, ni, newRow, newColumn, oldRow, oldColumn);
    if (placed) out.push(placed);
    const looks = formatCards(ctx, oldIndex, newIndex, oi, ni, newRow, newColumn);
    for (const look of looks) out.push(look);
  };
  const mapped: number[] = [];
  const mappedColumn: number[] = [];
  const compareRow = (oldRow: number, newRow: number): void => {
    const olds = oldIndex.byRow.get(oldRow) ?? NONE;
    const news = newIndex.byRow.get(newRow) ?? NONE;
    // The old cells in the paired columns, each with its column on the new side, in that order.
    mapped.length = 0;
    mappedColumn.length = 0;
    let ordered = true;
    for (const i of olds) {
      const column = columns.one(oldCells[i]!.column);
      if (column === undefined) continue;
      if (mappedColumn.length > 0 && mappedColumn[mappedColumn.length - 1]! > column) ordered = false;
      mapped.push(i);
      mappedColumn.push(column);
    }
    if (!ordered) {
      const order = mapped.map((_, k) => k).sort((x, y) => mappedColumn[x]! - mappedColumn[y]!);
      const i2 = order.map((k) => mapped[k]!);
      const c2 = order.map((k) => mappedColumn[k]!);
      mapped.splice(0, mapped.length, ...i2);
      mappedColumn.splice(0, mappedColumn.length, ...c2);
    }
    let k = 0;
    for (const j of news) {
      const column = newCells[j]!.column;
      while (k < mapped.length && mappedColumn[k]! < column) {
        const i = mapped[k]!;
        add(i, -1, newRow, mappedColumn[k]!, oldRow, oldCells[i]!.column);
        k++;
      }
      const oldColumn = columns.back(column);
      if (oldColumn === undefined) continue;
      const i = k < mapped.length && mappedColumn[k] === column ? mapped[k++]! : -1;
      add(i, j, newRow, column, oldRow, oldColumn);
    }
    for (; k < mapped.length; k++) {
      const i = mapped[k]!;
      add(i, -1, newRow, mappedColumn[k]!, oldRow, oldCells[i]!.column);
    }
  };
  let count = 0;
  for (const oldRow of oldIndex.rows) {
    if (++count % 1024 === 0) ctx.signal?.throwIfAborted();
    const newRow = rows.one(oldRow);
    if (newRow !== undefined) compareRow(oldRow, newRow);
  }
  for (const newRow of newIndex.rows) {
    const oldRow = rows.back(newRow);
    // A new row whose old row holds cells was compared above.
    if (oldRow === undefined || oldIndex.byRow.has(oldRow)) continue;
    if (++count % 1024 === 0) ctx.signal?.throwIfAborted();
    compareRow(oldRow, newRow);
  }
  return out;
}

/** Whether a row (or a column) holds no value or formula in any cell. */
const emptyRow = (index: SheetIndex, row: number): boolean => !(index.byRow.get(row) ?? NONE).some((i) => index.present[i] === 1);
const emptyColumn = (index: SheetIndex, column: number): boolean => !index.presentByColumn.has(column);

/** The place a line removed from the old sheet takes among the new lines: just after the line it followed. */
function removedAt(map: ReturnType<typeof lineMap>, line: number): number {
  return (map.last(line) ?? 0) * 2 + 1;
}

/** The cards of the rows and the columns of one pair of sheets. */
function lineCards(ctx: Context, oldIndex: SheetIndex, newIndex: SheetIndex, pair: SheetPair): Placed[] {
  const { oldModel, newModel, options } = ctx;
  const out: Placed[] = [];
  const rows = pair.rows!;
  const columns = pair.columns!;
  const rowMap = lineMap(rows);
  const columnMap = lineMap(columns);
  for (const run of columns.runs) {
    if (!run.moved) continue;
    for (let k = 0; k < run.length; k++) {
      out.push({
        tier: 1, at: (run.new + k) * 2, within: 0, kind: 'columnMoved', line: run.new + k,
        card: {
          type: 'Modified', label: 'Column moved', contentType: 'Cell', significance: 'Major',
          location: where(newIndex, { column: run.new + k }), oldLocation: where(oldIndex, { column: run.old + k }),
        },
      });
    }
  }
  for (const column of linesOf(columns.added)) {
    const empty = emptyColumn(newIndex, column);
    if (empty && options.ignoreSpacing) continue;
    out.push({
      tier: 1, at: column * 2, within: 0, kind: 'columnAdded', line: column,
      card: {
        type: 'Added', label: 'Column added', contentType: 'Cell', significance: empty ? 'Minor' : 'Major',
        location: where(newIndex, { column }), ...(empty ? {} : { newValue: columnText(newIndex, column, newModel) }),
      },
    });
  }
  for (const column of linesOf(columns.removed)) {
    const empty = emptyColumn(oldIndex, column);
    if (empty && options.ignoreSpacing) continue;
    out.push({
      tier: 1, at: removedAt(columnMap, column), within: column, kind: 'columnRemoved', line: column,
      card: {
        type: 'Removed', label: 'Column removed', contentType: 'Cell', significance: empty ? 'Minor' : 'Major',
        location: where(oldIndex, { column }), ...(empty ? {} : { oldValue: columnText(oldIndex, column, oldModel) }),
      },
    });
  }
  for (const run of rows.runs) {
    if (!run.moved) continue;
    for (let k = 0; k < run.length; k++) {
      out.push({
        tier: 2, at: (run.new + k) * 2, within: -1, kind: 'rowMoved', line: run.new + k,
        card: {
          type: 'Modified', label: 'Row moved', contentType: 'Cell', significance: 'Major',
          location: where(newIndex, { row: run.new + k }), oldLocation: where(oldIndex, { row: run.old + k }),
        },
      });
    }
  }
  for (const row of linesOf(rows.added)) {
    const empty = emptyRow(newIndex, row);
    if (empty && options.ignoreSpacing) continue;
    out.push({
      tier: 2, at: row * 2, within: -1, kind: 'rowAdded', line: row,
      card: {
        type: 'Added', label: 'Row added', contentType: 'Cell', significance: empty ? 'Minor' : 'Major',
        location: where(newIndex, { row }), ...(empty ? {} : { newValue: rowText(newIndex, row, newModel) }),
      },
    });
  }
  for (const row of linesOf(rows.removed)) {
    const empty = emptyRow(oldIndex, row);
    if (empty && options.ignoreSpacing) continue;
    out.push({
      tier: 2, at: removedAt(rowMap, row), within: -1, kind: 'rowRemoved', line: row,
      card: {
        type: 'Removed', label: 'Row removed', contentType: 'Cell', significance: empty ? 'Minor' : 'Major',
        location: where(oldIndex, { row }), ...(empty ? {} : { oldValue: rowText(oldIndex, row, oldModel) }),
      },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The groups of 14.80, for one sheet. Each card is in one group at most, and a group holds two
// cards or more; the order in which the kinds are taken is written here once.

/** Sets the group of the cards of `members` when there are two or more of them. */
function group(members: readonly Placed[], id: string, taken: Set<Placed>): void {
  const free = members.filter((m) => !taken.has(m));
  if (free.length < 2) return;
  for (const m of free) {
    m.card = { ...m.card, group: id as GroupId };
    taken.add(m);
  }
}

/** Runs of lines next to each other, among the cards of one kind. */
function neighbours(cards: readonly Placed[]): Placed[][] {
  const sorted = [...cards].sort((x, y) => x.line! - y.line!);
  const out: Placed[][] = [];
  for (const card of sorted) {
    const last = out[out.length - 1];
    if (last !== undefined && last[last.length - 1]!.line! + 1 === card.line!) last.push(card);
    else out.push([card]);
  }
  return out;
}

/**
 * The groups of one sheet, in this order: a moved row with its own changed cells and their
 * formatting; the rows moved (a sort); the columns moved; the results one edit recalculated (the
 * formula the same, the stored result not); the cells whose value went from the same old value to
 * the same new value; the cells whose same property went from the same old value to the same new
 * value; the neighbouring rows added, and removed; the same for the columns.
 */
function groups(placed: readonly Placed[], sheet: string): void {
  const taken = new Set<Placed>();
  const id = (what: string): string => `sheet ${sheet} · ${what}`;
  const cells = placed.filter((p) => p.kind === 'cell');
  const movedRows = placed.filter((p) => p.kind === 'rowMoved');
  const cellsByRow = new Map<number, Placed[]>();
  for (const cell of placed) {
    if (cell.kind !== 'cell' && cell.kind !== 'format') continue;
    const list = cellsByRow.get(cell.line!);
    if (list) list.push(cell); else cellsByRow.set(cell.line!, [cell]);
  }
  for (const row of movedRows) {
    const own = cellsByRow.get(row.line!);
    if (own !== undefined) group([row, ...own], id(`row ${row.line} moved and changed`), taken);
  }
  group(movedRows, id('rows moved'), taken);
  const movedColumns = placed.filter((p) => p.kind === 'columnMoved');
  group(movedColumns, id('columns moved'), taken);
  group(cells.filter((c) => c.recalculated), id('results recalculated'), taken);
  const byChange = new Map<string, Placed[]>();
  for (const cell of cells) {
    if (cell.card.label !== 'Cell changed' || taken.has(cell)) continue;
    const kinds = cell.card.detail.kinds;
    const key = JSON.stringify([cell.card.oldValue, cell.card.newValue, kinds?.old, kinds?.new, cell.card.detail.formula?.old, cell.card.detail.formula?.new]);
    const list = byChange.get(key);
    if (list) list.push(cell); else byChange.set(key, [cell]);
  }
  let n = 0;
  for (const list of byChange.values()) group(list, id(`same change ${++n}`), taken);
  const byLook = new Map<string, Placed[]>();
  for (const look of placed) {
    if (look.kind !== 'format' || taken.has(look)) continue;
    const list = byLook.get(look.change!);
    if (list) list.push(look); else byLook.set(look.change!, [look]);
  }
  n = 0;
  for (const list of byLook.values()) group(list, id(`same formatting ${++n}`), taken);
  for (const kind of ['rowAdded', 'rowRemoved', 'columnAdded', 'columnRemoved'] as const) {
    for (const run of neighbours(placed.filter((p) => p.kind === kind))) group(run, id(`${kind} ${run[0]!.line}`), taken);
  }
}

// ---------------------------------------------------------------------------

/** Compares two spreadsheets: the cards, and the pairing of their sheets, rows and columns. */
export function compareSheets(oldModel: SheetModel, newModel: SheetModel, options: CompareOptions = {}, signal?: AbortSignal): SheetComparison {
  signal?.throwIfAborted();
  const { pairs, oldIndex, newIndex } = pairSheets(oldModel, newModel, options, signal);
  const { pairing: formulas, maps } = formulaPairing(pairs, oldIndex, newIndex);
  const oldDefault = cellLook(undefined, oldModel.workbook.defaultFormat);
  const newDefault = cellLook(undefined, newModel.workbook.defaultFormat);
  const defaults = options.ignoreFormatting ? [] : differingProperties(oldDefault, newDefault);
  const ctx: Context = { oldModel, newModel, options, signal, formulas, oldDefault, newDefault, defaults };
  // The file's properties first, by the one function every format uses.
  const cards: ChangeCard[] = compareProperties(oldModel.workbook, newModel.workbook);
  // Then the whole file's look (14.81): one Formatting changed for each property of the default look that differs.
  for (const property of defaults) {
    cards.push({
      type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor', location: { kind: 'wholeFile' },
      oldValue: lookValue(oldDefault, property), newValue: lookValue(newDefault, property), detail: { property, text: '' },
    });
  }

  // The sheets in the new file's order, a removed sheet just after the sheet it followed in the old file.
  const order: { pair: SheetPair; at: number }[] = [];
  let previous = -1;
  const byOld = [...pairs].filter((p) => p.old !== undefined).sort((x, y) => x.old! - y.old!);
  for (const pair of byOld) {
    if (pair.new !== undefined) { previous = pair.new; continue; }
    order.push({ pair, at: previous * 2 + 1 });
  }
  for (const pair of pairs) if (pair.new !== undefined) order.push({ pair, at: pair.new * 2 });
  order.sort((x, y) => x.at - y.at || (x.pair.old ?? 0) - (y.pair.old ?? 0));

  for (const { pair } of order) {
    signal?.throwIfAborted();
    const a = pair.old !== undefined ? oldIndex[pair.old]! : undefined;
    const b = pair.new !== undefined ? newIndex[pair.new]! : undefined;
    const placed: Placed[] = [];
    if (a === undefined) {
      placed.push({ tier: 0, at: 0, within: 0, kind: 'other', card: { type: 'Added', label: 'Sheet added', contentType: 'Cell', significance: 'Major', location: where(b!, {}) } });
    } else if (b === undefined) {
      placed.push({ tier: 0, at: 0, within: 0, kind: 'other', card: { type: 'Removed', label: 'Sheet removed', contentType: 'Cell', significance: 'Major', location: where(a, {}) } });
    } else {
      if (pair.renamed) {
        placed.push({
          tier: 0, at: 0, within: 0, kind: 'other',
          card: { type: 'Modified', label: 'Sheet renamed', contentType: 'Cell', significance: 'Major', location: where(b, {}), oldValue: a.sheet.name, newValue: b.sheet.name },
        });
      }
      if (pair.moved) {
        placed.push({
          tier: 0, at: 1, within: 0, kind: 'other',
          card: {
            type: 'Modified', label: 'Sheet moved', contentType: 'Cell', significance: 'Major',
            location: where(b, {}), oldLocation: where(a, {}), detail: { oldPosition: a.sheet.position, newPosition: b.sheet.position },
          },
        });
      }
      placed.push(...lineCards(ctx, a, b, pair));
      placed.push(...cellCards(ctx, a, b, pair, maps.get(pair.old!)!));
      groups(placed, `${pair.new! + 1}`);
    }
    placed.sort((x, y) => x.tier - y.tier || x.at - y.at || x.within - y.within);
    for (const p of placed) cards.push(p.card);
  }
  return { cards, pairing: { sheets: pairs } };
}
