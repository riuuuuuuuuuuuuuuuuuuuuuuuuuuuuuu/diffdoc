// What the HTML export's view draws (Stage 9 Part C, plan decision 5), made from the views the
// result already has: the Side by Side rows of a document, an SVG's Source rows, and pictures drawn
// again as PNG (pictures.ts): the two images with the area boxes, the two SVG drawings with the
// picture areas, and for a PDF the page pairs that hold a picture or page layout change (the
// changes the text cannot show, decision 148 (d)), with their boxes as the page views draw them.
// A page picture is at most 1,200 px on its longer side and at most 50 page pairs are drawn in one
// file (plan decision 15); the pages left out keep their changes in the list, with their location,
// and the export says so in its "Left out" block at the top. An area card's crops come as PNG too.
// Browser only for the pictures: where a picture cannot be drawn, it is left out and the export says
// so in its place.
import { MESSAGES, formatLocation, type AreaCard, type ChangeCard, type PageRow } from '@diffdoc/engine';
import type { PictureBox } from '../PictureView.tsx';
import type { PictureSources, Shown } from '../Result.tsx';
import { cardPage, drawPagePair, isPageOnly, rowBoxes, rowName, rowOf } from '../pdfPages.ts';
import { svgAreaBoxes } from '../svgViews.ts';
import type { ExportBox, ExportPicture, ExportPicturePair, HtmlViews } from './html.ts';
import { EXPORT_PICTURE_MAX, PAGE_PICTURE_MAX, rasterPng, svgPng, urlPng } from './pictures.ts';

/** The size an area card's crops are drawn at in the list: the screen shows them at most 96 px wide. */
const CROP_MAX = 192;

/**
 * How many page pairs with pictures one HTML file holds (plan decision 15 (b)): the first 50 changed
 * pages in list order. The pages that are left out keep their changes in the list, with their
 * location, and the export says so in its "Left out" block at the top.
 */
export const PAGE_PICTURE_CAP = 50;

const isArea = (card: ChangeCard): card is AreaCard => card.label === 'Area added' || card.label === 'Area removed' || card.label === 'Area changed';

/** A box of the screen's picture views, for the export. */
const exportBox = (b: PictureBox, label: string): ExportBox => ({ index: b.id, number: b.number, type: b.type, side: b.side, box: b.box, label });

/** A picture source of the screen (a blob URL of the user's file, or upright pixels) drawn again as PNG. */
async function sourcePng(source: PictureSources['old']): Promise<ExportPicture | undefined> {
  const src = source.raster ? await rasterPng(source.raster, EXPORT_PICTURE_MAX) : await urlPng(source.url, source.size, EXPORT_PICTURE_MAX);
  return src ? { src, size: source.size } : undefined;
}

export interface HtmlViewsInput {
  readonly shown: Shown;
  /** The cards the export holds, in list order. */
  readonly order: readonly number[];
  /** An image result's two pictures, as the picture views show them. */
  readonly pictures?: PictureSources | undefined;
  /** An image result's numbered boxes, as the picture views draw them. */
  readonly imageBoxes?: readonly PictureBox[] | undefined;
  /** An SVG result's picture areas and plain-words line, when the drawing is done. */
  readonly svg?: { readonly areas: readonly AreaCard[]; readonly note: string } | undefined;
  /** A PDF pair: the Files the user chose, from which a page is drawn. */
  readonly pdfFiles?: { readonly old: File; readonly new: File } | undefined;
  /** Called after each picture, so a long export can say how far it is. */
  readonly onPicture?: ((done: number, all: number) => void) | undefined;
}

/**
 * The page pairs the export draws: the pages that hold a picture or a page layout change (the
 * changes the text views cannot show, decision 148 (d)), in the order the change list shows them,
 * at most `cap` of them (plan decision 15 (b)). The pages left out keep their changes in the list,
 * with their location; `leftOut` says how many.
 */
export function pagePairsOf(shown: Shown, order: readonly number[], cap = PAGE_PICTURE_CAP): { readonly rows: readonly number[]; readonly leftOut: number } {
  const rows = shown.pdfPages?.rows ?? [];
  const wanted: number[] = [];
  for (const k of order) {
    const card = shown.changes[k]!;
    if (!isPageOnly(card)) continue;
    const at = cardPage(card, k, shown);
    const row = at ? rowOf(rows, at) : -1;
    if (row >= 0 && !wanted.includes(row)) wanted.push(row);
  }
  const kept = wanted.slice(0, cap);
  // The pictures are shown in page order, whatever order the list showed the changes in.
  return { rows: [...kept].sort((a, b) => a - b), leftOut: wanted.length - kept.length };
}

export async function htmlViews(input: HtmlViewsInput): Promise<HtmlViews> {
  const { shown, order } = input;
  const listed = new Set(order);
  const crops = new Map<number, { old?: string; new?: string }>();
  for (const k of order) {
    const card = shown.changes[k]!;
    if (!isArea(card)) continue;
    const [o, n] = await Promise.all([rasterPng(card.detail.crops.old, CROP_MAX), rasterPng(card.detail.crops.new, CROP_MAX)]);
    crops.set(k, { ...(o ? { old: o } : {}), ...(n ? { new: n } : {}) });
  }
  const pictures: ExportPicturePair[] = [];
  // An image pair: the two pictures with the area boxes (IMG-3).
  if (input.pictures) {
    const [o, n] = [await sourcePng(input.pictures.old), await sourcePng(input.pictures.new)];
    const boxes = (input.imageBoxes ?? []).map((b) => {
      const card = shown.changes[b.id];
      return exportBox(b, card ? `${card.label}, ${formatLocation(card.location)}` : '');
    });
    pictures.push({ title: 'Pictures', kind: 'image', old: o, new: n, boxes });
  }
  // An SVG pair: the two cleaned drawings, with the picture areas (never counted, SPEC 3.9).
  const draw = shown.pictureDraw;
  if (draw) {
    const [o, n] = [await svgPng(draw.old, draw.size), await svgPng(draw.new, draw.size)];
    const boxes = input.svg ? svgAreaBoxes(input.svg.areas, draw).map((b) => exportBox(b, b.name ?? '')) : [];
    pictures.push({
      title: 'Drawings', kind: 'drawing', boxes, note: input.svg?.note,
      ...(o ? { old: { src: o, size: draw.size } } : {}), ...(n ? { new: { src: n, size: draw.size } } : {}),
    });
  }
  // A PDF pair: the page pairs that hold a picture or page layout change the export lists.
  const rows = shown.pdfPages?.rows ?? [];
  const leftOut: string[] = [];
  if (input.pdfFiles && rows.length) {
    const pairs = pagePairsOf(shown, order);
    if (pairs.leftOut > 0) leftOut.push(MESSAGES.leftOutPagePictures(PAGE_PICTURE_CAP, pairs.leftOut));
    for (const [done, r] of pairs.rows.entries()) {
      const row: PageRow = rows[r]!;
      const drawn = await drawPagePair(input.pdfFiles, row);
      const boxes = rowBoxes(shown, row, drawn?.new ? { width: drawn.new.width, height: drawn.new.height } : undefined)
        .filter((b) => listed.has(b.id)).map((b) => exportBox(b, b.name ?? ''));
      const o = drawn?.old && await rasterPng(drawn.old, PAGE_PICTURE_MAX);
      const n = drawn?.new && await rasterPng(drawn.new, PAGE_PICTURE_MAX);
      pictures.push({
        title: rowName(row), kind: 'page',
        note: !drawn ? MESSAGES.pageNotDrawn : row.old === undefined ? MESSAGES.onlyInNewFile : row.new === undefined ? MESSAGES.onlyInOldFile : undefined,
        boxes,
        ...(o && drawn?.old ? { old: { src: o, size: { width: drawn.old.width, height: drawn.old.height } } } : {}),
        ...(n && drawn?.new ? { new: { src: n, size: { width: drawn.new.width, height: drawn.new.height } } } : {}),
      });
      input.onPicture?.(done + 1, pairs.rows.length);
    }
  }
  return {
    ...(shown.view ? { rows: shown.view.rows } : {}),
    ...(shown.svgSource ? { svgSource: shown.svgSource } : {}),
    ...(pictures.length ? { pictures } : {}),
    ...(crops.size ? { crops } : {}),
    ...(leftOut.length ? { leftOut } : {}),
  };
}
