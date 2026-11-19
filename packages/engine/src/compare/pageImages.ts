// PDF images on paired pages (Stage 6 Part D, plan decision 5, SPEC 3.4,
// DOC-6, SPEC Stage 6 decisions 132, 135 and 146).
//
// Each paired page's images come from its fingerprint (pages.ts): the drawn
// box on the 72 dpi page (decisions 135 and 142, never the operator list's
// matrix) and a hash of the decoded pixels (decision 143, compared only
// within this run). For each paired page where both sides have text (a page
// without text of its own is a scan: Stage 7 Part C reads it, and then it
// gives text cards only, never an Image changed card for its own scan
// picture, decision 10):
// 1. The same hash at the same place (within POSITION_TOLERANCE_PT): the same
//    image, no card.
// 2. The same hash elsewhere, nearest first: Image resized when its width or
//    height differs, else Image moved. One card, never also Image changed.
// 3. Left over, an old and a new image whose boxes overlap, the largest
//    overlap first: a suspect. Hashes differ when pixels differ at all, so a
//    re-encoded picture is a suspect too. Both pages are drawn again at
//    150 dpi (decision 132), each image's own box is cut out, and the two
//    are compared as pictures (compare/pictures, as is). Any area at the
//    sensitivity is one Image changed, however many areas there are. No
//    area: the same picture, so Image resized or Image moved if its box
//    changed, else nothing.
// 4. Still left over: Image removed (old) and Image added (new).
// The pages of a Page added or Page removed card are not looked at (SPEC
// 3.5); a moved page's images are, located at its new page.
// The same drawing of a pair also serves its Page layout changed check
// (pageLayout.ts, Part E): a pair is drawn at most once.

import type { ChangeCard, ChangeCardOf } from '../model/change.ts';
import type { Raster } from '../model/file.ts';
import { cappedScale } from '../readers/pdf/draw.ts';
import type { PageFingerprint, PageImage } from '../readers/pdf/pages.ts';
import type { PagePairing } from './pages.ts';
import { comparePictures } from './pictures/compare.ts';
import { layoutCheck, layoutDiffers, pageSizeGroup, pageSizeValue, sameText } from './pageLayout.ts';

/**
 * How far an image's box may move or change size, in points, and still be the same place (decision 146). Above 1 pt
 * on purpose: Chromium and Node 24+ hand pdf.js's image corners over as Float16 and Node 22 as Float32, so one box
 * differs by up to 0.3 pt in place and 0.4 pt in size on A4 and US Letter (measured on 20,000 random boxes).
 */
export const POSITION_TOLERANCE_PT = 2;

/** Pages are drawn again at 150 dpi to compare a suspect image (decision 132). */
export const REDRAW_SCALE = 150 / 72;

/**
 * The size of a page as it is drawn at 72 dpi, in points: its own transform, so a page stored turned
 * a quarter has its sides swapped. It is the size the drawing's scale is measured against.
 */
export function drawnSize72(page: PageFingerprint): { width: number; height: number } {
  const t = page.toDrawn;
  return {
    width: Math.abs(t[0]!) * page.width + Math.abs(t[2]!) * page.height,
    height: Math.abs(t[1]!) * page.width + Math.abs(t[3]!) * page.height,
  };
}

/**
 * The scale a page is drawn at for the views and for the picture comparison: the wanted scale (150
 * dpi), with the cap of Stage 10 Part E2 (plan decision 11): a page whose longer side would be over
 * PAGE_DRAW_MAX pixels is drawn smaller. The reading of a scanned page does not use this (it draws
 * at 300 dpi, decision 9).
 */
export function pageDrawScale(page: PageFingerprint, wanted: number): number {
  const at72 = drawnSize72(page);
  return cappedScale(at72.width, at72.height, wanted);
}

type Box = Pick<PageImage, 'x' | 'y' | 'width' | 'height'>;

const near = (a: number, b: number) => Math.abs(a - b) <= POSITION_TOLERANCE_PT;
export const sameSize = (a: Box, b: Box) => near(a.width, b.width) && near(a.height, b.height);
export const samePlace = (a: Box, b: Box) => sameSize(a, b) && near(a.x, b.x) && near(a.y, b.y);

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
const distance = (a: Box, b: Box) => Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);

export interface ImageMatch<T extends PageImage = PageImage> {
  /** Same pixels, another box. */
  readonly moved: readonly (readonly [T, T])[];
  readonly resized: readonly (readonly [T, T])[];
  /** Different pixels, overlapping boxes: compared as pictures. */
  readonly suspects: readonly (readonly [T, T])[];
  readonly added: readonly T[];
  readonly removed: readonly T[];
}

/** Steps 1, 2 and 4 of the header, and the suspects of step 3. Pure: boxes and hashes only. */
export function matchPageImages<T extends PageImage>(oldImages: readonly T[], newImages: readonly T[]): ImageMatch<T> {
  const olds = new Set(oldImages);
  const news = new Set(newImages);
  const pairUp = (score: (o: T, n: T) => number | undefined) => {
    const scored: { o: T; n: T; score: number; k: number }[] = [];
    let k = 0;
    for (const o of olds) for (const n of news) { const s = score(o, n); if (s !== undefined) scored.push({ o, n, score: s, k: k++ }); }
    scored.sort((x, y) => x.score - y.score || x.k - y.k);
    const out: [T, T][] = [];
    for (const { o, n } of scored) {
      if (!olds.has(o) || !news.has(n)) continue;
      olds.delete(o);
      news.delete(n);
      out.push([o, n]);
    }
    return out;
  };
  pairUp((o, n) => (o.hash === n.hash && samePlace(o, n) ? distance(o, n) : undefined));
  const same = pairUp((o, n) => (o.hash === n.hash ? distance(o, n) : undefined));
  const suspects = pairUp((o, n) => {
    const shared = overlap(o, n);
    return shared > 0 ? -shared / Math.min(o.width * o.height, n.width * n.height) : undefined;
  });
  return {
    moved: same.filter(([o, n]) => sameSize(o, n)),
    resized: same.filter(([o, n]) => !sameSize(o, n)),
    suspects,
    added: [...news],
    removed: [...olds],
  };
}

/** Draws a page of either file at REDRAW_SCALE. */
export interface PageDrawer {
  draw(side: 'old' | 'new', page: number): Promise<Raster>;
}

export interface PageImageOptions {
  readonly sensitivity?: number;
  readonly checkCancel?: () => void;
}

/** A box in points cut out of a page drawn at `scale`: edges rounded outwards, kept inside, at least 1 px. */
export function cropBox(page: Raster, box: Box, scale: number): Raster {
  const s = scale;
  const x0 = Math.min(page.width - 1, Math.max(0, Math.floor(box.x * s)));
  const y0 = Math.min(page.height - 1, Math.max(0, Math.floor(box.y * s)));
  const x1 = Math.min(page.width, Math.max(x0 + 1, Math.ceil((box.x + box.width) * s)));
  const y1 = Math.min(page.height, Math.max(y0 + 1, Math.ceil((box.y + box.height) * s)));
  const width = x1 - x0;
  const height = y1 - y0;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * page.width + x0) * 4;
    data.set(page.data.subarray(from, from + width * 4), y * width * 4);
  }
  return { width, height, data };
}

const hasText = (page: PageFingerprint | undefined) => !!page && page.text.trim() !== '';

export interface PagePictureOptions extends PageImageOptions {
  /** Cards already found (the story's): a page with one gets no Page layout changed (pageLayout.ts). */
  readonly otherCards?: readonly ChangeCard[];
  /** Called once, before anything is drawn, with the number of page pairs that will be drawn. */
  readonly onPlan?: (pairs: number) => void;
  /** Called after each drawn pair is compared, with how many of them are done. */
  readonly onPair?: (done: number, pairs: number) => void;
  /**
   * The image box (in points, on the 72 dpi page) of each image card, with the side and page it is on: the old page
   * for Image removed, else the new page; Image moved and Image resized are called twice, with the old box on the old
   * page and the new box on the new page (Part F, SPEC decision 148: the page views show them). Never part of the card.
   */
  readonly onBox?: (card: ChangeCard, side: 'old' | 'new', page: number, box: Box) => void;
  /**
   * What the drawn page pairs showed, by pair, kept between the comparisons of the same two files (Stage 8 Part C3,
   * SPEC decision 170): a pair whose answers are here is not drawn again. The answers of this comparison are added
   * to it. Left out, nothing is kept.
   */
  readonly drawn?: Map<string, DrawnPair>;
}

/**
 * What one drawn page pair showed: for each suspect image pair (in the order of `matchPageImages`), whether its
 * crops differ, and, once it was checked, whether the page's layout differs. Both depend only on the two pages
 * and the sensitivity, never on the switches.
 */
export interface DrawnPair { readonly suspects: readonly boolean[]; readonly layout?: boolean }

/** The pages a card is on: its own page, and the old page of a removed or moved one. */
function pagesWithCards(cards: readonly ChangeCard[]): { old: Set<number>; new: Set<number> } {
  const out = { old: new Set<number>(), new: new Set<number>() };
  for (const card of cards) {
    if (card.location.kind === 'page') (card.type === 'Removed' ? out.old : out.new).add(card.location.page);
    if (card.oldLocation?.kind === 'page') out.old.add(card.oldLocation.page);
  }
  return out;
}

/**
 * The image cards (decision 146) and the Page layout changed cards (pageLayout.ts, decision 147) of every paired page,
 * in new page order (a removed image at its own page, among them), and within a page from the top, a page's layout
 * card first. `drawer` is asked for only when a page must be drawn: it has a suspect image, or its layout must be
 * compared as a picture. Both are done on one drawing of the pair.
 */
export async function pagePictureCards(
  pairing: PagePairing, oldPages: readonly PageFingerprint[], newPages: readonly PageFingerprint[],
  drawer: () => Promise<PageDrawer>, options: PagePictureOptions = {},
): Promise<ChangeCard[]> {
  const checkCancel = options.checkCancel ?? (() => {});
  let opened: Promise<PageDrawer> | undefined;
  const found: { order: number; top: number; left: number; card: ChangeCard }[] = [];
  const at = (page: number) => ({ kind: 'page', page }) as const;
  const add = (order: number, box: Box, card: ChangeCard, oldBox?: { page: number; box: Box }) => {
    found.push({ order, top: box.y, left: box.x, card });
    if (card.contentType !== 'Image' || card.location.kind !== 'page') return;
    if (oldBox) options.onBox?.(card, 'old', oldBox.page, oldBox.box);
    options.onBox?.(card, card.type === 'Removed' ? 'old' : 'new', card.location.page, box);
  };
  const taken = pagesWithCards(options.otherCards ?? []);

  // What each pair needs, before anything is drawn, so the number of pairs to draw is known.
  const plans = pairing.pairs.flatMap((pair) => {
    const from = oldPages[pair.old - 1];
    const to = newPages[pair.new - 1];
    if (!hasText(from) || !hasText(to)) return [];
    const match = matchPageImages(from!.images, to!.images);
    const certain = match.moved.length + match.resized.length + match.added.length + match.removed.length > 0;
    const layout = !pair.moved && !certain && sameText(from!, to!) && !taken.new.has(pair.new) && !taken.old.has(pair.old)
      ? layoutCheck(from!, to!) : undefined;
    const draw = match.suspects.length > 0 || layout === 'draw';
    return [{ pair, from: from!, to: to!, match, layout, draw }];
  });
  const toDraw = plans.filter((p) => p.draw).length;
  options.onPlan?.(toDraw);

  let drawnPairs = 0;
  for (const { pair, from, to, match, layout, draw } of plans) {
    const moved = [...match.moved];
    const resized = [...match.resized];
    let changed = false;
    if (draw) {
      // A pair drawn by an earlier comparison of the same files is not drawn again (decision 170).
      const key = `${pair.old}/${pair.new}`;
      const known = options.drawn?.get(key);
      let drawnPages: { readonly old: Raster; readonly new: Raster } | undefined;
      const drawPair = async () => {
        if (drawnPages) return drawnPages;
        checkCancel();
        const drawing = await (opened ??= drawer());
        const oldPage = await drawing.draw('old', pair.old);
        const newPage = await drawing.draw('new', pair.new);
        return (drawnPages = { old: oldPage, new: newPage });
      };
      let suspects = known?.suspects;
      if (!suspects) {
        const pages = await drawPair();
        // The pages are drawn at the cap's scale (Stage 10 Part E2): a big page is drawn smaller, and
        // the crops are cut out of the drawing at the scale it was drawn at.
        const oldScale = pageDrawScale(from, REDRAW_SCALE);
        const newScale = pageDrawScale(to, REDRAW_SCALE);
        suspects = match.suspects.map(([o, n]) => {
          checkCancel();
          return comparePictures(cropBox(pages.old, o, oldScale), cropBox(pages.new, n, newScale), {
            ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}), checkCancel,
          }).findings.length > 0;
        });
      }
      match.suspects.forEach(([o, n], i) => {
        if (suspects[i]) {
          changed = true;
          add(pair.new, n, { type: 'Modified', label: 'Image changed', contentType: 'Image', significance: 'Major', location: at(pair.new) });
        } else if (!sameSize(o, n)) resized.push([o, n]);
        else if (!samePlace(o, n)) moved.push([o, n]);
      });
      let layoutResult = known?.layout;
      // Masks the drawings in place: the crops above are done with them.
      if (layout === 'draw' && !changed && !moved.length && !resized.length) {
        if (layoutResult === undefined) {
          const pages = await drawPair();
          checkCancel();
          layoutResult = layoutDiffers(pages.old, pages.new, from, to, pageDrawScale(from, REDRAW_SCALE), {
            ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}), checkCancel,
          });
        }
        if (layoutResult) add(pair.new, { x: -1, y: -1, width: 0, height: 0 }, layoutCard(pair.new));
      }
      options.drawn?.set(key, { suspects, ...(layoutResult !== undefined ? { layout: layoutResult } : {}) });
      options.onPair?.(++drawnPairs, toDraw);
    }
    if (layout === 'size' && !changed && !moved.length && !resized.length) {
      add(pair.new, { x: -1, y: -1, width: 0, height: 0 }, {
        ...layoutCard(pair.new), oldValue: pageSizeValue(from), newValue: pageSizeValue(to), group: pageSizeGroup(from, to),
      });
    }
    for (const [o, n] of moved) {
      add(pair.new, n, { type: 'Modified', label: 'Image moved', contentType: 'Image', significance: 'Major', location: at(pair.new), oldLocation: at(pair.old) }, { page: pair.old, box: o });
    }
    for (const [o, n] of resized) add(pair.new, n, { type: 'Modified', label: 'Image resized', contentType: 'Image', significance: 'Major', location: at(pair.new) }, { page: pair.old, box: o });
    for (const n of match.added) add(pair.new, n, { type: 'Added', label: 'Image added', contentType: 'Image', significance: 'Major', location: at(pair.new) });
    // A removed image is located at its old page, and listed with the other cards of that page's pair.
    for (const o of match.removed) add(pair.new, o, { type: 'Removed', label: 'Image removed', contentType: 'Image', significance: 'Major', location: at(pair.old) });
  }
  return found.sort((a, b) => a.order - b.order || a.top - b.top || a.left - b.left).map((f) => f.card);
}

/** One Page layout changed, located at the new page (decision 147). */
const layoutCard = (page: number): ChangeCardOf<'Page layout changed'> =>
  ({ type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major', location: { kind: 'page', page } });
