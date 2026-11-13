// Pairing PDF pages (Stage 6 Part C2, SPEC Stage 6 decision 133). The pages
// are made by hand: pairing reads only their text, thumbnail and image hashes,
// compared within one run (decision 139).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOUND, MIN_WORDS, SHARED_WORDS, containment, pageCards, sharedWords, pairPages, type PageKeys } from './pages.ts';
import type { Block } from '../model/document.ts';

const WORDS = 'deck steel joint bearing cable pier span girder rivet weld paint rust drain rail lamp sign kerb slab truss arch'.split(' ');
/** A page of 40 words, different for every seed. */
const words = (seed: number) => Array.from({ length: 40 }, (_, k) => WORDS[(seed * 7 + k * k * 3 + k) % WORDS.length]).join(' ') + ` page${seed}`;
const BLANK = new Uint8Array(1024).fill(255);
const page = (number: number, text: string, thumbnail = BLANK): PageKeys => ({ number, text, thumbnail, images: [] });
/** Pages numbered from 1, from their texts. */
const pages = (...texts: string[]) => texts.map((t, k) => page(k + 1, t));
const [A, B, C, D, E] = [1, 2, 3, 4, 5].map(words) as [string, string, string, string, string];

const summary = (old: PageKeys[], fresh: PageKeys[]) => {
  const p = pairPages(old, fresh);
  return {
    moved: p.pairs.filter((x) => x.moved).map((x) => `${x.old}->${x.new}`),
    paired: p.pairs.map((x) => `${x.old}-${x.new}`),
    added: p.added,
    removed: p.removed,
  };
};

test('a page inserted is one page added, and the pages after it pair with their old selves', () => {
  assert.deepEqual(summary(pages(A, B, C), pages(A, B, D, C)), { moved: [], paired: ['1-1', '2-2', '3-4'], added: [3], removed: [] });
});

test('a page deleted is one page removed', () => {
  assert.deepEqual(summary(pages(A, B, C, D), pages(A, C, D)), { moved: [], paired: ['1-1', '3-2', '4-3'], added: [], removed: [2] });
});

test('two pages swapped are one page moved, the later one (decision 12), not two', () => {
  assert.deepEqual(summary(pages(A, B, C, D), pages(A, C, B, D)).moved, ['3->2']);
  assert.deepEqual(summary(pages(A, B, C, D), pages(A, C, B, D)).added, []);
});

test('a page moved from the end to the front is one page moved (pdf-05)', () => {
  assert.deepEqual(summary(pages(A, B, C, D), pages(A, D, B, C)), { moved: ['4->2'], paired: ['1-1', '4-2', '2-3', '3-4'], added: [], removed: [] });
});

test('two pages moved are two page moved cards', () => {
  const s = summary(pages(A, B, C, D, E), pages(E, A, C, B, D));
  assert.deepEqual(s.moved.length, 2);
  assert.deepEqual([...s.added, ...s.removed], []);
});

test('a duplicated page: the later copy is the page added', () => {
  assert.deepEqual(summary(pages(A, B, C), pages(A, B, B, C)), { moved: [], paired: ['1-1', '2-2', '3-4'], added: [3], removed: [] });
  assert.deepEqual(summary(pages(A, B, B, C), pages(A, B, C)).removed, [3]);
});

test('an edited page between equal pages pairs with its old self, not a page added plus a page removed', () => {
  const edited = C.replace(/^\S+ \S+/, 'freshly painted');
  const s = summary(pages(A, B, C, D), pages(A, B, edited, D));
  assert.deepEqual(s, { moved: [], paired: ['1-1', '2-2', '3-3', '4-4'], added: [], removed: [] });
});

test('reflowed pages, the last 40% of each page moved to the next, are no page cards', () => {
  const texts = [A, B, C, D, E];
  const reflowed: string[] = [];
  let carry = '';
  for (const t of texts) {
    const w = t.split(' ');
    const cut = Math.round(w.length * 0.6);
    reflowed.push(`${carry} ${w.slice(0, cut).join(' ')}`.trim());
    carry = w.slice(cut).join(' ');
  }
  reflowed.push(carry);
  // Five old pages against six new: paired by containment, the page left over mostly found, so no card.
  const s = summary(pages(...texts), pages(...reflowed));
  assert.deepEqual([s.moved, s.added, s.removed], [[], [], []]);
  assert.equal(s.paired.length, 5);
});

test('a page of new text among reflowed pages is the one page added', () => {
  const fresh = 'appendix weather log temperatures stayed between eight and fourteen degrees and no rain fell on any of the three inspection days';
  const [b1, b2] = [B.split(' ').slice(0, 25).join(' '), B.split(' ').slice(25).join(' ')];
  const s = summary(pages(A, B, C), pages(A, b1, fresh, `${b2} ${C}`));
  assert.deepEqual([s.added, s.removed], [[3], []]);
});

test('a gap with as many old pages as new pairs them in order, however different, with no page card', () => {
  assert.deepEqual(summary(pages(A, B, C), pages(A, D, C)), { moved: [], paired: ['1-1', '2-2', '3-3'], added: [], removed: [] });
  assert.deepEqual(summary(pages(A, B, C, D), pages(A, E, 'Short new page.', D)).paired, ['1-1', '2-2', '3-3', '4-4']);
});

test('in a gap of unequal size, pages too different are removed and added; short pages are never measured', () => {
  const fresh = 'appendix weather log temperatures stayed between eight and fourteen degrees and no rain fell on any of the three inspection days';
  assert.deepEqual(summary(pages(A, B, C), pages(A, fresh, 'One more page.', C)), { moved: [], paired: ['1-1', '3-4'], added: [2, 3], removed: [2] });
  // A short page is added even when its words are found on the other side.
  assert.deepEqual(summary(pages(A, B, C), pages(A, B, 'Deck steel joint.', C)).added, [3]);
});

test('a blank page inserted is a page added; blank pages pair by their picture', () => {
  assert.deepEqual(summary(pages(A, B), pages(A, '', B)), { moved: [], paired: ['1-1', '2-3'], added: [2], removed: [] });
  assert.deepEqual(summary(pages(A, '', B), pages(A, '', B)).paired, ['1-1', '2-2', '3-3']);
  // Pages without text that look different, one for one in a gap, are paired in order (no page card).
  const dark = new Uint8Array(1024).fill(40);
  const s = pairPages([page(1, A), page(2, '', BLANK)], [page(1, A), page(2, '', dark)]);
  assert.deepEqual([s.added, s.removed, s.pairs.length], [[], [], 2]);
});

test('header and footer bands are already out of the page text, so a page number does not unpair pages', () => {
  // pageFingerprints leaves the bands out (decision 75); what is left is equal.
  assert.deepEqual(summary(pages(A, B, C), pages(A, B, E, C)).added, [3]);
});

test('containment: a page found whole scores 1, split over two pages still 1 but for the cut, a page of no text 0', () => {
  const set = (t: string) => new Set(t.split(' ').slice(0, -2).map((_, k, w) => w.slice(k, k + 3).join(' ')));
  assert.equal(containment(set(A), [set(B), set(A)]), 1);
  const w = A.split(' ');
  assert.ok(containment(set(A), [set(w.slice(0, 20).join(' ')), set(w.slice(20).join(' '))]) >= FOUND);
  assert.equal(containment(new Set(), [set(A)]), 0);
  assert.ok(containment(set('appendix weather log temperatures stayed between eight and fourteen degrees'), [set(A), set(B)]) < FOUND);
});

test('the cards: one each, located by page, showing the first line of the page, never its paragraphs', () => {
  const story = (texts: [number, string][]): Block[] => texts.map(([p, t]) => ({ kind: 'paragraph', inlines: [{ kind: 'text', text: t }], placement: { page: p } }) as unknown as Block);
  const oldStory = story([[1, 'Deck'], [1, 'deck text'], [2, 'Steelwork'], [3, 'Joints'], [4, 'Bearings']]);
  const newStory = story([[1, 'Deck'], [1, 'deck text'], [2, 'Bearings'], [3, 'Appendix'], [4, 'Steelwork'], [5, 'Joints']]);
  const cards = pageCards({ pairs: [{ old: 1, new: 1, moved: false }, { old: 4, new: 2, moved: true }, { old: 2, new: 4, moved: false }], added: [3], removed: [3] }, oldStory, newStory);
  assert.deepEqual(cards.map((c) => [c.label, c.location, c.oldLocation ?? null, c.oldValue ?? null, c.newValue ?? null]), [
    ['Page moved', { kind: 'page', page: 2 }, { kind: 'page', page: 4 }, 'Bearings', 'Bearings'],
    ['Page added', { kind: 'page', page: 3 }, null, null, 'Appendix'],
    ['Page removed', { kind: 'page', page: 3 }, null, 'Joints', null],
  ]);
  assert.ok(cards.every((c) => c.contentType === 'Page'));
});

// ---- Short pages (Part C2 T1): pairs with a page under MIN_WORDS words are scored by shared words.

/** Twelve slides of 8 to 10 words each, as the reader gives a page's text: the heading, then the line. */
const SLIDES = [
  'Project goals Reduce inspection time by a third this year',
  'Current state Two crews cover forty bridges every spring',
  'Main problem Paper forms are retyped by hand each week',
  'Proposal Tablets with offline forms for every crew',
  'Costs Twelve tablets and one licence cost nine thousand',
  'Timeline Pilot in March, all crews by June',
  'Risks Battery life in cold weather and lost devices',
  'Training One morning session per crew before the pilot',
  'Measures Hours per inspection and forms needing correction',
  'Owners Fleet team for devices, engineers for forms',
  'Decision needed Approve the pilot budget at this meeting',
  'Questions Contact the inspection office with any questions',
];
const SLIDE_5 = 'Costs Fifteen tablets and two licences cost eleven thousand';
const SLIDE_8 = 'Training Two afternoon sessions per crew after the pilot';
const NEW_SLIDE = 'Support Help desk answers device problems within one day';

test('the slides are short pages: every one is under MIN_WORDS words', () => {
  for (const t of [...SLIDES, SLIDE_5, SLIDE_8, NEW_SLIDE]) assert.ok(t.split(' ').length < MIN_WORDS, t);
});

test('slides: slide 5 edited and a slide inserted after slide 8 is one Page added (slide 9), slide 5 paired', () => {
  const edited = [...SLIDES.slice(0, 4), SLIDE_5, ...SLIDES.slice(5)];
  const s = summary(pages(...SLIDES), pages(...edited.slice(0, 8), NEW_SLIDE, ...edited.slice(8)));
  assert.deepEqual([s.moved, s.added, s.removed], [[], [9], []]);
  assert.ok(s.paired.includes('5-5'));
  assert.equal(s.paired.length, 12);
});

test('slides: slide 5 edited only pairs every slide in order, no page card', () => {
  const s = summary(pages(...SLIDES), pages(...SLIDES.slice(0, 4), SLIDE_5, ...SLIDES.slice(5)));
  assert.deepEqual(s, { moved: [], paired: SLIDES.map((_, k) => `${k + 1}-${k + 1}`), added: [], removed: [] });
});

test('slides: slide 8 edited with a slide inserted right after it pairs slide 8 by shared words; slide 9 is the Page added', () => {
  assert.ok(sharedWords(SLIDES[7]!.split(' '), SLIDE_8.split(' ')) >= SHARED_WORDS);
  assert.ok(sharedWords(SLIDES[7]!.split(' '), NEW_SLIDE.split(' ')) < SHARED_WORDS);
  const s = summary(pages(...SLIDES), pages(...SLIDES.slice(0, 7), SLIDE_8, NEW_SLIDE, ...SLIDES.slice(8)));
  assert.deepEqual([s.moved, s.added, s.removed], [[], [9], []]);
  assert.ok(s.paired.includes('8-8'));
});

test('a short page duplicated: the later copy is the Page added', () => {
  assert.deepEqual(summary(pages(SLIDES[0]!, SLIDES[1]!, SLIDES[2]!), pages(SLIDES[0]!, SLIDES[1]!, SLIDES[1]!, SLIDES[2]!)),
    { moved: [], paired: ['1-1', '2-2', '3-4'], added: [3], removed: [] });
});

test('a page with no text is never scored by shared words: it stays Page added', () => {
  const s = summary(pages(SLIDES[0]!, SLIDES[7]!, SLIDES[2]!), pages(SLIDES[0]!, '', SLIDE_8, SLIDES[2]!));
  assert.deepEqual([s.moved, s.added, s.removed], [[], [2], []]);
  assert.ok(s.paired.includes('2-3'));
});

test('short pages that would pair across each other: the crossing pair is dropped, its pages are cards', () => {
  // Old: goals, [risks, training], questions. New: goals, [training edited, new slide, risks edited], questions.
  const risks = 'Risks Battery life in cold weather and stolen devices';
  const s = summary(pages(SLIDES[0]!, SLIDES[6]!, SLIDES[7]!, SLIDES[11]!), pages(SLIDES[0]!, SLIDE_8, NEW_SLIDE, risks, SLIDES[11]!));
  // Both pairs score at SHARED_WORDS or more, but risks 2->4 and training 3->2 cross; one is kept, in order, no move.
  assert.deepEqual(s.moved, []);
  assert.equal(s.paired.length, 3);
  assert.deepEqual(s.paired.filter((p) => p !== '1-1' && p !== '4-5').length, 1);
  assert.equal(s.added.length, 2);
  assert.equal(s.removed.length, 1);
  // The same input gives the same answer: the old page first in the tie of the order rule.
  assert.deepEqual(s, summary(pages(SLIDES[0]!, SLIDES[6]!, SLIDES[7]!, SLIDES[11]!), pages(SLIDES[0]!, SLIDE_8, NEW_SLIDE, risks, SLIDES[11]!)));
});

test('a tie in shared words: the earlier new page is paired, the later one is the Page added (decision 12)', () => {
  const copyA = 'Training One afternoon session per crew before the pilot';
  const copyB = 'Training One evening session per crew before the pilot';
  assert.equal(sharedWords(SLIDES[7]!.split(' '), copyA.split(' ')), sharedWords(SLIDES[7]!.split(' '), copyB.split(' ')));
  const s = summary(pages(SLIDES[0]!, SLIDES[7]!, SLIDES[2]!), pages(SLIDES[0]!, copyA, copyB, SLIDES[2]!));
  assert.deepEqual(s, { moved: [], paired: ['1-1', '2-2', '3-4'], added: [3], removed: [] });
});

test('sharedWords: each word counted once, lowercase; nothing shared is 0', () => {
  assert.equal(sharedWords(['The', 'the', 'pilot'], ['THE', 'pilot']), 1);
  assert.equal(sharedWords(['a', 'b'], ['c', 'd']), 0);
  assert.equal(sharedWords([], []), 0);
  assert.equal(sharedWords(['a', 'b', 'c', 'd'], ['a', 'b', 'x', 'y']), 0.5);
});

test('a removed page card goes after the page before it that kept its order, not after a page that moved (Part C2 T5)', () => {
  const para = (seed: number) => Array.from({ length: 30 }, (_, k) => `w${seed}x${k}`).join(' ') + '.';
  const [A, B, C, M, R, D, N] = [1, 2, 3, 4, 5, 6, 7].map(para) as [string, string, string, string, string, string, string];
  // Old: A, B, C, M, R, D. New: M moved to the front, N added after A, R removed.
  const pairing = pairPages(pages(A, B, C, M, R, D), pages(M, A, N, B, C, D));
  assert.deepEqual([pairing.added, pairing.removed, pairing.pairs.filter((p) => p.moved).map((p) => `${p.old}->${p.new}`)], [[3], [5], ['4->1']]);
  const story = (texts: string[]): Block[] => texts.map((t, k) => ({ kind: 'paragraph', inlines: [{ kind: 'text', text: t.slice(0, 6) }], placement: { page: k + 1 } }) as unknown as Block);
  const cards = pageCards(pairing, story([A, B, C, M, R, D]), story([M, A, N, B, C, D]));
  // R sat after C (new page 5), so its card comes after Page added at page 3.
  assert.deepEqual(cards.map((c) => `${c.label} @ ${c.location.kind === 'page' ? c.location.page : ''}`), ['Page moved @ 1', 'Page added @ 3', 'Page removed @ 5']);
});

test('shared words ignore punctuation at either end of a word: "week." is "week" (Part C2 round 3)', () => {
  assert.equal(sharedWords(['week.'], ['week']), 1);
  assert.equal(sharedWords(['"Costs",', '(pilot)'], ['costs', 'pilot!']), 1);
  // Inside a word it stays: "e.g" is not "eg"; a word of punctuation only is no word.
  assert.equal(sharedWords(['e.g.'], ['eg']), 0);
  assert.equal(sharedWords(['—', 'deck'], ['deck']), 1);
});

test('a short slide whose words differ only by punctuation at their ends pairs with its old self', () => {
  // "Risks:", "battery,", "cold," and "devices." are "risks", "battery", "cold" and "devices": 0.8, where it was 0.
  const before = 'Risks: battery, cold, devices.';
  const after = 'Risks battery cold devices lost theft';
  assert.ok(sharedWords(before.split(' '), after.split(' ')) >= SHARED_WORDS);
  const s = summary(pages(SLIDES[0]!, before, SLIDES[2]!), pages(SLIDES[0]!, after, NEW_SLIDE, SLIDES[2]!));
  assert.deepEqual([s.moved, s.added, s.removed], [[], [3], []]);
  assert.ok(s.paired.includes('2-2'));
});

// ---------------------------------------------------------------- the pages of two scans (decision 20)

/** The pages of a scan, with the text they were read from. */
const readText = (pages: PageKeys[], texts: readonly string[]) =>
  new Map(pages.map((p, k) => [p.number, { scanned: true, text: texts[k]! }]));

/** The pages of two scans, paired by the text they were read from. */
const scans = (oldPages: PageKeys[], oldTexts: readonly string[], newPages: PageKeys[], newTexts: readonly string[]) => {
  const pairing = pairPages(oldPages, newPages, {}, { old: readText(oldPages, oldTexts), new: readText(newPages, newTexts) });
  return {
    paired: pairing.pairs.map((p) => `${p.old}-${p.new}`),
    added: pairing.added,
    removed: pairing.removed,
  };
};

/** The words of `pdf-30`'s pages, as the two sides read them. */
const DECK = 'Deck The deck surface was walked from the north end to the south end and checked for cracks.';
const STEEL = 'Steelwork The steel girders were examined for rust and the paint was found to be sound.';
const JOINTS = 'Joints Two expansion joints on the eastern approach are worn but still move freely.';
const WORN = 'Steelwork The steel girders were examined for rust and the paint was found to be worn.';
const BEARINGS = 'Bearings The bearings were measured and found to be within the limits set by the original designers.';

test('the pages of two scans pair by the text they were read from: 1-1, 2-2, 3-3, and the new page 4 is added', () => {
  // Two scans of the same three pages, with different pictures: the pictures cannot pair them.
  const old = pages('', '', '');
  const fresh = pages('', '', '', '');
  const s = scans(old, [DECK, STEEL, JOINTS], fresh, [DECK, STEEL, JOINTS, BEARINGS]);
  assert.deepEqual(s.paired, ['1-1', '2-2', '3-3']);
  assert.deepEqual(s.added, [4]);
  assert.deepEqual(s.removed, []);
});

test('a page added in the middle of a scan does not shift the pages after it', () => {
  const old = pages('', '', '');
  const fresh = pages('', '', '', '');
  const s = scans(old, [DECK, STEEL, JOINTS], fresh, [DECK, BEARINGS, STEEL, JOINTS]);
  assert.deepEqual(s.paired, ['1-1', '2-3', '3-4'], 'the pages after the added one keep their own');
  assert.deepEqual(s.added, [2]);
  assert.deepEqual(s.removed, []);
});

test('a page of five words is paired by its place: it has too few words to trust', () => {
  const old = pages('', '');
  const fresh = pages('', '');
  const s = scans(old, [DECK, 'one two three four five'], fresh, [DECK, 'six seven eight nine ten']);
  assert.deepEqual(s.paired, ['1-1', '2-2']);
  assert.deepEqual(s.added, []);
  assert.deepEqual(s.removed, []);
});

test('two near-identical pages pair in order', () => {
  const old = pages('', '', '');
  const fresh = pages('', '');
  const near = (text: string) => text.replace('rust', 'rust and dust');
  const s = scans(old, [WORDS[0]!, STEEL, JOINTS], fresh, [near(STEEL), JOINTS]);
  assert.deepEqual(s.paired, ['2-1', '3-2']);
  assert.deepEqual(s.added, []);
  assert.deepEqual(s.removed, [1]);
});

test('the pages of two digital PDFs are paired exactly as they always were', () => {
  const old = pages(A, B, C);
  const fresh = pages(A, B, C);
  assert.deepEqual(summary(old, fresh), { moved: [], paired: ['1-1', '2-2', '3-3'], added: [], removed: [] });
  // The same pair, with the pages marked as read: they are still paired by their own text.
  const read = new Map(old.map((p) => [p.number, { scanned: false, text: p.text }]));
  const pairing = pairPages(old, fresh, {}, { old: read, new: read });
  assert.deepEqual(pairing.pairs.map((p) => `${p.old}-${p.new}`), ['1-1', '2-2', '3-3']);
});
