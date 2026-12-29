// Several edits at once on a table with a heading row, for the proof of the spreadsheet comparer
// (Stage 14 Part G1 round 2, section 5 of the review of 2026-12-29). Used by the tests only.
//
// The proof of round 1 made one edit at a time; a person makes several. A table here is a heading
// row and rows of an item: by the seed, with or without an id, a name that is unique or not, a city
// out of five, yes or no, a quantity, a price, and with or without a Total formula (the quantity
// times the price, each row its own). The edits are made on it as a person makes them, never
// nearer than 3 rows to each other: 1 to 3 rows removed, 1 to 3 rows added, 1 to 3 quantities
// edited, 0 or 1 row moved, 0 or 1 column added, 0 or 1 column removed, 0 or 1 row typed at the
// end. A quantity edited makes the program compute its row's Total again.
//
// Written apart from the comparer: the cards a case must give are built from the edits themselves,
// never from what the comparer says. A row added is always new (a price no other row has), so it
// is never the same row as one removed; a column added has a heading and a value in every row, and
// a column removed is one no formula names.

import type { CellValue, SheetModel } from '../model/sheet.ts';
import type { SpreadsheetFormat } from '../model/file.ts';
import { formatLocation, type CellLocation } from '../model/location.ts';
import { book, type CellSpec } from './sheetFixture.ts';
import { Random } from './sheetRandom.ts';

/** The shape of a table: which columns it has, whether its names repeat, and how many rows. */
export interface Shape {
  readonly id: boolean;
  readonly uniqueNames: boolean;
  readonly total: boolean;
  readonly rows: number;
}

export const SHAPES: readonly Shape[] = [10, 40, 200].flatMap((rows) =>
  [true, false].flatMap((id) => [true, false].flatMap((uniqueNames) => [true, false].map((total) => ({ id, uniqueNames, total, rows })))));

export const shapeName = (s: Shape): string =>
  `${s.rows} rows, ${s.id ? 'id' : 'no id'}, ${s.uniqueNames ? 'unique names' : 'names repeated'}, ${s.total ? 'Total formula' : 'no formula'}`;

type Key = 'id' | 'name' | 'city' | 'paid' | 'qty' | 'price' | 'total' | 'extra';

const HEADING: Record<Key, string> = { id: 'Id', name: 'Name', city: 'City', paid: 'Paid', qty: 'Qty', price: 'Price', total: 'Total', extra: 'Discount' };
const CITIES = ['Pune', 'Delhi', 'Lagos', 'Lima', 'Oslo'];
const NAMES = ['Asha', 'Bo', 'Chen', 'Dara', 'Eli', 'Femi', 'Gita', 'Hugo'];

interface Item {
  readonly id: number;
  readonly name: string;
  readonly city: string;
  readonly paid: string;
  qty: number;
  readonly price: number;
  /** The value of the column added, when there is one. */
  extra?: number | string;
}

/** One case: the two workbooks, the cards they must give as lines, and the edits in words. */
export interface Case {
  readonly shape: Shape;
  readonly format: SpreadsheetFormat;
  readonly old: SheetModel;
  readonly new: SheetModel;
  /** The cards expected, each as `label · location` (and ` from old location` for a move), sorted. */
  readonly expected: readonly string[];
  readonly edits: string;
}

/** A card as the line `expected` holds. */
export function cardLine(card: { readonly label: string; readonly location: unknown; readonly oldLocation?: unknown }): string {
  const from = card.oldLocation !== undefined ? ` from ${formatLocation(card.oldLocation as CellLocation)}` : '';
  return `${card.label} · ${formatLocation(card.location as CellLocation)}${from}`;
}

/** The numbers 0 to n - 1 in a random order. */
function shuffled(random: Random, n: number): number[] {
  const out = Array.from({ length: n }, (_, k) => k);
  for (let k = n - 1; k > 0; k--) {
    const j = random.int(k + 1);
    [out[k], out[j]] = [out[j]!, out[k]!];
  }
  return out;
}

/** A price no row holds yet: cents from 1.00 to 999.99. */
function freshPrice(random: Random, used: Set<number>): number {
  for (;;) {
    const price = random.between(100, 99_999) / 100;
    if (!used.has(price)) { used.add(price); return price; }
  }
}

function newItem(random: Random, shape: Shape, id: number, nameIndex: number, prices: Set<number>): Item {
  return {
    id,
    name: shape.uniqueNames ? `${NAMES[nameIndex % NAMES.length]} ${nameIndex + 1}` : random.pick(NAMES),
    city: random.pick(CITIES),
    paid: random.chance(0.5) ? 'yes' : 'no',
    qty: random.between(1, 50),
    price: freshPrice(random, prices),
  };
}

/** The sheet's one sheet name: a CSV has none (14.74). */
const sheetName = (format: SpreadsheetFormat): string => (format === 'csv' ? '' : 'Sheet1');

/** A table written as the fixture's rows: the heading row, then a row for each item. */
function rowsOf(items: readonly Item[], keys: readonly Key[], format: SpreadsheetFormat): CellSpec[][] {
  const csv = format === 'csv';
  // Every value of a CSV is text (14.9).
  const v = (x: number | string): CellSpec => (csv ? String(x) : x);
  const letter = (key: Key): string => columnLetter(keys.indexOf(key) + 1);
  const out: CellSpec[][] = [keys.map((k) => HEADING[k])];
  items.forEach((item, k) => {
    const row = k + 2;
    out.push(keys.map((key): CellSpec => {
      switch (key) {
        case 'id': return v(item.id);
        case 'name': return item.name;
        case 'city': return item.city;
        case 'paid': return item.paid;
        case 'qty': return v(item.qty);
        case 'price': return v(item.price);
        case 'extra': return v(item.extra!);
        case 'total': {
          const q = `${letter('qty')}${row}`;
          const p = `${letter('price')}${row}`;
          const f = format === 'ods' ? `of:=[.${q}]*[.${p}]` : `${q}*${p}`;
          return { v: Math.round(item.qty * item.price * 100) / 100, f };
        }
      }
    }));
  });
  return out;
}

function columnLetter(column: number): string {
  let letters = '';
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/**
 * Places for the edits, each at least 3 rows from every other. A place is a half-row number: an
 * old row k (counted from 0) is 2k, and a row put in before old row k is 2k - 1 (so the end of a
 * table of n rows is 2n - 1). Returns the place, or undefined when none is left.
 */
function place(random: Random, taken: number[], candidates: readonly number[]): number | undefined {
  const free = candidates.filter((p) => taken.every((t) => Math.abs(p - t) >= 6));
  if (free.length === 0) return undefined;
  const p = random.pick(free);
  taken.push(p);
  return p;
}

/** One case of several edits on a table of this shape. */
export function severalEdits(seed: number, shape: Shape): Case {
  const random = new Random(seed);
  const format: SpreadsheetFormat = random.pick(shape.total ? ['xlsx', 'xls', 'ods'] as const : ['xlsx', 'xls', 'ods', 'csv'] as const);
  const n = shape.rows;
  const prices = new Set<number>();
  const names = shuffled(random, 1000);
  const items: Item[] = Array.from({ length: n }, (_, k) => newItem(random, shape, k + 1, names[k]!, prices));
  let nextId = n + 1;
  let nextName = n;

  // The places, the ones every case has first.
  const rowsAt = Array.from({ length: n }, (_, k) => 2 * k);
  const insertAt = Array.from({ length: n }, (_, k) => 2 * k - 1);
  const taken: number[] = [];
  const removed: number[] = [];
  const added: number[] = [];
  const edited: number[] = [];
  let moved: { from: number; to: number } | undefined;
  let typedAtEnd = false;
  const want = [
    ...Array.from({ length: random.between(1, 3) }, () => 'remove'),
    ...Array.from({ length: random.between(1, 3) }, () => 'add'),
    ...Array.from({ length: random.between(1, 3) }, () => 'qty'),
    ...(random.chance(0.5) ? ['move'] : []),
    ...(random.chance(0.5) ? ['end'] : []),
  ];
  // One of each kind first, so a small table still has a row removed, a row added and a quantity edited.
  const order = [...['remove', 'add', 'qty'], ...shuffled(random, want.length).map((k) => want[k]!)];
  const counts = new Map<string, number>();
  for (const kind of want) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  for (const kind of order) {
    if ((counts.get(kind) ?? 0) === 0) continue;
    counts.set(kind, counts.get(kind)! - 1);
    if (kind === 'remove') { const p = place(random, taken, rowsAt); if (p !== undefined) removed.push(p / 2); }
    if (kind === 'qty') { const p = place(random, taken, rowsAt); if (p !== undefined) edited.push(p / 2); }
    if (kind === 'add') { const p = place(random, taken, insertAt); if (p !== undefined) added.push((p + 1) / 2); }
    if (kind === 'end') { if (place(random, taken, [2 * n - 1]) !== undefined) typedAtEnd = true; }
    if (kind === 'move') {
      const from = place(random, taken, rowsAt);
      if (from === undefined) continue;
      const to = place(random, taken, insertAt.filter((p) => Math.abs(p - from) >= 6));
      if (to === undefined) { taken.splice(taken.indexOf(from), 1); continue; }
      moved = { from: from / 2, to: (to + 1) / 2 };
    }
  }

  // The rows of the new table, each with where it came from.
  interface NewRow { item: Item; old?: number }
  const newRows: NewRow[] = [];
  const addedItems = new Map<number, Item>();
  for (const at of added) addedItems.set(at, newItem(random, shape, nextId++, names[nextName++]!, prices));
  const after = items.map((item) => ({ ...item }));
  for (const k of edited) {
    let qty = after[k]!.qty;
    while (qty === after[k]!.qty) qty = random.between(1, 50);
    after[k]!.qty = qty;
  }
  for (let k = 0; k <= n; k++) {
    const put = addedItems.get(k);
    if (put) newRows.push({ item: put });
    if (moved && moved.to === k) newRows.push({ item: after[moved.from]!, old: moved.from });
    if (k === n) break;
    if (removed.includes(k) || (moved && moved.from === k)) continue;
    newRows.push({ item: after[k]!, old: k });
  }
  if (typedAtEnd) newRows.push({ item: newItem(random, shape, nextId++, names[nextName++]!, prices) });

  // The columns.
  const oldKeys: Key[] = [...(shape.id ? ['id' as const] : []), 'name', 'city', 'paid', 'qty', 'price', ...(shape.total ? ['total' as const] : [])];
  let newKeys: Key[] = [...oldKeys];
  let columnRemoved: Key | undefined;
  let columnAdded: number | undefined;
  if (random.chance(0.5)) {
    // A column no formula names, and never the quantity, which the edits change.
    const removable = oldKeys.filter((k) => k !== 'qty' && k !== 'total' && !(shape.total && k === 'price'));
    columnRemoved = random.pick(removable);
    newKeys = newKeys.filter((k) => k !== columnRemoved);
  }
  if (random.chance(0.5)) {
    columnAdded = random.int(newKeys.length + 1);
    newKeys.splice(columnAdded, 0, 'extra');
    const codes = random.chance(0.5);
    const used = new Set<string>();
    for (const row of newRows) {
      if (codes) {
        let code = '';
        do code = `D-${random.between(100, 999)}`; while (used.has(code));
        used.add(code);
        row.item.extra = code;
      } else row.item.extra = random.pick([0, 5, 10, 15, 20]);
    }
  }

  const sheet = sheetName(format);
  const old = book({ format, sheets: [{ name: sheet, rows: rowsOf(items, oldKeys, format) }] });
  const neu = book({ format, sheets: [{ name: sheet, rows: rowsOf(newRows.map((r) => r.item), newKeys, format) }] });

  // The cards, from the edits.
  const loc = (part: { row?: number; column?: number }): string => formatLocation({ kind: 'cell', sheet, ...part });
  const expected: string[] = [];
  const words: string[] = [];
  for (const k of removed) { expected.push(`Row removed · ${loc({ row: k + 2 })}`); words.push(`row ${k + 2} removed`); }
  newRows.forEach((row, k) => {
    const at = k + 2;
    if (row.old === undefined) {
      expected.push(`Row added · ${loc({ row: at })}`);
      words.push(`row ${at} added${k === newRows.length - 1 && typedAtEnd ? ' (typed at the end)' : ''}`);
      return;
    }
    if (moved && row.old === moved.from) {
      if (row.old + 2 !== at) expected.push(`Row moved · ${loc({ row: at })} from ${loc({ row: row.old + 2 })}`);
      words.push(`row ${row.old + 2} moved to row ${at}`);
    }
    if (edited.includes(row.old)) {
      expected.push(`Cell changed · ${loc({ row: at, column: newKeys.indexOf('qty') + 1 })}`);
      if (shape.total) expected.push(`Cell changed · ${loc({ row: at, column: newKeys.indexOf('total') + 1 })}`);
      words.push(`quantity of row ${row.old + 2} (now ${at}) edited`);
    }
  });
  if (columnRemoved !== undefined) {
    expected.push(`Column removed · ${loc({ column: oldKeys.indexOf(columnRemoved) + 1 })}`);
    words.push(`column ${columnLetter(oldKeys.indexOf(columnRemoved) + 1)} (${HEADING[columnRemoved]}) removed`);
  }
  if (columnAdded !== undefined) {
    expected.push(`Column added · ${loc({ column: columnAdded + 1 })}`);
    words.push(`column ${columnLetter(columnAdded + 1)} (${HEADING.extra}) added`);
  }
  return { shape, format, old, new: neu, expected: expected.sort(), edits: words.join('; ') };
}

/** The value of a fixture cell, for reading a table back. */
export const valueText = (value: CellValue): string => (value.kind === 'text' ? value.text : value.kind === 'number' ? String(value.number) : value.kind);

/**
 * A table sorted again by its price, and one quantity edited: the case of the brief's last line.
 * `check` says, from the two tables alone, what is wrong with the cards, or undefined: only Row
 * moved cards and the edit (its quantity, and its Total when the table has one), each card once;
 * each Row moved names a row that really went from that row to this one, to another number; the
 * rows with no card whose number changed keep their order; and those rows, with the rows that kept
 * their number and stand in that order, are as many as the longest run of rows that kept its order
 * (so the rows moved are the fewest a sort can be undone by, and a row moved to the same number has
 * no card, rule f of the brief), with as many rows that kept their number among them as such a run
 * can hold (rule f: among the choices with the fewest moves, those rows keep their place).
 */
export function sortedCase(seed: number, shape: Shape): { readonly format: SpreadsheetFormat; readonly old: SheetModel; readonly new: SheetModel; check(cards: readonly { readonly label: string; readonly location: unknown; readonly oldLocation?: unknown }[]): string | undefined } {
  const random = new Random(seed);
  const format: SpreadsheetFormat = random.pick(shape.total ? ['xlsx', 'xls', 'ods'] as const : ['xlsx', 'xls', 'ods', 'csv'] as const);
  const n = shape.rows;
  const prices = new Set<number>();
  const names = shuffled(random, 1000);
  const items: Item[] = Array.from({ length: n }, (_, k) => newItem(random, shape, k + 1, names[k]!, prices));
  const keys: Key[] = [...(shape.id ? ['id' as const] : []), 'name', 'city', 'paid', 'qty', 'price', ...(shape.total ? ['total' as const] : [])];
  const order = items.map((_, k) => k).sort((x, y) => items[x]!.price - items[y]!.price);
  const after = order.map((k) => ({ ...items[k]! }));
  const editedOld = random.int(n);
  const editedNew = order.indexOf(editedOld);
  let qty = after[editedNew]!.qty;
  while (qty === after[editedNew]!.qty) qty = random.between(1, 50);
  after[editedNew]!.qty = qty;
  const sheet = sheetName(format);
  const old = book({ format, sheets: [{ name: sheet, rows: rowsOf(items, keys, format) }] });
  const neu = book({ format, sheets: [{ name: sheet, rows: rowsOf(after, keys, format) }] });
  const loc = (part: { row?: number; column?: number }): string => formatLocation({ kind: 'cell', sheet, ...part });
  const edit = new Set([`Cell changed · ${loc({ row: editedNew + 2, column: keys.indexOf('qty') + 1 })}`,
    ...(shape.total ? [`Cell changed · ${loc({ row: editedNew + 2, column: keys.indexOf('total') + 1 })}`] : [])]);
  // Where each old row went, and the longest run of rows in the same order.
  const newOf = new Map(order.map((oldIndex, k) => [oldIndex + 2, k + 2]));
  const tails: number[] = [];
  for (let k = 0; k < n; k++) {
    const value = newOf.get(k + 2)!;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid]! < value) lo = mid + 1; else hi = mid; }
    tails[lo] = value;
  }
  const kept = tails.length;
  // Of the longest runs of rows in the same order, the most rows that keep their number (rule f:
  // among the choices with the fewest moves, the lines whose number did not change keep their place).
  const byOld = [...newOf].sort((x, y) => x[0] - y[0]);
  const length: number[] = [];
  const same: number[] = [];
  byOld.forEach(([from, to], k) => {
    length[k] = 1;
    same[k] = from === to ? 1 : 0;
    for (let j = 0; j < k; j++) {
      if (byOld[j]![1] >= to) continue;
      const l = length[j]! + 1;
      const s = same[j]! + (from === to ? 1 : 0);
      if (l > length[k]! || (l === length[k]! && s > same[k]!)) { length[k] = l; same[k] = s; }
    }
  });
  const mostSame = Math.max(0, ...byOld.map((_, k) => (length[k] === kept ? same[k]! : 0)));
  return {
    format, old, new: neu,
    check(cards) {
      const seen = new Set<string>();
      const movedRows = new Set<number>();
      for (const card of cards) {
        const text = cardLine(card);
        if (card.label === 'Row moved') {
          const m = /row (\d+) from .*row (\d+)$/i.exec(text) ?? /^Row moved · Row (\d+) from Row (\d+)$/.exec(text);
          if (m === null) return `a Row moved card that cannot be read: ${text}`;
          const [to, from] = [Number(m[1]), Number(m[2])];
          if (newOf.get(from) !== to) return `${text}: old row ${from} went to row ${newOf.get(from)}`;
          if (from === to) return `${text}: a move to the same number`;
          if (movedRows.has(from)) return `${text}: written twice`;
          movedRows.add(from);
          continue;
        }
        if (!edit.has(text)) return `a card that is neither a Row moved nor the edit: ${text}`;
        if (seen.has(text)) return `${text}: written twice`;
        seen.add(text);
      }
      if (seen.size !== edit.size) return `the edit's cards are missing: ${[...edit].filter((e) => !seen.has(e)).join(', ')}`;
      // The rows with no Row moved card: those whose number changed must keep their order (they are
      // the rows kept in place), and with the rows that kept their number and stand in that order they
      // must be as many as the longest run of rows in the same order (the fewest moves; a row moved to
      // the same number has no card, rule f).
      const still = [...newOf].filter(([from]) => !movedRows.has(from)).sort((x, y) => x[0] - y[0]);
      const changed = still.filter(([from, to]) => from !== to);
      for (let k = 1; k < changed.length; k++) {
        if (changed[k]![1] < changed[k - 1]![1]) return `old rows ${changed[k - 1]![0]} and ${changed[k]![0]} have no Row moved card, and their order changed`;
      }
      const fits = (from: number, to: number): boolean => changed.every(([o, w]) => (o < from) === (w < to));
      const sameInPlace = still.filter(([from, to]) => from === to && fits(from, to)).length;
      const inPlace = changed.length + sameInPlace;
      if (inPlace !== kept) return `${n - inPlace} rows moved, and the fewest a sort can be undone by is ${n - kept}`;
      if (sameInPlace !== mostSame) return `${sameInPlace} rows that kept their number stand in place, and ${mostSame} can with the fewest moves (rule f)`;
      return undefined;
    },
  };
}
