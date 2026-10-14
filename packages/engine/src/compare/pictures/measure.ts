// The difference map: one byte per pixel saying how far apart the two pictures
// are there (plan 3.5, 3.6). Pixels in, bytes out; nothing here knows about
// file types.
//
// - Same frame (plan section 2, change 1): when the canvas sizes differ, the
//   new picture is brought to the old picture's frame by the canvas ratio, the
//   same scale across and down (the smaller of the two ratios, plan 3.8), from
//   the top left. It is sampled as it goes (bilinear), never copied (plan 3.5).
//   Old-frame pixels the scaled new picture does not cover are not compared
//   (SPEC decision 95): their byte is 0.
// - Transparency (decision 97): both pixels are blended over white and over
//   black, and the larger difference counts.
// - The measure (decision 100): the brightness-weighted YIQ distance, 0 for
//   identical and 1 for black against white, stored as round(value × 255).
// - The map keeps each pixel's own difference. A pixel counts as changed at
//   a cut-off when its byte is over the cut-off's byte (`cutoffByte`) and the
//   neighbourhood tolerance holds (plan 3.6, `changedMask`): both ways (old
//   pixel against the new picture's 3 × 3 neighbourhood, new pixel against
//   the old one) it differs from every neighbour by more than the cut-off. So
//   the one-pixel seams resampling and anti-aliasing leave along edges are not
//   changes. A change less than three pixels wide is not either (decision
//   102). The map serves every cut-off, so the slider (Part E) only regroups.

import type { Box, Raster } from '../../model/file.ts';

/** The YIQ weights and conversion of decision 100. */
const WY = 0.5053, WI = 0.299, WQ = 0.1957;
/** s at which a difference reaches 1 (black against white): WY × 255². */
const FULL = WY * 255 * 255;
/** Below this s, a difference rounds to byte 0. */
const ZERO = WY * 0.25;

function yiq(dr: number, dg: number, db: number): number {
  const y = 0.29889531 * dr + 0.58662247 * dg + 0.11448223 * db;
  const i = 0.59597799 * dr - 0.2741761 * dg - 0.32180189 * db;
  const q = 0.21147017 * dr - 0.52261711 * dg + 0.31114694 * db;
  return WY * y * y + WI * i * i + WQ * q * q;
}

/**
 * The squared distance of two pixels, each given premultiplied (the colour
 * over black) with its alpha: blended over black the colours differ by the
 * premultiplied difference, over white by that minus the alpha difference.
 */
export function distance(a: Float64Array, b: Float64Array): number {
  const dr = a[0]! - b[0]!, dg = a[1]! - b[1]!, db = a[2]! - b[2]!, da = a[3]! - b[3]!;
  const black = yiq(dr, dg, db);
  return da === 0 ? black : Math.max(black, yiq(dr - da, dg - da, db - da));
}

/** True when the machine stores the low byte of a 32-bit word first. */
const LITTLE_ENDIAN = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
/** Where red, green, blue and alpha sit in a pixel read as one 32-bit word. */
const [R, G, B, A] = LITTLE_ENDIAN ? [0, 8, 16, 24] : [24, 16, 8, 0];

/** `distance` for two pixels read as 32-bit words (straight RGBA). */
function wordDistance(ow: number, nw: number): number {
  const oa = (ow >>> A) & 255, na = (nw >>> A) & 255;
  if (oa === 255 && na === 255) {
    return yiq(((ow >>> R) & 255) - ((nw >>> R) & 255), ((ow >>> G) & 255) - ((nw >>> G) & 255), ((ow >>> B) & 255) - ((nw >>> B) & 255));
  }
  const fo = oa / 255, fn = na / 255, da = oa - na;
  const dr = ((ow >>> R) & 255) * fo - ((nw >>> R) & 255) * fn;
  const dg = ((ow >>> G) & 255) * fo - ((nw >>> G) & 255) * fn;
  const db = ((ow >>> B) & 255) * fo - ((nw >>> B) & 255) * fn;
  const black = yiq(dr, dg, db);
  return da === 0 ? black : Math.max(black, yiq(dr - da, dg - da, db - da));
}

/**
 * round(sqrt(t)) for t = s / WY in levels squared, looked up by floor(4t):
 * the rounding steps up at t = (k + 0.5)², where 4t = 4k² + 4k + 1 is a whole
 * number, so the table is exact. Faster than a square root per pixel.
 */
const ROOTS = (() => {
  const table = new Uint8Array(4 * 255 * 255 + 1);
  for (let n = 0; n < table.length; n++) table[n] = Math.min(255, Math.round(Math.sqrt(n / 4)));
  return table;
})();
const QUARTERS = 4 / WY;
const toByte = (s: number) => (s >= FULL ? 255 : ROOTS[(s * QUARTERS) | 0]!);

/** A cut-off (0 to 1, SPEC decision 100) as the byte the map is compared with: changed means byte > this. */
export const cutoffByte = (cutoff: number) => Math.round(cutoff * 255);

/** Two pixels match at a cut-off byte when their distance is below this: their difference rounds to the cut-off's byte or less. */
export const matchLimit = (cut: number) => WY * (cut + 0.5) * (cut + 0.5);

/** The difference of two straight (not premultiplied) RGBA pixels, 0 to 1 (decisions 97 and 100). */
export function pixelDifference(p: readonly number[], q: readonly number[]): number {
  const pm = (c: readonly number[]) => Float64Array.of(c[0]! * c[3]! / 255, c[1]! * c[3]! / 255, c[2]! * c[3]! / 255, c[3]!);
  return Math.min(1, Math.sqrt(distance(pm(p), pm(q)) / FULL));
}

/** How the new picture sits in the old picture's frame: new pixel = frame pixel / scale. */
export interface Frame {
  /** Frame (old) pixels per new pixel. 1 when the canvas sizes are equal. */
  readonly scale: number;
  /** The part of the old frame the new picture covers, from the top left. Only this part is compared. */
  readonly covered: Box;
}

export function frameFor(oldPicture: Raster, newPicture: Raster): Frame {
  const { width: w, height: h } = oldPicture;
  if (newPicture.width === w && newPicture.height === h) return { scale: 1, covered: { x: 0, y: 0, width: w, height: h } };
  const scale = Math.min(w / newPicture.width, h / newPicture.height);
  return {
    scale,
    covered: {
      x: 0, y: 0,
      width: Math.max(1, Math.min(w, Math.round(newPicture.width * scale))),
      height: Math.max(1, Math.min(h, Math.round(newPicture.height * scale))),
    },
  };
}

/** Reads pixels of a picture premultiplied, as `distance` wants them. */
export type PixelReader = (x: number, y: number, out: Float64Array) => void;

/** A picture's own pixels. */
export function reader(picture: Raster): PixelReader {
  const { width, data } = picture;
  return (x, y, out) => {
    const i = (y * width + x) * 4, a = data[i + 3]!;
    if (a === 255) { out[0] = data[i]!; out[1] = data[i + 1]!; out[2] = data[i + 2]!; out[3] = 255; return; }
    const f = a / 255;
    out[0] = data[i]! * f; out[1] = data[i + 1]! * f; out[2] = data[i + 2]! * f; out[3] = a;
  };
}

/** The new picture as seen in the old frame: itself when the sizes are equal, else sampled bilinearly through the frame. */
export function framedReader(picture: Raster, frame: Frame): PixelReader {
  if (frame.scale === 1) return reader(picture);
  const { width, height, data } = picture;
  const inverse = 1 / frame.scale;
  return (x, y, out) => {
    const sx = Math.min(width - 1, Math.max(0, (x + 0.5) * inverse - 0.5));
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) * inverse - 0.5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const fx = sx - x0, fy = sy - y0;
    out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
    const add = (px: number, py: number, weight: number) => {
      if (weight === 0) return;
      const i = (py * width + px) * 4, a = data[i + 3]!, f = (a / 255) * weight;
      out[0] = out[0]! + data[i]! * f; out[1] = out[1]! + data[i + 1]! * f; out[2] = out[2]! + data[i + 2]! * f; out[3] = out[3]! + a * weight;
    };
    add(x0, y0, (1 - fx) * (1 - fy));
    add(x1, y0, fx * (1 - fy));
    add(x0, y1, (1 - fx) * fy);
    add(x1, y1, fx * fy);
  };
}

/** A picture's pixels as 32-bit words, without copying when the bytes allow it. */
function words(r: Raster): Uint32Array {
  const n = r.width * r.height, d = r.data;
  return d.byteOffset % 4 === 0 ? new Uint32Array(d.buffer, d.byteOffset, n) : new Uint32Array(d.slice(0, n * 4).buffer);
}

/** The difference map of two pictures of the same size, read as words. Kept apart so it compiles on its own. */
function sameSizeMap(o32: Uint32Array, n32: Uint32Array, map: Uint8Array, w: number, h: number, checkCancel: () => void): void {
  // Equal words are equal pixels, which is nearly every pixel of a small edit.
  for (let y = 0; y < h; y++) {
    if (y % 256 === 0) checkCancel();
    for (let p = y * w, end = p + w; p < end; p++) {
      const ow = o32[p]!, nw = n32[p]!;
      if (ow === nw) continue;
      let s: number;
      if ((ow >>> A & nw >>> A & 255) === 255) {
        // Both opaque, the common case, written out here for speed.
        const dr = ((ow >>> R) & 255) - ((nw >>> R) & 255), dg = ((ow >>> G) & 255) - ((nw >>> G) & 255), db = ((ow >>> B) & 255) - ((nw >>> B) & 255);
        const yy = 0.29889531 * dr + 0.58662247 * dg + 0.11448223 * db;
        const ii = 0.59597799 * dr - 0.2741761 * dg - 0.32180189 * db;
        const qq = 0.21147017 * dr - 0.52261711 * dg + 0.31114694 * db;
        s = WY * yy * yy + WI * ii * ii + WQ * qq * qq;
      } else s = wordDistance(ow, nw);
      if (s >= ZERO) map[p] = s >= FULL ? 255 : ROOTS[(s * QUARTERS) | 0]!;
    }
  }
}

/** True when `word` differs at the match limit from every neighbour of p (at x, y) in `other`, within the w × h compared part of a row length `stride`. */
function differsFromAll(word: number, other: Uint32Array, x: number, y: number, p: number, stride: number, w: number, h: number, match: number): boolean {
  const left = x > 0 ? -1 : 0, right = x < w - 1 ? 1 : 0;
  for (let dy = y > 0 ? -1 : 0, bottom = y < h - 1 ? 1 : 0; dy <= bottom; dy++) {
    for (let dx = left, q = p + dy * stride + left; dx <= right; dx++, q++) {
      if ((dx | dy) !== 0 && wordDistance(word, other[q]!) < match) return false;
    }
  }
  return true;
}

/** The changed mask of two pictures of the same size, read as words. */
function sameSizeMask(o32: Uint32Array, n32: Uint32Array, data: Uint8Array, bits: Uint8Array, stride: number, w: number, h: number, cut: number, checkCancel: () => void): void {
  const match = matchLimit(cut);
  for (let y = 0; y < h; y++) {
    if (y % 256 === 0) checkCancel();
    for (let x = 0, p = y * stride; x < w; x++, p++) {
      if (data[p]! <= cut) continue;
      if (differsFromAll(o32[p]!, n32, x, y, p, stride, w, h, match) && differsFromAll(n32[p]!, o32, x, y, p, stride, w, h, match)) {
        bits[p >> 3] = bits[p >> 3]! | (1 << (p & 7));
      }
    }
  }
}

/** One byte per pixel of the old frame, row by row: the pixel's own difference, round(value × 255). */
export interface DifferenceMap {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/**
 * The difference map of two pictures in the old picture's frame. `checkCancel`
 * is called every few hundred rows (plan 3.12).
 */
export function differenceMap(oldPicture: Raster, newPicture: Raster, frame: Frame, checkCancel: () => void = () => {}): DifferenceMap {
  const { width: w, height: h } = oldPicture;
  const map = new Uint8Array(w * h);
  if (frame.scale === 1) {
    sameSizeMap(words(oldPicture), words(newPicture), map, w, h, checkCancel);
  } else {
    const oldAt = reader(oldPicture), newAt = framedReader(newPicture, frame);
    const op = new Float64Array(4), np = new Float64Array(4);
    const { width: cw, height: ch } = frame.covered;
    for (let y = 0; y < ch; y++) {
      if (y % 256 === 0) checkCancel();
      for (let x = 0, p = y * w; x < cw; x++, p++) {
        oldAt(x, y, op);
        newAt(x, y, np);
        const s = distance(op, np);
        if (s >= ZERO) map[p] = toByte(s);
      }
    }
  }
  return { width: w, height: h, data: map };
}

/** One bit per pixel of the old frame: set when the pixel counts as changed. */
export interface ChangedMask {
  readonly width: number;
  readonly height: number;
  readonly bits: Uint8Array;
}

export const isChanged = (mask: ChangedMask, p: number) => (mask.bits[p >> 3]! & (1 << (p & 7))) !== 0;

/**
 * The pixels that count as changed at a cut-off byte: their own difference is
 * over it, and the neighbourhood tolerance holds both ways (old pixel against
 * every pixel of the new picture's 3 × 3 neighbourhood, and new against old).
 * Only pixels over the cut-off are looked at, so the cost grows with them.
 */
export function changedMask(
  oldPicture: Raster, newPicture: Raster, frame: Frame, map: DifferenceMap, cut: number, checkCancel: () => void = () => {},
): ChangedMask {
  const { width: w, data } = map;
  const bits = new Uint8Array(Math.ceil((w * map.height) / 8));
  const match = matchLimit(cut);
  const { width: cw, height: ch } = frame.covered;
  const set = (p: number) => { bits[p >> 3] = bits[p >> 3]! | (1 << (p & 7)); };
  if (frame.scale === 1) {
    sameSizeMask(words(oldPicture), words(newPicture), data, bits, w, cw, ch, cut, checkCancel);
    return { width: w, height: map.height, bits };
  }
  const oldAt = reader(oldPicture), newAt = framedReader(newPicture, frame);
  const op = new Float64Array(4), np = new Float64Array(4), q = new Float64Array(4);
  const differsFromAll = (pixel: Float64Array, other: PixelReader, x: number, y: number) => {
    for (let yy = Math.max(0, y - 1); yy <= Math.min(ch - 1, y + 1); yy++) {
      for (let xx = Math.max(0, x - 1); xx <= Math.min(cw - 1, x + 1); xx++) {
        if (xx === x && yy === y) continue;
        other(xx, yy, q);
        if (distance(pixel, q) < match) return false;
      }
    }
    return true;
  };
  for (let y = 0; y < ch; y++) {
    if (y % 256 === 0) checkCancel();
    for (let x = 0, p = y * w; x < cw; x++, p++) {
      if (data[p]! <= cut) continue;
      oldAt(x, y, op);
      newAt(x, y, np);
      if (differsFromAll(op, newAt, x, y) && differsFromAll(np, oldAt, x, y)) set(p);
    }
  }
  return { width: w, height: map.height, bits };
}
