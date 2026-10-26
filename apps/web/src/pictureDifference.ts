// The Difference view (Stage 5 Part F2, VIEW-10): where the two aligned pictures differ, as a picture. Built here from the
// pictures the page already has, drawn through the same move the other views use, so a shifted pair lines up. No engine
// change: it reads pixels only in this module and keeps one byte per pixel.
import type { PictureMove, Raster, Size } from '@diffdoc/engine';
import type { PictureSource } from './PictureView.tsx';

/** The map is made at most this large (a picture above it is reduced), so a 12 MP pair costs a 4 MB map, not 12 MB. */
export const DIFFERENCE_MAX_PIXELS = 4_000_000;

/** The size the map is made at: the new picture's own size, reduced when it is above the ceiling. */
export function differenceSize(size: Size): Size {
  const k = Math.min(1, Math.sqrt(DIFFERENCE_MAX_PIXELS / (size.width * size.height)));
  return { width: Math.max(1, Math.round(size.width * k)), height: Math.max(1, Math.round(size.height * k)) };
}

/** The brightness-weighted YIQ distance of SPEC decision 100, as the byte round(difference x 255): 0 identical, 255 black against white. */
function distanceByte(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  const y = 0.29889531 * dr + 0.58662247 * dg + 0.11448223 * db;
  const i = 0.59597799 * dr - 0.2741761 * dg - 0.32180189 * db;
  const q = 0.21147017 * dr - 0.52261711 * dg + 0.31114694 * db;
  return Math.round(Math.min(1, Math.sqrt((0.5053 * y * y + 0.299 * i * i + 0.1957 * q * q) / (0.5053 * 255 * 255))) * 255);
}

/**
 * The difference of two pictures of the same size (RGBA, as a canvas gives them): one byte per pixel, 0 where they are the
 * same. Transparency as in SPEC decision 97: two pixels are compared blended over white and blended over black, and the
 * larger difference counts, so fully transparent pixels are equal whatever colour they hide.
 */
export function differenceMap(a: ArrayLike<number>, b: ArrayLike<number>): Uint8Array {
  const count = Math.floor(a.length / 4), out = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    const k = p * 4, alphaA = a[k + 3]!, alphaB = b[k + 3]!;
    if (alphaA === 255 && alphaB === 255) {
      out[p] = distanceByte(a[k]!, a[k + 1]!, a[k + 2]!, b[k]!, b[k + 1]!, b[k + 2]!);
      continue;
    }
    let worst = 0;
    for (const back of [255, 0]) {
      const fa = alphaA / 255, fb = alphaB / 255;
      const d = distanceByte(
        a[k]! * fa + back * (1 - fa), a[k + 1]! * fa + back * (1 - fa), a[k + 2]! * fa + back * (1 - fa),
        b[k]! * fb + back * (1 - fb), b[k + 1]! * fb + back * (1 - fb), b[k + 2]! * fb + back * (1 - fb));
      if (d > worst) worst = d;
    }
    out[p] = worst;
  }
  return out;
}

/**
 * Pixels the old picture does not fully cover (outside it, after the move) are not compared: they are set to 0, as
 * SPEC decision 95 leaves the strips only one picture covers out of the comparison. `cover` is RGBA of a solid
 * rectangle drawn through the old picture's move; an edge pixel only partly covered counts as not covered.
 */
export function maskUncovered(map: Uint8Array, cover: ArrayLike<number>): Uint8Array {
  for (let p = 0; p < map.length; p++) if (cover[p * 4 + 3]! < 255) map[p] = 0;
  return map;
}

/**
 * The map as a picture: no difference is black, the more different a pixel the brighter. A pixel counts only when its
 * byte is more than the cut-off's byte round(cutoff x 255) (SPEC decision 112), so differences the sensitivity slider
 * ignores draw as black.
 */
export function differenceImage(map: Uint8Array, cutoff: number): Uint8ClampedArray {
  const limit = Math.round(cutoff * 255), out = new Uint8ClampedArray(map.length * 4);
  for (let p = 0; p < map.length; p++) {
    const v = map[p]! > limit ? map[p]! : 0, k = p * 4;
    out[k] = v; out[k + 1] = v; out[k + 2] = v; out[k + 3] = 255;
  }
  return out;
}

/**
 * A picture to draw into a canvas: the file as the browser decodes it, or the upright pixels. `scale` is how much of its
 * size it is drawn at; a picture drawn well under its size is turned into a bitmap of that size at once and the full-size
 * decode is let go, so the pass never holds a full-size copy of a 12 MP picture. Whatever is made is added to `scratch`.
 */
async function drawable(source: PictureSource, scale: number, scratch: Array<() => void>): Promise<CanvasImageSource> {
  if (source.raster) {
    const canvas = document.createElement('canvas');
    scratch.push(() => { canvas.width = 0; canvas.height = 0; });
    canvas.width = source.raster.width;
    canvas.height = source.raster.height;
    canvas.getContext('2d')!.putImageData(new ImageData(source.raster.data as Uint8ClampedArray<ArrayBuffer>, canvas.width, canvas.height), 0, 0);
    return canvas;
  }
  const image = new Image();
  scratch.push(() => image.removeAttribute('src'));
  image.src = source.url!;
  await image.decode();
  if (scale >= 0.999) return image;
  const bitmap = await createImageBitmap(image, {
    resizeWidth: Math.max(1, Math.round(source.size.width * scale)), resizeHeight: Math.max(1, Math.round(source.size.height * scale)), resizeQuality: 'high',
  });
  scratch.push(() => bitmap.close());
  image.removeAttribute('src');
  return bitmap;
}

/**
 * The difference map of an old and a new picture, in the new picture's frame: the new picture as it is, the old one
 * through `move`. Drawn into canvases of the map's size and read back once each; every canvas, decoded picture and bitmap
 * made on the way is let go before it returns, whether it worked or not.
 */
export async function computeDifference(old: PictureSource, current: PictureSource, move: PictureMove): Promise<{ map: Uint8Array } & Size> {
  const { width, height } = differenceSize(current.size);
  const kx = width / current.size.width, ky = height / current.size.height;
  const scratch: Array<() => void> = [];
  const read = async (source: PictureSource, m: PictureMove, solid = false) => {
    const canvas = document.createElement('canvas');
    scratch.push(() => { canvas.width = 0; canvas.height = 0; });
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingQuality = 'high';
    // The same matrix the other views give the picture (pictureGeometry.sideMatrix), at the map's scale.
    context.setTransform(kx * m.a, ky * m.b, -kx * m.b, ky * m.a, kx * m.tx, ky * m.ty);
    if (solid) context.fillRect(0, 0, source.size.width, source.size.height);
    else context.drawImage(await drawable(source, Math.min(1, kx * Math.hypot(m.a, m.b)), scratch), 0, 0, source.size.width, source.size.height);
    return context.getImageData(0, 0, width, height).data;
  };
  try {
    const [a, b] = [await read(old, move), await read(current, { a: 1, b: 0, tx: 0, ty: 0 })];
    return { map: maskUncovered(differenceMap(a, b), await read(old, move, true)), width, height };
  } finally {
    for (const release of scratch) release();
  }
}

/** The map as a raster the view can draw. */
export const differenceRaster = (found: { map: Uint8Array } & Size, cutoff: number): Raster =>
  ({ width: found.width, height: found.height, data: differenceImage(found.map, cutoff) });
