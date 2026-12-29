// The faults the review of round 2 of Stage 14 Part G1 found (2026-12-29), each with the cards it must
// give written by hand. Each test fails on 46ab0b0 but the one of finding 9, which is about how
// strong a test's proof is: it passes on 46ab0b0, and fails on a comparer made wrong on purpose (one
// that reads the formula as changed). The one of finding 10 is about the check of a sorted table.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';
import { compareSheets, type SheetComparison } from './sheets.ts';
import { book, oneSheet, type CellSpec } from './sheetFixture.ts';
import { replay } from './sheetReplay.ts';
import { SHAPES, sortedCase } from './sheetEdits.ts';

const line = (card: ChangeCard): string => {
  const old = 'oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '';
  return `${card.label} · ${formatLocation(card.location)}${old}`;
};
const lines = (cards: readonly ChangeCard[]): string[] => cards.map(line);
const S = 'Sheet "Sheet1"';

/** A signal that turns aborted `after` ms from now, made by hand because the comparison runs in one go (as test t). */
function abortedIn(after: number): { signal: AbortSignal; late: () => number } {
  let stopped = Infinity;
  const deadline = performance.now() + after;
  const signal = {
    get aborted() { return performance.now() >= deadline; },
    reason: new DOMException('stopped', 'AbortError'),
    throwIfAborted() { if (performance.now() >= deadline) { stopped = performance.now(); throw new DOMException('stopped', 'AbortError'); } },
    addEventListener() {}, removeEventListener() {}, onabort: null, dispatchEvent() { return false; },
  } as unknown as AbortSignal;
  return { signal, late: () => stopped - deadline };
}

test('one wide row against many narrow ones: one Row removed, a Row added for each, and the stop is looked at (finding 0)', () => {
  // One old row of 8,192 values; 16,384 new rows, each holding one of them, every value in two rows.
  // On 46ab0b0 the likeness walked the wide row's values for each narrow row (with 4,096 values,
  // 11.8 s measured by the reviewer against 3.0 s on 4c27236) with no look at the stop.
  const W = 8192;
  const old = book({ sheets: [{ name: 'S', cells: Array.from({ length: W }, (_, c): [number, number, string] => [1, c + 1, `v${c + 1}`]) }] });
  const neu = book({ sheets: [{ name: 'S', cells: Array.from({ length: 2 * W }, (_, r): [number, number, string] => [r + 1, (r % W) + 1, `v${(r % W) + 1}`]) }] });
  const counts = new Map<string, number>();
  const start = performance.now();
  for (const card of compareSheets(old, neu).cards) counts.set(card.label, (counts.get(card.label) ?? 0) + 1);
  const took = performance.now() - start;
  assert.deepEqual([...counts], [['Row removed', 1], ['Row added', 2 * W]]);
  // Stopped at a tenth, two, three and four tenths of the time the comparison took: on 46ab0b0 each
  // of these falls inside the likeness (measured 3,037 to 7,639 ms late), wherever the machine's speed
  // puts it. A run that ends before its deadline was stopped by nothing, so it is not late.
  const stops: number[] = [];
  for (const share of [0.1, 0.2, 0.3, 0.4]) {
    const { signal, late } = abortedIn(took * share);
    try {
      compareSheets(old, neu, {}, signal);
    } catch (error) {
      assert.ok(error instanceof DOMException && error.name === 'AbortError', String(error));
      stops.push(Math.round(late()));
    }
  }
  assert.ok(stops.length > 0, 'no run was stopped');
  // The aim is 1 s, as test t's.
  assert.ok(Math.max(...stops) < 1000, `stopped ${stops.join(', ')} ms after the deadlines`);
});

test('a column of values against formulas that store the same values, and a sheet pasted as values: Cell changed, never rows removed and added (finding 1)', () => {
  // On 46ab0b0: 6 Row removed and 6 Row added, and 8 Row removed and 8 Row added.
  const typed: CellSpec[][] = [['Amount'], ...[10, 20, 30, 40, 50, 60].map((v): CellSpec[] => [v])];
  const formulas: CellSpec[][] = [['Amount'], ...[1, 2, 3, 4, 5, 6].map((k): CellSpec[] => [{ v: k * 10, f: `${k}*10` }])];
  const six = [2, 3, 4, 5, 6, 7].map((r) => `Cell changed · ${S}, cell A${r}`);
  assert.deepEqual(lines(compareSheets(oneSheet(typed), oneSheet(formulas)).cards), six);
  assert.deepEqual(lines(compareSheets(oneSheet(formulas), oneSheet(typed)).cards), six);
  const items = ['Pen', 'Desk', 'Lamp', 'Clip', 'Ink', 'Tape', 'Glue', 'Pad'];
  const data: CellSpec[][] = [['Item', 'Qty'], ...items.map((x, k): CellSpec[] => [x, k + 1])];
  const asFormulas: CellSpec[][] = [['Item', 'Qty'], ...items.map((x, k): CellSpec[] => [{ v: x, f: `Data!A${k + 2}` }, { v: k + 1, f: `Data!B${k + 2}` }])];
  const report = (rows: CellSpec[][]) => book({ sheets: [{ name: 'Data', rows: data }, { name: 'Report', rows }] });
  assert.deepEqual(lines(compareSheets(report(asFormulas), report(data)).cards),
    items.flatMap((_, k) => [`Cell changed · Sheet "Report", cell A${k + 2}`, `Cell changed · Sheet "Report", cell B${k + 2}`]));
});

test('a pair made by its place is never moved when it is not alike as a moved pair (finding 2)', () => {
  // Bo and Zed share "no", "Delhi" and "x", each held by other rows: the same row only by their
  // place. Ann's row is the same row wherever it stands, and its number did not change. On 46ab0b0:
  // Row moved row 2 from row 4, and Bo to Zed as a Cell changed.
  const head: CellSpec[] = ['Name', 'Paid', 'City', 'OK'];
  const rest: CellSpec[][] = [['Cy', 'no', 'Delhi', 'x'], ['Di', 'no', 'Delhi', 'x'], ['Ed', 'yes', 'Oslo', 'x']];
  const old = [head, ['Xo', 'maybe', 'Rome', 'z'], ['Ann', 'yes', 'Pune', 'x'], ['Bo', 'no', 'Delhi', 'x'], ...rest];
  const neu = [head, ['Zed', 'no', 'Delhi', 'x'], ['Ann', 'no', 'Lima', 'x'], ...rest];
  // Bo's row stays in order as Zed's (the place is its proof), Ann's moves to the same number (no card).
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    `Row removed · ${S}, row 2`, `Cell changed · ${S}, cell A2`, `Cell changed · ${S}, cell B3`, `Cell changed · ${S}, cell C3`,
  ]);
});

const blank = (fill: string): CellSpec[] => [{ v: '', format: { fill } }, { v: '', format: { fill } }];

test('a line moved across the last line lined up: the empty lines past it stand at their places (finding 4)', () => {
  // The Notes row cut and put in at the top: the rows below move down by one, the gray empty row 5
  // lands at row 6. On 46ab0b0 the empty rows paired one off (its two Formatting changed were lost).
  const old8: CellSpec[][] = [['Item', 'Qty'], ['Pen', 3], ['Desk', 1], ['Lamp', 4], blank('#DDDDDD'), ['Notes', 'check']];
  const moved = (fill: string): CellSpec[][] => [['Notes', 'check'], ['Item', 'Qty'], ['Pen', 3], ['Desk', 1], ['Lamp', 4], blank(fill)];
  assert.deepEqual(lines(compareSheets(oneSheet(old8), oneSheet(moved('#FFFF00'))).cards),
    [`Row moved · ${S}, row 1 from ${S}, row 6`, `Formatting changed · ${S}, cell A6`, `Formatting changed · ${S}, cell B6`]);
  assert.deepEqual(lines(compareSheets(oneSheet(old8), oneSheet(moved('#DDDDDD'))).cards), [`Row moved · ${S}, row 1 from ${S}, row 6`]);
  // A formula at the empty row, written B6 as Excel does when the row moves down: the same formula.
  const data = (rows: CellSpec[][]) => book({ sheets: [{ name: 'Data', rows }, { name: 'S', rows: [[{ v: 0, f: rows === old8 ? 'Data!B5' : 'Data!B6' }]] }] });
  assert.deepEqual(lines(compareSheets(data(old8), data(moved('#DDDDDD'))).cards), ['Row moved · Sheet "Data", row 1 from Sheet "Data", row 6']);
  // A moved below the gray empty row, which is refilled yellow (on 46ab0b0 its two cards were lost).
  const old10: CellSpec[][] = [['A', 1], ['B', 2], ['C', 3], ['D', 4], blank('#DDDDDD')];
  const new10: CellSpec[][] = [['B', 2], ['C', 3], ['D', 4], blank('#FFFF00'), ['A', 1]];
  assert.deepEqual(lines(compareSheets(oneSheet(old10), oneSheet(new10)).cards),
    [`Formatting changed · ${S}, cell A4`, `Formatting changed · ${S}, cell B4`, `Row moved · ${S}, row 5 from ${S}, row 1`]);
  // D moved to the top from under a red and a blue empty row, which keep their order (on 46ab0b0 a
  // false Formatting changed on A5 and B5).
  const old7: CellSpec[][] = [['A', 1], ['B', 2], ['C', 3], blank('#FF0000'), blank('#0000FF'), ['D', 4]];
  const new7: CellSpec[][] = [['D', 4], ['A', 1], ['B', 2], ['C', 3], blank('#FF0000'), blank('#0000FF')];
  assert.deepEqual(lines(compareSheets(oneSheet(old7), oneSheet(new7)).cards), [`Row moved · ${S}, row 1 from ${S}, row 6`]);
});

test('the formula of a card is the reading the comparison took (finding 5)', () => {
  const list: [string, number][] = [['Pen', 100], ['Desk', 120], ['Lamp', 80], ['Clip', 50], ['Ink', 35]];
  const sheet = (rows: [string, number][], f: string): CellSpec[][] => [['Item', 'Qty', null, { v: rows.reduce((t, r) => t + r[1], 0), f }], ...rows];
  const formulaOf = (a: CellSpec[][], b: CellSpec[][]) => {
    const card = compareSheets(oneSheet(a), oneSheet(b)).cards.find((c) => c.label === 'Cell changed');
    assert.ok(card?.label === 'Cell changed');
    return card.detail.formula;
  };
  const inserted: [string, number][] = [...list.slice(0, 2), ['Clip 2', 2], ...list.slice(2)];
  const typed: [string, number][] = [...list, ['Clip 2', 2]];
  // Kept as written: no rewritten text (on 46ab0b0 "SUM(B2:B1001)", which says the formula points elsewhere).
  assert.deepEqual(formulaOf(sheet(list, 'SUM(B2:B1000)'), sheet(inserted, 'SUM(B2:B1000)')), { old: 'SUM(B2:B1000)', new: 'SUM(B2:B1000)' });
  assert.deepEqual(formulaOf(sheet(list, 'SUM(B2:B1000)'), sheet(typed, 'SUM(B2:B1000)')), { old: 'SUM(B2:B1000)', new: 'SUM(B2:B1000)' });
  // Moved by the row inserted at the end: the new text (on 46ab0b0 none, which reads as an edit by hand).
  assert.deepEqual(formulaOf(sheet(list, 'SUM(B2:B1000)'), sheet(typed, 'SUM(B2:B1001)')), { old: 'SUM(B2:B1000)', new: 'SUM(B2:B1001)', rewritten: 'SUM(B2:B1001)' });
  assert.deepEqual(formulaOf(sheet(list, 'SUM(B2:B1000)'), sheet(inserted, 'SUM(B2:B1001)')), { old: 'SUM(B2:B1000)', new: 'SUM(B2:B1001)', rewritten: 'SUM(B2:B1001)' });
});

test('rows removed and a row added at the end: a formula moved by the rows removed only, or added only, is the same (finding 6)', () => {
  const items: [string, number][] = [['Pen', 3], ['Desk', 250], ['Lamp', 40], ['Chair', 85], ['Mug', 7]];
  const sheet = (rows: [string, number][], f: string): CellSpec[][] => [['Item', 'Price', null, { f, v: 9 }], ...rows];
  const after: [string, number][] = [...items.slice(0, 3), ['Clip 2', 2]];
  const expected = [`Row removed · ${S}, row 5`, `Row removed · ${S}, row 6`, `Row added · ${S}, row 5`];
  // Rows 5 and 6 deleted and Clip 2 typed in row 5: B998 (deleted, then typed); and B1000 (cleared),
  // B999 (as both) and B1001 (cleared, then a row inserted). On 46ab0b0, B998 and B1001 were Cell changed.
  for (const to of [1000, 999, 998, 1001]) {
    assert.deepEqual(lines(compareSheets(oneSheet(sheet(items, 'COUNT(B2:B1000)')), oneSheet(sheet(after, `COUNT(B2:B${to})`))).cards), expected, `B${to}`);
  }
  // A number written by hand is still a change.
  assert.deepEqual(lines(compareSheets(oneSheet(sheet(items, 'COUNT(B2:B1000)')), oneSheet(sheet(after, 'COUNT(B2:B997)'))).cards), [`Cell changed · ${S}, cell D1`, ...expected]);
});

test('the replay finds an empty line in no pair whose place no line added or removed took (finding 7)', () => {
  // The comparison of the Notes row moved to the top, with the pairing of 46ab0b0: old row 5 and
  // new row 6 in no pair, and no card for the yellow fill. 46ab0b0's replay said nothing.
  const old: CellSpec[][] = [['Item', 'Qty'], ['Pen', 3], ['Desk', 1], ['Lamp', 4], blank('#DDDDDD'), ['Notes', 'check']];
  const neu: CellSpec[][] = [['Notes', 'check'], ['Item', 'Qty'], ['Pen', 3], ['Desk', 1], ['Lamp', 4], blank('#FFFF00')];
  const a = oneSheet(old);
  const b = oneSheet(neu);
  const right = compareSheets(a, b);
  assert.deepEqual(replay(a, b, right), []);
  const pair = right.pairing.sheets[0]!;
  const rows = pair.rows!;
  assert.ok(rows.runs.some((run) => !run.moved && run.old <= 5 && run.old + run.length > 5 && run.new + (5 - run.old) === 6));
  // The run that holds old row 5 and new row 6, with that one pair taken out of it.
  const runs = rows.runs.flatMap((run) => {
    if (run.moved || run.old > 5 || run.old + run.length <= 5) return [run];
    const k = 5 - run.old;
    return [...(k > 0 ? [{ ...run, length: k }] : []), ...(k + 1 < run.length ? [{ ...run, old: run.old + k + 1, new: run.new + k + 1, length: run.length - k - 1 }] : [])];
  });
  const wrong: SheetComparison = {
    cards: right.cards.filter((card) => card.label === 'Row moved'),
    pairing: { sheets: [{ ...pair, rows: { ...rows, runs } }] },
  };
  assert.ok(replay(a, b, wrong).some((problem) => problem.includes('old line 5 and new line 6 stand at the same place')), replay(a, b, wrong).join('\n'));
});

test('a column typed at the right end: COUNTA($B2:$Z2) is the same formula, its result computed again (finding 9)', () => {
  // The results change (2 to 3), so the cards are Cell changed either way: the group says the
  // formula was read as the same. With the results the same no card comes.
  const rows = (typed: boolean, v: number): CellSpec[][] => [
    ['Count', 'Name', 'City', ...(typed ? ['Note'] : [])],
    ...['Ann', 'Bo', 'Cy', 'Di'].map((name, k): CellSpec[] => [{ f: `COUNTA($B${k + 2}:$Z${k + 2})`, v }, name, `City ${k}`, ...(typed ? [`note ${k}`] : [])]),
  ];
  const cards = compareSheets(oneSheet(rows(false, 2)), oneSheet(rows(true, 3))).cards;
  assert.deepEqual(lines(cards), [`Column added · ${S}, column D`, ...[2, 3, 4, 5].map((r) => `Cell changed · ${S}, cell A${r}`)]);
  for (const card of cards.slice(1)) assert.equal(card.group, 'sheet 1 · results recalculated');
  assert.deepEqual(lines(compareSheets(oneSheet(rows(false, 2)), oneSheet(rows(true, 2))).cards), [`Column added · ${S}, column D`]);
  // The report of test x: a title, an empty row, a heading row, 20 items with a Total each and a sum
  // row. An item of quantity 0 inserted in the middle, the sum written over one row more as a program
  // writes it, and its result the same: the formulas are the same, so one Row added and nothing else.
  const report = (insert: boolean): CellSpec[][] => {
    const items = Array.from({ length: 20 }, (_, k) => ({ name: `Item ${k + 1}`, qty: k % 4 + 1, price: 10 + k }));
    if (insert) items.splice(6, 0, { name: 'Extra', qty: 0, price: 99 });
    const total = items.reduce((t, x) => t + x.qty * x.price, 0);
    return [
      ['Stock report'], [], ['Item', 'Qty', 'Price', 'Total'],
      ...items.map((x, k): CellSpec[] => [x.name, x.qty, x.price, { f: `B${k + 4}*C${k + 4}`, v: x.qty * x.price }]),
      ['Sum', null, null, { f: `SUM(D4:D${items.length + 3})`, v: total }],
    ];
  };
  assert.deepEqual(lines(compareSheets(oneSheet(report(false)), oneSheet(report(true))).cards), [`Row added · ${S}, row 10`]);
});

test('the check of a sorted table refuses a true Row moved left out and a card written twice (finding 10)', () => {
  let tried = 0;
  for (let s = 0; s < SHAPES.length; s++) {
    if (SHAPES[s]!.rows !== 10) continue;
    for (let k = 0; k < 2; k++) {
      const c = sortedCase(1_000_003 * (s + 1) + k, SHAPES[s]!);
      const cards = compareSheets(c.old, c.new).cards;
      assert.equal(c.check(cards), undefined);
      const moves = cards.filter((card) => card.label === 'Row moved');
      const edits = cards.filter((card) => card.label !== 'Row moved');
      if (moves.length === 0) continue;
      tried++;
      for (let m = 0; m < moves.length; m++) assert.notEqual(c.check([...moves.filter((_, x) => x !== m), ...edits]), undefined, `move ${m} left out`);
      assert.notEqual(c.check([...cards, ...edits]), undefined, 'the edit written twice');
      assert.notEqual(c.check([...cards, moves[0]!]), undefined, 'a move written twice');
    }
  }
  assert.ok(tried > 0);
});
