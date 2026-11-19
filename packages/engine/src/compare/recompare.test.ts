// The comparison again from the kept files (Stage 8 Part C3, SPEC decision 170): the same two
// files compared again with other options from what the first comparison read. The answer must
// be exactly what a fresh comparison with those options gives, nothing is read again (the bytes
// are wiped after the first comparison), no scanned page is read again, and the hidden counts
// follow their definition.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles, hiddenCounts, type Recompare } from '../compare.ts';
import { summarize, type ComparisonOutcome } from '../model/result.ts';
import { createNodeOcrEngine } from '../readers/pdf/ocr.node.ts';
import type { OcrEngine } from '../readers/pdf/ocr.ts';
import type { CompareOptions } from './options.ts';
import type { InputFile } from '../intake/intake.ts';

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);

interface Pair { readonly old: InputFile; readonly new: InputFile; readonly options: CompareOptions }

function pair(id: string): Pair {
  const dir = new URL(`${id}/`, KEY);
  const exp = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8')) as {
    files: { old: { name: string }; new: { name: string } }; options?: CompareOptions;
  };
  const read = (side: 'old' | 'new'): InputFile => {
    const name = exp.files[side].name;
    return { name, bytes: new Uint8Array(readFileSync(new URL(`${side}${name.slice(name.lastIndexOf('.'))}`, dir))) };
  };
  return { old: read('old'), new: read('new'), options: exp.options ?? {} };
}

/** A fresh copy of a file, so wiping it never touches another comparison's bytes. */
const copy = (file: InputFile): InputFile => ({ name: file.name, bytes: file.bytes.slice() });

/** The first comparison with `options`, and the function that compares its files again. */
async function first(p: Pair, options: CompareOptions, hooks: { ocrEngine?: OcrEngine } = {}): Promise<{ outcome: ComparisonOutcome; recompare: Recompare; files: [InputFile, InputFile] }> {
  let recompare: Recompare | undefined;
  const files: [InputFile, InputFile] = [copy(p.old), copy(p.new)];
  const outcome = await compareFiles(files[0], files[1], options, { ...hooks, onRecompare: (r) => { recompare = r; } });
  assert.ok(recompare, 'a document comparison keeps its files');
  return { outcome, recompare, files };
}

/** Exactly the same answer: cards (words, values, significance, markers, groups), notices, details, and the summary. */
function assertSame(again: ComparisonOutcome, fresh: ComparisonOutcome, what: string): void {
  assert.deepStrictEqual(again, fresh, what);
  if (again.kind === 'result' && fresh.kind === 'result') assert.deepStrictEqual(summarize(again.changes), summarize(fresh.changes), `${what}: summary`);
}

const PAIRS = [
  'text-04-spacing-only',
  'text-05-capitals-only',
  'text-09-punctuation-only',
  'text-10-spacing-and-real-edit',
  'text-12-capitals-and-real-edit',
  'text-13-punctuation-between-digits',
  'md-04-formatting-only',
  'docx-21-formatting-only',
];

for (const id of PAIRS) {
  test(`${id}: the comparison again from the kept files is exactly a fresh comparison, both ways, nothing read again`, async () => {
    const p = pair(id);
    assert.ok(Object.keys(p.options).length > 0, 'the pair turns a switch on');
    // Off at first (as on the site), then the pair's switches on.
    const off = await first(p, {});
    // Nothing is read again: the bytes are wiped, so a reader would read nothing.
    for (const f of off.files) f.bytes.fill(0);
    assertSame(await off.recompare(p.options), await compareFiles(copy(p.old), copy(p.new), p.options), `${id}: switches on`);
    // On at first, then off again.
    const on = await first(p, p.options);
    for (const f of on.files) f.bytes.fill(0);
    assertSame(await on.recompare({}), await compareFiles(copy(p.old), copy(p.new), {}), `${id}: switches off`);
    // The first comparison itself is unchanged by keeping its files.
    assertSame(off.outcome, await compareFiles(copy(p.old), copy(p.new), {}), `${id}: first comparison`);
  });
}

test('pdf-30: the comparison again reads no scanned page again (the reading engine is not called)', async () => {
  const p = pair('pdf-30-scanned-pages-added');
  const engine = createNodeOcrEngine();
  let reads = 0;
  const counting: OcrEngine = { read: (grey) => { reads++; return engine.read(grey); }, close: () => engine.close() };
  try {
    const { outcome, recompare } = await first(p, p.options, { ocrEngine: counting });
    const afterFirst = reads;
    assert.ok(afterFirst > 0, 'the first comparison reads the scanned pages');
    const again = await recompare({ ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true });
    const same = await recompare(p.options);
    assert.equal(reads, afterFirst, 'no scanned page is read again');
    assert.deepStrictEqual(same, outcome, 'the same options give the same answer');
    assert.equal(again.kind, 'result');
    console.log(`pdf-30: reading engine calls after the first comparison ${afterFirst}, after two comparisons again ${reads}`);
  } finally {
    await engine.close();
  }
});

/** The definition (decision 170), computed from fresh comparisons: cards with only that switch off, less cards with the options, never below 0. */
async function definition(p: Pair, options: CompareOptions): Promise<Record<string, number>> {
  const count = async (o: CompareOptions) => {
    const out = await compareFiles(copy(p.old), copy(p.new), o);
    assert.equal(out.kind, 'result');
    return out.kind === 'result' ? out.changes.length : 0;
  };
  const shown = await count(options);
  const out: Record<string, number> = {};
  for (const [name, value] of Object.entries(options)) {
    if (value !== true) continue;
    const without: Record<string, unknown> = { ...options };
    delete without[name];
    out[name] = Math.max(0, (await count(without as CompareOptions)) - shown);
  }
  return out;
}

for (const [id, options] of [
  ['text-10-spacing-and-real-edit', { ignoreSpacing: true }],
  ['text-12-capitals-and-real-edit', { ignoreCapitals: true }],
  ['text-13-punctuation-between-digits', { ignorePunctuation: true, ignoreSpacing: true }],
] as const) {
  test(`${id}: the hidden counts of ${Object.keys(options).join(' and ')} follow the definition`, async () => {
    const p = pair(id);
    const { recompare } = await first(p, {});
    const again = await recompare(options);
    assert.ok(again.kind === 'result');
    const hidden = await hiddenCounts(recompare, options, again.changes.length);
    assert.deepStrictEqual(hidden, await definition(p, options));
    for (const n of Object.values(hidden)) assert.ok(n >= 0);
    console.log(`${id} ${JSON.stringify(options)}: shown ${again.changes.length}, hidden ${JSON.stringify(hidden)}`);
  });
}

test('the hidden counts: a switch that is off has no entry, and no switch on gives none', async () => {
  const p = pair('text-10-spacing-and-real-edit');
  const { recompare } = await first(p, {});
  assert.deepStrictEqual(await hiddenCounts(recompare, {}, 0), {});
  assert.deepStrictEqual(Object.keys(await hiddenCounts(recompare, { ignoreSpacing: true, ignoreCapitals: false }, 1)), ['ignoreSpacing']);
});

test('an SVG pair keeps its files too, and the comparison again is a fresh comparison', async () => {
  const p = pair('svg-04-text-edited');
  const { recompare, files } = await first(p, {});
  for (const f of files) f.bytes.fill(0);
  const options = { ignoreCapitals: true, ignorePunctuation: true };
  assertSame(await recompare(options), await compareFiles(copy(p.old), copy(p.new), options), 'svg');
});

test('a hidden count is never below 0 (decision 170 (b))', async () => {
  // A stand-in comparison again: 5 cards with the options, 2 with Ignore capitals off, 7 with Ignore spacing off.
  const counts: Record<string, number> = { both: 5, spacingOff: 7, capitalsOff: 2 };
  const result = (n: number) => ({ kind: 'result', changes: Array.from({ length: n }, () => ({})), fileDetails: {}, notices: [] }) as unknown as ComparisonOutcome;
  const recompare: Recompare = async (options) => result(
    options.ignoreSpacing && options.ignoreCapitals ? counts.both! : options.ignoreCapitals ? counts.spacingOff! : counts.capitalsOff!,
  );
  const hidden = await hiddenCounts(recompare, { ignoreSpacing: true, ignoreCapitals: true }, 5);
  assert.deepStrictEqual(hidden, { ignoreSpacing: 2, ignoreCapitals: 0 }, '2 - 5 is reported as 0');
});

/**
 * The hidden counts of every switch, and of all of them at once, on every pair that uses a switch:
 * the same numbers as the definition gives (a fresh comparison with that one switch off, less the
 * cards shown, never below 0), and the same cards (Stage 10 Part D: the re-compare may skip a
 * comparison that cannot differ, but what it answers is the same).
 */
const SWITCH_PAIRS = [
  'text-09-punctuation-only',
  'text-10-spacing-and-real-edit',
  'text-12-capitals-and-real-edit',
  'text-13-punctuation-between-digits',
  'md-04-formatting-only',
  'docx-21-formatting-only',
];

const COMBINATIONS: CompareOptions[] = [
  { ignoreSpacing: true },
  { ignoreCapitals: true },
  { ignorePunctuation: true },
  { ignoreFormatting: true },
  { ignoreSpacing: true, ignoreCapitals: true },
  { ignoreSpacing: true, ignorePunctuation: true },
  { ignoreCapitals: true, ignorePunctuation: true },
  { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true },
  { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true, ignoreFormatting: true },
];

for (const id of SWITCH_PAIRS) {
  test(`${id}: the hidden counts and the cards of every combination of switches are what the definition gives`, async () => {
    const p = pair(id);
    for (const options of COMBINATIONS) {
      const { recompare } = await first(p, {});
      const again = await recompare(options);
      assert.ok(again.kind === 'result', `${id}: a result`);
      const shown = again.changes.length;
      const hidden = await hiddenCounts(recompare, options, shown);
      assert.deepStrictEqual(hidden, await definition(p, options), `${id} ${JSON.stringify(options)}: the hidden counts`);
      for (const n of Object.values(hidden)) assert.ok(n >= 0, `${id}: a hidden count is never below 0`);
      // The cards are the same as a fresh comparison with the same options.
      const fresh = await compareFiles(copy(p.old), copy(p.new), options);
      assert.ok(fresh.kind === 'result');
      assert.deepStrictEqual(again.changes, fresh.changes, `${id} ${JSON.stringify(options)}: the cards`);
    }
  });
}

test('a comparison again that is stopped ends at once, and the next one works (decision 170 (e), Stage 10 Part D)', async () => {
  const p = pair('text-10-spacing-and-real-edit');
  const { recompare } = await first(p, {});
  // A signal that stops the comparison at its sixth check: the comparison must end there and not at
  // its end. The check is a boolean read, so a counter stands for the user's Cancel.
  let checks = 0;
  const signal = {
    aborted: false,
    throwIfAborted() {
      checks += 1;
      if (checks > 5) { (this as { aborted: boolean }).aborted = true; throw new Error('stopped'); }
    },
  } as unknown as AbortSignal;
  await assert.rejects(() => recompare({ ignoreSpacing: true }, { signal }), /stopped/, 'the comparison stops');
  assert.ok(checks <= 8, `the comparison stopped at its ${checks}th check, not at its end`);
  // The files the worker kept are still there: the next comparison again works.
  const again = await recompare({ ignoreSpacing: true });
  assert.ok(again.kind === 'result', 'the next comparison again works');
  const hidden = await hiddenCounts(recompare, { ignoreSpacing: true }, again.changes.length);
  assert.deepStrictEqual(hidden, { ignoreSpacing: 9 });
});
