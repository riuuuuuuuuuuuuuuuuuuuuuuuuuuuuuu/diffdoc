// The EXIF orientation tag, and turning the pixels upright with it (SPEC 3.8,
// IMG-2, Stage 5 decision 98). Only the orientation tag is read here; the
// metadata reader of Part B2 may replace this small parser.

import type { Raster } from '../../model/file.ts';

/** EXIF orientation 1 to 8. 1 is upright; 2, 4, 5 and 7 are mirrored. */
export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const ORIENTATION_TAG = 0x0112;
const SHORT = 3;

/**
 * The orientation stored in an EXIF block: a TIFF header ("II*\0" or "MM\0*")
 * and its first directory. A leading "Exif\0\0" (as in a JPEG APP1 segment and
 * some WebP files) is skipped. Anything missing, unreadable or out of range is
 * 1, upright: a broken tag never stops a comparison.
 */
export function exifOrientation(exif: Uint8Array): Orientation {
  let t = exif;
  if (t.length >= 6 && t[0] === 0x45 && t[1] === 0x78 && t[2] === 0x69 && t[3] === 0x66 && t[4] === 0 && t[5] === 0) t = t.subarray(6);
  if (t.length < 8) return 1;
  const little = t[0] === 0x49 && t[1] === 0x49;
  if (!little && !(t[0] === 0x4d && t[1] === 0x4d)) return 1;
  const view = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (i: number) => view.getUint16(i, little);
  if (u16(2) !== 42) return 1;
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > t.length) return 1;
  const count = u16(ifd);
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > t.length) return 1;
    if (u16(entry) !== ORIENTATION_TAG) continue;
    if (u16(entry + 2) !== SHORT) return 1;
    const value = u16(entry + 8);
    return value >= 1 && value <= 8 ? (value as Orientation) : 1;
  }
  return 1;
}

/** True when the orientation turns the picture a quarter turn, so width and height swap. */
export const swapsSides = (orientation: Orientation) => orientation >= 5;

/**
 * The upright picture. Orientations 1 to 4 keep the size; 5 to 8 swap width
 * and height. Each output pixel is taken from the stored pixel the EXIF
 * definition puts there: for 6, the stored first row becomes the right-hand
 * column (a quarter turn clockwise); for 8, the left-hand column.
 */
export function applyOrientation(raster: Raster, orientation: Orientation): Raster {
  if (orientation === 1) return raster;
  const { width: w, height: h } = raster;
  const src = raster.data.byteOffset % 4 === 0 ? raster.data : raster.data.slice();
  const swap = swapsSides(orientation);
  const outW = swap ? h : w;
  const outH = swap ? w : h;
  const out = new Uint8ClampedArray(src.length);
  const s32 = new Uint32Array(src.buffer, src.byteOffset, w * h);
  const o32 = new Uint32Array(out.buffer, 0, w * h);
  // Stored position for output (x, y): sx = ax * x + bx * y + cx, sy = ay * x + by * y + cy.
  const [ax, bx, cx, ay, by, cy] = ({
    2: [-1, 0, w - 1, 0, 1, 0],
    3: [-1, 0, w - 1, 0, -1, h - 1],
    4: [1, 0, 0, 0, -1, h - 1],
    5: [0, 1, 0, 1, 0, 0],
    6: [0, 1, 0, -1, 0, h - 1],
    7: [0, -1, w - 1, -1, 0, h - 1],
    8: [0, -1, w - 1, 1, 0, 0],
  } as const)[orientation];
  const stepX = ay * w + ax; // stored index step for one output pixel to the right
  for (let y = 0, o = 0; y < outH; y++) {
    let s = (by * y + cy) * w + (bx * y + cx);
    for (let x = 0; x < outW; x++, o++, s += stepX) o32[o] = s32[s]!;
  }
  return { width: outW, height: outH, data: out };
}
