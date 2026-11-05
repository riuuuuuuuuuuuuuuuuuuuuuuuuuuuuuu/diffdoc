// Properties of pairPages (Stage 6 Part C2 T4), on about 300 random cases from
// a small seeded generator: the same cases every run, no new dependency.
//
// The rule for a page that is in no pair and in neither added nor removed
// ("unlisted": reflowed or edited text, no page card, decision 133): it has
// MIN_WORDS words or more, and its containment (the share of its 3-word
// shingles) against the other file's pages that are not in an equal pair
// (a pair of pages with the same text) is FOUND or more. The test works this
// out on its own, from the inputs and the result, with its own shingles.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOUND, MIN_WORDS, containment, pageCards, pairPages, type PageKeys, type PagePairing } from './pages.ts';

/** mulberry32: a small seeded generator. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VOCABULARY = Array.from({ length: 400 }, (_, k) => `w${k.toString(36)}`);
const BLANK = new Uint8Array(1024).fill(255);
const DARK = new Uint8Array(1024).fill(40);

interface Gen { readonly next: () => number; int(n: number): number; pick<T>(xs: readonly T[]): T }
const gen = (seed: number): Gen => {
  const next = random(seed);
  return { next, int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)]! };
};

/** A page's text: long (20 to 60 words), short (4 to 12) or none. */
function text(g: Gen): string {
  const r = g.next();
  if (r < 0.08) return '';
  const n = r < 0.3 ? 4 + g.int(9) : 20 + g.int(41);
  return Array.from({ length: n }, () => g.pick(VOCABULARY)).join(' ');
}

const keys = (texts: readonly string[], thumbs?: readonly Uint8Array[]): PageKeys[] =>
  texts.map((t, k) => ({ number: k + 1, text: t, thumbnail: thumbs?.[k] ?? BLANK, images: [] }));

/** One random edit of a page list. */
function edit(g: Gen, pages: string[]): string[] {
  const out = [...pages];
  const at = g.int(out.length + 1);
  switch (g.int(7)) {
    case 0: if (out.length) out.splice(Math.min(at, out.length - 1), 1); break; // delete
    case 1: out.splice(at, 0, text(g)); break; // insert new text
    case 2: if (out.length) out.splice(at, 0, out[g.int(out.length)]!); break; // duplicate
    case 3: if (out.length > 1) { const [p] = out.splice(g.int(out.length), 1); out.splice(g.int(out.length + 1), 0, p!); } break; // move
    case 4: if (out.length) { // edit a few words
      const k = Math.min(at, out.length - 1);
      const w = out[k]!.split(' ').filter(Boolean);
      for (let e = 0; e < 1 + g.int(3) && w.length; e++) w[g.int(w.length)] = g.pick(VOCABULARY);
      out[k] = w.join(' ');
    } break;
    case 5: if (out.length > 1) { // reflow: the last 40% of a page onto the next
      const k = g.int(out.length - 1);
      const w = out[k]!.split(' ').filter(Boolean);
      const cut = Math.round(w.length * 0.6);
      out[k] = w.slice(0, cut).join(' ');
      out[k + 1] = [...w.slice(cut), ...out[k + 1]!.split(' ').filter(Boolean)].join(' ');
    } break;
    default: break; // unchanged
  }
  return out;
}

/** The test's own 3-word shingles (as decision 133 says), not the module's. */
function shingles(t: string): Set<string> {
  const w = t.trim().split(/\s+/).filter(Boolean);
  if (w.length < 3) return new Set(w.length ? [w.join(' ')] : []);
  return new Set(w.slice(0, -2).map((_, k) => `${w[k]} ${w[k + 1]} ${w[k + 2]}`));
}

/** Every page appears exactly once among pairs and cards, or is unlisted by the rule above. */
function checkCoverage(oldTexts: readonly string[], newTexts: readonly string[], p: PagePairing, label: string) {
  const sides = [
    { texts: oldTexts, other: newTexts, inPairs: p.pairs.map((x) => x.old), cards: p.removed, name: 'old' },
    { texts: newTexts, other: oldTexts, inPairs: p.pairs.map((x) => x.new), cards: p.added, name: 'new' },
  ];
  const equalPairs = p.pairs.filter((x) => oldTexts[x.old - 1]!.trim() === newTexts[x.new - 1]!.trim());
  const equalOld = new Set(equalPairs.map((x) => x.old));
  const equalNew = new Set(equalPairs.map((x) => x.new));
  for (const s of sides) {
    const seen = [...s.inPairs, ...s.cards];
    assert.equal(new Set(seen).size, seen.length, `${label}: a ${s.name} page listed twice`);
    for (const n of seen) assert.ok(n >= 1 && n <= s.texts.length, `${label}: ${s.name} page ${n} out of range`);
    const otherEqual = s.name === 'old' ? equalNew : equalOld;
    const leftOther = s.other.map((t, k) => ({ t, n: k + 1 })).filter((x) => !otherEqual.has(x.n) && x.t.trim().split(/\s+/).filter(Boolean).length >= MIN_WORDS);
    const otherSets = leftOther.map((x) => shingles(x.t));
    s.texts.forEach((t, k) => {
      const n = k + 1;
      const listed = seen.includes(n);
      const words = t.trim().split(/\s+/).filter(Boolean).length;
      const found = words >= MIN_WORDS && containment(shingles(t), otherSets) >= FOUND;
      if (!listed) assert.ok(found, `${label}: ${s.name} page ${n} unlisted but not found (${words} words)`);
      if (s.cards.includes(n)) assert.ok(!found, `${label}: ${s.name} page ${n} is a card but its text is found`);
    });
  }
}

/** Pairs not moved keep their order in both files; a moved pair is two equal pages. */
function checkOrder(oldTexts: readonly string[], newTexts: readonly string[], p: PagePairing, label: string) {
  const kept = p.pairs.filter((x) => !x.moved).sort((x, y) => x.old - y.old);
  for (let k = 1; k < kept.length; k++) assert.ok(kept[k]!.new > kept[k - 1]!.new, `${label}: pairs ${kept[k - 1]!.old}-${kept[k - 1]!.new} and ${kept[k]!.old}-${kept[k]!.new} cross`);
  for (const x of p.pairs.filter((y) => y.moved)) assert.equal(oldTexts[x.old - 1]!.trim(), newTexts[x.new - 1]!.trim(), `${label}: moved pair of unequal pages`);
}

const CASES = 300;
const cases = Array.from({ length: CASES }, (_, c) => {
  const g = gen(1000 + c);
  // Distinct texts for the old file (a blank page may repeat: blank pages are equal by their picture).
  const oldTexts = Array.from({ length: 1 + g.int(14) }, () => text(g));
  let newTexts = [...oldTexts];
  for (let e = 0; e < 1 + g.int(4); e++) newTexts = edit(g, newTexts);
  return { label: `case ${c}`, oldTexts, newTexts };
});

test(`coverage, order and moves hold on ${CASES} random cases`, () => {
  for (const { label, oldTexts, newTexts } of cases) {
    const p = pairPages(keys(oldTexts), keys(newTexts));
    checkCoverage(oldTexts, newTexts, p, label);
    checkOrder(oldTexts, newTexts, p, label);
  }
});

test('edited pages swapped inside a gap of unequal size: no pair crosses another (300 cases)', () => {
  for (let c = 0; c < CASES; c++) {
    const g = gen(20000 + c);
    const short = c % 2 === 1; // odd cases use short pages, scored by shared words
    const page = () => Array.from({ length: short ? 6 + g.int(6) : 20 + g.int(30) }, () => g.pick(VOCABULARY)).join(' ');
    const touch = (t: string) => { const w = t.split(' '); w[g.int(w.length)] = g.pick(VOCABULARY); return w.join(' '); };
    const oldTexts = Array.from({ length: 4 + g.int(8) }, page);
    const i = g.int(oldTexts.length - 1);
    const j = i + 1 + g.int(oldTexts.length - 1 - i);
    const newTexts = [...oldTexts];
    [newTexts[i], newTexts[j]] = [touch(oldTexts[j]!), touch(oldTexts[i]!)];
    newTexts.splice(i + 1, 0, page());
    const label = `swap case ${c}`;
    const p = pairPages(keys(oldTexts), keys(newTexts));
    checkCoverage(oldTexts, newTexts, p, label);
    checkOrder(oldTexts, newTexts, p, label);
  }
});

test('the same input gives the same result twice', () => {
  for (const { oldTexts, newTexts } of cases) {
    assert.deepEqual(pairPages(keys(oldTexts), keys(newTexts)), pairPages(keys(oldTexts), keys(newTexts)));
  }
});

test('swapping old and new turns added into removed and removed into added', () => {
  for (const { label, oldTexts, newTexts } of cases) {
    const forward = pairPages(keys(oldTexts), keys(newTexts));
    const back = pairPages(keys(newTexts), keys(oldTexts));
    assert.deepEqual([[...back.removed], [...back.added]], [[...forward.added], [...forward.removed]], label);
  }
});

test('identical page lists give only in-order pairs and no cards', () => {
  for (const { oldTexts } of cases) {
    const p = pairPages(keys(oldTexts), keys(oldTexts));
    assert.deepEqual(p, { pairs: oldTexts.map((_, k) => ({ old: k + 1, new: k + 1, moved: false })), added: [], removed: [] });
    assert.deepEqual(pageCards(p, [], []), []);
  }
});

test('a permutation of distinct pages gives only Page moved, nothing added or removed', () => {
  for (let c = 0; c < CASES; c++) {
    const g = gen(5000 + c);
    const n = 1 + g.int(14);
    const distinct = Array.from({ length: n }, (_, k) => `page ${k} ${text(g) || 'blank'} ${g.pick(VOCABULARY)}`);
    const shuffled = [...distinct];
    for (let k = shuffled.length - 1; k > 0; k--) { const j = g.int(k + 1); [shuffled[k], shuffled[j]] = [shuffled[j]!, shuffled[k]!]; }
    const p = pairPages(keys(distinct), keys(shuffled));
    assert.deepEqual([p.added, p.removed], [[], []], `permutation ${c}`);
    assert.equal(p.pairs.length, n);
    for (const x of p.pairs) assert.equal(distinct[x.old - 1], shuffled[x.new - 1]);
    const cards = pageCards(p, [], []);
    assert.ok(cards.every((card) => card.label === 'Page moved'), `permutation ${c}`);
    assert.equal(cards.length, p.pairs.filter((x) => x.moved).length);
  }
});

test('blank pages that look different are paired or carded, never lost', () => {
  for (let c = 0; c < 50; c++) {
    const g = gen(9000 + c);
    const n = 2 + g.int(8);
    const texts = Array.from({ length: n }, () => (g.next() < 0.5 ? '' : text(g)));
    const thumbs = texts.map(() => (g.next() < 0.5 ? BLANK : DARK));
    const newThumbs = texts.map(() => (g.next() < 0.5 ? BLANK : DARK));
    const p = pairPages(keys(texts, thumbs), keys(texts, newThumbs));
    checkCoverage(texts, texts, p, `blank ${c}`);
    checkOrder(texts, texts, p, `blank ${c}`);
  }
});

test('empty, one-page and 300-page inputs do not fail', () => {
  const g = gen(42);
  const many = Array.from({ length: 300 }, () => text(g));
  for (const [a, b] of [[[], []], [[], ['one page of words here']], [['one page of words here'], []], [['x'], ['y']], [many, many], [many, []], [[], many]] as const) {
    const p = pairPages(keys(a), keys(b));
    checkCoverage(a, b, p, `${a.length} against ${b.length}`);
  }
});

const long = (g: Gen) => Array.from({ length: 140 }, () => g.pick(VOCABULARY)).join(' ');

test('300 against 300 completely different pages, and 300 against 299 reflowed, each in under 20 seconds', () => {
  const g = gen(7);
  const a = Array.from({ length: 300 }, () => long(g));
  const b = Array.from({ length: 300 }, () => long(g));
  let started = performance.now();
  const different = pairPages(keys(a), keys(b));
  const tDifferent = performance.now() - started;
  // Reflowed: the same words, 300 pages poured into 299.
  const words = a.join(' ').split(' ');
  const reflowed = Array.from({ length: 299 }, (_, k) => words.slice(Math.round((k * words.length) / 299), Math.round(((k + 1) * words.length) / 299)).join(' '));
  assert.equal(reflowed.length, 299);
  started = performance.now();
  const flowed = pairPages(keys(a), keys(reflowed));
  const tReflowed = performance.now() - started;
  console.log(`# timing: 300 against 300 different ${tDifferent.toFixed(0)} ms; 300 against ${reflowed.length} reflowed ${tReflowed.toFixed(0)} ms`);
  // Wall-clock time under parallel load: on a 3.9 GB PC it took 5.3 to 8.3 s in the hook; the guard is for a blow-up of minutes.
  assert.ok(tDifferent < 20000, `different: ${tDifferent} ms`);
  assert.ok(tReflowed < 20000, `reflowed: ${tReflowed} ms`);
  // Unequal gap of 300 against 300: equal size, so paired in order with no card; the reflowed pair has no card either.
  assert.deepEqual([different.added.length, different.removed.length, different.pairs.length], [0, 0, 300]);
  assert.deepEqual([flowed.added, flowed.removed], [[], []]);
  checkCoverage(a, reflowed, flowed, 'reflowed 300');
});
