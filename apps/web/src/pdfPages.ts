// The page views of a PDF result (Stage 6 Part F, VIEW-13, SPEC decision 148): which page a card is on, the page
// list with its changes, and the drawing of the page being shown. A page is drawn when it is shown and let go when
// another is shown or the result closes (PRV-6).
import { useEffect, useState } from 'react';
import { MESSAGES, type ChangeCard, type PageRow, type Raster, type ViewParagraph } from '@diffdoc/engine';
import { comparer } from './comparer.ts';
import type { PictureBox, PictureSource } from './PictureView.tsx';
import type { Shown } from './Result.tsx';

/** A page of one file. */
export interface PageTarget { readonly side: 'old' | 'new'; readonly page: number }

/** Cards the text views cannot show: their page is the only place to see them (decision 148). */
export const PAGE_ONLY_LABELS: ReadonlySet<string> = new Set([
  'Image added', 'Image removed', 'Image changed', 'Image moved', 'Image resized', 'Page layout changed',
]);
export const isPageOnly = (card: ChangeCard) => PAGE_ONLY_LABELS.has(card.label);

/** The paragraph a text card jumps to in the text views (decision 82), found by its element id. */
function paragraphOf(shown: Shown, id: string): { side: 'old' | 'new'; p: ViewParagraph } | undefined {
  for (const row of shown.view?.rows ?? []) {
    if (row.kind === 'table') continue;
    const sides = row.kind === 'band' ? [['old', row.old], ['new', row.new]] as const
      : [['old', 'old' in row ? row.old : undefined], ['new', 'new' in row ? row.new : undefined]] as const;
    for (const [side, p] of sides) if (p && (p.id ?? `${side}-${p.line}`) === id) return { side, p };
  }
  return undefined;
}

/**
 * The page a card is on: an image card's own page (old for Image removed), a page card's page (old for Page removed),
 * a text card's paragraph's page as the text views show it ("p. 4", "old p. 4"), a header or footer card's page.
 * Undefined for a card with no page (properties).
 */
export function cardPage(card: ChangeCard, index: number, shown: Shown): PageTarget | undefined {
  // Image moved and resized have a box on each page: the card goes to its new one.
  const mine = shown.pdfPages?.boxes.filter((b) => b.card === index) ?? [];
  const box = mine.find((b) => b.side === 'new') ?? mine[0];
  if (box) return { side: box.side, page: box.page };
  const where = card.location;
  if (where.kind === 'page') return { side: card.type === 'Removed' ? 'old' : 'new', page: where.page };
  if ((where.kind === 'header' || where.kind === 'footer') && where.page !== undefined) return { side: card.type === 'Removed' ? 'old' : 'new', page: where.page };
  const id = shown.view && 'kind' in shown.view ? shown.view.targets[index] : undefined;
  const found = id ? paragraphOf(shown, id) : undefined;
  return found?.p.page !== undefined ? { side: found.side, page: found.p.page } : undefined;
}

/** The entry of the page list that holds this page. */
export const rowOf = (rows: readonly PageRow[], target: PageTarget) => rows.findIndex((r) => r[target.side] === target.page);

/** How many cards are on each entry of the page list. */
export function changesPerRow(shown: Shown): number[] {
  const rows = shown.pdfPages?.rows ?? [];
  const counts = rows.map(() => 0);
  shown.changes.forEach((card, index) => {
    const at = cardPage(card, index, shown);
    const row = at ? rowOf(rows, at) : -1;
    if (row >= 0) counts[row]!++;
  });
  return counts;
}

/** Where the page views open: the first page with a change, else the first page (decision 148). */
export const firstChangedRow = (counts: readonly number[]) => Math.max(0, counts.findIndex((n) => n > 0));

/** An entry's name in the picker: "Page 5", "Old page 4 (removed)", "Page 6 (added)", "Page 7 (was page 3)". */
export function rowName(row: PageRow): string {
  if (row.new === undefined) return `Old page ${row.old} (only in the old file)`;
  if (row.old === undefined) return `Page ${row.new} (only in the new file)`;
  if (row.old !== row.new) return `Page ${row.new} (old page ${row.old})`;
  return `Page ${row.new}`;
}

/**
 * The numbered boxes of one entry (decision 148): each image card's box on its page, and for a Page layout changed card
 * the whole new page, since that card says "somewhere on this page". `size`: the new page as drawn.
 */
export function rowBoxes(shown: Shown, row: PageRow | undefined, size: { width: number; height: number } | undefined): PictureBox[] {
  if (!row) return [];
  const out: PictureBox[] = [];
  for (const b of shown.pdfPages?.boxes ?? []) {
    if (row[b.side] !== b.page) continue;
    const card = shown.changes[b.card];
    if (card) out.push({ id: b.card, number: b.card + 1, type: card.type, side: b.side, box: b.box, name: `Change ${b.card + 1}, ${card.label}` });
  }
  shown.changes.forEach((card, index) => {
    if (card.label === 'Page layout changed' && card.location.kind === 'page' && card.location.page === row.new && size) {
      out.push({ id: index, number: index + 1, type: card.type, side: 'new', box: { x: 0, y: 0, width: size.width, height: size.height }, name: `Change ${index + 1}, ${card.label}` });
    }
  });
  return out;
}

/** The page being shown, as the page views draw it. */
export type PageDrawing =
  | { readonly kind: 'drawing' }
  | { readonly kind: 'drawn'; readonly old?: PictureSource; readonly new?: PictureSource; readonly smaller?: boolean }
  | { readonly kind: 'error'; readonly message: string };

/** The site's folder of pdf.js files (SPEC Stage 6 decision 131). */
const PDFJS_ASSETS = typeof location === 'undefined' ? 'pdfjs/' : new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href;


const source = (name: string, page: number, raster: Raster): PictureSource => ({ name: `${name}, page ${page}`, size: { width: raster.width, height: raster.height }, raster });

/**
 * Draws the entry being shown, in the comparison worker (decision 131), from the Files the user chose: nothing but the
 * File is kept between pages. `active`: a page view is open and the result is whole. The pixels of the page shown
 * before are let go when another is asked for, and when the views close.
 */
export function usePageDrawing(shown: Shown, files: { readonly old: File; readonly new: File } | undefined, row: PageRow | undefined, active: boolean): PageDrawing | undefined {
  const [drawing, setDrawing] = useState<PageDrawing | undefined>(undefined);
  const oldPage = row?.old, newPage = row?.new;
  useEffect(() => {
    if (!active || !files || (oldPage === undefined && newPage === undefined)) { setDrawing(undefined); return; }
    let live = true;
    setDrawing({ kind: 'drawing' });
    void comparer.drawPages({
      ...(oldPage !== undefined ? { old: { blob: files.old, page: oldPage } } : {}),
      ...(newPage !== undefined ? { new: { blob: files.new, page: newPage } } : {}),
    }, PDFJS_ASSETS).then((outcome) => {
      if (!live || outcome.kind === 'dropped') return;
      if (outcome.kind === 'refused') { setDrawing({ kind: 'error', message: outcome.message }); return; }
      if (outcome.kind === 'failed') { setDrawing({ kind: 'error', message: MESSAGES.pageNotDrawn }); return; }
      const { old: o, new: n } = shown.fileDetails;
      setDrawing({
        kind: 'drawn',
        ...(outcome.old && oldPage !== undefined ? { old: source(o.name, oldPage, outcome.old) } : {}),
        ...(outcome.new && newPage !== undefined ? { new: source(n.name, newPage, outcome.new) } : {}),
        // The cap of Stage 10 Part E2 (plan decision 11): a page drawn smaller than its full size
        // says so, and the page view tells the user (MESSAGES.pageDrawnSmaller, Stage 10 Part F2).
        ...(outcome.oldSmaller || outcome.newSmaller ? { smaller: true } : {}),
      });
    });
    return () => { live = false; setDrawing(undefined); };
  }, [active, files, oldPage, newPage]); // eslint-disable-line react-hooks/exhaustive-deps
  return drawing;
}


/**
 * One page pair drawn for an export (Stage 9 Part C), through the same drawing as the page views (decision 148):
 * in the comparison worker, from the Files the user chose, at 150 dpi. Nothing is kept: the caller makes its
 * picture and lets the pixels go. Undefined when the pair could not be drawn.
 */
export async function drawPagePair(files: { readonly old: File; readonly new: File }, row: PageRow): Promise<{ readonly old?: Raster; readonly new?: Raster } | undefined> {
  const outcome = await comparer.drawPages({
    ...(row.old !== undefined ? { old: { blob: files.old, page: row.old } } : {}),
    ...(row.new !== undefined ? { new: { blob: files.new, page: row.new } } : {}),
  }, PDFJS_ASSETS);
  if (outcome.kind !== 'drawn') return undefined;
  return { ...(outcome.old ? { old: outcome.old } : {}), ...(outcome.new ? { new: outcome.new } : {}) };
}
