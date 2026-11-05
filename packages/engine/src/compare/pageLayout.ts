// PDF Page layout changed (Stage 6 Part E, plan decision 4, SPEC 3.5, SPEC
// Stage 6 decisions 132, 134 and 147).
//
// One Page layout changed per paired page whose text is the same words in the
// same order but whose drawing differs outside its image boxes and its header
// and footer lines. A pair is looked at only when (pageImages.ts checks it):
// - it is paired in order: a moved page's card is Page moved, and an added or
//   removed page is not a pair at all;
// - both pages have text outside their header and footer bands: a page
//   without text may be a scan, left to Stage 7, as decision 146 leaves its
//   images;
// - the two fingerprints' text is equal, character for character (the header
//   and footer lines are not in it, decision 76);
// - no other card is on either page: a text card of the story, an image card
//   (decision 146). That card is the change; the picture is only evidence
//   (plan 3.3).
// Then (layoutCheck):
// 1. The page size (beyond LAYOUT_TOLERANCE_PT) or the rotation differs: one
//    card, nothing drawn.
// 2. The thumbnail and every image hash are equal: the same drawing, nothing
//    drawn (decision 132).
// 3. Otherwise both pages are drawn at 150 dpi (decision 132), and on both
//    the same strips are painted white (layoutMasks): every header and footer
//    line of either page, across the whole page (decision 134: a changed page
//    number or an edited header is not a layout change), and every image box
//    of either page (an image's own change is decision 146's). Byte-equal
//    after that: no card. Otherwise the picture comparison as it is, at the
//    sensitivity: any area, or a whole-page move it accepts, is one card.

import type { GroupId } from '../model/change.ts';
import type { Raster } from '../model/file.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import { comparePictures } from './pictures/compare.ts';

/**
 * The layout tolerance, in points (decision 147). Each image box and each header or footer line is masked with this
 * much more on every side, and two page sizes within it are the same paper. Why 2 pt, the same as Image moved's place
 * tolerance (decision 146): Chromium and Node 24+ give pdf.js's recorded image corners as Float16 and Node 22 as
 * Float32, up to 0.3 pt apart in place and 0.4 pt in size, and an image's drawn edge is anti-aliased across about one
 * pixel more (0.5 pt at 150 dpi). With 2 pt the mask covers the whole drawn image in both, so the same PDF gives the
 * same answer in Node 22 and in Chromium. Both pages are masked alike, so a wider mask hides only what changed
 * inside it. Page sizes: programs round A4 differently (595.276 x 841.89 pt, written 595 x 842), so a sub-point
 * difference is the same paper; A4 against US Letter differs by 17 and 50 pt.
 */
export const LAYOUT_TOLERANCE_PT = 2;

/** A box in points on the page as drawn at 72 dpi, from its top left. */
export interface DrawnBox { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const sameSize = (a: PageFingerprint, b: PageFingerprint) =>
  Math.abs(a.width - b.width) <= LAYOUT_TOLERANCE_PT && Math.abs(a.height - b.height) <= LAYOUT_TOLERANCE_PT
  && ((a.rotation % 360) + 360) % 360 === ((b.rotation % 360) + 360) % 360;

const sameBytes = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
};

/**
 * Steps 1 and 2 of the header for a pair that may be looked at: 'size' (a card, nothing drawn), 'draw' (draw both and
 * compare) or undefined (the same drawing).
 */
export function layoutCheck(from: PageFingerprint, to: PageFingerprint): 'size' | 'draw' | undefined {
  if (!sameSize(from, to)) return 'size';
  const hashes = (p: PageFingerprint) => p.images.map((i) => i.hash).join(',');
  if (sameBytes(from.thumbnail, to.thumbnail) && hashes(from) === hashes(to)) return undefined;
  return 'draw';
}

/**
 * A page's size as a page-size layout card shows it (owner decision, 2026-11-05, SPEC decision 147): the size as
 * drawn, in whole points, "595 × 842 pt", with ", turned 90°" when the page is stored turned. No paper names.
 */
export function pageSizeValue(page: PageFingerprint): string {
  const size = drawnSize(page);
  const turn = ((page.rotation % 360) + 360) % 360;
  return `${Math.round(size.width)} × ${Math.round(size.height)} pt${turn ? `, turned ${turn}°` : ''}`;
}

/**
 * The group of a page-size layout card (SPEC section 4, Group): every page whose size changed the same way, so a
 * file saved on other paper can be shown as one line (Stage 8). Display only: the summary counts every card.
 */
export const pageSizeGroup = (from: PageFingerprint, to: PageFingerprint) => `page-size: ${pageSizeValue(from)} → ${pageSizeValue(to)}` as GroupId;

/** Whether a pair's text allows a layout card: both pages have text, and it is the same. */
export const sameText = (from: PageFingerprint, to: PageFingerprint) => from.text.trim() !== '' && from.text === to.text;

/** A point as stored through the page's 72 dpi drawing transform. */
const drawnPoint = (t: readonly number[], x: number, y: number) => [t[0]! * x + t[2]! * y + t[4]!, t[1]! * x + t[3]! * y + t[5]!] as const;

/** The size of the page as drawn at 72 dpi, in points: turned a quarter, its sides swap. */
function drawnSize(page: PageFingerprint): { width: number; height: number } {
  const turned = (((page.rotation % 360) + 360) % 360) % 180 !== 0;
  return turned ? { width: page.height, height: page.width } : { width: page.width, height: page.height };
}

/**
 * The strips painted white on both drawings (step 3), in points on the drawn page, LAYOUT_TOLERANCE_PT added on every
 * side: each header and footer line of either page, along the whole page in the line's direction (decision 134), and
 * each image box of either page.
 */
export function layoutMasks(from: PageFingerprint, to: PageFingerprint): DrawnBox[] {
  const pad = LAYOUT_TOLERANCE_PT;
  const out: DrawnBox[] = [];
  for (const page of [from, to]) {
    const size = drawnSize(page);
    for (const band of page.bands) {
      const corners = [[band.x, band.y], [band.x + band.width, band.y], [band.x, band.y + band.height], [band.x + band.width, band.y + band.height]]
        .map(([x, y]) => drawnPoint(page.toDrawn, x!, y!));
      const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
      // A line runs across the drawing unless the page is turned a quarter: then it runs down it.
      const across = Math.abs(page.toDrawn[0]!) >= Math.abs(page.toDrawn[1]!);
      out.push(across
        ? { x: -pad, y: Math.min(...ys) - pad, width: size.width + 2 * pad, height: Math.max(...ys) - Math.min(...ys) + 2 * pad }
        : { x: Math.min(...xs) - pad, y: -pad, width: Math.max(...xs) - Math.min(...xs) + 2 * pad, height: size.height + 2 * pad });
    }
    for (const image of page.images) out.push({ x: image.x - pad, y: image.y - pad, width: image.width + 2 * pad, height: image.height + 2 * pad });
  }
  return out;
}

/** Paints the boxes white on a page drawn at `scale`, in place: edges rounded outwards, kept inside. */
export function maskPage(page: Raster, boxes: readonly DrawnBox[], scale: number): void {
  for (const box of boxes) {
    const x0 = Math.max(0, Math.floor(box.x * scale));
    const y0 = Math.max(0, Math.floor(box.y * scale));
    const x1 = Math.min(page.width, Math.ceil((box.x + box.width) * scale));
    const y1 = Math.min(page.height, Math.ceil((box.y + box.height) * scale));
    if (x1 <= x0) continue;
    for (let y = y0; y < y1; y++) page.data.fill(255, (y * page.width + x0) * 4, (y * page.width + x1) * 4);
  }
}

/** The top left part both pages have, when their sizes differ by a pixel or so (within the tolerance). */
function common(page: Raster, width: number, height: number): Raster {
  if (page.width === width && page.height === height) return page;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) data.set(page.data.subarray(y * page.width * 4, (y * page.width + width) * 4), y * width * 4);
  return { width, height, data };
}

export interface LayoutOptions {
  readonly sensitivity?: number;
  readonly checkCancel?: () => void;
}

/**
 * Step 3 of the header: whether two drawn pages differ outside the masks. Masks both pages in place (pass drawings
 * nothing else needs).
 */
export function layoutDiffers(
  oldPage: Raster, newPage: Raster, from: PageFingerprint, to: PageFingerprint, scale: number, options: LayoutOptions = {},
): boolean {
  const masks = layoutMasks(from, to);
  maskPage(oldPage, masks, scale);
  maskPage(newPage, masks, scale);
  const width = Math.min(oldPage.width, newPage.width);
  const height = Math.min(oldPage.height, newPage.height);
  const a = common(oldPage, width, height);
  const b = common(newPage, width, height);
  if (sameBytes(a.data as unknown as Uint8Array, b.data as unknown as Uint8Array)) return false;
  const { findings, alignment } = comparePictures(a, b, {
    ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}),
    ...(options.checkCancel ? { checkCancel: options.checkCancel } : {}),
  });
  return findings.length > 0 || alignment !== undefined;
}
