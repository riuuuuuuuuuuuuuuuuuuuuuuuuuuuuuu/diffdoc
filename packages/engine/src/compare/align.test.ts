// The alignment of two lists of blocks (Stage 3, step 1): the longest run of blocks that match, in
// order. It stops at the next row when the comparison is stopped (SPEC decision 170 (e), Stage 10
// Part D), and it gives the same answer as the plain version it stands for.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align, alignSimple } from './align.ts';

/** A signal that stops the work at its `n`th check, and counts the checks. */
function stopAt(n: number): { readonly signal: AbortSignal; readonly checks: () => number } {
  let checks = 0;
  const signal = {
    aborted: false,
    throwIfAborted() {
      checks += 1;
      if (checks > n) { (this as { aborted: boolean }).aborted = true; throw new Error('stopped'); }
    },
  } as unknown as AbortSignal;
  return { signal, checks: () => checks };
}

const keys = (count: number, from = 0): string[] => Array.from({ length: count }, (_, k) => `key ${from + k}`);

test('the alignment gives the same matches as the plain version', () => {
  for (const [a, b] of [
    [keys(20), keys(20)],
    [keys(20), [...keys(10), 'other', ...keys(10, 5)]],
    [keys(5, 3), keys(5)],
    [[], keys(5)],
    [keys(5), []],
  ] as const) {
    assert.deepStrictEqual(align(a, b), alignSimple(a, b));
  }
});

test('the alignment stops at the next row when the comparison is stopped', () => {
  // The blocks are in the other order, so the common start is short and the table of rows is built.
  const a = keys(2000);
  const b = [...keys(2000)].reverse();
  const { signal, checks } = stopAt(3);
  assert.throws(() => align(a, b, signal), /stopped/, 'the alignment stops');
  assert.ok(checks() <= 4, `the alignment stopped at its ${checks()}th check, not at its end`);
  // Without the stop the same alignment gives the same matches.
  assert.deepStrictEqual(align(a, b), alignSimple(a, b));
});

test('the stop costs nothing when nobody stops the comparison', () => {
  const a = keys(2000);
  const b = keys(2000);
  const without = align(a, b);
  const withSignal = align(a, b, stopAt(10_000).signal);
  assert.deepStrictEqual(withSignal, without);
});
