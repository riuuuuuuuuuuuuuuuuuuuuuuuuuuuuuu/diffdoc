// Several edits at once (Stage 14 Part G1 round 2, section 5 of the review of 2026-12-29): the proof
// that was missing. Round 1 made one edit at a time; a person makes several. compare/sheetEdits.ts
// makes a table with a heading row of each shape and edits it as a person does, and writes the cards
// the edits must give from the edits themselves, never from the comparer. A case is right when the
// comparer gives exactly those cards (each as its label, its place and, for a move, its old place).
//
// The test runs a few hundred tables; SHEET_SEVERAL_EDITS sets how many (the review's proof ran
// 10,000), and SHEET_SORTED how many sorted tables. Every wrong answer is printed, and counted.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSheets } from './sheets.ts';
import { cardLine, SHAPES, shapeName, severalEdits, sortedCase, type Shape } from './sheetEdits.ts';

const TABLES = Number(process.env['SHEET_SEVERAL_EDITS'] ?? 288);
const SORTED = Number(process.env['SHEET_SORTED'] ?? 96);

/** How many tables of each shape, `total` in all: the same for each, the first shapes one more. */
const perShape = (total: number, s: number): number => Math.floor(total / SHAPES.length) + (s < total % SHAPES.length ? 1 : 0);

/** The seed of the k-th table of shape s: the same as the review's proof used. */
const seedOf = (s: number, k: number): number => 1_000_003 * (s + 1) + k;

/** The counts by the number of rows, and the lines to print. */
function tally(run: (shape: Shape, seed: number) => string | undefined, total: number): { byRows: Map<number, [number, number]>; right: number; all: number; lines: string[] } {
  const byRows = new Map<number, [number, number]>();
  const lines: string[] = [];
  let right = 0;
  let all = 0;
  SHAPES.forEach((shape, s) => {
    let ok = 0;
    const count = perShape(total, s);
    for (let k = 0; k < count; k++) {
      const seed = seedOf(s, k);
      const wrong = run(shape, seed);
      if (wrong === undefined) ok++;
      else lines.push(`WRONG [${shapeName(shape)}] seed ${seed}: ${wrong}`);
    }
    const r = byRows.get(shape.rows) ?? [0, 0];
    r[0] += ok;
    r[1] += count;
    byRows.set(shape.rows, r);
    right += ok;
    all += count;
    lines.push(`${shapeName(shape)}: ${ok} of ${count}`);
  });
  for (const [rows, [ok, count]] of byRows) lines.push(`${rows} rows: ${ok} of ${count} (${(100 * ok / count).toFixed(2)}%)`);
  lines.push(`all: ${right} of ${all} (${(100 * right / all).toFixed(2)}%)`);
  return { byRows, right, all, lines };
}

const share = (x: [number, number] | undefined): number => (x === undefined || x[1] === 0 ? 1 : x[0] / x[1]);

test(`several edits at once: 1 to 3 rows removed, 1 to 3 added, 1 to 3 quantities edited, a row moved, a column added or removed and a row typed at the end (${TABLES} tables)`, () => {
  const result = tally((shape, seed) => {
    const c = severalEdits(seed, shape);
    const got = compareSheets(c.old, c.new).cards.map(cardLine).sort();
    if (JSON.stringify(got) === JSON.stringify(c.expected)) return undefined;
    return `${c.format} [${c.edits}]\n   expected: ${c.expected.join(' | ')}\n   got:      ${got.join(' | ')}`;
  }, TABLES);
  for (const line of result.lines) console.log(line);
  // The floors stand a little under what the proof measured (review-shots/s14-g-round2.md: of these
  // 288 tables 95, 95 and 96 of 96 with 10, 40 and 200 rows, and of 10,000 tables 99.28%, 99.04% and
  // 99.97%); the aim is 99% with 40 rows or more and 97% with 10. Each floor lets at least one more
  // of the 96 tables of its size go wrong than the proof measured.
  assert.ok(share(result.byRows.get(10)) >= 0.97, '10 rows');
  assert.ok(share(result.byRows.get(40)) >= 0.97, '40 rows');
  assert.ok(share(result.byRows.get(200)) >= 0.98, '200 rows');
  assert.ok(result.right / result.all >= 0.985, 'all');
});

test(`a table sorted again by its price and one quantity edited: only Row moved cards and that edit (${SORTED} tables)`, () => {
  const result = tally((shape, seed) => {
    const c = sortedCase(seed, shape);
    const problem = c.check(compareSheets(c.old, c.new).cards);
    return problem === undefined ? undefined : `${c.format}: ${problem}`;
  }, SORTED);
  for (const line of result.lines) console.log(line);
  assert.equal(result.right, result.all);
});
