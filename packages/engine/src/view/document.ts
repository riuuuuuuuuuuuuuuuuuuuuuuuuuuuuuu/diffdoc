// What the document views draw (VIEW-1 side by side, VIEW-2 redline): both
// files' paragraphs, lined up the way the text comparer lined them up, each
// marked with the change cards that touch it. Built from the comparer's own
// cards and its own alignment, so the views can never disagree with the
// change list. Display data only: it adds no change and counts nothing.
//
// Rows are the comparer's anchors and gaps (text.ts step 1). An anchor is one
// unchanged paragraph on each side. A gap holds the old paragraphs and the new
// paragraphs between two anchors, side by side, in their own files' order.

import type { ChangeCard, WordPart } from '../model/change.ts';
import type { DocumentModel, Paragraph } from '../model/document.ts';
import type { Location } from '../model/location.ts';
import { normalizeText, type CompareOptions } from '../compare/options.ts';
import { align } from '../compare/align.ts';

/**
 * - removed, added: a Paragraph removed or added card.
 * - changed: one half of a Text changed card.
 * - movedFrom, movedTo: the old and new place of a Paragraph moved card.
 */
export type ParagraphMark = 'same' | 'removed' | 'added' | 'changed' | 'movedFrom' | 'movedTo';

export interface ViewParagraph {
  /** The line it starts on in its own file, as in "Line 12". */
  readonly line: number;
  readonly text: string;
  readonly mark: ParagraphMark;
  /** Indexes into the result's changes of every card that touches this paragraph. */
  readonly changes: readonly number[];
  /** Changed, or moved and edited: the exact words (DOC-2). */
  readonly words?: readonly WordPart[];
  /** Moves: the line of the other place. */
  readonly otherLine?: number;
}

export type ViewRow =
  | { readonly kind: 'same'; readonly old: ViewParagraph; readonly new: ViewParagraph }
  | { readonly kind: 'gap'; readonly old: readonly ViewParagraph[]; readonly new: readonly ViewParagraph[] };

export interface DocumentView {
  readonly rows: readonly ViewRow[];
}

interface Work {
  line: number;
  text: string;
  mark: ParagraphMark;
  changes: number[];
  words?: readonly WordPart[];
  otherLine?: number;
}

function paragraphs(doc: DocumentModel): Work[] {
  return doc.story
    .filter((b): b is Paragraph => b.kind === 'paragraph')
    .map((p) => ({
      line: p.placement.line ?? 0,
      text: p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join(''),
      mark: 'same',
      changes: [],
    }));
}

const lineOf = (location: Location) => (location.kind === 'line' ? location.line : undefined);

/** Lay out two plain-text documents and the cards compareText wrote for them, with the same options. */
export function buildDocumentView(
  oldDoc: DocumentModel, newDoc: DocumentModel, changes: readonly ChangeCard[], options: CompareOptions = {},
): DocumentView {
  const a = paragraphs(oldDoc);
  const b = paragraphs(newDoc);
  const oldAt = new Map(a.map((p) => [p.line, p]));
  const newAt = new Map(b.map((p) => [p.line, p]));
  const at = (side: Map<number, Work>, location: Location) => {
    const line = lineOf(location);
    return line === undefined ? undefined : side.get(line);
  };

  const movedFromByGroup = new Map<string, Work>();
  changes.forEach((card, i) => {
    switch (card.label) {
      case 'Paragraph removed': {
        const p = at(oldAt, card.location);
        if (p) { p.mark = 'removed'; p.changes.push(i); }
        break;
      }
      case 'Paragraph added': {
        const p = at(newAt, card.location);
        if (p) { p.mark = 'added'; p.changes.push(i); }
        break;
      }
      case 'Paragraph moved': {
        const to = at(newAt, card.location);
        const from = at(oldAt, card.oldLocation);
        if (to && from) {
          Object.assign(to, { mark: 'movedTo', otherLine: from.line });
          Object.assign(from, { mark: 'movedFrom', otherLine: to.line });
          to.changes.push(i);
          from.changes.push(i);
          if (card.group) movedFromByGroup.set(card.group, from);
        }
        break;
      }
      case 'Text changed': {
        const to = at(newAt, card.location);
        if (to) {
          if (to.mark === 'same') to.mark = 'changed';
          to.changes.push(i);
          to.words = card.detail.words;
        }
        break;
      }
      default:
        break; // Plain text has paragraphs only (text.ts).
    }
  });

  // A moved and edited paragraph: its Text changed card also belongs to the old place.
  changes.forEach((card, i) => {
    if (card.label !== 'Text changed' || !card.group) return;
    const from = movedFromByGroup.get(card.group);
    if (from) { from.changes.push(i); from.words = card.detail.words; }
  });

  const rows: ViewRow[] = [];
  const gap = (old: Work[], neu: Work[]) => {
    // The old half of each Text changed card in this gap: the old paragraph the card quotes.
    const left = old.filter((p) => p.mark === 'same');
    for (const to of neu) {
      if (to.mark !== 'changed') continue;
      const i = to.changes[0]!;
      const card = changes[i]!;
      const k = Math.max(0, left.findIndex((p) => p.text === card.oldValue));
      const from = left.splice(k, 1)[0];
      if (!from) continue;
      from.mark = 'changed';
      from.changes.push(i);
      if (to.words) from.words = to.words;
    }
    rows.push({ kind: 'gap', old, new: neu });
  };
  let i = 0;
  let j = 0;
  const matches = align(a.map((p) => normalizeText(p.text, options)), b.map((p) => normalizeText(p.text, options)));
  for (const [oi, nj] of [...matches, [a.length, b.length] as const]) {
    if (oi > i || nj > j) gap(a.slice(i, oi), b.slice(j, nj));
    if (oi < a.length && nj < b.length) rows.push({ kind: 'same', old: a[oi]!, new: b[nj]! });
    i = oi + 1;
    j = nj + 1;
  }
  return { rows };
}
