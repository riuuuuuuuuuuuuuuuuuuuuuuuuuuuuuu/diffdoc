// The difference map: one byte per pixel saying how far apart the two pictures
// are there (plan 3.5, 3.6). Pixels in, bytes out; nothing here knows about
// file types.
//
// - Same frame (plan section 2, change 1): when the canvas sizes differ, the
//   new picture is brought to the old picture's frame by the canvas ratio, the
//   same scale across and down (the smaller of the two ratios, plan 3.8), from
//   the top left. Old-frame pixels the scaled new picture does not cover are
//   not compared (SPEC decision 95): their byte is 0. A larger new picture is
//   brought down by an area average over each frame pixel's footprint, into a
//   copy the old picture's size (`framedCopy`, SPEC decision 124), so every
//   new pixel counts; a smaller one is sampled as it goes (bilinear). Above
//   SHARPEN_MAX_FRAME_PIXELS no copy is made and the larger one is sampled
//   bilinearly as well.
// - Matched pictures (`Frame.matched`, decision 124): when the frame carries
//   copies already in the old frame, they are compared pixel to pixel, with
//   the neighbourhood tolerance below, as a resampled picture is.
// - Through the alignment (Part D, align.ts): when the new picture was
//   shifted, scaled or turned, it is sampled through that move instead, and
//   only the old-frame pixels it covers are compared (decision 95).
// - Edge band (decision 129): when the canvas sizes differ, with or without a
//   move, pixels within EDGE_BAND_PX of either picture's edge are not compared
//   either, so the frame line of a crop is not an area. `Frame.edge` carries
//   the real sizes, so this holds on the matched copies too.
// - Transparency (decision 97): both pixels are blended over white and over
//   black, and the larger difference counts.
// - The measure (decision 100): the brightness-weighted YIQ distance, 0 for
//   identical and 1 for black against white, stored as round(value × 255).
// - The map keeps each pixel's own difference; changed means its byte is over
//   the cut-off's byte (`cutoffByte`). Pictures of the same size are compared
//   pixel to pixel, with no tolerance, so an edit one pixel wide is found.
// - Neighbourhood tolerance (plan 3.6, SPEC decision 102), only when the new
//   picture was resampled (the same-frame step; Part D's transform): a pixel
//   is changed only when, both ways (old pixel against the new picture's
//   3 × 3 neighbourhood, new pixel against the old one), it differs from every
//   neighbour by more than the cut-off. So the one-pixel seams resampling
//   leaves along edges are not changes. Known limit: in a resampled picture an
//   edit less than three pixels wide is not found either.

import type { Box, Raster, Size } from '../../model/file.ts';
import { OVER_255 } from '../../model/level.ts';
import type { Similarity } from './align.ts';
import { EDGE_BAND_PX, EDGE_BAND_SHARE } from './settings.ts';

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
  const fo = OVER_255[oa]!, fn = OVER_255[na]!, da = oa - na;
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

/** How the new picture sits in the old picture's frame: new pixel = frame pixel / scale, or through `toNew`. */
export interface Frame {
  /** Frame (old) pixels per new pixel. 1 when the canvas sizes are equal. */
  readonly scale: number;
  /** The part of the old frame the new picture covers (with `toNew`, the box around it). Only this part is compared. */
  readonly covered: Box;
  /** The alignment's move (Part D): where an old-frame point falls in the new picture. Overrides `scale` for sampling. */
  readonly toNew?: Similarity;
  /**
   * Both pictures already in the old frame, the old picture's size (decision 124): the new one brought
   * there by `framedCopy`, and either side blurred by the fitted sigma. Read pixel to pixel, with the
   * tolerance; kept with the comparison so the slider gives the same areas.
   */
  readonly matched?: MatchedPictures;
  /** The band along both pictures' edges that is not compared, when the canvas sizes differ (decision 129). */
  readonly edge?: EdgeBand;
}

export interface EdgeBand {
  /** Width in each picture's own pixels. */
  readonly px: number;
  /** The two pictures' own sizes, kept here because the matched copies both have the old one's. */
  readonly old: Size;
  readonly new: Size;
}

/** The edge band for two canvas sizes, or undefined when they are equal or the band rounds to nothing. */
function edgeBand(oldPicture: Raster, newPicture: Raster): EdgeBand | undefined {
  const { width: W, height: H } = oldPicture, { width: w, height: h } = newPicture;
  if (W === w && H === h) return undefined;
  const px = Math.floor(Math.min(EDGE_BAND_PX, EDGE_BAND_SHARE * Math.min(W, H, w, h)));
  return px > 0 ? { px, old: { width: W, height: H }, new: { width: w, height: h } } : undefined;
}

export interface MatchedPictures {
  readonly old: Raster;
  readonly new: Raster;
  /** The fitted blur in frame pixels, and the side it was applied to ('none': no blur). */
  readonly sigma: number;
  readonly side: 'old' | 'new' | 'none';
}

/** The frame through an accepted alignment: the old-frame pixels whose centres fall inside the new picture. */
export function frameAlong(oldPicture: Raster, newPicture: Raster, toNew: Similarity): Frame {
  const { a, b, tx, ty } = toNew, d = a * a + b * b;
  // The new picture's corners (pixel centres) in the old frame, through the inverse move.
  const back = (qx: number, qy: number): [number, number] => [(a * (qx - tx) + b * (qy - ty)) / d, (a * (qy - ty) - b * (qx - tx)) / d];
  const corners = [back(0.5, 0.5), back(newPicture.width - 0.5, 0.5), back(0.5, newPicture.height - 0.5), back(newPicture.width - 0.5, newPicture.height - 0.5)];
  const x0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[0])) - 0.5));
  const y0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[1])) - 0.5));
  const x1 = Math.min(oldPicture.width, Math.ceil(Math.max(...corners.map((c) => c[0])) + 0.5));
  const y1 = Math.min(oldPicture.height, Math.ceil(Math.max(...corners.map((c) => c[1])) + 0.5));
  const covered = { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
  const edge = edgeBand(oldPicture, newPicture);
  return { scale: 1 / Math.sqrt(d), covered, toNew, ...(edge ? { edge } : {}) };
}

/** True when the new picture is not compared pixel to pixel: brought to the old frame or moved (decision 102). */
export const resampled = (frame: Frame, oldPicture: Raster, newPicture: Raster) =>
  frame.matched !== undefined || frame.toNew !== undefined || oldPicture.width !== newPicture.width || oldPicture.height !== newPicture.height;

/**
 * Which old-frame pixels are compared (decision 95): inside `covered`, and, through a move, landing inside the
 * new picture. With an edge band (decision 129), also outside the band of the old picture and of the new one.
 */
export function comparedPixels(frame: Frame, newPicture: Raster): (x: number, y: number) => boolean {
  const { x: cx, y: cy, width: cw, height: ch } = frame.covered;
  const t = frame.toNew, edge = frame.edge, e = edge?.px ?? 0;
  const inBand = (x: number, y: number) => edge !== undefined && (x < e || y < e || x >= edge.old.width - e || y >= edge.old.height - e);
  if (!t) {
    if (!edge) return (x, y) => x >= cx && y >= cy && x < cx + cw && y < cy + ch;
    // The new picture's own pixels, by the canvas ratio.
    const inverse = 1 / frame.scale, { width: w, height: h } = edge.new;
    return (x, y) => x >= cx && y >= cy && x < cx + cw && y < cy + ch && !inBand(x, y)
      && (x + 0.5) * inverse >= e && (y + 0.5) * inverse >= e && (x + 0.5) * inverse <= w - e && (y + 0.5) * inverse <= h - e;
  }
  const { width: w, height: h } = edge?.new ?? newPicture;
  return (x, y) => {
    if (x < cx || y < cy || x >= cx + cw || y >= cy + ch || inBand(x, y)) return false;
    const qx = t.a * (x + 0.5) - t.b * (y + 0.5) + t.tx, qy = t.b * (x + 0.5) + t.a * (y + 0.5) + t.ty;
    return qx >= 0.5 + e && qy >= 0.5 + e && qx <= w - 0.5 - e && qy <= h - 0.5 - e;
  };
}

export function frameFor(oldPicture: Raster, newPicture: Raster): Frame {
  const { width: w, height: h } = oldPicture;
  if (newPicture.width === w && newPicture.height === h) return { scale: 1, covered: { x: 0, y: 0, width: w, height: h } };
  const scale = Math.min(w / newPicture.width, h / newPicture.height);
  const edge = edgeBand(oldPicture, newPicture);
  return {
    scale,
    covered: {
      x: 0, y: 0,
      width: Math.max(1, Math.min(w, Math.round(newPicture.width * scale))),
      height: Math.max(1, Math.min(h, Math.round(newPicture.height * scale))),
    },
    ...(edge ? { edge } : {}),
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
    const f = OVER_255[a]!;
    out[0] = data[i]! * f; out[1] = data[i + 1]! * f; out[2] = data[i + 2]! * f; out[3] = a;
  };
}

/**
 * The new picture as seen in the old frame: itself when the sizes are equal or it is a matched copy already
 * in the old frame, else sampled bilinearly through the frame or the move.
 */
export function framedReader(picture: Raster, frame: Frame): PixelReader {
  const t = frame.toNew;
  if (frame.matched || (!t && frame.scale === 1)) return reader(picture);
  const { width, height, data } = picture;
  const inverse = 1 / frame.scale;
  return (x, y, out) => {
    const px = t ? t.a * (x + 0.5) - t.b * (y + 0.5) + t.tx : (x + 0.5) * inverse;
    const py = t ? t.b * (x + 0.5) + t.a * (y + 0.5) + t.ty : (y + 0.5) * inverse;
    const sx = Math.min(width - 1, Math.max(0, px - 0.5));
    const sy = Math.min(height - 1, Math.max(0, py - 0.5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
    const fx = sx - x0, fy = sy - y0;
    out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
    const add = (px: number, py: number, weight: number) => {
      if (weight === 0) return;
      const i = (py * width + px) * 4, a = data[i + 3]!, f = OVER_255[a]! * weight;
      out[0] = out[0]! + data[i]! * f; out[1] = out[1]! + data[i + 1]! * f; out[2] = out[2]! + data[i + 2]! * f; out[3] = out[3]! + a * weight;
    };
    add(x0, y0, (1 - fx) * (1 - fy));
    add(x1, y0, fx * (1 - fy));
    add(x0, y1, (1 - fx) * fy);
    add(x1, y1, fx * fy);
  };
}

/**
 * A larger new picture brought down into the top left `covered` part of an old-frame-sized copy, each frame
 * pixel the area average of its footprint (`1 / scale` new pixels a side), premultiplied, then straight
 * again: the same box filter as decision 99's reduction. Each new row is reduced across once and shared
 * between the (at most two) frame rows it falls in.
 */
function areaAverage(src: Raster, f: number, cw: number, ch: number, out: Uint8ClampedArray, W: number, checkCancel: () => void): void {
  const { width: sw, height: sh, data } = src;
  const k = Math.round(f);
  if (Math.abs(f - k) < 1e-9 && cw * k <= sw && ch * k <= sh) {
    // Whole k × k blocks (2x, 3x, 4x pictures), the common case, written out for speed.
    const sums = new Float64Array(cw * 4);
    for (let Y = 0; Y < ch; Y++) {
      if (Y % 256 === 0) checkCancel();
      sums.fill(0);
      for (let y = Y * k; y < Y * k + k; y++) {
        for (let X = 0, i = y * sw * 4; X < cw; X++) {
          let r = 0, g = 0, b = 0, a = 0;
          for (let j = 0; j < k; j++, i += 4) { const A = data[i + 3]!; r += data[i]! * A; g += data[i + 1]! * A; b += data[i + 2]! * A; a += A; }
          const o = X * 4;
          sums[o] = sums[o]! + r; sums[o + 1] = sums[o + 1]! + g; sums[o + 2] = sums[o + 2]! + b; sums[o + 3] = sums[o + 3]! + a;
        }
      }
      for (let X = 0, o = Y * W * 4; X < cw; X++, o += 4) {
        const a = sums[X * 4 + 3]!;
        out[o + 3] = a / (k * k);
        if (a > 0) { out[o] = sums[X * 4]! / a; out[o + 1] = sums[X * 4 + 1]! / a; out[o + 2] = sums[X * 4 + 2]! / a; }
      }
    }
    return;
  }
  // Each new column's first frame column and its share there; the rest goes to the next one.
  const first = new Int32Array(sw), share = new Float32Array(sw), colWeight = new Float64Array(cw);
  for (let x = 0; x < sw; x++) {
    const d = Math.floor(x / f), s = Math.min(1, (d + 1) * f - x);
    first[x] = d < cw ? d : -1; share[x] = s;
    if (d < cw) { colWeight[d] = colWeight[d]! + s; if (s < 1 && d + 1 < cw) colWeight[d + 1] = colWeight[d + 1]! + 1 - s; }
  }
  const across = new Float64Array(cw * 4);
  let cur = new Float64Array(cw * 4), next = new Float64Array(cw * 4), curW = 0, nextW = 0, Y = 0;
  const flush = () => {
    for (let X = 0, o = Y * W * 4; X < cw; X++, o += 4) {
      const a = cur[X * 4 + 3]!;
      out[o + 3] = a / (curW * colWeight[X]!);
      if (a > 0) { out[o] = cur[X * 4]! / a; out[o + 1] = cur[X * 4 + 1]! / a; out[o + 2] = cur[X * 4 + 2]! / a; }
    }
  };
  for (let y = 0; y < sh; y++) {
    const d = Math.floor(y / f);
    if (d >= ch) break;
    while (d > Y) { flush(); [cur, next] = [next, cur]; next.fill(0); curW = nextW; nextW = 0; Y++; if (Y % 256 === 0) checkCancel(); }
    across.fill(0);
    for (let x = 0, i = y * sw * 4; x < sw; x++, i += 4) {
      const dx = first[x]!;
      if (dx < 0) continue;
      const a = data[i + 3]!, t = share[x]!, r = data[i]! * a, g = data[i + 1]! * a, b = data[i + 2]! * a, o = dx * 4;
      across[o] = across[o]! + r * t; across[o + 1] = across[o + 1]! + g * t; across[o + 2] = across[o + 2]! + b * t; across[o + 3] = across[o + 3]! + a * t;
      if (t < 1 && dx + 1 < cw) {
        const u = 1 - t, q = o + 4;
        across[q] = across[q]! + r * u; across[q + 1] = across[q + 1]! + g * u; across[q + 2] = across[q + 2]! + b * u; across[q + 3] = across[q + 3]! + a * u;
      }
    }
    const t = Math.min(1, (d + 1) * f - y);
    for (let q = 0; q < cw * 4; q++) cur[q] = cur[q]! + across[q]! * t;
    curW += t;
    if (t < 1 && d + 1 < ch) { const u = 1 - t; for (let q = 0; q < cw * 4; q++) next[q] = next[q]! + across[q]! * u; nextW += u; }
  }
  if (Y < ch && curW > 0) flush();
  // A last frame row the picture only partly reaches; rows it does not reach stay transparent.
  if (Y + 1 < ch && nextW > 0) { [cur, next] = [next, cur]; curW = nextW; Y++; flush(); }
}

/**
 * The new picture in the old frame, as a copy the old picture's size (decision 124): an area average when
 * it is larger, the same bilinear sample as `framedReader` when it is smaller. Outside `covered` the copy is
 * transparent; those pixels are never compared (decision 95). Not for a frame through a move.
 */
export function framedCopy(newPicture: Raster, frame: Frame, width: number, height: number, checkCancel: () => void = () => {}): Raster {
  const out = new Uint8ClampedArray(width * height * 4);
  const { width: cw, height: ch } = frame.covered;
  if (frame.scale < 1) {
    areaAverage(newPicture, 1 / frame.scale, cw, ch, out, width, checkCancel);
    return { width, height, data: out };
  }
  // Bilinear, as framedReader samples it, with the indices worked out once per column.
  const { width: sw, height: sh, data } = newPicture, inverse = 1 / frame.scale;
  const ix0 = new Int32Array(cw), ix1 = new Int32Array(cw), fx = new Float64Array(cw);
  for (let x = 0; x < cw; x++) {
    const sx = Math.min(sw - 1, Math.max(0, (x + 0.5) * inverse - 0.5));
    ix0[x] = Math.floor(sx); ix1[x] = Math.min(sw - 1, ix0[x]! + 1); fx[x] = sx - ix0[x]!;
  }
  for (let y = 0; y < ch; y++) {
    if (y % 256 === 0) checkCancel();
    const sy = Math.min(sh - 1, Math.max(0, (y + 0.5) * inverse - 0.5)), y0 = Math.floor(sy), y1 = Math.min(sh - 1, y0 + 1), fy = sy - y0;
    const r0 = y0 * sw * 4, r1 = y1 * sw * 4;
    for (let x = 0, o = y * width * 4; x < cw; x++, o += 4) {
      const a0 = r0 + ix0[x]! * 4, a1 = r0 + ix1[x]! * 4, b0 = r1 + ix0[x]! * 4, b1 = r1 + ix1[x]! * 4, f = fx[x]!;
      const q00 = data[a0 + 3]! * (1 - f) * (1 - fy), q01 = data[a1 + 3]! * f * (1 - fy), q10 = data[b0 + 3]! * (1 - f) * fy, q11 = data[b1 + 3]! * f * fy;
      const alpha = q00 + q01 + q10 + q11;
      out[o + 3] = alpha;
      if (alpha > 0) for (let c = 0; c < 3; c++) out[o + c] = (data[a0 + c]! * q00 + data[a1 + c]! * q01 + data[b0 + c]! * q10 + data[b1 + c]! * q11) / alpha;
    }
  }
  return { width, height, data: out };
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

/**
 * The difference map of two pictures of the same size when either came from a
 * JPEG, whose colour is stored at half size (4:2:0): brightness (the Y part of
 * the measure) pixel by pixel, colour (the I and Q parts) averaged over each
 * aligned 2 × 2 block, so the colour a JPEG smears across a block edge is not
 * a change. Transparency as in `distance`: I and Q of a grey are 0, so only Y
 * differs between the two backgrounds.
 */
function chromaBlockMap(od: Uint8ClampedArray, nd: Uint8ClampedArray, map: Uint8Array, w: number, h: number, checkCancel: () => void): void {
  const dy = new Float64Array(8); // Y over black and over white, for up to 4 pixels
  for (let by = 0; by < h; by += 2) {
    if (by % 256 === 0) checkCancel();
    const y1 = Math.min(h, by + 2);
    for (let bx = 0; bx < w; bx += 2) {
      const x1 = Math.min(w, bx + 2);
      let di = 0, dq = 0, n = 0;
      for (let y = by; y < y1; y++) {
        for (let x = bx; x < x1; x++, n++) {
          const i = (y * w + x) * 4, oa = od[i + 3]!, na = nd[i + 3]!, fo = OVER_255[oa]!, fn = OVER_255[na]!;
          const dr = od[i]! * fo - nd[i]! * fn, dg = od[i + 1]! * fo - nd[i + 1]! * fn, db = od[i + 2]! * fo - nd[i + 2]! * fn;
          di += 0.59597799 * dr - 0.2741761 * dg - 0.32180189 * db;
          dq += 0.21147017 * dr - 0.52261711 * dg + 0.31114694 * db;
          const yb = 0.29889531 * dr + 0.58662247 * dg + 0.11448223 * db;
          dy[n * 2] = yb;
          dy[n * 2 + 1] = yb - (oa - na) * (0.29889531 + 0.58662247 + 0.11448223);
        }
      }
      di /= n; dq /= n;
      const colour = WI * di * di + WQ * dq * dq;
      let k = 0;
      for (let y = by; y < y1; y++) {
        for (let x = bx; x < x1; x++, k++) {
          const s = WY * Math.max(dy[k * 2]! * dy[k * 2]!, dy[k * 2 + 1]! * dy[k * 2 + 1]!) + colour;
          if (s >= ZERO) map[y * w + x] = s >= FULL ? 255 : ROOTS[(s * QUARTERS) | 0]!;
        }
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
 * is called every few hundred rows (plan 3.12). `colourInBlocks`: either
 * picture came from a JPEG (SPEC decision 106, `chromaBlockMap`); used only
 * when nothing is resampled, where the tolerance already covers it.
 */
export function differenceMap(
  oldPicture: Raster, newPicture: Raster, frame: Frame, checkCancel: () => void = () => {}, colourInBlocks = false,
): DifferenceMap {
  const { width: w, height: h } = oldPicture;
  const map = new Uint8Array(w * h);
  const pixelToPixel = !resampled(frame, oldPicture, newPicture);
  if (pixelToPixel && colourInBlocks) {
    chromaBlockMap(oldPicture.data, newPicture.data, map, w, h, checkCancel);
  } else if (pixelToPixel) {
    sameSizeMap(words(oldPicture), words(newPicture), map, w, h, checkCancel);
  } else {
    const oldAt = reader(oldPicture), newAt = framedReader(newPicture, frame), compared = comparedPixels(frame, newPicture);
    const op = new Float64Array(4), np = new Float64Array(4);
    const { x: cx, y: cy, width: cw, height: ch } = frame.covered;
    for (let y = cy; y < cy + ch; y++) {
      if (y % 256 === 0) checkCancel();
      for (let x = cx, p = y * w + cx; x < cx + cw; x++, p++) {
        if (!compared(x, y)) continue;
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
 * over it. When the new picture was resampled, the neighbourhood tolerance
 * must hold too, both ways; only pixels over the cut-off are looked at, so
 * the cost grows with them.
 */
export function changedMask(
  oldPicture: Raster, newPicture: Raster, frame: Frame, map: DifferenceMap, cut: number, checkCancel: () => void = () => {},
): ChangedMask {
  const { width: w, data } = map;
  const bits = new Uint8Array(Math.ceil((w * map.height) / 8));
  const set = (p: number) => { bits[p >> 3] = bits[p >> 3]! | (1 << (p & 7)); };
  if (!resampled(frame, oldPicture, newPicture)) {
    // Nothing was resampled: pixel to pixel, no tolerance.
    for (let p = 0; p < data.length; p++) if (data[p]! > cut) set(p);
    return { width: w, height: map.height, bits };
  }
  const match = matchLimit(cut);
  const { x: cx, y: cy, width: cw, height: ch } = frame.covered;
  const oldAt = reader(oldPicture), newAt = framedReader(newPicture, frame);
  const op = new Float64Array(4), np = new Float64Array(4), q = new Float64Array(4);
  const differsFromAll = (pixel: Float64Array, other: PixelReader, x: number, y: number) => {
    for (let yy = Math.max(cy, y - 1); yy <= Math.min(cy + ch - 1, y + 1); yy++) {
      for (let xx = Math.max(cx, x - 1); xx <= Math.min(cx + cw - 1, x + 1); xx++) {
        if (xx === x && yy === y) continue;
        other(xx, yy, q);
        if (distance(pixel, q) < match) return false;
      }
    }
    return true;
  };
  for (let y = cy; y < cy + ch; y++) {
    if (y % 256 === 0) checkCancel();
    for (let x = cx, p = y * w + cx; x < cx + cw; x++, p++) {
      if (data[p]! <= cut) continue;
      oldAt(x, y, op);
      newAt(x, y, np);
      if (differsFromAll(op, newAt, x, y) && differsFromAll(np, oldAt, x, y)) set(p);
    }
  }
  return { width: w, height: map.height, bits };
}
