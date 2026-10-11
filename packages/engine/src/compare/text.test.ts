import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText, SIMPLE } from './text.ts';
import { align, alignSimple } from './align.ts';
import { compareFiles } from '../compare.ts';
import { MESSAGES } from '../model/messages.ts';
import { changedWords } from './words.ts';
import { readTxt } from '../readers/txt/read.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { CompareOptions } from './options.ts';
import { summarize } from '../model/result.ts';

const doc = (...paragraphs: string[]) => readTxt(new TextEncoder().encode(paragraphs.join('\n\n') + '\n'), 'x.txt');
const run = (a: string[], b: string[], options: CompareOptions = {}) => compareText(doc(...a), doc(...b), options);
const brief = (c: ChangeCard) =>
  `${c.label} @ ${formatLocation(c.location)}${'oldLocation' in c && c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;

test('the reader splits paragraphs on blank lines and keeps their first line', () => {
  const d = readTxt(new TextEncoder().encode('one\ntwo\n\n  \nthree\r\n'), 'x.txt');
  assert.deepEqual(d.story.map((b) => b.placement.line), [1, 5]);
});

test('identical text has no changes', () => {
  assert.deepEqual(run(['a b', 'c d'], ['a b', 'c d']), []);
});

test('an edited paragraph is one Text changed with the exact words', () => {
  const [card, ...rest] = run(['Hello world', 'Same.'], ['Hello everyone', 'Same.']);
  assert.equal(rest.length, 0);
  assert.equal(card?.label, 'Text changed');
  if (card?.label !== 'Text changed') return;
  assert.deepEqual(changedWords(card.detail.words, 'removed'), ['world']);
  assert.deepEqual(changedWords(card.detail.words, 'added'), ['everyone']);
  assert.equal(card.significance, 'Major');
});

test('a paragraph that moved is one Paragraph moved with both lines', () => {
  assert.deepEqual(run(['A one', 'B two', 'C three', 'D four'], ['D four', 'A one', 'B two', 'C three']).map(brief),
    ['Paragraph moved @ Line 1 from Line 7']);
});

test('unrelated paragraphs are a removal and an addition', () => {
  assert.deepEqual(run(['keep one', 'gone entirely here', 'keep two'], ['keep one', 'keep two', 'brand new words']).map(brief),
    ['Paragraph removed @ Line 3', 'Paragraph added @ Line 5']);
});

test('spacing-only edits are Minor, and vanish with the switch on (NAV-7)', () => {
  const [card] = run(['a  b c'], ['a b c']);
  assert.equal(card?.significance, 'Minor');
  assert.deepEqual(run(['a  b c'], ['a b c '], { ignoreSpacing: true }), []);
  assert.deepEqual(run(['Hello World'], ['hello world'], { ignoreCapitals: true }), []);
  assert.deepEqual(run(['Hello, world.'], ['Hello world'], { ignorePunctuation: true }), []);
});

test('the same paragraph needs half the words of the longer one in common (SAME_PARAGRAPH)', () => {
  assert.deepEqual(run(['keep', 'a b c d'], ['keep', 'a b c d e f g h']).map(brief), ['Text changed @ Line 3']);
  assert.deepEqual(run(['keep', 'a b c d'], ['keep', 'a b c d e f g h i']).map(brief),
    ['Paragraph removed @ Line 3', 'Paragraph added @ Line 3']);
});

test('a paragraph that moved and was edited is one Paragraph moved plus one Text changed', () => {
  const cards = run(['A one', 'B two', 'C three', 'D four five six'], ['D four five seven', 'A one', 'B two', 'C three']);
  assert.deepEqual(cards.map(brief), ['Paragraph moved @ Line 1 from Line 7', 'Text changed @ Line 1']);
  const [move, edit] = cards;
  assert.equal(move?.oldValue, 'D four five six');
  assert.equal(move?.newValue, 'D four five seven');
  if (edit?.label !== 'Text changed') return assert.fail('expected Text changed');
  assert.deepEqual(changedWords(edit.detail.words, 'removed'), ['six']);
  assert.deepEqual(changedWords(edit.detail.words, 'added'), ['seven']);
  assert.deepEqual(summarize(cards), { total: 2, added: 0, removed: 0, modified: 2 });
  assert.ok(move?.group, 'the two cards share a group');
  assert.equal(move?.group, edit.group);
});

test('a moved paragraph whose edit a switch ignores is only a Paragraph moved', () => {
  const old = ['A one', 'B two', 'C three', 'D four five six'];
  const moved = ['d FOUR five six', 'A one', 'B two', 'C three'];
  assert.deepEqual(run(old, moved).map(brief), ['Paragraph moved @ Line 1 from Line 7', 'Text changed @ Line 1']);
  assert.equal(run(old, moved)[1]?.significance, 'Minor');
  assert.deepEqual(run(old, moved, { ignoreCapitals: true }).map(brief), ['Paragraph moved @ Line 1 from Line 7']);
});

test('an empty file against a non-empty one: every paragraph is added, or removed', () => {
  const empty = readTxt(new Uint8Array(0), 'x.txt');
  assert.deepEqual(compareText(empty, doc('one', 'two')).map(brief), ['Paragraph added @ Line 1', 'Paragraph added @ Line 3']);
  assert.deepEqual(compareText(doc('one', 'two'), empty).map(brief), ['Paragraph removed @ Line 1', 'Paragraph removed @ Line 3']);
});

test('when either copy of a duplicate could be the removed or added one, the later copy is reported', () => {
  assert.deepEqual(run(['Same', 'Same', 'Middle'], ['Same', 'Middle']).map(brief), ['Paragraph removed @ Line 3']);
  assert.deepEqual(run(['Top', 'Same', 'Same', 'Same', 'End'], ['Top', 'Same', 'Same', 'End']).map(brief), ['Paragraph removed @ Line 7']);
  assert.deepEqual(run(['Same', 'Middle'], ['Same', 'Same', 'Middle']).map(brief), ['Paragraph added @ Line 3']);
  // Only one copy can be the removed one here, so it is reported wherever it is.
  assert.deepEqual(run(['Same', 'Middle', 'Same'], ['Middle', 'Same']).map(brief), ['Paragraph removed @ Line 1']);
});

const file = (name: string, bytes: Uint8Array | string) => ({ name, bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes });

test('Windows, Unix and old Mac line endings are the same text: no changes', async () => {
  const unix = file('a.txt', 'one\ntwo\n\nthree\n');
  for (const other of ['one\r\ntwo\r\n\r\nthree\r\n', 'one\rtwo\r\rthree\r']) {
    const outcome = await compareFiles(unix, file('b.txt', other));
    assert.deepEqual(outcome.kind === 'result' && { changes: outcome.changes, notices: outcome.notices },
      { changes: [], notices: [MESSAGES.noDifferences] });
  }
});

test('a byte order mark at the start of a file is ignored', async () => {
  const withMark = file('a.txt', new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Hello world\n')]));
  const outcome = await compareFiles(withMark, file('b.txt', 'Hello world\n'));
  assert.deepEqual(outcome.kind === 'result' && { changes: outcome.changes, notices: outcome.notices },
    { changes: [], notices: [MESSAGES.noDifferences] });
});

/** A small seeded random generator, so failures can be repeated. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('the simple alignment is the first longest matching, checked against every matching', () => {
  const all = (n: number): string[][] => (n === 0 ? [[]] : all(n - 1).flatMap((x) => [...'abc'].map((c) => [...x, c])));
  // Every matching, in sorted order: built by choosing pairs from the smallest up.
  const matchings = (a: string[], b: string[], i = 0, j = 0): number[][][] => {
    const out: number[][][] = [[]];
    for (let x = i; x < a.length; x++) for (let y = j; y < b.length; y++) {
      if (a[x] === b[y]) for (const rest of matchings(a, b, x + 1, y + 1)) out.push([[x, y], ...rest]);
    }
    return out;
  };
  const before = (p: number[][], q: number[][]) => {
    for (let k = 0; k < Math.min(p.length, q.length); k++) {
      if (p[k]![0] !== q[k]![0]) return p[k]![0]! < q[k]![0]!;
      if (p[k]![1] !== q[k]![1]) return p[k]![1]! < q[k]![1]!;
    }
    return p.length < q.length;
  };
  for (let n = 0; n <= 4; n++) for (let m = 0; m <= 4; m++) for (const a of all(n)) for (const b of all(m)) {
    const options = matchings(a, b);
    const longest = Math.max(...options.map((o) => o.length));
    const first = options.filter((o) => o.length === longest).reduce((p, q) => (before(q, p) ? q : p));
    assert.deepEqual(alignSimple(a, b), first, `${a.join('')} / ${b.join('')}`);
  }
});

test('the fast alignment gives exactly the matches of the simple one', () => {
  const rnd = random(1);
  for (let round = 0; round < 5000; round++) {
    const letters = 'abcdef'.slice(0, 1 + Math.floor(rnd() * 6));
    const list = () => Array.from({ length: Math.floor(rnd() * 12) }, () => letters[Math.floor(rnd() * letters.length)]!);
    const a = list();
    const b = list();
    assert.deepEqual(align(a, b), alignSimple(a, b), `${a.join('')} / ${b.join('')}`);
  }
});

test('the fast comparer gives exactly the results of the simple one', () => {
  const rnd = random(Number(process.env.SEED ?? 2));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const words = ['red', 'blue', 'green', 'Red', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
  const paragraph = () => {
    // Mostly short, sometimes long enough for the prefix and position tests to matter.
    const n = Math.floor(rnd() * (rnd() < 0.7 ? 7 : 25));
    return n === 0 ? pick(['--', '...', '*']) : Array.from({ length: n }, () => pick(words)).join(pick([' ', '  ', ', ']));
  };
  const edit = (p: string) => {
    const parts = p.split(' ');
    parts[Math.floor(rnd() * parts.length)] = pick(words);
    return rnd() < 0.5 ? parts.join(' ') : `${parts.join(' ')} ${pick(words)}`;
  };
  const allOptions: CompareOptions[] = [{}, { ignoreSpacing: true }, { ignoreCapitals: true }, { ignorePunctuation: true }];
  for (let round = 0; round < Number(process.env.ROUNDS ?? 3000); round++) {
    const old = Array.from({ length: Math.floor(rnd() * 9) }, paragraph);
    const changed = [...old];
    for (let k = Math.floor(rnd() * 5); k > 0; k--) {
      const at = Math.floor(rnd() * (changed.length + 1));
      const what = rnd();
      if (what < 0.2) changed.splice(at, 1);
      else if (what < 0.4) changed.splice(at, 0, paragraph());
      else if (what < 0.6 && changed[at] !== undefined) changed[at] = edit(changed[at]!);
      else if (what < 0.8 && changed.length) changed.splice(Math.floor(rnd() * changed.length), 0, ...changed.splice(at, 1));
      else if (changed[at] !== undefined) changed.splice(at, 0, changed[at]!);
    }
    const options = pick(allOptions);
    const fast = compareText(doc(...old), doc(...changed), options);
    const simple = compareText(doc(...old), doc(...changed), options, () => {}, SIMPLE);
    assert.deepEqual(fast, simple, JSON.stringify({ old, changed, options }));
  }
});
