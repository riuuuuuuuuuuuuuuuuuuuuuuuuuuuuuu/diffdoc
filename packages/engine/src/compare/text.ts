// The text comparer (ROADMAP Stage 3): lines up the paragraphs of two
// documents and writes a change card for every difference.
//
// 1. Paragraphs that match exactly, in order, are anchors (longest common
//    subsequence). Everything between two anchors is a gap.
// 2. A paragraph missing on one side and present unchanged elsewhere on the
//    other is one Paragraph moved, never a removal plus an addition (DOC-3).
// 3. Inside a gap, an old and a new paragraph that share most of their words
//    are the same paragraph edited: one Text changed with a word diff (DOC-2).
// 4. Whatever is left is Paragraph removed or Paragraph added.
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

/** Share of words two paragraphs must have in common to count as one edited paragraph. */
const SAME_PARAGRAPH = 0.5;

interface Para {
  readonly index: number;
  readonly text: string;
  readonly key: string;
  readonly line: number;
}

function paragraphs(story: readonly Block[], options: CompareOptions): Para[] {
  return story
    .filter((b): b is Paragraph => b.kind === 'paragraph')
    .map((p, index) => {
      const text = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
      return { index, text, key: normalizeText(text, options), line: p.placement.line ?? 0 };
    });
}

/** Dice similarity over the paragraphs' words, as the switches see them. */
function similarity(a: Para, b: Para): number {
  const words = (p: Para) => tokenize(p.key).filter((t) => /[\p{L}\p{N}]/u.test(t)).map((t) => t.toLocaleLowerCase('en'));
  const wa = words(a);
  const wb = words(b);
  if (wa.length + wb.length === 0) return 1;
  const counts = new Map<string, number>();
  for (const w of wa) counts.set(w, (counts.get(w) ?? 0) + 1);
  let common = 0;
  for (const w of wb) {
    const n = counts.get(w) ?? 0;
    if (n > 0) { common++; counts.set(w, n - 1); }
  }
  return (2 * common) / (wa.length + wb.length);
}

const line = (p: Para): LineLocation => ({ kind: 'line', line: p.line });

interface Gap { old: Para[]; new: Para[]; position: number }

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

  for (const g of gaps) {
    const olds = g.old.filter((p) => !moved.has(p));
    const news = g.new.filter((p) => !moved.has(p));

    // 3. Edits: pair each old paragraph with the most similar new one in the same gap.
    const paired = new Set<Para>();
    for (const from of olds) {
      let best: Para | undefined;
      let bestScore = SAME_PARAGRAPH;
      for (const to of news) {
        if (paired.has(to)) continue;
        const score = similarity(from, to);
        if (score >= bestScore) { best = to; bestScore = score; }
      }
      if (!best) continue;
      paired.add(from).add(best);
      found.push({
        order: best.index,
        card: {
          type: 'Modified', label: 'Text changed', contentType: 'Text',
          significance: onlyMinorDifferences(from.text, best.text) ? 'Minor' : 'Major',
          location: line(best), oldValue: from.text, newValue: best.text,
          detail: { words: diffWords(from.text, best.text, options) },
        },
      });
    }

    // 4. What is left was removed or added.
    for (const p of olds) {
      if (paired.has(p)) continue;
      found.push({
        order: g.position - 0.5,
        card: { type: 'Removed', label: 'Paragraph removed', contentType: 'Text', significance: 'Major', location: line(p), oldValue: p.text },
      });
    }
    for (const p of news) {
      if (paired.has(p)) continue;
      found.push({
        order: p.index,
        card: { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: line(p), newValue: p.text },
      });
    }
  }
  progress(1);
  return found.sort((x, y) => x.order - y.order).map((f) => f.card);
}
