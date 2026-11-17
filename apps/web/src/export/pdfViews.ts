// What the PDF report needs from the result on screen (Stage 9 Part E2a, plan decisions 8 and 15):
//
// - the words of each change: the view's own words (a text, a heading, a list item, a header, a
//   footer) and a table row's cells, joined as the Text View joins them ("Q4 | 1,400", the one
//   place that joins the cells: cardText.ts);
// - the picture of the changes that have one (decision 8): the crops of an image area, and the page
//   pair of a PDF page card, with the box on it. At most 50 page pairs are drawn (plan decision 15);
//   the pages left out keep their changes in the list, and the "Left out" block at the top says how
//   many are without a picture;
// - the two drawings of an SVG pair, drawn once after the list (the owner's answer of 2026-11-16).
//
// Every picture is drawn again by the browser, so nothing of the user's own bytes goes into the
// report (PRV-6). Where a picture cannot be drawn, it is left out and the report says so.
import { MESSAGES, type Box, type ChangeCard, type Raster, type ViewRow, type ViewTable, type ViewBand, type WordPart } from '@diffdoc/engine';
import { tableRowWords } from '../cardText.ts';
import type { Shown } from '../Result.tsx';
import { cardPage, drawPagePair, isPageOnly, rowBoxes, rowName, rowOf } from '../pdfPages.ts';
import { PAGE_PICTURE_CAP, pagePairsOf } from './htmlViews.ts';
import { EXPORT_PICTURE_MAX, PAGE_PICTURE_MAX, rasterPng, svgPng } from './pictures.ts';
import type { PdfDrawings, PdfPicture } from './pdfReport.ts';

/** The size an area card's crops are drawn at in the report (the sample used 384 px). */
const CROP_MAX = 384;

/** The colours of the numbered boxes, as the screen draws them (the PNG export's own colours). */
const BOX_COLOURS: Record<ChangeCard['type'], string> = {
  Added: '#16a34a',
  Removed: '#dc2626',
  Modified: '#f5b50a',
};

const isArea = (card: ChangeCard) => card.label === 'Area added' || card.label === 'Area removed' || card.label === 'Area changed';

type Row = ViewRow | ViewTable | ViewBand;

/**
 * The words of a change, as the view holds them: the card's own words (a text, a heading, a list
 * item, a header, a footer), or a table row's cells, joined the Text View's way.
 */
export function pdfWords(shown: Shown, order: readonly number[]): Map<number, readonly WordPart[]> {
  const out = new Map<number, readonly WordPart[]>();
  const rows = (shown.view?.rows ?? []) as readonly Row[];
  order.forEach((index, k) => {
    const card = shown.changes[index];
    if (!card) return;
    if ('detail' in card && card.detail && 'words' in card.detail) {
      out.set(k + 1, card.detail.words);
      return;
    }
    const table = tableRowWordsOf(rows, index);
    if (table) out.set(k + 1, table);
  });
  return out;
}

/** The words of a table row, the Text View's way: the cells joined by " | ". */
function tableRowWordsOf(rows: readonly Row[], index: number): readonly WordPart[] | undefined {
  for (const row of rows) {
    if (row.kind !== 'table') continue;
    for (const pair of row.rows) {
      const oldRow = pair.kind === 'new' ? undefined : pair.old;
      const newRow = pair.kind === 'old' ? undefined : pair.new;
      if (oldRow?.changes.includes(index)) return tableRowWords(oldRow.cells);
      if (newRow?.changes.includes(index)) return tableRowWords(newRow.cells);
    }
  }
  return undefined;
}

/**
 * The quality of a page picture in the report (Stage 9 Part F): the browser's own JPEG encoder.
 */
export const PAGE_PICTURE_QUALITY = 0.85;

/**
 * A page as JPEG data, with the numbered boxes of the changes on it, as the page views draw them.
 * The boxes are in the page's own pixels; they are drawn on the picture the report holds.
 *
 * **The page pictures are JPEG, not PNG** (Stage 9 Part F): jsPDF decodes a PNG and encodes it
 * again, and that took 130 s of the 179 s the report of a 300-page pair took. A JPEG is put into
 * the PDF as it is, so the report takes seconds. The area crops and the SVG drawings stay PNG: they
 * are few and small, and their lines stay sharp.
 */
function pagePicture(raster: Raster, boxes: readonly { readonly box: Box; readonly type: ChangeCard['type'] }[], max: number): { src: string; width: number; height: number } | undefined {
  if (typeof document === 'undefined') return undefined;
  const scale = Math.min(1, max / Math.max(raster.width, raster.height, 1));
  const width = Math.max(1, Math.round(raster.width * scale));
  const height = Math.max(1, Math.round(raster.height * scale));
  const full = document.createElement('canvas');
  full.width = raster.width;
  full.height = raster.height;
  const fullContext = full.getContext('2d');
  if (!fullContext) return undefined;
  fullContext.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  if (scale !== 1) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(full, 0, 0, width, height);
  } else {
    context.drawImage(full, 0, 0);
  }
  full.width = 0;
  full.height = 0;
  // The boxes, as the page views draw them: the type's colour, a few pixels thick.
  const thickness = Math.max(2, Math.round(width / 400));
  for (const { box, type } of boxes) {
    context.strokeStyle = BOX_COLOURS[type];
    context.lineWidth = thickness;
    context.strokeRect(
      box.x * scale + thickness / 2,
      box.y * scale + thickness / 2,
      Math.max(1, box.width * scale - thickness),
      Math.max(1, box.height * scale - thickness),
    );
  }
  const src = canvas.toDataURL('image/jpeg', PAGE_PICTURE_QUALITY);
  canvas.width = 0;
  canvas.height = 0;
  return src.startsWith('data:image/jpeg;base64,') ? { src, width, height } : undefined;
}

/** What the PDF report needs from the result on screen. */
export interface PdfViewsInput {
  readonly shown: Shown;
  /** The cards the report holds, in list order. */
  readonly order: readonly number[];
  /** A PDF pair: the Files the user chose, from which a page is drawn. */
  readonly pdfFiles?: { readonly old: File; readonly new: File } | undefined;
}

export interface PdfViews {
  /** The words of the changes, by their number in the list. */
  readonly words: Map<number, readonly WordPart[]>;
  /** The picture of a change, drawn when the change is reached. */
  readonly pictureOf: (change: number) => Promise<PdfPicture | undefined>;
  /** The two drawings of an SVG pair, when the result is an SVG. */
  readonly drawings?: PdfDrawings;
  /** The report's own "Left out" lines: the page pictures that are cut (plan decision 15 (b)). */
  readonly leftOut: readonly string[];
}

/** What the report needs from the result on screen: the words, the pictures and the drawings. */
export async function pdfViews(input: PdfViewsInput): Promise<PdfViews> {
  const { shown, order } = input;
  const words = pdfWords(shown, order);
  const listed = new Set(order);
  // The page pairs the report draws: the first 50 changed pages in list order (plan decision 15).
  const pairs = pagePairsOf(shown, order);
  const rows = shown.pdfPages?.rows ?? [];
  const rowOfChange = new Map<number, number>();
  order.forEach((index, k) => {
    const card = shown.changes[index];
    if (!card || !isPageOnly(card)) return;
    const at = cardPage(card, index, shown);
    const row = at ? rowOf(rows, at) : -1;
    if (row >= 0 && pairs.rows.includes(row)) rowOfChange.set(k + 1, row);
  });
  const drawn = new Map<number, PdfPicture>();
  const pictureOf = async (change: number): Promise<PdfPicture | undefined> => {
    const cached = drawn.get(change);
    if (cached) return cached;
    const index = order[change - 1];
    const card = index === undefined ? undefined : shown.changes[index];
    if (!card) return undefined;
    if (isArea(card)) {
      const [old, newer] = await Promise.all([
        rasterPng(card.detail.crops.old, CROP_MAX),
        rasterPng(card.detail.crops.new, CROP_MAX),
      ]);
      const picture: PdfPicture = {
        kind: 'crops',
        ...(old ? { old: { src: old, width: card.detail.crops.old.width, height: card.detail.crops.old.height } } : {}),
        ...(newer ? { new: { src: newer, width: card.detail.crops.new.width, height: card.detail.crops.new.height } } : {}),
      };
      drawn.set(change, picture);
      return picture;
    }
    const row = rowOfChange.get(change);
    if (row === undefined || !input.pdfFiles) return undefined;
    const page = rows[row]!;
    const pair = await drawPagePair(input.pdfFiles, page);
    if (!pair) return undefined;
    const newSize = pair.new ? { width: pair.new.width, height: pair.new.height } : undefined;
    const boxes = rowBoxes(shown, page, newSize)
      .filter((b) => listed.has(b.id))
      .map((b) => ({ box: b.box, type: b.type }));
    const old = pair.old ? pagePicture(pair.old, [], PAGE_PICTURE_MAX) : undefined;
    const newer = pair.new ? pagePicture(pair.new, boxes, PAGE_PICTURE_MAX) : undefined;
    const picture: PdfPicture = {
      kind: 'page',
      title: rowName(page),
      ...(old ? { old } : {}),
      ...(newer ? { new: newer } : {}),
    };
    drawn.set(change, picture);
    return picture;
  };
  // An SVG pair: the two cleaned drawings, drawn once for the end of the report.
  let drawings: PdfDrawings | undefined;
  const draw = shown.pictureDraw;
  if (draw) {
    const [old, newer] = await Promise.all([svgPng(draw.old, draw.size, EXPORT_PICTURE_MAX), svgPng(draw.new, draw.size, EXPORT_PICTURE_MAX)]);
    if (old || newer) drawings = { ...(old ? { old: { src: old, width: draw.size.width, height: draw.size.height } } : {}), ...(newer ? { new: { src: newer, width: draw.size.width, height: draw.size.height } } : {}) };
  }
  const leftOut = pairs.leftOut > 0 ? [MESSAGES.leftOutPagePictures(PAGE_PICTURE_CAP, pairs.leftOut)] : [];
  return { words, pictureOf, ...(drawings ? { drawings } : {}), leftOut };
}
