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
//    was edited: one Paragraph moved plus one Text changed at the new place
//    (SPEC "Stage 3 decisions"), never a removal plus an addition.
// 5. Whatever is left is Paragraph removed or Paragraph added.
//
// Stage 3 handles paragraphs only, which is all plain text has. Headings,
// lists, tables and images join in Stage 4.

import { diffArrays } from 'diff';
import type { ChangeCard } from '../model/change.ts';
import type { Block, DocumentModel, Paragraph } from '../model/document.ts';
import type { LineLocation } from '../model/location.ts';
import { normalizeText, onlyMinorDifferences, type CompareOptions } from './options.ts';
import { diffWords, tokenize } from './words.ts';

export interface Progress {
  /** 0 to 1. */
  (fraction: number): void;
}

/**
 * Share of the longer paragraph's words the two must have in common to count
 * as one edited paragraph (SPEC "Stage 3 decisions").
 */
const SAME_PARAGRAPH = 0.5;

interface Para {
  readonly index: number;
  readonly text: string;
  readonly key: string;
  readonly line: number;
  /** How often each word appears, as the switches see them, and how many words there are. */
  readonly words: ReadonlyMap<string, number>;
  readonly wordCount: number;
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

function paragraphs(story: readonly Block[], options: CompareOptions): Para[] {
  return story
    .filter((b): b is Paragraph => b.kind === 'paragraph')
    .map((p, index) => {
      const text = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
      const key = normalizeText(text, options);
      return { index, text, key, line: p.placement.line ?? 0, ...countWords(key) };
    });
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

const line = (p: Para): LineLocation => ({ kind: 'line', line: p.line });

interface Gap { old: Para[]; new: Para[]; position: number }

/**
 * Finds the most similar candidate that is similar enough to be the same
 * paragraph, if any. Comparing every pair is too slow for long files, so only
 * candidates that share a word with `from` early in a fixed rarest-first order
 * are scored (prefix filtering). Two paragraphs with enough words in common
 * always share one there, so no match is ever missed.
 */
function matcher(candidates: readonly Para[]) {
  // Repeated words are numbered so word counts become plain sets: "a#0", "a#1".
  const tokens = (p: Para) => [...p.words].flatMap(([w, n]) => Array.from({ length: n }, (_, k) => `${w}#${k}`));
  const frequency = new Map<string, number>();
  for (const p of candidates) for (const t of tokens(p)) frequency.set(t, (frequency.get(t) ?? 0) + 1);
  const rarestFirst = (x: string, y: string) => (frequency.get(x) ?? 0) - (frequency.get(y) ?? 0) || (x < y ? -1 : x > y ? 1 : 0);
  const prefix = (p: Para) =>
    p.wordCount === 0 ? [''] : tokens(p).sort(rarestFirst).slice(0, p.wordCount - Math.ceil(SAME_PARAGRAPH * p.wordCount) + 1);

  const postings = new Map<string, Para[]>();
  for (const p of candidates) for (const t of prefix(p)) postings.set(t, [...(postings.get(t) ?? []), p]);

  return (from: Para, taken: ReadonlySet<Para>, skip: (to: Para) => boolean = () => false): Para | undefined => {
    const seen = new Set(prefix(from).flatMap((t) => postings.get(t) ?? []));
    let best: Para | undefined;
    let bestScore = SAME_PARAGRAPH;
    for (const to of [...seen].sort((x, y) => x.index - y.index)) {
      if (taken.has(to) || skip(to)) continue;
      const score = similarity(from, to);
      if (score >= bestScore) { best = to; bestScore = score; }
    }
    return best;
  };
}

const textChanged = (from: Para, to: Para, options: CompareOptions): ChangeCard => ({
  type: 'Modified', label: 'Text changed', contentType: 'Text',
  significance: onlyMinorDifferences(from.text, to.text) ? 'Minor' : 'Major',
  location: line(to), oldValue: from.text, newValue: to.text,
  detail: { words: diffWords(from.text, to.text, options) },
});

export function compareText(
  oldDoc: DocumentModel, newDoc: DocumentModel, options: CompareOptions = {}, progress: Progress = () => {},
): ChangeCard[] {
  const a = paragraphs(oldDoc.story, options);
  const b = paragraphs(newDoc.story, options);
  progress(0.1);

  // 1. Anchors and gaps.
  const gaps: Gap[] = [];
  let i = 0;
  let j = 0;
  let gap: Gap = { old: [], new: [], position: 0 };
  for (const part of diffArrays(a.map((p) => p.key), b.map((p) => p.key))) {
    if (!part.added && !part.removed) {
      if (gap.old.length || gap.new.length) gaps.push(gap);
      i += part.count;
      j += part.count;
      gap = { old: [], new: [], position: j };
    } else if (part.removed) {
      gap.old.push(...a.slice(i, i + part.count));
      i += part.count;
    } else {
      gap.new.push(...b.slice(j, j + part.count));
      j += part.count;
    }
  }
  if (gap.old.length || gap.new.length) gaps.push(gap);
  progress(0.5);

  // Each card is sorted by where it shows up in the new file.
  const found: { order: number; card: ChangeCard }[] = [];

  // 2. Moves: the same paragraph, unchanged, in a different place.
  const unmatchedNew = new Map<string, Para[]>();
  for (const p of gaps.flatMap((g) => g.new)) unmatchedNew.set(p.key, [...(unmatchedNew.get(p.key) ?? []), p]);
  const moved = new Set<Para>();
  for (const from of gaps.flatMap((g) => g.old)) {
    const to = unmatchedNew.get(from.key)?.shift();
    if (!to) continue;
    moved.add(from).add(to);
    found.push({
      order: to.index,
      card: {
        type: 'Modified', label: 'Paragraph moved', contentType: 'Text', significance: 'Major',
        location: line(to), oldLocation: line(from), oldValue: from.text, newValue: to.text,
      },
    });
  }
  progress(0.7);

  // 3. Edits: pair each old paragraph with the most similar new one in the same gap.
  const paired = new Set<Para>();
  for (const g of gaps) {
    const bestMatch = matcher(g.new.filter((p) => !moved.has(p)));
    for (const from of g.old.filter((p) => !moved.has(p))) {
      const to = bestMatch(from, paired);
      if (!to) continue;
      paired.add(from).add(to);
      found.push({ order: to.index, card: textChanged(from, to, options) });
    }
  }

  // 4. Moved and edited: the same test, against new paragraphs in other gaps.
  const gapOf = new Map(gaps.flatMap((g) => g.new.map((p) => [p, g] as const)));
  const bestElsewhere = matcher([...gapOf.keys()].filter((p) => !moved.has(p) && !paired.has(p)));
  for (const g of gaps) {
    for (const from of g.old) {
      if (moved.has(from) || paired.has(from)) continue;
      const to = bestElsewhere(from, paired, (p) => gapOf.get(p) === g);
      if (!to) continue;
      paired.add(from).add(to);
      found.push({
        order: to.index,
        card: {
          type: 'Modified', label: 'Paragraph moved', contentType: 'Text', significance: 'Major',
          location: line(to), oldLocation: line(from), oldValue: from.text, newValue: to.text,
        },
      });
      found.push({ order: to.index, card: textChanged(from, to, options) });
    }
  }
  progress(0.9);

  // 5. What is left was removed or added.
  for (const g of gaps) {
    for (const p of g.old) {
      if (moved.has(p) || paired.has(p)) continue;
      found.push({
        order: g.position - 0.5,
        card: { type: 'Removed', label: 'Paragraph removed', contentType: 'Text', significance: 'Major', location: line(p), oldValue: p.text },
      });
    }
    for (const p of g.new) {
      if (moved.has(p) || paired.has(p)) continue;
      found.push({
        order: p.index,
        card: { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: line(p), newValue: p.text },
      });
    }
  }
  progress(1);
  return found.sort((x, y) => x.order - y.order).map((f) => f.card);
}
