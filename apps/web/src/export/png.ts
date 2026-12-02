// The PNG export (Stage 9 Part D, plan decision 6): one picture of the old and the new with the
// changes marked, that can be pasted anywhere.
//
// The picture is drawn in three steps:
// 1. the views (pngViews.ts) say what the picture holds: the pairs of pictures, the key of the
//    changes that are shown as boxes, and the changed places of the documents;
// 2. the layout (pngLayout.ts) says where every line, picture and numbered box goes, and what is
//    left out when the picture would be too tall;
// 3. the drawing (pngDraw.ts) draws it, in a worker on an OffscreenCanvas where the browser allows
//    it, so the page never freezes.
//
// The limits (decision 6): a picture is at most 4,000 px on its longer side, and the whole PNG is
// at most 16 megapixels. The "Left out of this export" block is at the top, and the cut-off line is
// at the top and at the foot.
import { MESSAGES } from '@diffdoc/engine';
import { drawPng, type PngContext } from './pngDraw.ts';
import { layoutPng, type PngLayout, type PngMeasure } from './pngLayout.ts';
import { rasterBitmap, textBitmap, urlBitmap } from './pngPictures.ts';
import type { PngSource, PngViews } from './pngViews.ts';
import type { ExportInput, ExportModel } from './model.ts';
import { readableLocal, zoneOffsetOf } from './model.ts';
import { hasLongLine } from '../shortLine.ts';
import type { ExportRun } from './run.ts';
import { noRun } from './run.ts';

/** How long the worker may take before the page draws the picture itself. */
const WORKER_TIMEOUT_MS = 60_000;

/** A canvas that measures the text, or undefined where the browser has none (a test). */
function measurer(): PngMeasure | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  return (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

/** The pixels of one source, as a bitmap. */
async function bitmapOf(source: PngSource): Promise<ImageBitmap | undefined> {
  if (source.raster) return rasterBitmap(source.raster);
  if (source.url) return urlBitmap(source.url, source.size);
  if (source.text !== undefined) return textBitmap(source.text, source.size);
  return undefined;
}

/** The pixels of every source of the export, by the id the layout knows them by. */
async function bitmapsOf(sources: readonly PngSource[], run: ExportRun): Promise<Map<string, ImageBitmap>> {
  const out = new Map<string, ImageBitmap>();
  let done = 0;
  for (const source of sources) {
    if (run.cancelled()) break;
    const bitmap = await bitmapOf(source);
    if (bitmap) out.set(source.id, bitmap);
    done++;
    run.progress?.(done, sources.length);
  }
  return out;
}

/** The picture as a Blob, from the data URL a canvas gives (the page's own drawing). */
function blobOfDataUrl(url: string): Blob {
  const base64 = url.slice(url.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

/** The picture drawn on the page itself, where the browser has no worker (or the worker failed). */
async function drawOnPage(layout: PngLayout, pictures: ReadonlyMap<string, ImageBitmap>): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('the picture could not be drawn');
  const map = new Map<string, CanvasImageSource>([...pictures].map(([id, bitmap]) => [id, bitmap as CanvasImageSource]));
  drawPng(ctx as unknown as PngContext, layout, map);
  const url = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return blobOfDataUrl(url);
}

/** The picture drawn in a worker, off the page's main thread. Undefined where the browser has none. */
async function drawInWorker(layout: PngLayout, pictures: ReadonlyMap<string, ImageBitmap>, run: ExportRun): Promise<Blob | undefined> {
  if (typeof Worker !== 'function') return undefined;
  let worker: Worker | undefined;
  try {
    const { default: PngWorker } = await import('./pngWorker.ts?worker');
    worker = new PngWorker();
    const list = [...pictures].map(([id, bitmap]) => ({ id, bitmap }));
    const blob = await new Promise<Blob>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the worker took too long')), WORKER_TIMEOUT_MS);
      // The Cancel stops the drawing: the worker is ended and the picture is never made (plan decision 10).
      const stop = setInterval(() => {
        if (!run.cancelled()) return;
        clearInterval(stop);
        clearTimeout(timer);
        worker?.terminate();
        reject(new Error('the export was cancelled'));
      }, 100);
      const finish = (action: () => void) => { clearInterval(stop); clearTimeout(timer); action(); };
      worker!.onmessage = (event: MessageEvent<{ blob?: Blob; error?: string }>) => {
        if (event.data.blob) finish(() => resolve(event.data.blob!));
        else finish(() => reject(new Error(event.data.error ?? 'the worker failed')));
      };
      worker!.onerror = (event) => finish(() => reject(new Error(event.message || 'the worker failed')));
      worker!.postMessage({ layout, pictures: list }, list.map((p) => p.bitmap as Transferable));
    });
    worker.terminate();
    return blob;
  } catch {
    worker?.terminate();
    return undefined;
  }
}

/**
 * The PNG export of the result on screen: the picture, as a Blob the browser can save.
 *
 * `model` is the export model (decision 180 (a)), `input` what the screen handed over, and `views`
 * what the picture holds (pngViews.ts). `run` says how far the export is and whether it was
 * stopped: a stopped export gives back nothing, so nothing is saved (plan decision 10).
 */
export async function pngBlob(model: ExportModel, input: ExportInput, views: PngViews, run: ExportRun = noRun): Promise<Blob | undefined> {
  const measure = measurer();
  if (!measure) throw new Error('the picture could not be drawn');
  const offset = input.zoneOffsetMinutes ?? zoneOffsetOf(input.exportedAt);
  const dates = [
    `${MESSAGES.exportedAt} ${readableLocal(input.exportedAt, offset)}`,
    ...(model.date.comparedAt ? [`${MESSAGES.comparedAt} ${readableLocal(input.comparedAt, offset)}`] : []),
  ];
  const layout = layoutPng({
    title: model.files.new.name,
    subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
    date: dates.join(' · '),
    leftOut: model.leftOut.lines,
    // The quiet line about a very long line drawn shorter (12.34), the same words the screen
    // shows above its view.
    quiet: hasLongLine(model.changes) ? MESSAGES.lineDrawnShorter : undefined,
    pairs: views.pairs,
    key: views.key,
    rows: views.rows,
    total: views.total,
    cutLine: MESSAGES.pngMoreChanges,
    measure,
  });
  const pictures = await bitmapsOf(views.sources, run);
  // A stopped export makes no picture (plan decision 10).
  const blob = run.cancelled() ? undefined
    : await drawInWorker(layout, pictures, run) ?? (run.cancelled() ? undefined : await drawOnPage(layout, pictures));
  // The pixels are let go as soon as the picture is made (PRV-6).
  for (const bitmap of pictures.values()) bitmap.close();
  return blob;
}
