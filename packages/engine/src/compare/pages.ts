// Pairs the pages of two PDFs and writes the page cards (Stage 6 Part C2,
// SPEC Stage 6 decision 133, SPEC 3.5).
//
// 1. Each page gets a key: its text without the header and footer bands
//    (decision 75), as the comparison options see it; a page with no text
//    uses its picture fingerprint instead (the thumbnail and the image
//    hashes, compared only within one run, decision 132).
// 2. Pages are paired in order by the longest common run of equal keys, as
//    paragraphs are (align.ts): when either of two identical pages could be
//    the added or removed one, the later copy is reported (decision 12).
// 3. A page left over whose key equals a page left over on the other side is
//    the same page out of order: Page moved, old and new linked (locked
//    decision 1), never an add plus a remove.
// 4. A page still without a partner is Page added or Page removed only when
//    most of its text is found nowhere in the other file: its containment,
//    the share of its 3-word shingles found on the other file's pages left
//    without a partner, is below FOUND. A page whose text is mostly found
//    there is the same text reflowed or edited, not a new or lost page: it
//    gets no page card, and its paragraphs are compared as text (decision
//    76). A page with no text has nothing to find, so it is added or removed.
//    Such a card is one card, its paragraphs not listed (SPEC 3.5).

import type { ChangeCard } from '../model/change.ts';
import type { Block } from '../model/document.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import { hash64 } from '../readers/pdf/hash.ts';
import { align } from './align.ts';
import { normalizeText, type CompareOptions } from './options.ts';
import { isTextBlock, textOf } from './text.ts';

/**
 * Below this containment a page left over is added or removed (decision 133). Measured on a 30-page pair: reflowed
 * pages 0.984 or more, truly added or removed pages 0.044 or less (review-shots/s6c2.md, "C2 continued").
 */
export const FOUND = 0.5;

/** What pairing needs of a page. */
export type PageKeys = Pick<PageFingerprint, 'number' | 'text' | 'thumbnail' | 'images'>;

export interface PagePair {
  readonly old: number;
  readonly new: number;
  /** Paired out of order: a Page moved card. */
  readonly moved: boolean;
}

export interface PagePairing {
  /** In new page order. */
  readonly pairs: readonly PagePair[];
  /** A page in neither list nor a pair has its text mostly found on the other side's pages left over: no page card. */
  readonly added: readonly number[];
  readonly removed: readonly number[];
}

interface Keyed {
  readonly number: number;
  readonly key: string;
  readonly words: readonly string[];
}

function keyed(pages: readonly PageKeys[], options: CompareOptions): Keyed[] {
  return pages.map((p) => {
    const text = normalizeText(p.text, options).trim();
    if (text) return { number: p.number, key: `t\u0000${text}`, words: text.split(/\s+/) };
    return { number: p.number, key: `p\u0000${hash64(p.thumbnail)}\u0000${p.images.map((i) => i.hash).join(',')}`, words: [] };
  });
}

/** The page's 3-word shingles; a page of fewer words is one shingle. */
function shingles(words: readonly string[]): Set<string> {
  if (words.length < 3) return new Set(words.length ? [words.join(' ')] : []);
  const out = new Set<string>();
  for (let k = 0; k + 2 < words.length; k++) out.add(`${words[k]} ${words[k + 1]} ${words[k + 2]}`);
  return out;
}

/** The share of a page's shingles found in any of the other sets; 0 for a page with no text. */
export function containment(page: ReadonlySet<string>, other: readonly ReadonlySet<string>[]): number {
  if (!page.size) return 0;
  let found = 0;
  for (const s of page) if (other.some((o) => o.has(s))) found++;
  return found / page.size;
}

export function pairPages(oldPages: readonly PageKeys[], newPages: readonly PageKeys[], options: CompareOptions = {}): PagePairing {
  const a = keyed(oldPages, options);
  const b = keyed(newPages, options);
  const pairs: PagePair[] = [];
  const pairedOld = new Set<Keyed>();
  const pairedNew = new Set<Keyed>();
  const pair = (from: Keyed, to: Keyed, moved: boolean) => {
    pairs.push({ old: from.number, new: to.number, moved });
    pairedOld.add(from);
    pairedNew.add(to);
  };

  // 2. Equal pages in order, and the gaps between them.
  const gaps: { old: Keyed[]; new: Keyed[] }[] = [];
  let i = 0;
  let j = 0;
  for (const [oi, nj] of [...align(a.map((p) => p.key), b.map((p) => p.key)), [a.length, b.length] as const]) {
    if (oi > i || nj > j) gaps.push({ old: a.slice(i, oi), new: b.slice(j, nj) });
    if (oi < a.length && nj < b.length) pair(a[oi]!, b[nj]!, false);
    i = oi + 1;
    j = nj + 1;
  }

  // 3. Equal pages out of order: moved.
  const byKey = new Map<string, Keyed[]>();
  for (const p of gaps.flatMap((g) => g.new)) (byKey.get(p.key) ?? byKey.set(p.key, []).get(p.key)!).push(p);
  for (const from of gaps.flatMap((g) => g.old)) {
    const to = byKey.get(from.key)?.shift();
    if (to) pair(from, to, true);
  }

  // 4. Pages left over: added or removed only when their text is mostly found nowhere in the other file.
  const leftOld = a.filter((p) => !pairedOld.has(p));
  const leftNew = b.filter((p) => !pairedNew.has(p));
  const sets = new Map([...leftOld, ...leftNew].map((p) => [p, shingles(p.words)] as const));
  const lost = (page: Keyed, other: readonly Keyed[]) => containment(sets.get(page)!, other.map((p) => sets.get(p)!)) < FOUND;
  const added = leftNew.filter((p) => lost(p, leftOld)).map((p) => p.number);
  const removed = leftOld.filter((p) => lost(p, leftNew)).map((p) => p.number);

  return { pairs: pairs.sort((x, y) => x.new - y.new), added, removed };
}

/** What a page card shows of its page: the text of the first block on it, if it has any text. */
function firstText(story: readonly Block[], page: number): string | undefined {
  for (const block of story) if (isTextBlock(block) && block.placement.page === page) return textOf(block);
  return undefined;
}

/** Page added, Page removed and Page moved, one card each, in new page order (removed pages where they were). */
export function pageCards(pairing: PagePairing, oldStory: readonly Block[], newStory: readonly Block[]): ChangeCard[] {
  const found: { order: number; card: ChangeCard }[] = [];
  const oldValue = (page: number) => { const v = firstText(oldStory, page); return v === undefined ? {} : { oldValue: v }; };
  const newValue = (page: number) => { const v = firstText(newStory, page); return v === undefined ? {} : { newValue: v }; };
  for (const page of pairing.added) {
    found.push({ order: page, card: { type: 'Added', label: 'Page added', contentType: 'Page', significance: 'Major', location: { kind: 'page', page }, ...newValue(page) } });
  }
  for (const p of pairing.pairs) {
    if (!p.moved) continue;
    found.push({ order: p.new, card: {
      type: 'Modified', label: 'Page moved', contentType: 'Page', significance: 'Major',
      location: { kind: 'page', page: p.new }, oldLocation: { kind: 'page', page: p.old }, ...oldValue(p.old), ...newValue(p.new),
    } });
  }
  // A removed page goes where it was: after the new page paired with the old page before it.
  const newOf = new Map(pairing.pairs.map((p) => [p.old, p.new]));
  for (const page of pairing.removed) {
    let before = 0;
    for (let k = page - 1; k >= 1 && !before; k--) before = newOf.get(k) ?? 0;
    found.push({ order: before + 0.5, card: { type: 'Removed', label: 'Page removed', contentType: 'Page', significance: 'Major', location: { kind: 'page', page }, ...oldValue(page) } });
  }
  return found.sort((x, y) => x.order - y.order).map((f) => f.card);
}
