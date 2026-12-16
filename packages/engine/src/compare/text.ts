// The text comparer (ROADMAP Stage 3): lines up the paragraphs of two
// documents and writes a change card for every difference.
//
// 1. Paragraphs that match exactly, in order, are anchors (longest common
//    subsequence). Everything between two anchors is a gap.
// 2. A paragraph missing on one side and present unchanged elsewhere on the
//    other is one Paragraph moved, never a removal plus an addition (DOC-3).
// 3. Inside a gap, an old and a new paragraph that share at least half the
//    words of the longer one are the same paragraph edited: one Text changed
//    with a word diff (DOC-2).
// 4. The same test across two different gaps means the paragraph moved and
//    was edited: one Paragraph moved plus one Text changed at the new place,
//    sharing a group (SPEC "Stage 3 decisions"), never a removal plus an
//    addition.
// 5. Whatever is left is Paragraph removed or Paragraph added.
//
// Steps 1, 3 and 4 have fast versions for long files. SIMPLE holds the plain
// versions they must agree with, and the tests check that they do.
//
// Headings and list items go through the same steps as paragraphs (Stage 4).
// The card names the kind of block: Heading moved, List item changed and so
// on (3.1). Two blocks lined up as the same block are also checked for a
// different kind of block (Style changed) and different formatting on the
// same words (Formatting changed), both 3.2; see styleAndFormatting.
// Plain text has paragraphs only, so its cards are exactly the Stage 3 ones
// (txt-golden.test.ts).
//
// Tables (Stage 4) are lined up with the other blocks, keyed by their cells'
// text, so an unchanged table is an anchor. They never take part in the
// paragraph steps 2 to 4: a table is never matched with a paragraph, and
// never reported as moved (decision 55). In a gap, tables are paired by
// sameTable and their rows compared by tables.ts; the rest are Table removed
// and Table added.

import type { BlockStyle, ChangeCard, FormattingProperty, GroupId, Marker, WordPart } from '../model/change.ts';
import type { Block, DocumentModel, Heading, ListItem, Paragraph, RunFormat, Table, TextRun } from '../model/document.ts';
import type { LocationOfKind } from '../model/location.ts';
import type { Box } from '../model/file.ts';
import { READING_CUTOFFS } from '../model/limits.ts';
import { normalizeText, onlyMinorDifferences, lettersOf, type CompareOptions } from './options.ts';
import { changedWords, diffWords, lookAlike, tokenize } from './words.ts';
import { align, alignSimple } from './align.ts';
import type { PagePairing } from './pages.ts';
import { compareTableRows, sameTable, tableText } from './tables.ts';
import { alignedOldText, comparedText } from './headers.ts';
import { withRef } from './refs.ts';

export interface Progress {
  /** 0 to 1. */
  (fraction: number): void;
}

/**
 * Share of the longer paragraph's words the two must have in common to count
 * as one edited paragraph (SPEC "Stage 3 decisions").
 */
const SAME_PARAGRAPH = 0.5;

/** The blocks the text comparer lines up: everything with words in the main story. */
export type TextBlock = Paragraph | Heading | ListItem;
export const isTextBlock = (b: Block): b is TextBlock => b.kind === 'paragraph' || b.kind === 'heading' || b.kind === 'listItem';

/** The word a card uses for a kind of block (3.1): "Heading moved", "List item added". */
const NOUN = { paragraph: 'Paragraph', heading: 'Heading', listItem: 'List item' } as const;

export const styleOf = (b: TextBlock): BlockStyle =>
  b.kind === 'heading' ? `Heading ${b.level}` : NOUN[b.kind];

/** A block's words, as one string. A page field shows what the file shows. */
export const textOf = (b: TextBlock): string => b.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');

interface Para {
  readonly block: TextBlock | Table;
  /** Tables only: the table's number in its file, counted from 1 ("Table 2"). */
  readonly tableNumber?: number;
  readonly index: number;
  readonly text: string;
  readonly key: string;
  /** The text's letters: the same text with every space taken out (decision 17). */
  readonly letters: string;
  readonly line: number;
  /** How often each word appears, as the switches see them, and how many words there are. */
  readonly words: ReadonlyMap<string, number>;
  readonly wordCount: number;
  /** The words as numbers, rarest first across both files. Repeats count separately. Used by matcher. */
  ranks: Int32Array;
}

function countWords(key: string): { words: Map<string, number>; wordCount: number } {
  const words = new Map<string, number>();
  let wordCount = 0;
  for (const t of tokenize(key)) {
    if (!/[\p{L}\p{N}]/u.test(t)) continue;
    const w = t.toLocaleLowerCase('en');
    words.set(w, (words.get(w) ?? 0) + 1);
    wordCount++;
  }
  return { words, wordCount };
}

/** The key a text block or table is lined up by: the same key is the same block (step 1). */
export function blockKey(block: TextBlock | Table, options: CompareOptions): string {
  // The prefix keeps a table from ever matching a paragraph with the same words.
  if (block.kind === 'table') return `\u0000table\u0000${normalizeText(tableText(block), options)}`;
  // A page field is compared as a field, never by the number it shows (decision 56).
  return normalizeText(comparedText(block.inlines), options);
}

function paragraphs(story: readonly Block[], options: CompareOptions): Para[] {
  let tables = 0;
  return story
    .filter((b): b is TextBlock | Table => isTextBlock(b) || b.kind === 'table')
    .map((block, index) => {
      if (block.kind === 'table') {
        const text = tableText(block);
        const key = blockKey(block, options);
        return { block, tableNumber: ++tables, index, text, key, letters: lettersOf(text, options), line: block.placement.line ?? 0, words: new Map(), wordCount: 0, ranks: new Int32Array(0) };
      }
      const text = textOf(block);
      const key = blockKey(block, options);
      return { block, index, text, key, letters: lettersOf(text, options), line: block.placement.line ?? 0, ...countWords(key), ranks: new Int32Array(0) };
    });
}

const isTable = (p: Para): p is Para & { block: Table; tableNumber: number } => p.block.kind === 'table';
const text = (p: Para) => p.block as TextBlock;

/**
 * Number every word of both files, rarest first, and store each paragraph's
 * words in that order. A repeated word is numbered once per repeat ("a" twice
 * is "a#0" and "a#1"), so the words two paragraphs share are plain set overlap.
 */
function rankWords(paras: readonly Para[]): void {
  const tokens = (p: Para) => {
    const out: string[] = [];
    for (const [w, n] of p.words) for (let k = 0; k < n; k++) out.push(`${w}#${k}`);
    return out;
  };
  const all = paras.map(tokens);
  const frequency = new Map<string, number>();
  for (const ts of all) for (const t of ts) frequency.set(t, (frequency.get(t) ?? 0) + 1);
  const rank = new Map(
    [...frequency]
      .sort(([x, fx], [y, fy]) => fx - fy || (x < y ? -1 : x > y ? 1 : 0))
      .map(([t], r) => [t, r] as const),
  );
  paras.forEach((p, k) => { p.ranks = Int32Array.from(all[k]!, (t) => rank.get(t)!).sort(); });
}

/** Words in common over the longer paragraph's word count, as the switches see them. */
function similarity(a: Para, b: Para): number {
  const longer = Math.max(a.wordCount, b.wordCount);
  if (longer === 0) return 1;
  // The words in common can never be more than the shorter paragraph has.
  if (Math.min(a.wordCount, b.wordCount) < SAME_PARAGRAPH * longer) return 0;
  let common = 0;
  for (const [w, n] of a.words) common += Math.min(n, b.words.get(w) ?? 0);
  return common / longer;
}

type InDocument = LocationOfKind<'page' | 'line' | 'underHeading' | 'startOfDocument'>;

/**
 * Where a block is, in the SPEC section 5 form for its format: the page when
 * known (PDF, Word), else the line (TXT, Markdown), else the nearest heading
 * above (Word without pages), else the start of the document (Word, no
 * heading above: Stage 4 decision 39).
 */
function line(p: Para): InDocument {
  const { page, line: at, underHeading } = p.block.placement;
  if (page !== undefined) return { kind: 'page', page };
  if (at !== undefined) return { kind: 'line', line: p.line };
  if (underHeading !== undefined) return { kind: 'underHeading', heading: underHeading };
  return { kind: 'startOfDocument' };
}

interface Gap { old: Para[]; new: Para[]; position: number }

/** Words in common two paragraphs need to be the same paragraph. */
const needed = (x: number, y: number) => Math.ceil(SAME_PARAGRAPH * Math.max(x, y));

/** How many common words the prefix test asks for. Any value is exact; this one is fastest on long files. */
const SHARED_IN_PREFIX = 3;

/**
 * Finds the most similar candidate that is similar enough to be the same
 * paragraph, if any. Scoring every pair is too slow for long files, so only
 * candidates that pass three tests are scored (prefix and positional
 * filtering, as in PPJoin). None of them can turn away a candidate with enough
 * words in common, so the answer is always the one matcherSimple gives:
 * - Length: the shorter paragraph must have at least as many words as are needed.
 * - Prefix: with every paragraph's words sorted rarest first, two paragraphs
 *   with enough words in common always share their first SHARED_IN_PREFIX
 *   common words (or all of them, if fewer are needed) among the first few.
 *   Each of those words comes before the rest of the common words, so it
 *   sits no later than "words minus words needed plus SHARED_IN_PREFIX".
 * - Position: where they first share a word, the words left after it in
 *   either paragraph must still be enough to make up the rest.
 */
function matcher(candidates: readonly Para[]) {
  const prefixLength = (n: number) => Math.min(n, n - Math.ceil(SAME_PARAGRAPH * n) + SHARED_IN_PREFIX);

  // For each word, the candidates with it in their prefix: (candidate, position, word count).
  const building = new Map<number, number[]>();
  const empty: number[] = [];
  candidates.forEach((p, at) => {
    if (p.wordCount === 0) { empty.push(at); return; }
    for (let position = 0; position < prefixLength(p.wordCount); position++) {
      const r = p.ranks[position]!;
      const list = building.get(r);
      if (list) list.push(at, position, p.wordCount);
      else building.set(r, [at, position, p.wordCount]);
    }
  });
  // Sorted by word count, so a scan can skip lengths the length test rules out, in typed arrays.
  const postings = new Map<number, Int32Array>();
  for (const [r, list] of building) {
    const order = Array.from({ length: list.length / 3 }, (_, k) => k).sort((p, q) => list[3 * p + 2]! - list[3 * q + 2]! || p - q);
    postings.set(r, Int32Array.from(order.flatMap((k) => [list[3 * k]!, list[3 * k + 1]!, list[3 * k + 2]!])));
  }

  const shared = new Int32Array(candidates.length);
  const touched = new Int32Array(candidates.length);
  const passed = new Int32Array(candidates.length);
  const sizes = new Int32Array(2);
  return (from: Para, taken: ReadonlySet<Para>, skip: (to: Para) => boolean = () => false): Para | undefined => {
    if (from.wordCount === 0) return mostSimilar(from, empty.map((at) => candidates[at]!), taken, skip);
    const x = from.wordCount;
    const words = from.ranks;
    sizes.fill(0);
    for (let i = 0; i < prefixLength(x); i++) {
      const list = postings.get(words[i]!);
      if (list) scan(list, x, i, shared, touched, passed, sizes);
    }
    // Score what is left, in reading order, exactly as mostSimilar would.
    let best: Para | undefined;
    let bestScore = SAME_PARAGRAPH;
    for (const at of [...passed.subarray(0, sizes[1])].sort((p, q) => candidates[p]!.index - candidates[q]!.index)) {
      const to = candidates[at]!;
      if (shared[at] === PRUNED || taken.has(to) || skip(to)) continue;
      const common = commonWords(words, to.ranks, needed(x, to.wordCount));
      const score = common / Math.max(x, to.wordCount);
      if (score >= bestScore) { best = to; bestScore = score; }
    }
    for (let k = 0; k < sizes[0]!; k++) shared[touched[k]!] = 0;
    return best;
  };
}

const PRUNED = -1;

/**
 * One step of matcher's scan: the candidates sharing the word at position i
 * of a paragraph with x words. `shared` counts the words each candidate
 * shares so far, or is PRUNED once the length or position test rules it out.
 * Candidates seen for the first time are added to `touched`, and those
 * reaching the prefix test's count to `passed`; `sizes` holds both lengths.
 * Kept as a plain function over typed arrays because it runs most often.
 */
function scan(
  list: Int32Array, x: number, i: number, shared: Int32Array, touched: Int32Array, passed: Int32Array, sizes: Int32Array,
): void {
  // The length test passes for word counts from ceil(SAME_PARAGRAPH * x) to x / SAME_PARAGRAPH. Find the first.
  const shortest = Math.ceil(SAME_PARAGRAPH * x);
  const longest = x / SAME_PARAGRAPH;
  let lo = 0;
  let hi = list.length / 3;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[3 * mid + 2]! < shortest) lo = mid + 1;
    else hi = mid;
  }
  for (let e = 3 * lo; e < list.length && list[e + 2]! <= longest; e += 3) {
    const at = list[e]!;
    const count = shared[at]!;
    if (count === PRUNED) continue;
    if (count === 0) touched[sizes[0]!++] = at;
    const y = list[e + 2]!;
    const need = Math.ceil(SAME_PARAGRAPH * (x > y ? x : y));
    const left = x - i < y - list[e + 1]! ? x - i : y - list[e + 1]!;
    if ((x < y ? x : y) < need || count + left < need) { shared[at] = PRUNED; continue; }
    shared[at] = count + 1;
    if (count + 1 === (need < SHARED_IN_PREFIX ? need : SHARED_IN_PREFIX)) passed[sizes[1]!++] = at;
  }
}

/**
 * Words two sorted word lists share, or 0 as soon as they cannot reach `need`.
 * 0 is always below SAME_PARAGRAPH, so stopping early never changes the choice.
 */
function commonWords(a: Int32Array, b: Int32Array, need: number): number {
  let i = 0;
  let j = 0;
  let common = 0;
  while (i < a.length && j < b.length) {
    if (common + Math.min(a.length - i, b.length - j) < need) return 0;
    if (a[i] === b[j]) { common++; i++; j++; }
    else if (a[i]! < b[j]!) i++;
    else j++;
  }
  return common >= need ? common : 0;
}

/** The most similar candidate at or over SAME_PARAGRAPH, the last one on a tie. */
function mostSimilar(from: Para, candidates: readonly Para[], taken: ReadonlySet<Para>, skip: (to: Para) => boolean): Para | undefined {
  let best: Para | undefined;
  let bestScore = SAME_PARAGRAPH;
  for (const to of candidates) {
    if (taken.has(to) || skip(to)) continue;
    const score = similarity(from, to);
    if (score >= bestScore) { best = to; bestScore = score; }
  }
  return best;
}

/** The plain version of matcher: scores every candidate. */
function matcherSimple(candidates: readonly Para[]): ReturnType<typeof matcher> {
  return (from, taken, skip = () => false) => mostSimilar(from, candidates, taken, skip);
}

export interface Algorithms {
  readonly align: typeof align;
  readonly matcher: typeof matcher;
}

const FAST: Algorithms = { align, matcher };

/** The plain versions, for tests only. */
export const SIMPLE: Algorithms = { align: alignSimple, matcher: matcherSimple };

const CHANGED = { paragraph: 'Text changed', heading: 'Heading changed', listItem: 'List item changed' } as const;

/**
 * The code family (Stage 12 Part D): a file read by the line reader has one block per
 * line, so a change names the line it is on and not a paragraph (the owner's answer of
 * 2026-11-24, question 12.3). The three labels are the ones the owner named.
 */
const LINE_CHANGED = 'Line changed';
const LINE_ADDED = 'Line added';
const LINE_REMOVED = 'Line removed';

/** Whether the two documents are read line by line (the code family). */
const isLineDocument = (doc: DocumentModel): boolean => doc.format === 'code';

/**
 * The markers of a card (SPEC 3.10): "Read from a scan" when the change came from a reading,
 * that is, when the words of one of the two sides were read from a picture of a page (Stage 7
 * Part C, decision 10).
 */
function markersOf(from: Para | undefined, to: Para | undefined): { readonly markers?: readonly Marker[] } {
  const scanned = (p: Para | undefined) => p !== undefined && p.block.placement.readFromScan === true;
  return scanned(from) || scanned(to) ? { markers: ['Read from a scan'] } : {};
}

// ---------------------------------------------------------------- the reading's markers

/** A word of a block, with the confidence and the box the reader gave it. */
interface ReadWord {
  readonly text: string;
  readonly confidence?: number;
  readonly box?: Box;
  readonly dropped?: boolean;
}

/** The words of a block: a block read from a scan holds one word each, a digital block one run. */
const readWords = (block: TextBlock): readonly ReadWord[] =>
  block.inlines.flatMap((inline) => inline.kind === 'text'
    ? [{
      text: inline.text,
      ...(inline.confidence === undefined ? {} : { confidence: inline.confidence }),
      ...(inline.box ? { box: inline.box } : {}),
      ...(inline.dropped ? { dropped: true } : {}),
    }]
    : []);

/** The words of a block that hold each of its tokens: a word's punctuation is a token of its own. */
function wordsByToken(words: readonly ReadWord[]): Map<string, readonly ReadWord[]> {
  const out = new Map<string, ReadWord[]>();
  for (const word of words) {
    for (const token of tokenize(word.text)) {
      if (/^\s+$/u.test(token)) continue;
      const list = out.get(token);
      if (list) list.push(word);
      else out.set(token, [word]);
    }
  }
  return out;
}

/** Two boxes are the same place when they overlap. */
const boxesOverlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The words of a block that a changed word touches. The word is one of the block's words, or
 * - when the reading lost the spaces between words - several of them joined: the words whose
 * letters are in it.
 */
function wordsTouched(words: readonly ReadWord[], byToken: ReadonlyMap<string, readonly ReadWord[]>, token: string): readonly ReadWord[] {
  const exact = byToken.get(token);
  if (exact) return exact;
  const letters = token.replace(/[^\p{L}\p{N}]/gu, '');
  if (letters.length < 2) return [];
  return words.filter((word) => {
    const own = word.text.replace(/[^\p{L}\p{N}]/gu, '');
    return own.length > 1 && letters.includes(own);
  });
}

/**
 * Whether a change touches a word the reader was not sure of (Stage 7 Part D, decision 16):
 * a word read with less confidence than the cut-off, or a place where a word was dropped on
 * either side. The change may be the reader's fault, so the card is marked "Unsure".
 */
function touchesUnsure(from: Para, to: Para, parts: readonly WordPart[]): boolean {
  if (isTable(from) || isTable(to)) return false;
  const oldWords = readWords(text(from));
  const newWords = readWords(text(to));
  const oldByToken = wordsByToken(oldWords);
  const newByToken = wordsByToken(newWords);
  const removed = changedWords(parts, 'removed').flatMap((token) => wordsTouched(oldWords, oldByToken, token));
  const added = changedWords(parts, 'added').flatMap((token) => wordsTouched(newWords, newByToken, token));
  // A word the reader was not sure of.
  if ([...removed, ...added].some((word) => (word.confidence ?? 1) < READING_CUTOFFS.unsureBelow)) return true;
  // A place where a word was dropped: the word is not in the text, but it is on the page.
  const droppedOld = oldWords.filter((word) => word.dropped);
  const droppedNew = newWords.filter((word) => word.dropped);
  if (droppedOld.some((word) => word.box && added.some((other) => other.box && boxesOverlap(word.box!, other.box!)))) return true;
  if (droppedNew.some((word) => word.box && removed.some((other) => other.box && boxesOverlap(word.box!, other.box!)))) return true;
  return false;
}

/**
 * The markers of a text change: "Read from a scan" when the change came from a reading, and
 * "Unsure" when it touches a word the reader was not sure of (decision 16).
 */
function markersOfChange(from: Para, to: Para, parts: readonly WordPart[]): { readonly markers?: readonly Marker[] } {
  const scanned = from.block.placement.readFromScan === true || to.block.placement.readFromScan === true;
  if (!scanned) return {};
  const markers: Marker[] = ['Read from a scan'];
  if (touchesUnsure(from, to, parts)) markers.push('Unsure');
  return { markers };
}

/**
 * The markers of a block that is added or removed as a whole: "Read from a scan" when it was
 * read from a picture of a page, and "Unsure" when it touches a word the reader was not sure
 * of (decision 16): a word read with less confidence than the cut-off, or a place where a word
 * was dropped.
 */
function markersOfBlock(p: Para): { readonly markers?: readonly Marker[] } {
  if (isTable(p) || p.block.placement.readFromScan !== true) return {};
  const words = readWords(text(p));
  const unsure = words.some((word) => word.dropped || (word.confidence ?? 1) < READING_CUTOFFS.unsureBelow);
  return { markers: unsure ? ['Read from a scan', 'Unsure'] : ['Read from a scan'] };
}

/**
 * Whether a block is one the reader emptied: every word of it was dropped (decision 16), so
 * it has no text. It is not a change of its own.
 */
function droppedAway(p: Para): boolean {
  if (isTable(p) || p.block.placement.readFromScan !== true) return false;
  return !textOf(text(p)).trim();
}

/**
 * Whether two blocks are the same text: both read from a scan, and their texts differ only
 * by characters a reader confuses (Stage 7 Part D, decision 19). Such a difference is not
 * reported: `O` against `0` is no change, but a digit against another digit is, and so is
 * 1.50 against 150.
 */
function sameByLookAlike(from: Para, to: Para): boolean {
  if (isTable(from) || isTable(to)) return false;
  if (from.block.placement.readFromScan !== true || to.block.placement.readFromScan !== true) return false;
  return lookAlike(textOf(text(from)), textOf(text(to)));
}

// ---------------------------------------------------------------- the split rule (decision 18)

/**
 * Two paragraphs of one side joined into one (Stage 7 Part D, decision 18): the words of both,
 * with a space between them, and the place of the first.
 */
function joinedPara(from: Para, to: Para, options: CompareOptions): Para {
  const first = text(from).inlines;
  const second = text(to).inlines;
  const last = first[first.length - 1];
  const head = second[0];
  const space = last && head && last.kind === 'text' && head.kind === 'text'
    && !last.text.endsWith(' ') && !head.text.startsWith(' ')
    ? [{ kind: 'text' as const, text: ' ', format: last.format }]
    : [];
  const block = { ...text(from), inlines: [...first, ...space, ...second] };
  const joined = textOf(block);
  const key = blockKey(block, options);
  return {
    block, index: from.index, text: joined, key, letters: lettersOf(joined, options), line: from.line,
    ...countWords(key), ranks: new Int32Array(0),
  };
}

/**
 * Whether two neighbouring paragraphs of one side are one paragraph that the other side kept
 * whole (Stage 7 Part D, decision 18): the two joined are the same as one paragraph on the
 * other side. The same letters, or the joined fits the other side better by words than either
 * of its parts does.
 */
function isOneParagraph(
  first: Para, next: Para, other: readonly Para[], letters: ReadonlySet<string>, options: CompareOptions,
): boolean {
  const joined = joinedPara(first, next, options);
  // The same letters (decision 17's rule): the two joined are the paragraph on the other side.
  if (letters.has(joined.letters)) return true;
  // The best match by words: the joined must fit the other side better than its parts do, or
  // two paragraphs that happen to share words would be joined.
  let best = 0;
  let bestOfParts = 0;
  for (const p of other) {
    const together = similarity(joined, p);
    if (together > best) best = together;
    const one = similarity(first, p);
    const two = similarity(next, p);
    if (one > bestOfParts) bestOfParts = one;
    if (two > bestOfParts) bestOfParts = two;
  }
  return best >= SAME_PARAGRAPH && best > bestOfParts;
}

/**
 * The split rule (Stage 7 Part D, decision 18): a paragraph that one side split into two is
 * one paragraph again when the two joined are the same as one paragraph on the other side.
 * The same way for both sides.
 */
function joinSplits(side: readonly Para[], other: readonly Para[], options: CompareOptions): Para[] {
  const letters = new Set(other.map((p) => p.letters));
  const out: Para[] = [];
  for (let i = 0; i < side.length; i++) {
    const first = side[i]!;
    const next = side[i + 1];
    if (next && !isTable(first) && !isTable(next) && isOneParagraph(first, next, other, letters, options)) {
      out.push(joinedPara(first, next, options));
      i++;
      continue;
    }
    out.push(first);
  }
  return out;
}

/**
 * The letters rule (Stage 7 Part D, decision 17): two paragraphs whose letters are the same
 * and only the spaces differ are the same. It applies only when at least one of the two sides
 * was read from a scan: digital text against digital text compares exactly as it always did.
 */
const scannedSide = (a: readonly Para[], b: readonly Para[]): boolean =>
  a.some((p) => p.block.placement.readFromScan === true) || b.some((p) => p.block.placement.readFromScan === true);

/** The old block's text with its page fields showing the new block's numbers (decision 57). */
const oldTextFor = (from: Para, to: Para) => (isTable(from) || isTable(to) ? from.text : alignedOldText(text(from).inlines, text(to).inlines));

const textChanged = (from: Para, to: Para, options: CompareOptions, group?: GroupId, signal?: AbortSignal, lines = false): ChangeCard | undefined => {
  const oldText = oldTextFor(from, to);
  const parts = diffWords(oldText, to.text, options, signal);
  // The look-alike rule (decision 19): two texts read from scans that differ only by
  // characters a reader confuses are the same text, so there is no change to report.
  if (sameByLookAlike(from, to)) return undefined;
  if (lines) {
    // The code family (Stage 12 Part D): the card is a Line changed, and its place is
    // the line itself.
    return {
      type: 'Modified', label: LINE_CHANGED, contentType: 'Text',
      significance: onlyMinorDifferences(oldText, to.text) ? 'Minor' : 'Major',
      location: { kind: 'line', line: to.line }, oldValue: oldText, newValue: to.text,
      detail: { words: parts },
      ...markersOfChange(from, to, parts),
      ...(group ? { group } : {}),
    };
  }
  return {
    type: 'Modified', label: CHANGED[text(to).kind], contentType: 'Text',
    significance: onlyMinorDifferences(oldText, to.text) ? 'Minor' : 'Major',
    location: line(to), oldValue: oldText, newValue: to.text,
    detail: { words: parts },
    ...markersOfChange(from, to, parts),
    ...(group ? { group } : {}),
  };
};

const MOVED = { paragraph: 'Paragraph moved', heading: 'Heading moved', listItem: 'List item moved' } as const;

/**
 * The code family's move label (the owner's answer of 2026-11-26, question 12.11): a line
 * that only moved is a Line moved, with the move rule of locked decision 1 (Modified, the
 * old and the new place linked, never an add plus a remove). Prose and Markdown keep
 * "Paragraph moved" exactly as today.
 */
const LINE_MOVED = 'Line moved';

function movedCard(from: Para, to: Para, group?: GroupId, lines = false): ChangeCard {
  if (lines) {
    return {
      type: 'Modified', label: LINE_MOVED, contentType: 'Text', significance: 'Major',
      location: { kind: 'line', line: to.line }, oldLocation: { kind: 'line', line: from.line },
      oldValue: oldTextFor(from, to), newValue: to.text,
      ...markersOf(from, to),
      ...(group ? { group } : {}),
    };
  }
  return {
    type: 'Modified', label: MOVED[text(to).kind], contentType: 'Text', significance: 'Major',
    location: line(to), oldLocation: line(from), oldValue: oldTextFor(from, to), newValue: to.text,
    ...markersOf(from, to),
    ...(group ? { group } : {}),
  };
}

/**
 * The properties a run of text in a document has: the six of 3.2. A cell of a spreadsheet may name
 * two more ("number format" and "fill colour", the owner's answer 14.40), which a document's run
 * does not have, so this list stays the run's own.
 */
type RunProperty = keyof RunFormat;

const PROPERTIES: readonly RunProperty[] = ['bold', 'italic', 'underline', 'font', 'size', 'colour'];

/** A property's value as a Formatting changed card shows it (decisions 37 and 53). */
function valueOf(property: RunProperty, format: RunFormat): string {
  switch (property) {
    case 'colour': return format.colour ?? 'automatic';
    case 'size': return format.size === undefined ? 'default' : `${format.size} pt`;
    case 'font': return format.font ?? 'default';
    default: return String(format[property]);
  }
}

/** Each character's format, or undefined for characters a page field shows. */
function charFormats(block: TextBlock): (RunFormat | undefined)[] {
  return block.inlines.flatMap((i) => (i.kind === 'text' ? [...i.text].map(() => i.format) : [...i.shown].map(() => undefined)));
}

/**
 * Whether two blocks carry the same formatting: the same runs, with the same words and the same
 * format. Then no word of one is formatted differently from the other, and there is no Formatting
 * changed card to write (Stage 10 Part D: this is the check that keeps the formatting out of the
 * way of every comparison of a long document).
 */
function sameFormatting(from: Para, to: Para): boolean {
  const a = text(from).inlines;
  const b = text(to).inlines;
  if (a.length !== b.length) return false;
  for (const [k, x] of a.entries()) {
    const y = b[k]!;
    if (x.kind !== y.kind) return false;
    if (x.kind === 'text') {
      if (y.kind !== 'text' || x.text !== y.text) return false;
    } else if (y.kind === 'text' || x.shown !== y.shown) return false;
    // A page field carries no format of its own: the characters it shows are formatted like the
    // text around them (the formats below walk the characters of the text only).
    if (x.kind !== 'text') continue;
    const f = x.format;
    const g = (y as TextRun).format;
    if (!f || !g) { if (f !== g) return false; continue; }
    if (f.bold !== g.bold || f.italic !== g.italic || f.underline !== g.underline) return false;
    if (f.font !== g.font || f.size !== g.size || f.colour !== g.colour) return false;
  }
  return true;
}

/**
 * The 3.2 cards for one old block and the new block it lined up with:
 * - Style changed, once, when the kind of block differs (a heading became a
 *   paragraph, a level 2 heading became level 3).
 * - Formatting changed, once per property per stretch of words whose format
 *   differs: "deadline" turned bold is one card naming bold. Only words that
 *   are in both blocks are compared; added and removed words are the word
 *   diff's business. Formatting is Minor: it is what the formatting-only
 *   switch hides (NAV-7). A stretch also ends where the old or new value
 *   changes, so each card has one old and one new value.
 * Values (Stage 4 decision 37): Style changed, and Formatting changed for
 * bold, italic and underline, carry the block's old and new wording. For
 * font, size and colour they carry the property's own old and new values:
 * "#FF0000" or "automatic" for colour, "11 pt" for size, the font's name,
 * and "default" for a font or size the file does not set (decision 53).
 *
 * The formatting-only switch (Stage 8 plan decision 5): with it on, no
 * Formatting changed card is written. A Style changed card stays: it is Major,
 * and it is not a formatting-only change.
 */
function styleAndFormatting(from: Para, to: Para, options: CompareOptions): ChangeCard[] {
  const cards: ChangeCard[] = [];
  if (isTable(from) || isTable(to)) return cards; // formatting in cells is not reported (decision 55)
  const oldStyle = styleOf(text(from));
  const newStyle = styleOf(text(to));
  if (oldStyle !== newStyle) {
    cards.push({
      type: 'Modified', label: 'Style changed', contentType: 'Formatting', significance: 'Major',
      location: line(to), oldValue: from.text, newValue: to.text, detail: { oldStyle, newStyle },
      ...markersOf(from, to),
    });
  }
  if (options.ignoreFormatting) return cards;
  // The same runs with the same words and the same format: no word is formatted differently, so
  // there is no Formatting changed card (the check is the same one the loop below makes, without
  // the word diff and the character-by-character walk).
  if (sameFormatting(from, to)) return cards;
  const oldFormats = charFormats(text(from));
  const newFormats = charFormats(text(to));
  // Characters of the new text whose format differs from the old, per property: the old and new value.
  const differs = new Map<FormattingProperty, (readonly [string, string] | undefined)[]>(PROPERTIES.map((p) => [p, []]));
  let oi = 0;
  let ni = 0;
  for (const part of diffWords(from.text, to.text, {})) {
    const length = [...part.text].length;
    if (part.op === 'removed') { oi += length; continue; }
    if (part.op === 'added') { ni += length; continue; }
    for (let k = 0; k < length; k++, oi++, ni++) {
      const x = oldFormats[oi];
      const y = newFormats[ni];
      if (!x || !y) continue;
      for (const property of PROPERTIES) {
        if (x[property] !== y[property]) differs.get(property)![ni] = [valueOf(property, x), valueOf(property, y)];
      }
    }
  }
  const chars = [...to.text];
  for (const property of PROPERTIES) {
    const marks = differs.get(property)!;
    const same = (a: readonly [string, string] | undefined, b: readonly [string, string] | undefined) =>
      a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1];
    for (let start = 0; start < chars.length; start++) {
      const values = marks[start];
      if (!values) continue;
      let end = start;
      while (end + 1 < chars.length && same(marks[end + 1], values)) end++;
      const text = chars.slice(start, end + 1).join('').trim();
      if (text) {
        const wording = property === 'bold' || property === 'italic' || property === 'underline';
        cards.push({
          type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
          location: line(to), oldValue: wording ? from.text : values[0], newValue: wording ? to.text : values[1],
          detail: { property, text },
          ...markersOf(from, to),
        });
      }
      start = end;
    }
  }
  return cards;
}

/**
 * PDF pages paired by compare/pages.ts (Stage 6 Part C2): the blocks of an added or removed page are left out,
 * since that page is one card (SPEC 3.5), and the old blocks are put in the order of their pages' partners, so a
 * moved page is one Page moved card, not moved paragraphs. An old page in no pair (its text reflowed onto other
 * pages, decision 133) stays right after the last page before it that kept its order (Part C2 T5: ordered by its
 * own old number, it went before that page when pages were inserted earlier). Each block keeps its own index
 * (refs.ts).
 */
function onPairedPages(a: Para[], b: Para[], pages: PagePairing): [Para[], Para[]] {
  const removed = new Set(pages.removed);
  const added = new Set(pages.added);
  const newOf = new Map(pages.pairs.map((p) => [p.old, p.new]));
  const inOrder = new Set(pages.pairs.filter((p) => !p.moved).map((p) => p.old));
  const pageOf = (p: Para) => p.block.placement.page ?? 0;
  const orderOf = new Map<number, number>();
  let last = 0;
  for (const page of [...new Set(a.map(pageOf))].sort((x, y) => x - y)) {
    const partner = newOf.get(page);
    orderOf.set(page, partner ?? last);
    if (partner !== undefined && inOrder.has(page)) last = partner;
  }
  const order = (p: Para) => orderOf.get(pageOf(p))!;
  return [
    a.filter((p) => !removed.has(pageOf(p))).sort((x, y) => order(x) - order(y)), // stable: a page keeps its own order
    b.filter((p) => !added.has(pageOf(p))),
  ];
}

export function compareText(
  oldDoc: DocumentModel, newDoc: DocumentModel, options: CompareOptions = {}, progress: Progress = () => {},
  algorithms: Algorithms = FAST, pages?: PagePairing,
  /** Cards found elsewhere (Word pictures, docImages.ts), each with its place among the text blocks: sorted in. */
  extra: readonly { readonly order: number; readonly card: ChangeCard }[] = [],
  /**
   * When the comparison is stopped (a Cancel, or a newer comparison again, SPEC decision 170 (e)),
   * the long loops stop at the next block instead of at their end. The check costs a boolean read
   * per block.
   */
  signal?: AbortSignal,
): ChangeCard[] {
  let a = paragraphs(oldDoc.story, options);
  let b = paragraphs(newDoc.story, options);
  // The code family (Stage 12 Part D): one block per line, so the cards name lines.
  const lines = isLineDocument(oldDoc) || isLineDocument(newDoc);
  if (pages) [a, b] = onPairedPages(a, b, pages);
  // Stage 7 Part D: the letters rule (decision 17) and the split rule (decision 18) apply only
  // when at least one of the two sides was read from a scan. Digital text against digital text
  // compares exactly as it always did.
  const scanned = scannedSide(a, b);
  if (scanned) [a, b] = [joinSplits(a, b, options), joinSplits(b, a, options)];
  rankWords([...a, ...b].filter((p) => !isTable(p)));
  progress(0.1);

  // 1. Anchors and gaps. The paragraphs are lined up by their letters when a side was read from
  // a scan (decision 17): two paragraphs whose letters are the same and only the spaces differ
  // are the same paragraph, so they are anchors and no card is written for them.
  const keyOf = scanned ? (p: Para) => p.letters : (p: Para) => p.key;
  const gaps: Gap[] = [];
  let i = 0;
  let j = 0;
  const anchors: [Para, Para][] = [];
  for (const [oi, nj] of [...algorithms.align(a.map(keyOf), b.map(keyOf), signal), [a.length, b.length] as const]) {
    if (oi > i || nj > j) gaps.push({ old: a.slice(i, oi), new: b.slice(j, nj), position: j });
    if (oi < a.length && nj < b.length) anchors.push([a[oi]!, b[nj]!]);
    i = oi + 1;
    j = nj + 1;
  }
  progress(0.5);

  // Each card is sorted by where it shows up in the new file, and remembers its blocks (refs.ts).
  const found: { order: number; card: ChangeCard }[] = [];
  const push = (order: number, card: ChangeCard, from?: Para, to?: Para, rows: { oldRow?: number; newRow?: number } = {}) =>
    found.push({ order, card: withRef(card, { ...(from ? { old: from.index } : {}), ...(to ? { new: to.index } : {}), ...rows }) });

  // Anchors have the same words, but may differ in kind of block or formatting (3.2).
  for (const [from, to] of anchors) {
    signal?.throwIfAborted(); // the comparison can be stopped between the blocks (Stage 10 Part D)
    for (const card of styleAndFormatting(from, to, options)) push(to.index, card, from, to);
  }

  // 2. Moves: the same paragraph, unchanged, in a different place.
  const unmatchedNew = new Map<string, Para[]>();
  for (const p of gaps.flatMap((g) => g.new).filter((x) => !isTable(x))) {
    const list = unmatchedNew.get(p.key);
    if (list) list.push(p);
    else unmatchedNew.set(p.key, [p]);
  }
  const used = new Map<string, number>();
  const moved = new Set<Para>();
  for (const from of gaps.flatMap((g) => g.old).filter((x) => !isTable(x))) {
    signal?.throwIfAborted(); // the comparison can be stopped between the blocks (Stage 10 Part D)
    const n = used.get(from.key) ?? 0;
    const to = unmatchedNew.get(from.key)?.[n];
    if (!to) continue;
    used.set(from.key, n + 1);
    moved.add(from).add(to);
    const extra = styleAndFormatting(from, to, options);
    const group = extra.length ? `moved-${to.index}` as GroupId : undefined;
    push(to.index, movedCard(from, to, group, lines), from, to);
    for (const card of extra) push(to.index, { ...card, ...(group ? { group } : {}) } as ChangeCard, from, to);
  }
  progress(0.7);

  // 3. Edits: pair each old paragraph with the most similar new one in the same gap.
  const paired = new Set<Para>();
  for (const g of gaps) {
    // Tables in the same gap: the same table when sameTable says so, compared row by row.
    for (const from of g.old.filter(isTable)) {
      const to = g.new.filter(isTable).find((t) => !paired.has(t) && sameTable(from.block, t.block, options));
      if (!to) continue;
      paired.add(from).add(to);
      for (const { at, card, oldRow, newRow } of compareTableRows(from.block, to.block, from.tableNumber, to.tableNumber, options, signal).cards) {
        push(to.index + at / 1e6, card, from, to, { ...(oldRow !== undefined ? { oldRow } : {}), ...(newRow !== undefined ? { newRow } : {}) });
      }
    }
    const bestMatch = algorithms.matcher(g.new.filter((p) => !moved.has(p) && !isTable(p)));
    for (const from of g.old.filter((p) => !moved.has(p) && !isTable(p))) {
      signal?.throwIfAborted(); // the comparison can be stopped between the blocks (Stage 10 Part D)
      const to = bestMatch(from, paired);
      if (!to) continue;
      paired.add(from).add(to);
      const card = textChanged(from, to, options, undefined, signal, lines);
      if (card) push(to.index, card, from, to);
      for (const card of styleAndFormatting(from, to, options)) push(to.index, card, from, to);
    }
  }

  // 4. Moved and edited: the same test, against new paragraphs in other gaps.
  const gapOf = new Map(gaps.flatMap((g) => g.new.map((p) => [p, g] as const)));
  const leftNew = [...gapOf.keys()].filter((p) => !moved.has(p) && !paired.has(p) && !isTable(p));
  const bestElsewhere = algorithms.matcher(leftNew);
  const leftIn = new Map<Gap, number>();
  for (const p of leftNew) leftIn.set(gapOf.get(p)!, (leftIn.get(gapOf.get(p)!) ?? 0) + 1);
  for (const g of gaps) {
    // Nothing to find when every new paragraph still unmatched is in this same gap.
    if (leftNew.length === (leftIn.get(g) ?? 0)) continue;
    for (const from of g.old) {
      signal?.throwIfAborted(); // the comparison can be stopped between the blocks (Stage 10 Part D)
      if (moved.has(from) || paired.has(from) || isTable(from)) continue;
      const to = bestElsewhere(from, paired, (p) => gapOf.get(p) === g);
      if (!to) continue;
      paired.add(from).add(to);
      // Both cards describe one paragraph, so they share a group (RES-4). Display only: both still count.
      const group = `moved-${to.index}` as GroupId;
      push(to.index, movedCard(from, to, group, lines), from, to);
      const card = textChanged(from, to, options, group, signal, lines);
      if (card) push(to.index, card, from, to);
      for (const card of styleAndFormatting(from, to, options)) push(to.index, { ...card, group } as ChangeCard, from, to);
    }
  }
  progress(0.9);

  // 4b. The look-alike rule (Stage 7 Part D, decision 19): two paragraphs read from scans
  // that differ only by characters a reader confuses are the same paragraph, so there is no
  // card. The paragraphs that share no word never paired in step 3, so they are paired here.
  for (const g of gaps) {
    for (const from of g.old.filter((p) => !moved.has(p) && !paired.has(p) && !isTable(p))) {
      const to = g.new.find((p) => !moved.has(p) && !paired.has(p) && !isTable(p) && sameByLookAlike(from, p));
      if (!to) continue;
      paired.add(from).add(to);
    }
  }

  // 5. What is left was removed or added. A paragraph whose every word the reader dropped
  // (decision 16) has no text: it is not a change of its own.
  for (const g of gaps) {
    for (const p of g.old) {
      signal?.throwIfAborted(); // the comparison can be stopped between the blocks (Stage 10 Part D)
      if (moved.has(p) || paired.has(p)) continue;
      if (droppedAway(p)) continue;
      // The owner's decision of 2026-11-26 (question 12.9): an empty line that is added or
      // removed is a change, and it is Minor; Ignore spacing hides it.
      const blank = lines && p.text.trim() === '';
      if (blank && options.ignoreSpacing) continue;
      push(g.position - 0.5,
        isTable(p)
          ? { type: 'Removed', label: 'Table removed', contentType: 'Table', significance: 'Major', location: line(p), oldValue: p.text }
          : lines
            ? { type: 'Removed', label: LINE_REMOVED, contentType: 'Text', significance: blank ? 'Minor' : 'Major', location: { kind: 'line', line: p.line }, oldValue: p.text }
            : { type: 'Removed', label: `${NOUN[text(p).kind]} removed`, contentType: 'Text', significance: 'Major', location: line(p), oldValue: p.text, ...markersOfBlock(p) },
        p);
    }
    for (const p of g.new) {
      if (moved.has(p) || paired.has(p)) continue;
      if (droppedAway(p)) continue;
      const blank = lines && p.text.trim() === '';
      if (blank && options.ignoreSpacing) continue;
      push(p.index,
        isTable(p)
          ? { type: 'Added', label: 'Table added', contentType: 'Table', significance: 'Major', location: line(p), newValue: p.text }
          : lines
            ? { type: 'Added', label: LINE_ADDED, contentType: 'Text', significance: blank ? 'Minor' : 'Major', location: { kind: 'line', line: p.line }, newValue: p.text }
            : { type: 'Added', label: `${NOUN[text(p).kind]} added`, contentType: 'Text', significance: 'Major', location: line(p), newValue: p.text, ...markersOfBlock(p) },
        undefined, p);
    }
  }
  found.push(...extra);
  progress(1);
  return found.sort((x, y) => x.order - y.order).map((f) => f.card);
}
