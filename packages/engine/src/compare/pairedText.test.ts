// The text comparison on paired PDF pages (Stage 6 Part C2 T5): the old
// paragraphs are put in the order of their pages' partners, and a page in no
// pair (reflowed text, decision 133) stays after the page before it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { pairPages, type PageKeys } from './pages.ts';
import type { Block, DocumentModel } from '../model/document.ts';

/** A paragraph of 30 words of its own: no 3-word run is shared with another seed's. */
const para = (seed: number) => Array.from({ length: 30 }, (_, k) => `w${seed}x${k}`).join(' ') + '.';
const keys = (texts: string[]): PageKeys[] => texts.map((text, k) => ({ number: k + 1, text, thumbnail: new Uint8Array(1024), images: [] }));
const doc = (blocks: [number, string][]): DocumentModel =>
  ({ story: blocks.map(([page, text]) => ({ kind: 'paragraph', inlines: [{ kind: 'text', text }], placement: { page } }) as unknown as Block) }) as unknown as DocumentModel;

test('a reflowed old page in no pair keeps its place after the page before it, with pages inserted before it', () => {
  const [A, B1, B2, C, N1, N2] = [1, 2, 3, 4, 5, 6].map(para) as [string, string, string, string, string, string];
  // Old: A, B1, B2, C on pages 1 to 4. New: two pages inserted, then A, then B1 and B2 on one page, then C.
  const pairing = pairPages(keys([A, B1, B2, C]), keys([N1, N2, A, `${B1} ${B2}`, C]));
  assert.deepEqual(pairing, {
    pairs: [{ old: 1, new: 3, moved: false }, { old: 2, new: 4, moved: false }, { old: 4, new: 5, moved: false }],
    added: [1, 2], removed: [],
  });
  const oldDoc = doc([[1, A], [2, B1], [3, B2], [4, C]]);
  const newDoc = doc([[1, N1], [2, N2], [3, A], [4, B1], [4, B2], [5, C]]);
  // Old page 3 (B2) is in no pair: its text is found on new page 4. Nothing changed but the pages added.
  assert.deepEqual(compareText(oldDoc, newDoc, {}, () => {}, undefined, pairing), []);
});

test('a reflowed old page right after a moved page follows the page before them that kept its order, not the moved page', () => {
  const [A, B1, M, B2, C, D] = [1, 2, 3, 4, 5, 6].map(para) as [string, string, string, string, string, string];
  // Old: A, B1, M, B2, C, D. New: a page inserted at the front; B1 and B2 on one page; M moved to the end.
  const N = para(9);
  const pairing = pairPages(keys([A, B1, M, B2, C, D]), keys([N, A, `${B1} ${B2}`, C, D, M]));
  assert.deepEqual(pairing, {
    pairs: [{ old: 1, new: 2, moved: false }, { old: 2, new: 3, moved: false }, { old: 5, new: 4, moved: false }, { old: 6, new: 5, moved: false }, { old: 3, new: 6, moved: true }],
    added: [1], removed: [],
  });
  const oldDoc = doc([[1, A], [2, B1], [3, M], [4, B2], [5, C], [6, D]]);
  const newDoc = doc([[1, N], [2, A], [3, B1], [3, B2], [4, C], [5, D], [6, M]]);
  // Old page 4 (B2) is in no pair. It goes after B1, not after M at the end. The Page moved card is pageCards'.
  assert.deepEqual(compareText(oldDoc, newDoc, {}, () => {}, undefined, pairing), []);
});
