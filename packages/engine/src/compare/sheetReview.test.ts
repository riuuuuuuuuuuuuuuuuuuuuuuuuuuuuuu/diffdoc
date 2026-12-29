// The faults the review of round 2 of Stage 14 Part G1 found (2026-12-29), each with the cards it must
// give written by hand. Of the first nine, each fails on 46ab0b0 but the one of finding 9, which is about how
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
  // Ann's row keeps its number and its place (rule 2f), so Bo and Zed would be a moved pair, and
  // they are let go; Xo and Zed are then one old and one new row alone between the same neighbours
  // (the heading row and Ann's), the same row whatever changed (rule 2c), and Bo's row is removed.
  // (Changed after the review of 8951d90: this test asserted Bo and Zed in order with Ann's row read
  // as moved to the same number, which breaks rule 2f.)
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    ...['A2', 'B2', 'C2', 'D2'].map((cell) => `Cell changed · ${S}, cell ${cell}`),
    `Cell changed · ${S}, cell B3`, `Cell changed · ${S}, cell C3`, `Row removed · ${S}, row 4`,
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

// The review of 8951d90 (2026-12-29): each test below but the last failed on 8951d90; the last, a
// bound on the time, fails on 46ab0b0 and on a copy of 8951d90 whose likeness walks the wide row's
// values for each narrow row.

test('rows that keep their number are never moved to keep rows the same only by their place in order (rule 2f)', () => {
  // W0 and W1 share with Z0 and Z1 only values other rows hold too: the same rows only by their
  // place. S0 keeps its number (row 4) and S1 shifts by the row N put in above it. On 8951d90 the
  // backbone kept W0 and W1 in order as Z0 and Z1 and moved S0 and S1: "Row moved row 6 from row 5".
  const old: CellSpec[][] = [
    ['Name', 'Paid', 'City', 'OK'], ['X0', 'maybe', 'Rome0', 'z'], ['X1', 'maybe', 'Rome1', 'z'],
    ['S0', 'yes', 'P0', 'x'], ['S1', 'yes', 'P1', 'z'], ['W0', 'yes', 'Delhi', 'x'], ['W1', 'no', 'Delhi', 'x'],
    ['R0', 'no', 'Delhi', 'x'], ['R1', 'yes', 'Delhi', 'x'],
  ];
  const neu: CellSpec[][] = [
    ['Name', 'Paid', 'City', 'OK'], ['Z0', 'yes', 'Delhi', 'x'], ['Z1', 'no', 'Delhi', 'x'],
    ['S0', 'no', 'LS0', 'x'], ['N', 'maybe', 'Rome9', 'z'], ['S1', 'no', 'LS1', 'z'],
    ['R0', 'no', 'Delhi', 'x'], ['R1', 'yes', 'Delhi', 'x'],
  ];
  // X0 and X1, and Z0 and Z1, are two rows on each side between the same neighbours (the heading row
  // and S0), so rule 2c does not pair them; W0 and W1 stand where the new sheet has no row.
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    `Row removed · ${S}, row 2`, `Row removed · ${S}, row 3`, `Row added · ${S}, row 2`, `Row added · ${S}, row 3`,
    `Cell changed · ${S}, cell B4`, `Cell changed · ${S}, cell C4`, `Row added · ${S}, row 5`,
    `Cell changed · ${S}, cell B6`, `Cell changed · ${S}, cell C6`, `Row removed · ${S}, row 6`, `Row removed · ${S}, row 7`,
  ]);
});

test('a pair let go leaves one old and one new row alone between the same neighbours: they are the same row (rule 2c)', () => {
  // W0 and Z0 hold seven of eight values the same, each held by other rows: in the gap they weigh more
  // than S0 and S1, which they cross, so the backbone keeps S0 and S1 and W0 and Z0 are let go. X0 and
  // Z0 are then alone between the heading row and S0. On 8951d90: X0 removed and Z0 added.
  const common = (name: string): CellSpec[] => [name, 'yes', 'Delhi', 'x', 'c1', 'c2', 'c3', 'c4'];
  const head: CellSpec[] = ['Name', 'Paid', 'City', 'OK', 'K1', 'K2', 'K3', 'K4'];
  const old: CellSpec[][] = [
    head, ['X0', 'maybe', 'Rome', 'z', 'k1', 'k2', 'k3', 'k4'],
    ['S0', 'yes', 'P0', 'x', 'a', 'b', 'c0', 'd0'], ['S1', 'yes', 'P1', 'x', 'a', 'b', 'c1x', 'd1'],
    common('W0'), common('R0'), common('R1'),
  ];
  const neu: CellSpec[][] = [
    head, common('Z0'),
    ['S0', 'no', 'LS0', 'x', 'a', 'b', 'e0', 'f0'], ['S1', 'no', 'LS1', 'x', 'a', 'b', 'e1', 'f1'],
    common('R0'), common('R1'),
  ];
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    ...['A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2', 'H2', 'B3', 'C3', 'G3', 'H3', 'B4', 'C4', 'G4', 'H4'].map((cell) => `Cell changed · ${S}, cell ${cell}`),
    `Row removed · ${S}, row 5`,
  ]);
});

test('a label typed in both beside numbers pasted as values: Cell changed for each formula, never rows removed and added', () => {
  // The regions repeat, so no row's label is held by it alone. On 8951d90 (and 46ab0b0): Row removed
  // and Row added for rows 2, 3, 4, 6 and 7, and only East's row (row 5) paired; 4c27236 gave the
  // twelve Cell changed.
  const regions = ['North', 'South', 'North', 'East', 'South', 'North'];
  const qty = [3, 1, 4, 1, 5, 9];
  const data: CellSpec[][] = [['Qty'], ...qty.map((q): CellSpec[] => [q])];
  const formulas: CellSpec[][] = [['Region', 'Qty', 'Twice'], ...regions.map((r, k): CellSpec[] => [r, { v: qty[k]!, f: `Data!A${k + 2}` }, { v: 2 * qty[k]!, f: `B${k + 2}*2` }])];
  const values: CellSpec[][] = [['Region', 'Qty', 'Twice'], ...regions.map((r, k): CellSpec[] => [r, qty[k]!, 2 * qty[k]!])];
  const report = (rows: CellSpec[][]) => book({ sheets: [{ name: 'Data', rows: data }, { name: 'Report', rows }] });
  const twelve = [2, 3, 4, 5, 6, 7].flatMap((r) => [`Cell changed · Sheet "Report", cell B${r}`, `Cell changed · Sheet "Report", cell C${r}`]);
  assert.deepEqual(lines(compareSheets(report(formulas), report(values)).cards), twelve);
  assert.deepEqual(lines(compareSheets(report(values), report(formulas)).cards), twelve);
});

test('an end on a row removed at the end, moved by the row typed there, is a change (rule 3b)', () => {
  // Rows 5 and 6 (Chair and Mug) removed and Clip 2 typed in row 5. An end on row 6 is the same when
  // it is written the same (the rows were cleared) or shrunk to row 4 (they were deleted); B7, moved
  // by the row typed, is a change. On 8951d90 MAX(B2:B7) and =B7 gave no card.
  const items: [string, number][] = [['Pen', 3], ['Desk', 250], ['Lamp', 40], ['Chair', 85], ['Mug', 7]];
  const after: [string, number][] = [...items.slice(0, 3), ['Clip 2', 2]];
  const sheet = (rows: [string, number][], f: string): CellSpec[][] => [['Item', 'Price', null, { f, v: 250 }], ...rows];
  const rows = [`Row removed · ${S}, row 5`, `Row removed · ${S}, row 6`, `Row added · ${S}, row 5`];
  const cards = (from: string, to: string) => lines(compareSheets(oneSheet(sheet(items, from)), oneSheet(sheet(after, to))).cards);
  assert.deepEqual(cards('MAX(B2:B6)', 'MAX(B2:B6)'), rows);
  assert.deepEqual(cards('MAX(B2:B6)', 'MAX(B2:B4)'), rows);
  assert.deepEqual(cards('MAX(B2:B6)', 'MAX(B2:B7)'), [`Cell changed · ${S}, cell D1`, ...rows]);
  assert.deepEqual(cards('B6', 'B6'), rows);
  assert.deepEqual(cards('B6', 'B7'), [`Cell changed · ${S}, cell D1`, ...rows]);
});

test('one wide row against many narrow ones: the time grows with the cells, never with their square (finding 0)', () => {
  // Eight times the cells: measured 3.6 times the time on this code, 29 times with the likeness that
  // walked the wide row's values for each narrow row (a copy of 8951d90 with that walk), 36 times on
  // 46ab0b0. The best of a few runs of each, so a slow moment of the machine does not count.
  const pairOf = (W: number) => [
    book({ sheets: [{ name: 'S', cells: Array.from({ length: W }, (_, c): [number, number, string] => [1, c + 1, `v${c + 1}`]) }] }),
    book({ sheets: [{ name: 'S', cells: Array.from({ length: 2 * W }, (_, r): [number, number, string] => [r + 1, (r % W) + 1, `v${(r % W) + 1}`]) }] }),
  ] as const;
  const best = (W: number, runs: number): number => {
    const [a, b] = pairOf(W);
    let out = Infinity;
    for (let k = 0; k < runs; k++) {
      const start = performance.now();
      compareSheets(a, b);
      out = Math.min(out, performance.now() - start);
    }
    return out;
  };
  best(512, 2);
  const small = best(1024, 5);
  const large = best(8192, 4);
  assert.ok(large / small < 12, `1,024 values ${Math.round(small)} ms, 8,192 values ${Math.round(large)} ms`);
});

// The review of ab3f91c (2026-12-29): each of the five tests below but the last failed on ab3f91c; the last, a
// bound on the time, passes on ab3f91c and fails on a copy of it whose likeness of typed values walks
// the wide row's values for each narrow row.

test('an end on a row removed at the end, with an empty row above it, grows only by hand (rule 3b)', () => {
  // Row 5 is empty and row 6 (Mug) is removed; Clip and Pad are typed in rows 5 and 6, and Ink in row
  // 7 in the second case. An end on row 6 is the same when it is written the same (the row was
  // cleared) or shrunk to row 5 (it was deleted); written B7 or B8 it is a change. On ab3f91c the end
  // could also be moved by the rows typed, so MAX(B2:B7), MAX(B2:B8) and SUM(B6:B8) gave no card.
  const items: CellSpec[][] = [['Pen', 3], ['Desk', 250], ['Lamp', 40]];
  const sheet = (rows: CellSpec[][], f: string): CellSpec[][] => [['Item', 'Price', null, { f, v: 250 }], ...rows];
  const old: CellSpec[][] = [...items, [], ['Mug', 7]];
  const two: CellSpec[][] = [...items, ['Clip', 2], ['Pad', 5]];
  const three: CellSpec[][] = [...two, ['Ink', 1]];
  const rows = [`Row removed · ${S}, row 6`, `Row added · ${S}, row 5`, `Row added · ${S}, row 6`];
  const cards = (neu: CellSpec[][], from: string, to: string) => lines(compareSheets(oneSheet(sheet(old, from)), oneSheet(sheet(neu, to))).cards);
  assert.deepEqual(cards(two, 'MAX(B2:B6)', 'MAX(B2:B6)'), rows);
  assert.deepEqual(cards(two, 'MAX(B2:B6)', 'MAX(B2:B5)'), rows);
  assert.deepEqual(cards(two, 'MAX(B2:B6)', 'MAX(B2:B7)'), [`Cell changed · ${S}, cell D1`, ...rows]);
  assert.deepEqual(cards(two, 'MAX(B2:B6)', 'MAX(B2:B8)'), [`Cell changed · ${S}, cell D1`, ...rows]);
  const rows3 = [...rows, `Row added · ${S}, row 7`];
  assert.deepEqual(cards(three, 'SUM(B2:B6)', 'SUM(B2:B6)'), rows3);
  assert.deepEqual(cards(three, 'SUM(B2:B6)', 'SUM(B2:B7)'), [`Cell changed · ${S}, cell D1`, ...rows3]);
  assert.deepEqual(cards(three, 'SUM(B2:B6)', 'SUM(B2:B8)'), [`Cell changed · ${S}, cell D1`, ...rows3]);
  assert.deepEqual(cards(three, 'SUM(B6:B6)', 'SUM(B6:B8)'), [`Cell changed · ${S}, cell D1`, ...rows3]);
});

test('a row moved out of a gap by step 5 leaves one old and one new row alone: they are the same row (rule 2c)', () => {
  // Cup moves down by one with its shop edited (its name is held by no other row). Lamp is retyped as
  // Desk: one value of four the same, held by other rows too, so it is no pair in the gap while Cup is
  // there; with Cup paired, Lamp and Desk stand alone between Bag and End. On ab3f91c Lamp was a Row
  // removed and Desk a Row added; 4c27236 gave these cards.
  const old: CellSpec[][] = [
    ['Item', 'Colour', 'Size', 'Shop'], ['Pen', 'red', 'small', 'North'], ['Cup', 'blue', 'small', 'North'],
    ['Bag', 'green', 'large', 'South'], ['Lamp', 'red', 'large', 'North'], ['End', 'blue', 'small', 'South'],
  ];
  const neu: CellSpec[][] = [
    ['Item', 'Colour', 'Size', 'Shop'], ['Pen', 'red', 'small', 'North'], ['Bag', 'green', 'large', 'South'],
    ['Cup', 'blue', 'small', 'South'], ['Desk', 'green', 'small', 'North'], ['End', 'blue', 'small', 'South'],
  ];
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    `Row moved · ${S}, row 4 from ${S}, row 3`, `Cell changed · ${S}, cell D4`,
    `Cell changed · ${S}, cell A5`, `Cell changed · ${S}, cell B5`, `Cell changed · ${S}, cell C5`,
  ]);
});

test('a row let go may still be a row moved elsewhere (step 5 again)', () => {
  // W0 moves to the end with its Paid edited; its name is held by no other row. In the gap Z0 took
  // W0's place first (seven of eight values the same, each held by other rows too); the backbone
  // keeps S0 and S1, so that pair is let go, and W0 is then a row moved, and X0 and Z0 the same row by
  // rule 2c. On ab3f91c W0 stayed a Row removed and the new W0 a Row added.
  const common = (name: string, paid = 'yes'): CellSpec[] => [name, paid, 'Delhi', 'x', 'c1', 'c2', 'c3', 'c4'];
  const head: CellSpec[] = ['Name', 'Paid', 'City', 'OK', 'K1', 'K2', 'K3', 'K4'];
  const old: CellSpec[][] = [
    head, ['X0', 'maybe', 'Rome', 'z', 'k1', 'k2', 'k3', 'k4'],
    ['S0', 'yes', 'P0', 'x', 'a', 'b', 'c0', 'd0'], ['S1', 'yes', 'P1', 'x', 'a', 'b', 'c1x', 'd1'],
    common('W0'), common('R0'), common('R1'),
  ];
  const neu: CellSpec[][] = [
    head, common('Z0'),
    ['S0', 'no', 'LS0', 'x', 'a', 'b', 'e0', 'f0'], ['S1', 'no', 'LS1', 'x', 'a', 'b', 'e1', 'f1'],
    common('R0'), common('R1'), common('W0', 'no'),
  ];
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [
    ...['A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2', 'H2', 'B3', 'C3', 'G3', 'H3', 'B4', 'C4', 'G4', 'H4'].map((cell) => `Cell changed · ${S}, cell ${cell}`),
    `Row moved · ${S}, row 7 from ${S}, row 5`, `Cell changed · ${S}, cell B7`,
  ]);
});

test('an empty row taken out above two rows and one put in below them moves no row', () => {
  // The two empty rows were a pair, and it counted in the backbone as much as a pair of rows that hold
  // values, so Ann and Bo were moved past it. On ab3f91c: Row moved and Cell changed; 4c27236 gave
  // these cards. With one row only (Bo, its quantity edited) 4c27236 gave "Row moved row 2 from row 3":
  // a row moved only because an empty row was moved past it. An empty row is never moved, so it is now
  // a Row removed and a Row added, as 4c27236 gives when an unchanged row stands after Bo.
  const head: CellSpec[] = ['Name', 'Qty', 'Code'];
  const cards = (old: CellSpec[][], neu: CellSpec[][]) => lines(compareSheets(oneSheet([head, ...old]), oneSheet([head, ...neu])).cards);
  assert.deepEqual(cards([[], ['Ann', 'q1', 'k1'], ['Bo', 'q2', 'k2'], ['End', 'e', 'e']], [['Ann', 'q9', 'k9'], ['Bob', 'q2', 'k2'], [], ['End', 'e', 'e']]), [
    `Row removed · ${S}, row 2`, `Cell changed · ${S}, cell B2`, `Cell changed · ${S}, cell C2`, `Cell changed · ${S}, cell A3`, `Row added · ${S}, row 4`,
  ]);
  assert.deepEqual(cards([[], ['Bo', 2, 'k2'], ['End', 0, 'e']], [['Bo', 3, 'k2'], [], ['End', 0, 'e']]), [
    `Row removed · ${S}, row 2`, `Cell changed · ${S}, cell B2`, `Row added · ${S}, row 3`,
  ]);
  assert.deepEqual(cards([[], ['Bo', 2, 'k2'], ['Cy', 5, 'k5'], ['End', 0, 'e']], [['Bo', 3, 'k2'], ['Cy', 5, 'k5'], [], ['End', 0, 'e']]), [
    `Row removed · ${S}, row 2`, `Cell changed · ${S}, cell B2`, `Row added · ${S}, row 4`,
  ]);
});

test('one wide row of typed values against many narrow rows of results: the time grows with the cells, never with their square', () => {
  // As the test above, but each narrow row's value is a formula's result, so the likeness reads the
  // typed values of one row against the results of the other. Eight times the cells: measured 3.9
  // times the time on this code, 34 to 38 times on a copy of ab3f91c whose likeness walks the wide
  // row's typed values for each narrow row. The best of a few runs of each.
  const pairOf = (W: number) => [
    book({ sheets: [{ name: 'S', cells: Array.from({ length: W }, (_, c): [number, number, string] => [1, c + 1, `v${c + 1}`]) }] }),
    book({ sheets: [{ name: 'S', cells: Array.from({ length: 2 * W }, (_, r): [number, number, CellSpec] => [r + 1, (r % W) + 1, { v: `v${(r % W) + 1}`, f: `"v${(r % W) + 1}"` }]) }] }),
  ] as const;
  const best = (W: number, runs: number): number => {
    const [a, b] = pairOf(W);
    let out = Infinity;
    for (let k = 0; k < runs; k++) {
      const start = performance.now();
      compareSheets(a, b);
      out = Math.min(out, performance.now() - start);
    }
    return out;
  };
  const counts = new Map<string, number>();
  for (const card of compareSheets(...pairOf(64)).cards) counts.set(card.label, (counts.get(card.label) ?? 0) + 1);
  assert.deepEqual([...counts], [['Row removed', 1], ['Row added', 128]]);
  best(512, 2);
  const small = best(1024, 5);
  const large = best(8192, 4);
  assert.ok(large / small < 12, `1,024 values ${Math.round(small)} ms, 8,192 values ${Math.round(large)} ms`);
});

// The review of 62dff5b (2026-12-29; its two reviewers stopped at the usage limit, and their probes
// were run by hand): the test below failed on 62dff5b and passes on ab3f91c and on 4c27236.

test('three empty rows in a run outweigh one row moved past them: the row is moved, the empty rows keep their places', () => {
  // Cup moves from below three empty rows to above them, its quantity edited. The empty rows are one
  // run (one token) of three lines; on 62dff5b a pair of empty runs counted as no line at all at the
  // top of the backbone, so Cup kept its place and the empty rows were three Row removed and three Row
  // added.
  const head: CellSpec[] = ['Item', 'Qty', 'Shop'];
  const old: CellSpec[][] = [head, ['Pen', 3, 'North'], [], [], [], ['Cup', 5, 'East'], ['End', 1, 'South']];
  const neu: CellSpec[][] = [head, ['Pen', 3, 'North'], ['Cup', 6, 'East'], [], [], [], ['End', 1, 'South']];
  assert.deepEqual(lines(compareSheets(oneSheet(old), oneSheet(neu)).cards), [`Row moved · ${S}, row 3 from ${S}, row 6`, `Cell changed · ${S}, cell B3`]);
});
