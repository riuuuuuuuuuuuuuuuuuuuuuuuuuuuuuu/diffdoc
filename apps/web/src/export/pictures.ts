// The pictures inside an export (Stage 9 Part C, plan decisions 5 and 10): every picture is drawn
// again by the browser into a canvas and saved as PNG, at most 2,000 px on its longer side (the
// HTML export and the PDF report; plan decision 14 (e)). The user's own bytes never go into an
// export, so no hidden metadata rides along. Browser only: in a test with no canvas, a picture that
// cannot be drawn is left out and the export says so in its place.
import type { Raster, Size } from '@diffdoc/engine';

/** The longest side of a picture inside the HTML export and the PDF report (plan decision 10). */
export const EXPORT_PICTURE_MAX = 2000;

/**
 * The longest side of a PDF page picture inside the HTML export (plan decision 15 (a)): the page
 * pictures are at most 1,200 px, so a file with many changed pages stays small.
 */
export const PAGE_PICTURE_MAX = 1200;

/** How long a picture may take to load before it is left out of the export. */
const LOAD_TIMEOUT_MS = 10_000;

/** The size a picture is drawn at: its own size, made smaller so its longer side is at most `max`. */
export function fitWithin(size: Size, max: number): Size {
  const scale = Math.min(1, max / Math.max(size.width, size.height, 1));
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** A drawing surface: a page canvas. */
type Surface = HTMLCanvasElement;

/** A canvas of this size, or undefined where the browser has none (a test). */
function canvasOf(size: Size): Surface | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    return canvas.getContext('2d') ? canvas : undefined;
  } catch {
    return undefined;
  }
}

const context2d = (surface: Surface) => surface.getContext('2d')!;

/**
 * The canvas as PNG data (a `data:image/png;base64,...` URL). Made with `toDataURL`, which encodes
 * at once: the browser's asynchronous encoders (`toBlob`, `convertToBlob`) wait for an idle moment
 * of the page and gave up waiting only after 1 s each on the result screen (measured in Part C:
 * the 400 crops of a 200-area pair took 203 s that way).
 */
async function pngOf(canvas: Surface): Promise<string | undefined> {
  const url = canvas.toDataURL('image/png');
  // Free the canvas's pixels at once (PRV-6).
  canvas.width = 0;
  canvas.height = 0;
  return url.startsWith('data:image/png;base64,') ? url : undefined;
}

/** Pixels the site already holds (a crop, an upright picture, a drawn page) as PNG data. */
export async function rasterPng(raster: Raster, max = EXPORT_PICTURE_MAX): Promise<string | undefined> {
  const size = fitWithin(raster, max);
  const full = canvasOf(raster);
  if (!full) return undefined;
  context2d(full).putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  if (size.width === raster.width && size.height === raster.height) return pngOf(full);
  const small = canvasOf(size);
  if (!small) return undefined;
  const context = context2d(small);
  context.imageSmoothingQuality = 'high';
  context.drawImage(full, 0, 0, size.width, size.height);
  full.width = 0;
  full.height = 0;
  return pngOf(small);
}

/** A picture from a URL of our own (a blob URL of the user's file, or of a cleaned SVG) as PNG data. */
export async function urlPng(url: string, size: Size, max = EXPORT_PICTURE_MAX, white = false): Promise<string | undefined> {
  // No canvas (a test): nothing can be drawn, so the picture is not even loaded.
  const drawn = fitWithin(size, max);
  const canvas = typeof Image === 'undefined' ? undefined : canvasOf(drawn);
  if (!canvas) return undefined;
  const image = await new Promise<HTMLImageElement | undefined>((resolve) => {
    const img = new Image();
    // A picture that does not load in time is left out (the time the SVG drawing allows, decision 153 (i)).
    const timer = setTimeout(() => resolve(undefined), LOAD_TIMEOUT_MS);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(undefined); };
    img.src = url;
  });
  if (!image) { canvas.width = 0; canvas.height = 0; return undefined; }
  const context = context2d(canvas);
  context.imageSmoothingQuality = 'high';
  // A drawing (an SVG) has white behind its transparent parts, as the site compares it (decision 153 (a)).
  if (white) { context.fillStyle = '#ffffff'; context.fillRect(0, 0, drawn.width, drawn.height); }
  context.drawImage(image, 0, 0, drawn.width, drawn.height);
  return pngOf(canvas);
}

/** The cleaned text of an SVG (never the user's file) drawn as a picture, as PNG data (decision 153). */
export async function svgPng(text: string, size: Size, max = EXPORT_PICTURE_MAX): Promise<string | undefined> {
  if (typeof URL.createObjectURL !== 'function') return undefined;
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    return await urlPng(url, size, max, true);
  } finally {
    URL.revokeObjectURL(url);
  }
}
