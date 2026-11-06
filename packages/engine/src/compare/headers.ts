// Headers and footers (SPEC 3.6, DOC-8; Stage 4 decision 56), compared apart
// from the body, so a header edit is never a body change.
//
// Word headers are matched by section, header or footer, and variant
// (default, first, even). When the files have different numbers of
// sections, they are matched by section number, and an extra section's
// headers are added or removed. A page field (PAGE, NUMPAGES, SECTIONPAGES)
// is compared as a field, never by the number it shows, so page numbers
// that count up are no change.
//
// A repeated header is one change (3.6): the same edit (same old and same new
// text) in several sections gives one card, at the first of them. A default
// header or footer runs throughout its section, so its card says so.

import type { ChangeCard } from '../model/change.ts';
import type { DocumentModel, HeaderFooter, Inline } from '../model/document.ts';
import { normalizeText, onlyMinorDifferences, type CompareOptions } from './options.ts';
import { diffWords } from './words.ts';
import { withRef } from './refs.ts';

const VARIANT_ORDER = { default: 0, first: 1, even: 2 } as const;

/** What a block or header shows. */
export const shownText = (inlines: readonly Inline[]) => inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');

/**
 * The old side's shown text, with each page field showing the number the
 * matching new field shows (the n-th page field of a kind matches the n-th of
 * that kind). A page field then reads the same on both sides, so it never
 * shows up in a word list, and the sentence still reads normally (decision 57).
 */
export function alignedOldText(oldInlines: readonly Inline[], newInlines: readonly Inline[]): string {
  const newShown = { page: [] as string[], pageCount: [] as string[] };
  for (const i of newInlines) if (i.kind === 'field') newShown[i.field].push(i.shown);
  const used = { page: 0, pageCount: 0 };
  return oldInlines.map((i) => (i.kind === 'text' ? i.text : newShown[i.field][used[i.field]++] ?? i.shown)).join('');
}

/** What is compared: a page field stands for itself, whatever number it shows. */
export const comparedText = (inlines: readonly Inline[]) =>
  inlines.map((i) => (i.kind === 'text' ? i.text : i.field === 'page' ? '\u0001#\u0001' : '\u0001##\u0001')).join('');

export const slot = (h: HeaderFooter) => (h.section !== undefined ? `s${h.section} ${h.variant ?? 'default'}` : `p${h.page ?? 0}`);
/** A default header or footer runs throughout its section (3.6); a PDF one is section 1, so it runs throughout the file. */
export const runsThroughout = (h: HeaderFooter) => (h.variant ?? 'default') === 'default' && h.section !== undefined;
const order = (h: HeaderFooter) => (h.section ?? h.page ?? 0) * 10 + VARIANT_ORDER[h.variant ?? 'default'];

function compareKind(kind: 'header' | 'footer', olds: readonly HeaderFooter[], news: readonly HeaderFooter[], options: CompareOptions): ChangeCard[] {
  const oldBySlot = new Map(olds.map((h) => [slot(h), h]));
  const newBySlot = new Map(news.map((h) => [slot(h), h]));
  const slots = [...new Set([...oldBySlot.keys(), ...newBySlot.keys()])]
    .sort((x, y) => order((newBySlot.get(x) ?? oldBySlot.get(x))!) - order((newBySlot.get(y) ?? oldBySlot.get(y))!));
  const cards: ChangeCard[] = [];
  const reported = new Set<string>();
  const Kind = kind === 'header' ? 'Header' : 'Footer';
  for (const s of slots) {
    const o = oldBySlot.get(s);
    const n = newBySlot.get(s);
    const oldText = o ? (n ? alignedOldText(o.inlines, n.inlines) : shownText(o.inlines)) : undefined;
    const newText = n ? shownText(n.inlines) : undefined;
    if (o && n && normalizeText(comparedText(o.inlines), options) === normalizeText(comparedText(n.inlines), options)) continue;
    const same = `${o ? comparedText(o.inlines) : ''}\u0000${n ? comparedText(n.inlines) : ''}`;
    if (reported.has(same)) continue;
    reported.add(same);
    const at = n ?? o!;
    const ref = { band: `${kind} ${s}` };
    const location = { kind, ...(at.page !== undefined ? { page: at.page } : {}) } as const;
    if (o && n) {
      cards.push(withRef({
        type: 'Modified', label: `${Kind} changed`, contentType: 'Text',
        significance: onlyMinorDifferences(oldText!, newText!) ? 'Minor' : 'Major',
        location, oldValue: oldText!, newValue: newText!,
        detail: { runsThroughout: runsThroughout(at), words: diffWords(oldText!, newText!, options) },
      } as ChangeCard, ref));
    } else if (n) {
      cards.push(withRef({ type: 'Added', label: `${Kind} added`, contentType: 'Text', significance: 'Major', location, newValue: newText!, detail: { runsThroughout: runsThroughout(at) } } as ChangeCard, ref));
    } else {
      cards.push(withRef({ type: 'Removed', label: `${Kind} removed`, contentType: 'Text', significance: 'Major', location, oldValue: oldText!, detail: { runsThroughout: runsThroughout(at) } } as ChangeCard, ref));
    }
  }
  return cards;
}

/** A Word header with pictures and no text is compared by its pictures only (docImages.ts, decision 149). */
const withText = (list: readonly HeaderFooter[]) => list.filter((h) => h.inlines.length > 0);

export function compareHeadersFooters(oldDoc: DocumentModel, newDoc: DocumentModel, options: CompareOptions = {}): ChangeCard[] {
  return [
    ...compareKind('header', withText(oldDoc.headers), withText(newDoc.headers), options),
    ...compareKind('footer', withText(oldDoc.footers), withText(newDoc.footers), options),
  ];
}
