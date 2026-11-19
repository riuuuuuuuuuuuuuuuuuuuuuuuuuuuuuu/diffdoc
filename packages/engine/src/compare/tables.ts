// Tables (SPEC 3.3, DOC-5; Stage 4 decisions 54 and 55).
//
// Tables are lined up with the other blocks by the text comparer (text.ts):
// an unchanged table is an anchor like an unchanged paragraph. Inside a gap,
// an old and a new table are the same table when at least half of the cells
// of the larger one, by text, are in the other (sameTable). Otherwise the
// old one is Table removed and the new one Table added. A table that moved
// is a Table removed plus a Table added: section 3.3 has no "Table moved",
// and the list is closed (decision 55).
//
// Rows of two matched tables go through the paragraph steps (decision 54):
// 1. Rows that match exactly, in order, are anchors; the rest fall in gaps.
// 2. In a gap, an old and a new row are the same row edited when at least
//    half of the cells of the wider row are equal, cell by cell: one Table
//    row changed naming the cells that differ.
// 3. A row unchanged somewhere else is one Table row moved, both positions
//    linked. A row that passes the step 2 test somewhere else moved and was
//    edited: one Table row moved plus one Table row changed, in one group.
// 4. Whatever is left is Table row removed or Table row added.
// Cells are compared as text: formatting inside cells is not reported
// (decision 55).

import type { CellChange, ChangeCard, GroupId } from '../model/change.ts';
import type { Table, TableRow } from '../model/document.ts';
import type { TableRowLocation } from '../model/location.ts';
import { normalizeText, onlyMinorDifferences, type CompareOptions } from './options.ts';
import { align } from './align.ts';

/** Share of cells that must agree for two tables or two rows to be the same one (as SAME_PARAGRAPH). */
const SAME_TABLE = 0.5;

export const cellText = (cell: TableRow['cells'][number]) => cell.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
export const rowText = (row: TableRow) => row.cells.map(cellText).join(' | ');
export const tableText = (table: Table) => table.rows.map(rowText).join('\n');

/** True when at least half of the cells of the larger table, by text, are in the other. */
export function sameTable(a: Table, b: Table, options: CompareOptions): boolean {
  const cells = (t: Table) => t.rows.flatMap((r) => r.cells.map((c) => normalizeText(cellText(c), options)));
  const x = cells(a);
  const y = cells(b);
  const larger = Math.max(x.length, y.length);
  if (larger === 0) return true;
  const count = new Map<string, number>();
  for (const c of x) count.set(c, (count.get(c) ?? 0) + 1);
  let common = 0;
  for (const c of y) {
    const n = count.get(c) ?? 0;
    if (n > 0) { common++; count.set(c, n - 1); }
  }
  return common >= SAME_TABLE * larger;
}

interface Row {
  readonly row: TableRow;
  /** Counted from 1, header row included. */
  readonly number: number;
  readonly key: string;
  readonly cells: readonly string[];
}

/** The name of each column: the first row's cell text, or "Column N" where that cell is empty (decision 54). */
function columnNames(table: Table): string[] {
  const first = table.rows[0]?.cells ?? [];
  const width = Math.max(0, ...table.rows.map((r) => r.cells.length));
  return Array.from({ length: width }, (_, k) => {
    const text = first[k] ? cellText(first[k]).trim() : '';
    return text || `Column ${k + 1}`;
  });
}

export interface TableCards {
  /** Each card with its place among the new table's rows, for ordering. */
  readonly cards: readonly { readonly at: number; readonly card: ChangeCard; readonly oldRow?: number; readonly newRow?: number }[];
}

/**
 * The row cards for two tables found to be the same table. `oldNumber` and
 * `newNumber` are the tables' numbers in their files ("Table 2").
 */
export function compareTableRows(
  oldTable: Table, newTable: Table, oldNumber: number, newNumber: number, options: CompareOptions,
  /**
   * When the comparison is stopped (a Cancel, or a newer comparison again, SPEC decision 170 (e)),
   * the rows stop at the next row instead of at their end.
   */
  signal?: AbortSignal,
): TableCards {
  const rows = (t: Table): Row[] => t.rows.map((row, k) => {
    const cells = row.cells.map((c) => normalizeText(cellText(c), options));
    return { row, number: k + 1, key: cells.join('\u0000'), cells };
  });
  const a = rows(oldTable);
  const b = rows(newTable);
  const names = columnNames(newTable);
  const at = (table: number, r: Row): TableRowLocation => ({ kind: 'tableRow', table, row: r.number });
  const cards: { at: number; card: ChangeCard; oldRow?: number; newRow?: number }[] = [];
  const rows0 = (from: Row | undefined, to: Row | undefined) => ({
    ...(from ? { oldRow: from.number - 1 } : {}), ...(to ? { newRow: to.number - 1 } : {}),
  });

  const gaps: { old: Row[]; new: Row[]; position: number }[] = [];
  let i = 0;
  let j = 0;
  for (const [oi, nj] of [...align(a.map((r) => r.key), b.map((r) => r.key), signal), [a.length, b.length] as const]) {
    if (oi > i || nj > j) gaps.push({ old: a.slice(i, oi), new: b.slice(j, nj), position: j });
    i = oi + 1;
    j = nj + 1;
  }

  const similar = (x: Row, y: Row) => {
    const wider = Math.max(x.cells.length, y.cells.length);
    let equal = 0;
    for (let k = 0; k < wider; k++) if ((x.cells[k] ?? '') === (y.cells[k] ?? '')) equal++;
    return wider === 0 || equal >= SAME_TABLE * wider;
  };
  const changed = (from: Row, to: Row, group?: GroupId): ChangeCard => {
    const cellChanges: CellChange[] = [];
    const wider = Math.max(from.cells.length, to.cells.length);
    for (let k = 0; k < wider; k++) {
      if ((from.cells[k] ?? '') === (to.cells[k] ?? '')) continue;
      const oldCell = from.row.cells[k];
      const newCell = to.row.cells[k];
      cellChanges.push({
        column: k + 1, header: names[k] ?? `Column ${k + 1}`,
        oldValue: oldCell ? cellText(oldCell) : '', newValue: newCell ? cellText(newCell) : '',
      });
    }
    return {
      type: 'Modified', label: 'Table row changed', contentType: 'Table',
      significance: onlyMinorDifferences(rowText(from.row), rowText(to.row)) ? 'Minor' : 'Major',
      location: at(newNumber, to), oldValue: rowText(from.row), newValue: rowText(to.row),
      detail: { cells: cellChanges }, ...(group ? { group } : {}),
    };
  };
  const movedCard = (from: Row, to: Row, group?: GroupId): ChangeCard => ({
    type: 'Modified', label: 'Table row moved', contentType: 'Table', significance: 'Major',
    location: at(newNumber, to), oldLocation: at(oldNumber, from),
    oldValue: rowText(from.row), newValue: rowText(to.row), ...(group ? { group } : {}),
  });

  const done = new Set<Row>();
  // 2. Edits in the same gap.
  for (const g of gaps) {
    for (const from of g.old) {
      signal?.throwIfAborted(); // the comparison can be stopped between the rows (Stage 10 Part D)
      const to = g.new.find((r) => !done.has(r) && similar(from, r));
      if (!to) continue;
      done.add(from).add(to);
      cards.push({ at: to.number, card: changed(from, to), ...rows0(from, to) });
    }
  }
  // 3. Moves: unchanged elsewhere first, then edited elsewhere.
  const leftNew = () => gaps.flatMap((g) => g.new).filter((r) => !done.has(r));
  for (const g of gaps) {
    for (const from of g.old) {
      signal?.throwIfAborted(); // the comparison can be stopped between the rows (Stage 10 Part D)
      if (done.has(from)) continue;
      const to = leftNew().find((r) => r.key === from.key);
      if (!to) continue;
      done.add(from).add(to);
      cards.push({ at: to.number, card: movedCard(from, to), ...rows0(from, to) });
    }
  }
  for (const g of gaps) {
    for (const from of g.old) {
      signal?.throwIfAborted(); // the comparison can be stopped between the rows (Stage 10 Part D)
      if (done.has(from)) continue;
      const to = leftNew().find((r) => !g.new.includes(r) && similar(from, r));
      if (!to) continue;
      done.add(from).add(to);
      const group = `table-${newNumber}-row-${to.number}` as GroupId;
      cards.push({ at: to.number, card: movedCard(from, to, group), ...rows0(from, to) });
      cards.push({ at: to.number, card: changed(from, to, group), ...rows0(from, to) });
    }
  }
  // 4. Removed and added.
  for (const g of gaps) {
    for (const r of g.old) {
      if (done.has(r)) continue;
      cards.push({
        at: g.position + 0.5,
        card: { type: 'Removed', label: 'Table row removed', contentType: 'Table', significance: 'Major', location: at(oldNumber, r), oldValue: rowText(r.row) },
        ...rows0(r, undefined),
      });
    }
    for (const r of g.new) {
      if (done.has(r)) continue;
      cards.push({
        at: r.number,
        card: { type: 'Added', label: 'Table row added', contentType: 'Table', significance: 'Major', location: at(newNumber, r), newValue: rowText(r.row) },
        ...rows0(undefined, r),
      });
    }
  }
  return { cards: cards.sort((x, y) => x.at - y.at) };
}
