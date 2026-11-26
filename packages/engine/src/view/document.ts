// What the document views draw (VIEW-1 side by side, VIEW-2 redline): both
// files' paragraphs, lined up the way the text comparer lined them up, each
// marked with the change cards that touch it. Built from the comparer's own
// cards and its own alignment, so the views can never disagree with the
// change list. Display data only: it adds no change and counts nothing.
//
// Rows are lined up by change (SPEC "Stage 3 decisions"). An unchanged or
// edited paragraph is one row with its old and new halves side by side. A
// removed paragraph, or the old place of a moved one, is a row with only an
// old side; an added paragraph, or the new place of a moved one, a row with
// only a new side. Each side keeps its own file's order. Between two unchanged
// paragraphs, old-only rows come before new-only rows.
//
// Markdown is drawn the same way (Stage 4): headings and list items are rows
// like paragraphs, in plain wording with their line numbers. A Style changed
// or Formatting changed card adds no mark of its own; it is listed on the row
// it belongs to, and the change list explains it.

import type { ChangeCard, WordPart } from '../model/change.ts';
import type { DocumentModel } from '../model/document.ts';
import type { Location } from '../model/location.ts';
import { normalizeText, type CompareOptions } from '../compare/options.ts';
import { align } from '../compare/align.ts';
import { isTextBlock, textOf } from '../compare/text.ts';

/**
 * - removed, added: a Paragraph, Heading or List item removed or added card.
 * - changed: one half of a Text, Heading or List item changed card.
 * - movedFrom, movedTo: the old and new place of a Paragraph, Heading or List item moved card.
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
  /** Word (view/word.ts): the element id, the page shown in the gutter, and a move's other place in words. */
  readonly id?: string;
  readonly page?: number;
  readonly otherPlace?: string;
  /** Word: a picture's row (Stage 6 Part G, decision 149): `text` is its placeholder, "Picture · 300 × 188 pt". */
  readonly picture?: boolean;
}

/** Word: one cell of a table row, with its exact words when the row changed. */
export interface ViewCell {
  readonly text: string;
  readonly words?: readonly WordPart[];
}

/** Word: one row of a table. `number` counts from 1 in its own file. */
export interface ViewTableRow {
  readonly id: string;
  readonly number: number;
  readonly cells: readonly ViewCell[];
  readonly mark: ParagraphMark;
  readonly changes: readonly number[];
  /** Moves: the row number at the other place. */
  readonly otherNumber?: number;
}

export type ViewTableRowPair =
  | { readonly kind: 'pair'; readonly old: ViewTableRow; readonly new: ViewTableRow }
  | { readonly kind: 'old'; readonly old: ViewTableRow }
  | { readonly kind: 'new'; readonly new: ViewTableRow };

export type ViewRow =
  /** Unchanged (both marked same) or edited (both marked changed). */
  | { readonly kind: 'pair'; readonly old: ViewParagraph; readonly new: ViewParagraph }
  | { readonly kind: 'old'; readonly old: ViewParagraph }
  | { readonly kind: 'new'; readonly new: ViewParagraph };

export interface DocumentView {
  readonly rows: readonly ViewRow[];
}

/** Word: a table, on one side (added, removed) or both, with its rows lined up. */
export interface ViewTable {
  readonly kind: 'table';
  readonly id: string;
  readonly mark: 'same' | 'removed' | 'added';
  readonly oldNumber?: number;
  readonly newNumber?: number;
  readonly page?: number;
  readonly changes: readonly number[];
  readonly rows: readonly ViewTableRowPair[];
}

/** Word: a header or footer band, labelled with its location ("Header, page 4"). */
export interface ViewBand {
  readonly kind: 'band';
  readonly band: 'header' | 'footer';
  readonly label: string;
  readonly old?: ViewParagraph;
  readonly new?: ViewParagraph;
}

/** What the document views draw for two Word files (view/word.ts). */
export interface WordView {
  readonly kind: 'word';
  readonly rows: readonly (ViewRow | ViewTable | ViewBand)[];
  /** For each change, in order, the id of the element its card jumps to (NAV-1). Whole-file cards have none. */
  readonly targets: readonly (string | undefined)[];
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
    .filter(isTextBlock)
    .map((p) => ({ line: p.placement.line ?? 0, text: textOf(p), mark: 'same', changes: [] }));
}

const lineOf = (location: Location) => (location.kind === 'line' ? location.line : undefined);

/** Lay out two TXT or two Markdown documents and the cards compareText wrote for them, with the same options. */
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
      case 'Paragraph removed': case 'Heading removed': case 'List item removed': case 'Line removed': {
        const p = at(oldAt, card.location);
        if (p) { p.mark = 'removed'; p.changes.push(i); }
        break;
      }
      case 'Paragraph added': case 'Heading added': case 'List item added': case 'Line added': {
        const p = at(newAt, card.location);
        if (p) { p.mark = 'added'; p.changes.push(i); }
        break;
      }
      case 'Paragraph moved': case 'Line moved': case 'Heading moved': case 'List item moved': {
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
      case 'Text changed': case 'Heading changed': case 'List item changed': case 'Line changed': {
        const to = at(newAt, card.location);
        if (to) {
          if (to.mark === 'same') to.mark = 'changed';
          to.changes.push(i);
          to.words = card.detail.words;
        }
        break;
      }
      case 'Style changed': case 'Formatting changed': {
        // No mark: the wording is the same. The row lists the card so it can be shown as current.
        const to = at(newAt, card.location);
        if (to) to.changes.push(i);
        break;
      }
      default:
        break; // Tables, images, pages and headers arrive with Word and PDF.
    }
  });

  // A moved and edited paragraph: its Text changed card also belongs to the old place.
  changes.forEach((card, i) => {
    if (!card.group) return;
    const from = movedFromByGroup.get(card.group);
    if (!from) return;
    if (card.label === 'Text changed' || card.label === 'Heading changed' || card.label === 'List item changed' || card.label === 'Line changed') {
      from.changes.push(i);
      from.words = card.detail.words;
    }
  });

  const rows: ViewRow[] = [];
  const gap = (old: Work[], neu: Work[]) => {
    // The old half of each Text changed card in this gap: the old paragraph the card quotes.
    const left = old.filter((p) => p.mark === 'same');
    const pairs: [number, number][] = [];
    neu.forEach((to, nj) => {
      if (to.mark !== 'changed') return;
      const i = to.changes[0]!;
      const card = changes[i]!;
      const k = Math.max(0, left.findIndex((p) => p.text === card.oldValue));
      const from = left.splice(k, 1)[0];
      if (!from) return;
      from.mark = 'changed';
      from.changes.push(i);
      if (to.words) from.words = to.words;
      pairs.push([old.indexOf(from), nj]);
    });
    // Each side must keep its own order. If two edits cross, the halves of the
    // ones left out of the longest ordered run get rows of their own.
    let oi = 0;
    let nj = 0;
    for (const [po, pn] of [...longestOrdered(pairs), [old.length, neu.length] as const]) {
      while (oi < po) rows.push({ kind: 'old', old: old[oi++]! });
      while (nj < pn) rows.push({ kind: 'new', new: neu[nj++]! });
      if (po < old.length) rows.push({ kind: 'pair', old: old[po]!, new: neu[pn]! });
      oi = po + 1;
      nj = pn + 1;
    }
  };
  let i = 0;
  let j = 0;
  const matches = align(a.map((p) => normalizeText(p.text, options)), b.map((p) => normalizeText(p.text, options)));
  for (const [oi, nj] of [...matches, [a.length, b.length] as const]) {
    if (oi > i || nj > j) gap(a.slice(i, oi), b.slice(j, nj));
    if (oi < a.length && nj < b.length) rows.push({ kind: 'pair', old: a[oi]!, new: b[nj]! });
    i = oi + 1;
    j = nj + 1;
  }
  return { rows };
}

/** The longest run of pairs, already in new order, whose old indexes also rise. Ties keep the earliest. */
export function longestOrdered(pairs: readonly (readonly [number, number])[]): (readonly [number, number])[] {
  const tails: number[] = []; // tails[len]: index in pairs ending the best run of length len + 1
  const before: number[] = [];
  pairs.forEach(([o], k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]!]![0] < o) lo = mid + 1;
      else hi = mid;
    }
    before[k] = lo > 0 ? tails[lo - 1]! : -1;
    tails[lo] = k;
  });
  const run: (readonly [number, number])[] = [];
  for (let k = tails.at(-1) ?? -1; k >= 0; k = before[k]!) run.push(pairs[k]!);
  return run.reverse();
}
