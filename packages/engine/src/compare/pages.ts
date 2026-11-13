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
// 4. Inside each gap between paired runs, the pages left over:
//    (a) the same number on both sides: paired in order, as edited pages
//        (no page card; their paragraphs are compared as text);
//    (b) otherwise, pages of MIN_WORDS words or more are paired best first
//        by containment (the share of a page's 3-word shingles found in the
//        other page, the larger of the two ways), at FOUND or more, keeping
//        only pairs that keep their order. Shorter pages have too few
//        shingles to trust, so a pair with a page of fewer than MIN_WORDS
//        words (both with text) is scored by shared words instead: 2 x
//        shared words / (words in A + words in B), each page's words counted
//        once, lowercase, without punctuation at either end; best first, after the containment pairs, at
//        SHARED_WORDS or more. Pairs that cross another pair of the gap are
//        dropped. A page still without a partner is Page added or Page
//        removed, unless it has MIN_WORDS words or more and its text is
//        mostly found (containment FOUND or more) on the other file's pages
//        left over after 3: then it is reflowed or edited text, with no page
//        card, its paragraphs compared as text (decision 76).
//    An added or removed page is one card, its paragraphs not listed
//    (SPEC 3.5).

import type { ChangeCard } from '../model/change.ts';
import type { Block } from '../model/document.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import { hash64 } from '../readers/pdf/hash.ts';
import { align } from './align.ts';
import { normalizeText, type CompareOptions } from './options.ts';
import { isTextBlock, textOf } from './text.ts';
import type { Box } from '../model/file.ts';

/**
 * Containment at which a page's text counts as found (decision 133). Measured on 30-page pairs: reflowed pages 0.984
 * or more, truly added or removed pages 0.044 or less (Part C2, 2026-11-04).
 */
export const FOUND = 0.5;
/** Pages with fewer words are not measured by containment (decision 133). */
export const MIN_WORDS = 15;
/** Share of shared words at which a pair with a short page is the same page edited (decision 133, Part C2 T1). */
export const SHARED_WORDS = 0.5;

/** What pairing needs of a page. */
export type PageKeys = Pick<PageFingerprint, 'number' | 'text' | 'thumbnail' | 'images'>;

export interface PagePair {
  readonly old: number;
  readonly new: number;
  /** Equal pages paired out of order: a Page moved card. Edited pages are always paired in order. */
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

/**
 * Each page's key: the text it is paired by. A page that was read from a scan is paired by
 * the text it was read from (decision 20): two scans of one page have two pictures, so the
 * picture cannot pair them. A page that was not read is paired as it always was: by its own
 * text, or by its picture when it has no text.
 */
function keyed(pages: readonly PageKeys[], options: CompareOptions, readings?: PageReadings): Keyed[] {
  return pages.map((p) => {
    const read = readings?.get(p.number);
    const text = normalizeText(read?.scanned ? read.text : p.text, options).trim();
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

/**
 * 2 x shared words / (words in A + words in B), each page's words counted once, lowercase, without punctuation at
 * either end ("week." is "week"; Part C2 round 3); 0 when both have none.
 */
export function sharedWords(a: readonly string[], b: readonly string[]): number {
  const words = (list: readonly string[]) => new Set(list.map((w) => w.toLowerCase().replace(/^\p{P}+|\p{P}+$/gu, '')).filter(Boolean));
  const x = words(a);
  const y = words(b);
  if (!x.size && !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return (2 * shared) / (x.size + y.size);
}

/** The share of a page's shingles found in any of the other sets; 0 for a page with no text. */
export function containment(page: ReadonlySet<string>, other: readonly ReadonlySet<string>[]): number {
  if (!page.size) return 0;
  let found = 0;
  for (const s of page) if (other.some((o) => o.has(s))) found++;
  return found / page.size;
}

/**
 * What the page pairing needs of a page that was read from a scan (Stage 7 Part D, decision 20):
 * the text the page was read from. A page that was read is paired by that text, not by the
 * picture of the page: two scans of one page have two pictures.
 */
export interface PageReading {
  /** The page was read from a picture of a page: it is paired by the text it was read from. */
  readonly scanned: boolean;
  /** The text the page was read from: the words of the page, as the reader gave them. */
  readonly text: string;
}

/** The pages of a document, by their number. */
export type PageReadings = ReadonlyMap<number, PageReading>;

export function pairPages(
  oldPages: readonly PageKeys[], newPages: readonly PageKeys[], options: CompareOptions = {},
  read?: { readonly old: PageReadings; readonly new: PageReadings },
): PagePairing {
  const a = keyed(oldPages, options, read?.old);
  const b = keyed(newPages, options, read?.new);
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

  // 4. Pages left over, gap by gap.
  const leftOld = a.filter((p) => !pairedOld.has(p));
  const leftNew = b.filter((p) => !pairedNew.has(p));
  const measured = (p: Keyed) => p.words.length >= MIN_WORDS;
  const sets = new Map([...leftOld, ...leftNew].filter(measured).map((p) => [p, shingles(p.words)] as const));
  for (const g of gaps) {
    const olds = g.old.filter((p) => !pairedOld.has(p));
    const news = g.new.filter((p) => !pairedNew.has(p));
    if (!olds.length || !news.length) continue;
    if (olds.length === news.length) {
      olds.forEach((from, k) => pair(from, news[k]!, false));
      continue;
    }
    const best = (x: { score: number; from: Keyed; to: Keyed }, y: { score: number; from: Keyed; to: Keyed }) =>
      y.score - x.score || x.from.number - y.from.number || x.to.number - y.to.number;
    const scored = olds.filter(measured).flatMap((from) => news.filter(measured).map((to) => ({
      from, to, score: Math.max(containment(sets.get(from)!, [sets.get(to)!]), containment(sets.get(to)!, [sets.get(from)!])),
    }))).filter((x) => x.score >= FOUND).sort(best);
    // Short pages: by shared words, after the containment pairs.
    const short = olds.flatMap((from) => news.filter((to) => from.words.length && to.words.length && (!measured(from) || !measured(to)))
      .map((to) => ({ from, to, score: sharedWords(from.words, to.words) }))).filter((x) => x.score >= SHARED_WORDS).sort(best);
    const found: { from: Keyed; to: Keyed }[] = [];
    for (const { from, to } of [...scored, ...short]) if (!found.some((f) => f.from === from || f.to === to)) found.push({ from, to });
    const kept = inOrder(found.map((f) => [f.from.number, f.to.number] as const));
    found.forEach((f, k) => { if (kept.has(k)) pair(f.from, f.to, false); });
  }
  const lost = (page: Keyed, other: readonly Keyed[]) =>
    !measured(page) || containment(sets.get(page)!, other.filter(measured).map((p) => sets.get(p)!)) < FOUND;
  const added = b.filter((p) => !pairedNew.has(p) && lost(p, leftOld)).map((p) => p.number);
  const removed = a.filter((p) => !pairedOld.has(p) && lost(p, leftNew)).map((p) => p.number);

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
  // A removed page goes where it was: after the new page paired with the old page before it, in order (a page that
  // moved is somewhere else now: Part C2 T5).
  const newOf = new Map(pairing.pairs.filter((p) => !p.moved).map((p) => [p.old, p.new]));
  for (const page of pairing.removed) {
    let before = 0;
    for (let k = page - 1; k >= 1 && !before; k--) before = newOf.get(k) ?? 0;
    found.push({ order: before + 0.5, card: { type: 'Removed', label: 'Page removed', contentType: 'Page', significance: 'Major', location: { kind: 'page', page }, ...oldValue(page) } });
  }
  return found.sort((x, y) => x.order - y.order).map((f) => f.card);
}

/**
 * What the page views of a PDF result need beside the cards (Part F, SPEC decision 148): the page list, and the box of
 * each image card, by its index in the result's changes, in pixels of the page drawn at 150 dpi. Never part of a card.
 */
export interface PdfPageMap {
  readonly rows: readonly PageRow[];
  readonly boxes: readonly { readonly card: number; readonly side: 'old' | 'new'; readonly page: number; readonly box: Box }[];
}

/** One entry of the page views' page list (Stage 6 Part F, SPEC decision 148): a page of each file, or of one only. */
export interface PageRow {
  readonly old?: number;
  readonly new?: number;
  /** Paired out of order: a Page moved card. */
  readonly moved?: boolean;
}

/**
 * The page list of the page views: every new page in order with the old page paired with it, and every old page with
 * no partner where it was, by the rule of the Page removed card (after the new page paired with the old page before it).
 * Without a pairing (identical files) the pages are paired in order.
 */
export function pageRows(pairing: PagePairing | undefined, oldCount: number, newCount: number): PageRow[] {
  if (!pairing) return Array.from({ length: Math.max(oldCount, newCount) }, (_, k) => ({ ...(k < oldCount ? { old: k + 1 } : {}), ...(k < newCount ? { new: k + 1 } : {}) }));
  const byNew = new Map(pairing.pairs.map((p) => [p.new, p]));
  const found: { order: number; row: PageRow }[] = [];
  for (let page = 1; page <= newCount; page++) {
    const pair = byNew.get(page);
    found.push({ order: page, row: pair ? { old: pair.old, new: page, ...(pair.moved ? { moved: true } : {}) } : { new: page } });
  }
  const paired = new Set(pairing.pairs.map((p) => p.old));
  const newOf = new Map(pairing.pairs.filter((p) => !p.moved).map((p) => [p.old, p.new]));
  for (let page = 1; page <= oldCount; page++) {
    if (paired.has(page)) continue;
    let before = 0;
    for (let k = page - 1; k >= 1 && !before; k--) before = newOf.get(k) ?? 0;
    found.push({ order: before + 0.5 + page / (oldCount + 1) / 2, row: { old: page } });
  }
  return found.sort((x, y) => x.order - y.order).map((f) => f.row);
}
