// The pixels of the pictures in a PNG export (Stage 9 Part D, plan decision 6).
//
// Every picture is drawn again by the browser, so the user's own bytes never go into the export and
// no hidden metadata rides along. Each one is at most 4,000 px on its longer side (decision 6), and
// the pixels are handed to the drawing as an ImageBitmap, which can be moved to the worker without
// a copy.
import type { Raster, Size } from '@diffdoc/engine';
import type { PngContext } from './pngDraw.ts';
import { fitWithin } from './pictures.ts';
import { PNG_PICTURE_MAX } from './pngLayout.ts';

/** How long a picture may take to load before it is left out. */
const LOAD_TIMEOUT_MS = 10_000;

/** A canvas and the way to take its pixels. */
interface Surface {
  readonly canvas: OffscreenCanvas | HTMLCanvasElement;
  readonly ctx: PngContext;
  readonly bitmap: () => Promise<ImageBitmap | undefined>;
}

/** A canvas of this size, or undefined where the browser has none (a test). */
function surface(width: number, height: number): Surface | undefined {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    return { canvas, ctx: ctx as unknown as PngContext, bitmap: async () => canvas.transferToImageBitmap() };
  }
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  return {
    canvas,
    ctx: ctx as unknown as PngContext,
    bitmap: async () => (typeof createImageBitmap === 'function' ? await createImageBitmap(canvas) : undefined),
  };
}

/** Loads a picture from a URL of our own (a blob URL of the user's file, or of a cleaned SVG). */
function loadImage(url: string): Promise<HTMLImageElement | undefined> {
  if (typeof Image === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(undefined), LOAD_TIMEOUT_MS);
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); resolve(undefined); };
    image.src = url;
  });
}

/** The pixels the site already holds (a drawn page, an upright picture) as a bitmap. */
export async function rasterBitmap(raster: Raster, max = PNG_PICTURE_MAX): Promise<ImageBitmap | undefined> {
  const size = fitWithin(raster, max);
  const full = surface(raster.width, raster.height);
  if (!full) return undefined;
  full.ctx.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  if (size.width === raster.width && size.height === raster.height) return full.bitmap();
  const small = surface(size.width, size.height);
  if (!small) return undefined;
  small.ctx.drawImage(full.canvas as CanvasImageSource, 0, 0, size.width, size.height);
  return small.bitmap();
}

/** A picture from a URL of our own (a blob URL of the user's file) as a bitmap. */
export async function urlBitmap(url: string, size: Size, max = PNG_PICTURE_MAX): Promise<ImageBitmap | undefined> {
  const drawn = fitWithin(size, max);
  const image = await loadImage(url);
  if (!image) return undefined;
  const s = surface(drawn.width, drawn.height);
  if (!s) return undefined;
  s.ctx.drawImage(image, 0, 0, drawn.width, drawn.height);
  return s.bitmap();
}

/** The cleaned text of an SVG (never the user's file) as a bitmap, with white behind it. */
export async function textBitmap(text: string, size: Size, max = PNG_PICTURE_MAX): Promise<ImageBitmap | undefined> {
  if (typeof URL.createObjectURL !== 'function') return undefined;
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const image = await loadImage(url);
    if (!image) return undefined;
    const drawn = fitWithin(size, max);
    const s = surface(drawn.width, drawn.height);
    if (!s) return undefined;
    s.ctx.fillStyle = '#ffffff';
    s.ctx.fillRect(0, 0, drawn.width, drawn.height);
    s.ctx.drawImage(image, 0, 0, drawn.width, drawn.height);
    return s.bitmap();
  } finally {
    URL.revokeObjectURL(url);
  }
}
