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
// 4. Inside each gap between paired runs, the pages left over are paired by
//    the Jaccard index of their sets of 3-word shingles, best pair first, at
//    SAME_PAGE or more. A pair that crosses another pair of the same gap is
//    out of order, so it is a move too.
// 5. A page still without a partner is Page added or Page removed: one card,
//    its paragraphs not listed (SPEC 3.5).

import type { ChangeCard } from '../model/change.ts';
import type { Block } from '../model/document.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import { hash64 } from '../readers/pdf/hash.ts';
import { align } from './align.ts';
import { normalizeText, type CompareOptions } from './options.ts';
import { isTextBlock, textOf } from './text.ts';

/** The share of shingles two pages need in common to be the same page edited (decision 133). */
export const SAME_PAGE = 0.5;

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

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const s of a) if (b.has(s)) common++;
  return common / (a.size + b.size - common);
}

/** The pairs that keep their order: the longest run increasing in both files. The others crossed. */
function inOrder(pairs: readonly (readonly [number, number])[]): Set<number> {
  const sorted = pairs.map((p, k) => [p[0], p[1], k] as const).sort((x, y) => x[0] - y[0]);
  const best: number[] = [];
  const before: number[] = [];
  for (let k = 0; k < sorted.length; k++) {
    before[k] = -1;
    best[k] = 1;
    for (let j = 0; j < k; j++) {
      if (sorted[j]![1] < sorted[k]![1] && best[j]! + 1 > best[k]!) { best[k] = best[j]! + 1; before[k] = j; }
    }
  }
  const kept = new Set<number>();
  let at = best.reduce((m, v, k) => (v > best[m]! ? k : m), 0);
  while (sorted.length && at >= 0) { kept.add(sorted[at]![2]); at = before[at]!; }
  return kept;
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
  const leftNew = new Map<string, Keyed[]>();
  for (const p of gaps.flatMap((g) => g.new)) (leftNew.get(p.key) ?? leftNew.set(p.key, []).get(p.key)!).push(p);
  for (const from of gaps.flatMap((g) => g.old)) {
    const to = leftNew.get(from.key)?.shift();
    if (to) pair(from, to, true);
  }

  // 4. Edited pages inside a gap: the most alike first.
  for (const g of gaps) {
    const olds = g.old.filter((p) => !pairedOld.has(p) && p.words.length);
    const news = g.new.filter((p) => !pairedNew.has(p) && p.words.length);
    if (!olds.length || !news.length) continue;
    const sets = new Map([...olds, ...news].map((p) => [p, shingles(p.words)] as const));
    const scored = olds.flatMap((from) => news.map((to) => ({ from, to, score: jaccard(sets.get(from)!, sets.get(to)!) })))
      .filter((s) => s.score >= SAME_PAGE)
      .sort((x, y) => y.score - x.score || x.from.number - y.from.number || x.to.number - y.to.number);
    const found: { from: Keyed; to: Keyed }[] = [];
    for (const { from, to } of scored) {
      if (found.some((f) => f.from === from || f.to === to)) continue;
      found.push({ from, to });
    }
    const kept = inOrder(found.map((f) => [f.from.number, f.to.number] as const));
    found.forEach((f, k) => pair(f.from, f.to, !kept.has(k)));
  }

  return {
    pairs: pairs.sort((x, y) => x.new - y.new),
    added: b.filter((p) => !pairedNew.has(p)).map((p) => p.number),
    removed: a.filter((p) => !pairedOld.has(p)).map((p) => p.number),
  };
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
