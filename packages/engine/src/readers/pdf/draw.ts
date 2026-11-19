// The drawing of a PDF page (Stage 6 Part C1, Stage 7 Part C): a page drawn at a
// scale, as the pixels it is drawn with.
//
// The canvas factory is the document's own: ours in a browser worker (decision 131),
// pdf.js's own in Node. The same code therefore draws a page in the browser and in
// Node, and the reading of a scanned page (Stage 7 Part C) is drawn here too.

import type { Raster } from '../../model/file.ts';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

/** pdf.js's canvas factory as the document holds it: ours in a browser worker, its own (Skia) in Node. */
export interface CanvasFactory {
  create(width: number, height: number): { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D };
  destroy(entry: { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D }): void;
}

/**
 * The longest side a drawn PDF page may have (Stage 10 Part E2, plan decision 11): the same rule
 * the SVG drawing and the PNG export use (4,000 px). It is a cap on the drawing for the views and
 * for the picture comparison; the reading of a scanned page draws at 300 dpi and is not capped
 * (it has its own limit: 50 scanned pages a file, decision 161).
 */
export const PAGE_DRAW_MAX = 4000;

/**
 * The scale a page of `drawnWidth` x `drawnHeight` points (as it is drawn at 72 dpi) is drawn at:
 * the wanted scale, made smaller so the longer side is at most PAGE_DRAW_MAX pixels. A page that
 * fits is drawn at the wanted scale, as it always was.
 */
export function cappedScale(drawnWidth: number, drawnHeight: number, wanted: number): number {
  const longer = Math.max(drawnWidth, drawnHeight);
  if (!(longer > 0)) return wanted;
  const cap = PAGE_DRAW_MAX / longer;
  return cap < wanted ? cap : wanted;
}

/** One page drawn in grey: 8 bits a pixel, row by row: 0 black, 255 white. */
export interface GreyPage {
  readonly width: number;
  readonly height: number;
  /** 8-bit grey, row by row: 0 black, 255 white. */
  readonly pixels: Uint8Array;
}

/**
 * One page drawn at `scale`, read back as RGBA. Annotations are never drawn (decision 131).
 * The canvas is let go before this returns; the page itself is the caller's to clean up.
 * `rotation` turns the page: left out, the page is drawn as it is stored (its own /Rotate
 * applied, as pdf.js does it); given, the page is drawn turned that many degrees further
 * (decision 21: a page that is turned on the paper).
 */
export async function drawRgba(page: PDFPageProxy, factory: CanvasFactory, scale: number, annotationMode: number, rotation?: number): Promise<Raster> {
  const viewport = page.getViewport({ scale, ...(rotation === undefined ? {} : { rotation }) });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const canvas = factory.create(width, height);
  try {
    await page.render({ canvas: canvas.canvas as unknown as HTMLCanvasElement, canvasContext: canvas.context as unknown as CanvasRenderingContext2D, viewport, annotationMode }).promise;
    const { data } = canvas.context.getImageData(0, 0, width, height);
    return { width, height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength) };
  } finally {
    factory.destroy(canvas);
  }
}

/** A drawing's pixels as grey: 8 bits a pixel, row by row. */
export function greyOf(raster: Raster): GreyPage {
  const pixels = new Uint8Array(raster.width * raster.height);
  for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
    pixels[i] = (raster.data[p]! * 77 + raster.data[p + 1]! * 150 + raster.data[p + 2]! * 29) >> 8;
  }
  return { width: raster.width, height: raster.height, pixels };
}

/**
 * One page drawn at `dpi` and turned into grey (Stage 7 Part C, step C1: the picture the
 * reading engine reads). The page is drawn the way drawPage draws it, at `dpi / 72`, and
 * the pixels are the drawing's luma. `rotation` turns the page (decision 21).
 */
export async function drawGrey(page: PDFPageProxy, factory: CanvasFactory, dpi: number, annotationMode: number, rotation?: number): Promise<GreyPage> {
  return greyOf(await drawRgba(page, factory, dpi / 72, annotationMode, rotation));
}
