// Pairing PDF pages (Stage 6 Part C2, SPEC Stage 6 decision 133). The pages
// are made by hand: pairing reads only their text, thumbnail and image hashes,
// compared within one run (decision 139).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOUND, containment, pageCards, pairPages, type PageKeys } from './pages.ts';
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
