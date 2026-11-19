// Alignment (plan 3.8): finds whether the whole new picture is the old one
// shifted, scaled or turned, so the comparison can look through the move
// instead of reporting everything as changed. Pixels in, a transform out;
// nothing here knows about file types.
//
// - Copies: both pictures as brightness only (the Y of SPEC decision 100,
//   over black, so hidden colour under transparent pixels does not count), at
//   most ALIGN_COPY_PIXELS (plan 3.5).
// - Two starting frames (plan 3.8, SPEC decisions 92 and 105), tried only when
//   the canvas sizes differ: the content resized with the canvas (the new
//   picture brought to the old frame by the smaller of the two ratios), and
//   the canvas cut or extended with the content unscaled. The better fit wins.
// - Estimate: Fourier-Mellin. The magnitude of each copy's spectrum, on a
//   log-polar grid, turns rotation and scale into a shift, found by phase
//   correlation; a second phase correlation finds the shift. A turn of θ and
//   of θ + 180° give the same magnitude, so both are tried.
// - Refine: Gauss-Newton on an image pyramid, coarse to fine, on the old
//   copy's edge pixels, scored by a trimmed difference that leaves out the
//   worst ALIGN_TRIM_SHARE of them, so a real edit does not pull the estimate.
// - Accept or reject: the transform is used only if, at the cut-off, it
//   leaves at most ALIGN_ACCEPT_SHARE of the changed-pixel share of the
//   overlap that no transform leaves, with the 3 × 3 tolerance or, when the
//   tolerance hides most of a sub-pixel offset, without it on both sides
//   (SPEC decision 129). Otherwise there is no move and the
//   differences are areas. A transform within ALIGN_SAME_PX of no move at
//   every corner is no move either, so nothing is resampled for nothing.

import type { Raster } from '../../model/file.ts';
import { OVER_255 } from '../../model/level.ts';
import { fft2 } from './fft.ts';
import {
  ALIGN_ACCEPT_SHARE, ALIGN_COPY_PIXELS, ALIGN_MAX_SCALE, ALIGN_MIN_SIDE_PX, ALIGN_SAME_PX, ALIGN_STILL_FIT, ALIGN_TRIM_SHARE,
} from './settings.ts';

/**
 * A move of the plane: the point (x, y) goes to (a x - b y + tx, b x + a y + ty).
 * Shift, scale and rotation together; with y down, a positive angle turns clockwise.
 */
export interface Similarity { readonly a: number; readonly b: number; readonly tx: number; readonly ty: number }

/** A picture's brightness, one value per pixel, 0 to 255. */
interface Gray { readonly width: number; readonly height: number; readonly data: Float32Array }

export interface Alignment {
  /** Where a point of the old picture falls in the new one (continuous coordinates: pixel i spans i to i + 1). */
  readonly toNew: Similarity;
  /**
   * The starting frame that won (plan 3.8): `canvas`, the content resized with
   * the canvas (also when the sizes are equal), or `crop`, the canvas cut or
   * extended with the content unscaled (SPEC decision 92).
   */
  readonly frame: 'canvas' | 'crop';
  /** What the move adds to the frame, in old-picture pixels: how far the picture centre moved (positive right and down). Always 0 for `crop`. */
  readonly dx: number;
  readonly dy: number;
  /** Content size against the old picture, after the frame: 1.25 is 125%. */
  readonly scale: number;
  /** Turn, degrees, positive clockwise, -180 to 180. */
  readonly degrees: number;
}

export interface AlignOptions {
  /** The cut-off's byte (measure.ts cutoffByte), for accepting or rejecting. */
  readonly cut: number;
  readonly checkCancel?: () => void;
}

// ---------------------------------------------------------------------------
// Copies

const LY = [0.29889531, 0.58662247, 0.11448223] as const;

/**
 * Shrink by `f` (at least 1) with an area average: copy pixel X covers source
 * pixels X × f to (X + 1) × f, so a point p of the source is p / f in the copy.
 * `row(y, out)` writes source row y.
 */
function shrink(width: number, height: number, f: number, row: (y: number, out: Float32Array) => void): Gray {
  const w = Math.max(1, Math.floor(width / f)), h = Math.max(1, Math.floor(height / f));
  const axis = (n: number, size: number) => {
    const first = new Int32Array(n), share = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = Math.floor(i / f);
      first[i] = d;
      share[i] = Math.min(1, (d + 1) * f - i);
      if (d >= size) first[i] = -1;
    }
    return { first, share };
  };
  const xs = axis(width, w), ys = axis(height, h);
  const out = new Float32Array(w * h), src = new Float32Array(width), across = new Float32Array(w);
  for (let y = 0; y < height; y++) {
    const dy = ys.first[y]!;
    if (dy < 0) continue;
    row(y, src);
    across.fill(0);
    for (let x = 0; x < width; x++) {
      const d = xs.first[x]!;
      if (d < 0) continue;
      const v = src[x]!, s = xs.share[x]!;
      across[d] = across[d]! + v * s;
      if (s < 1 && d + 1 < w) across[d + 1] = across[d + 1]! + v * (1 - s);
    }
    const s = ys.share[y]!;
    for (let x = 0, o = dy * w; x < w; x++) out[o + x] = out[o + x]! + across[x]! * s;
    if (s < 1 && dy + 1 < h) for (let x = 0, o = (dy + 1) * w; x < w; x++) out[o + x] = out[o + x]! + across[x]! * (1 - s);
  }
  const area = f * f;
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / area;
  return { width: w, height: h, data: out };
}

function brightnessRow(r: Raster): (y: number, out: Float32Array) => void {
  const { width, data } = r;
  return (y, out) => {
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      out[x] = (LY[0] * data[i]! + LY[1] * data[i + 1]! + LY[2] * data[i + 2]!) * OVER_255[data[i + 3]!]!;
    }
  };
}

/** Brightness averaged over whole k × k blocks; a partial last row or column of blocks is dropped. */
function blockBrightness(r: Raster, k: number): Gray {
  const { width, data } = r, w = Math.floor(width / k), h = Math.floor(r.height / k);
  const out = new Float32Array(w * h), sums = new Float64Array(w);
  const [cr, cg, cb] = LY, scale = 1 / (255 * k * k);
  for (let Y = 0; Y < h; Y++) {
    sums.fill(0);
    for (let y = Y * k; y < Y * k + k; y++) {
      for (let X = 0, i = y * width * 4; X < w; X++) {
        let sum = 0;
        for (let j = 0; j < k; j++, i += 4) sum += (cr * data[i]! + cg * data[i + 1]! + cb * data[i + 2]!) * data[i + 3]!;
        sums[X] = sums[X]! + sum;
      }
    }
    for (let X = 0, o = Y * w; X < w; X++) out[o + X] = sums[X]! * scale;
  }
  return { width: w, height: h, data: out };
}

/** A picture's brightness at 1 / f of its size: an area average when shrinking, bilinear when f is below 1. */
function brightnessCopy(r: Raster, f: number): Gray {
  if (f >= 2) {
    // Whole k × k blocks first (fast), then what is left of f, under 2, on the small result.
    const k = Math.floor(f), blocks = blockBrightness(r, k), rest = f / k;
    return rest === 1 ? blocks : shrink(blocks.width, blocks.height, rest, (y, out) => out.set(blocks.data.subarray(y * blocks.width, (y + 1) * blocks.width)));
  }
  if (f > 1) return shrink(r.width, r.height, f, brightnessRow(r));
  const full = { width: r.width, height: r.height, data: new Float32Array(r.width * r.height) };
  const row = brightnessRow(r);
  for (let y = 0; y < r.height; y++) row(y, full.data.subarray(y * r.width, (y + 1) * r.width));
  if (f === 1) return full;
  const w = Math.max(1, Math.floor(r.width / f)), h = Math.max(1, Math.floor(r.height / f));
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = sample(full, (x + 0.5) * f, (y + 0.5) * f);
  return { width: w, height: h, data: out };
}

/** Half the size, each pixel the average of a 2 × 2 block (an odd last row or column is dropped). */
function halve(g: Gray): Gray {
  const w = Math.max(1, g.width >> 1), h = Math.max(1, g.height >> 1), src = g.data, sw = g.width;
  if (g.width < 2 || g.height < 2) return shrink(g.width, g.height, 2, (y, out) => out.set(src.subarray(y * sw, (y + 1) * sw)));
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0, k = 2 * y * sw; x < w; x++, k += 2) out[y * w + x] = (src[k]! + src[k + 1]! + src[k + sw]! + src[k + sw + 1]!) / 4;
  }
  return { width: w, height: h, data: out };
}

/** Bilinear value at a continuous point (pixel i spans i to i + 1), the edge repeated outside. */
function sample(g: Gray, px: number, py: number): number {
  const { width: w, height: h, data } = g;
  const sx = Math.min(w - 1, Math.max(0, px - 0.5)), sy = Math.min(h - 1, Math.max(0, py - 0.5));
  const x0 = Math.floor(sx), y0 = Math.floor(sy);
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = sx - x0, fy = sy - y0;
  const top = data[y0 * w + x0]! + (data[y0 * w + x1]! - data[y0 * w + x0]!) * fx;
  const bottom = data[y1 * w + x0]! + (data[y1 * w + x1]! - data[y1 * w + x0]!) * fx;
  return top + (bottom - top) * fy;
}

/** True when a continuous point has all four bilinear neighbours inside the picture. */
const inside = (g: Gray, px: number, py: number) => px >= 0.5 && py >= 0.5 && px <= g.width - 0.5 && py <= g.height - 0.5;

function spread(g: Gray): number {
  let sum = 0, squares = 0;
  for (let i = 0; i < g.data.length; i++) { const v = g.data[i]!; sum += v; squares += v * v; }
  const mean = sum / g.data.length;
  return Math.sqrt(Math.max(0, squares / g.data.length - mean * mean));
}

// ---------------------------------------------------------------------------
// Similarities. A point p goes to M p + t, M = [[a, -b], [b, a]]; with y down,
// a positive angle turns clockwise on screen.

const apply = (s: Similarity, x: number, y: number): [number, number] => [s.a * x - s.b * y + s.tx, s.b * x + s.a * y + s.ty];
const sizeOf = (s: Similarity) => Math.hypot(s.a, s.b);

/** The similarity that maps p to M (p - c) + u. */
const around = (a: number, b: number, cx: number, cy: number, ux: number, uy: number): Similarity =>
  ({ a, b, tx: ux - (a * cx - b * cy), ty: uy - (b * cx + a * cy) });

// ---------------------------------------------------------------------------
// Estimate: Fourier-Mellin (plan 3.8 option a)

const N = 128;
const ANGLES = 128;
const RADII = 128;
const LOG_STEP = Math.log(N / 2 - 1) / RADII;

/** The copy on an N × N grid from the top left: mean removed, edges faded (a Tukey window), zero beyond. */
function prepared(g: Gray): Float64Array {
  const out = new Float64Array(N * N);
  let mean = 0;
  for (const v of g.data) mean += v;
  mean /= g.data.length;
  const fade = (i: number, n: number) => {
    const t = Math.max(1, n / 8), d = Math.min(i + 0.5, n - i - 0.5);
    return d >= t ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * d) / t);
  };
  for (let y = 0; y < g.height; y++) {
    const wy = fade(y, g.height);
    for (let x = 0; x < g.width; x++) out[y * N + x] = (g.data[y * g.width + x]! - mean) * wy * fade(x, g.width);
  }
  return out;
}

/** The spectrum's magnitude, high-passed, on a log-polar grid: angle 0 to 180° down the rows, log radius across. */
function logPolar(grid: Float64Array): Float64Array {
  const re = grid.slice(), im = new Float64Array(N * N);
  fft2(re, im, N);
  const mag = new Float64Array(N * N);
  for (let v = 0; v < N; v++) {
    const fv = Math.cos((Math.PI * (v - N / 2)) / N);
    for (let u = 0; u < N; u++) {
      const x = Math.cos((Math.PI * (u - N / 2)) / N) * fv;
      const k = ((v + N / 2) % N) * N + ((u + N / 2) % N);
      mag[v * N + u] = Math.hypot(re[k]!, im[k]!) * (1 - x) * (2 - x);
    }
  }
  const out = new Float64Array(ANGLES * RADII);
  for (let i = 0; i < ANGLES; i++) {
    const t = (Math.PI * i) / ANGLES, c = Math.cos(t), s = Math.sin(t);
    for (let j = 0; j < RADII; j++) {
      const r = Math.exp(j * LOG_STEP);
      const x = N / 2 + r * c, y = N / 2 + r * s;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const at = (xx: number, yy: number) => (xx >= 0 && yy >= 0 && xx < N && yy < N ? mag[yy * N + xx]! : 0);
      out[i * RADII + j] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    }
  }
  return out;
}

/**
 * Phase correlation of two N × N grids: where b's content sits against a's,
 * cyclic, to a fraction of a cell. The `count` highest peaks, at least 3 cells apart.
 */
function phasePeaks(a: Float64Array, b: Float64Array, count: number): { x: number; y: number }[] {
  const ar = a.slice(), ai = new Float64Array(N * N), br = b.slice(), bi = new Float64Array(N * N);
  fft2(ar, ai, N);
  fft2(br, bi, N);
  for (let k = 0; k < N * N; k++) {
    const r = ar[k]! * br[k]! + ai[k]! * bi[k]!, i = ar[k]! * bi[k]! - ai[k]! * br[k]!;
    const m = Math.hypot(r, i) || 1;
    ar[k] = r / m; ai[k] = i / m;
  }
  fft2(ar, ai, N, true);
  const at = (x: number, y: number) => ar[((y + N) % N) * N + ((x + N) % N)]!;
  const vertex = (l: number, c: number, r: number) => { const d = l - 2 * c + r; return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
  const near = (k: number, j: number) => {
    const dx = Math.abs((k % N) - (j % N)), dy = Math.abs(Math.floor(k / N) - Math.floor(j / N));
    return Math.min(dx, N - dx) < 3 && Math.min(dy, N - dy) < 3;
  };
  const found: number[] = [];
  while (found.length < count) {
    let best = -1;
    for (let k = 0; k < N * N; k++) if ((best < 0 || ar[k]! > ar[best]!) && !found.some((j) => near(k, j))) best = k;
    if (best < 0) break;
    found.push(best);
  }
  return found.map((k) => {
    const px = k % N, py = Math.floor(k / N);
    return { x: px + vertex(at(px - 1, py), at(px, py), at(px + 1, py)), y: py + vertex(at(px, py - 1), at(px, py), at(px, py + 1)) };
  });
}

/** Rotation and scale peaks tried: the highest is not always the move (a doubled picture can peak at no scale). */
const TURN_PEAKS = 3;

/** A prepared grid moved by M about c: out(q) = grid(c + M⁻¹ (q - c)). */
function warped(grid: Float64Array, a: number, b: number, cx: number, cy: number): Float64Array {
  const out = new Float64Array(N * N);
  const d = a * a + b * b, ia = a / d, ib = -b / d;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const qx = x + 0.5 - cx, qy = y + 0.5 - cy;
      const sx = ia * qx - ib * qy + cx - 0.5, sy = ib * qx + ia * qy + cy - 0.5;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 + 1 >= N || y0 + 1 >= N) continue;
      const fx = sx - x0, fy = sy - y0, k = y0 * N + x0;
      out[y * N + x] = (grid[k]! * (1 - fx) + grid[k + 1]! * fx) * (1 - fy) + (grid[k + N]! * (1 - fx) + grid[k + N + 1]! * fx) * fy;
    }
  }
  return out;
}

/** Candidate similarities from old copy to new copy: for each turn-and-scale peak, the turn and its half-turn twin, each with the shift's cyclic twins. */
function estimate(g0: Gray, g1: Gray): Similarity[] {
  const f = Math.max(1, Math.max(g0.width, g0.height, g1.width, g1.height) / N);
  const e0 = f > 1 ? shrink(g0.width, g0.height, f, (y, out) => out.set(g0.data.subarray(y * g0.width, (y + 1) * g0.width))) : g0;
  const e1 = f > 1 ? shrink(g1.width, g1.height, f, (y, out) => out.set(g1.data.subarray(y * g1.width, (y + 1) * g1.width))) : g1;
  const p0 = prepared(e0), p1 = prepared(e1);
  const cx = e0.width / 2, cy = e0.height / 2;
  const out: Similarity[] = [];
  for (const turn of phasePeaks(logPolar(p0), logPolar(p1), TURN_PEAKS)) {
    let angle = (Math.PI * turn.y) / ANGLES;
    if (angle > Math.PI / 2) angle -= Math.PI;
    const scale = Math.exp(-(turn.x > RADII / 2 ? turn.x - RADII : turn.x) * LOG_STEP);
    if (!(scale >= 1 / (ALIGN_MAX_SCALE * 1.1) && scale <= ALIGN_MAX_SCALE * 1.1)) continue;
    for (const t of [angle, angle + Math.PI]) {
      const a = scale * Math.cos(t), b = scale * Math.sin(t);
      const [move] = phasePeaks(warped(p0, a, b, cx, cy), p1, 1);
      for (const ox of [0, -N]) {
        for (const oy of [0, -N]) {
          // In the FM grid: q = M (p - c) + c + d. In copy pixels, every length times f.
          out.push(around(a, b, cx * f, cy * f, (cx + move!.x + ox) * f, (cy + move!.y + oy) * f));
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Refine: trimmed Gauss-Newton on a pyramid (plan 3.8 option c, small)

interface Level {
  readonly old: Gray;
  readonly now: Gray;
  readonly gx: Float32Array;
  readonly gy: Float32Array;
  /** The old copy's edge pixels, as continuous centres x, y, and their values. */
  readonly points: Float32Array;
  readonly values: Float32Array;
  /** Scratch space for `score`, one entry (four for `jac`) per point. */
  readonly residual: Float64Array;
  readonly signed: Float64Array;
  readonly jac: Float64Array;
}

const MAX_POINTS = 20_000;
const COARSEST_SIDE = 96;

function gradients(g: Gray): { gx: Float32Array; gy: Float32Array } {
  const { width: w, height: h, data } = g;
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  if (w < 2 || h < 2) return { gx, gy };
  for (let y = 0; y < h; y++) {
    const o = y * w, up = y > 0 ? o - w : o, down = y < h - 1 ? o + w : o, dy = y > 0 && y < h - 1 ? 0.5 : 1;
    gx[o] = data[o + 1]! - data[o]!;
    gx[o + w - 1] = data[o + w - 1]! - data[o + w - 2]!;
    for (let x = 1; x < w - 1; x++) gx[o + x] = (data[o + x + 1]! - data[o + x - 1]!) * 0.5;
    for (let x = 0; x < w; x++) gy[o + x] = (data[down + x]! - data[up + x]!) * dy;
  }
  return { gx, gy };
}

/** The old copy's pixels with the steepest brightness change (the top quarter, at least one level a pixel), at most MAX_POINTS. */
function edgePoints(g: Gray): Float32Array {
  const { gx, gy } = gradients(g);
  const strength = new Float64Array(g.data.length);
  for (let k = 0; k < strength.length; k++) strength[k] = Math.sqrt(gx[k]! * gx[k]! + gy[k]! * gy[k]!);
  const floor = Math.max(1, quantile(strength, strength.length, 0.75));
  let picked = 0;
  for (let k = 0; k < strength.length; k++) if (strength[k]! >= floor) picked++;
  const step = Math.max(1, picked / MAX_POINTS);
  const out = new Float32Array(Math.floor(picked / step) * 2);
  for (let k = 0, seen = 0, i = 0; k < strength.length && i * 2 < out.length; k++) {
    if (strength[k]! < floor) continue;
    if (seen++ < Math.floor(i * step)) continue;
    out[i * 2] = (k % g.width) + 0.5;
    out[i * 2 + 1] = Math.floor(k / g.width) + 0.5;
    i++;
  }
  return out;
}

/**
 * Smoothed with a Gaussian of `sigma` pixels across and down, so a sharp edge
 * in one picture and the same edge softened by resampling in the other still
 * match.
 */
function smoothed(g: Gray, sigma: number): Gray {
  const { width: w, height: h, data } = g;
  const radius = Math.ceil(3 * sigma);
  const kernel = Float64Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((t, v) => t + v, 0);
  for (let i = 0; i < kernel.length; i++) kernel[i] = kernel[i]! / total;
  const across = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let v = 0;
      if (x >= radius && x < w - radius) for (let k = 0; k < kernel.length; k++) v += kernel[k]! * data[o + x - radius + k]!;
      else for (let k = 0; k < kernel.length; k++) v += kernel[k]! * data[o + Math.min(w - 1, Math.max(0, x - radius + k))]!;
      across[o + x] = v;
    }
  }
  // Down, a row at a time, so memory is read in order.
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let k = 0; k < kernel.length; k++) {
      const r = Math.min(h - 1, Math.max(0, y - radius + k)) * w, f = kernel[k]!;
      for (let x = 0; x < w; x++) out[o + x] = out[o + x]! + f * across[r + x]!;
    }
  }
  return { width: w, height: h, data: out };
}

/** Smoothing of the picture whose content is shown smaller; the other is smoothed by as much in content terms. */
const SMOOTH_PX = 1;

/**
 * The refinement levels. `scale` (new pixels per old pixel, from the
 * estimate) sets the smoothing: the side showing the content larger is
 * smoothed more, by the scale, so both are equally soft in content terms.
 */
function pyramid(old: Gray, now: Gray, scale: number): Level[] {
  const levels: Level[] = [];
  // Smoothed once at full size; halving smooths each coarser level enough.
  let [so, sn] = [smoothed(old, SMOOTH_PX * Math.max(1, 1 / scale)), smoothed(now, SMOOTH_PX * Math.max(1, scale))];
  for (;;) {
    const [o, n] = [so, sn];
    const points = edgePoints(so), count = points.length / 2;
    const values = Float32Array.from({ length: count }, (_, i) => so.data[Math.floor(points[i * 2 + 1]!) * so.width + Math.floor(points[i * 2]!)]!);
    levels.push({
      old: so, now: sn, ...gradients(sn), points, values,
      residual: new Float64Array(count), signed: new Float64Array(count), jac: new Float64Array(count * 4),
    });
    if (Math.max(o.width, o.height) <= COARSEST_SIDE || Math.min(o.width, o.height, n.width, n.height) < 16) break;
    [so, sn] = [halve(o), halve(n)];
  }
  return levels;
}

/** One level, halved from the copies until no side is over COARSEST_SIDE, and how many times smaller (k). */
function coarsest(old: Gray, now: Gray): { level: Level; k: number } {
  let [o, n, k] = [old, now, 1];
  while (Math.max(o.width, o.height) > COARSEST_SIDE && Math.min(o.width, o.height, n.width, n.height) >= 32) [o, n, k] = [halve(o), halve(n), k * 2];
  return { level: pyramid(o, n, 1).at(-1)!, k };
}

/** |residual| below which this share of them lie: a 1024-bin histogram over 0 to 256. */
function quantile(values: Float64Array, count: number, share: number): number {
  const bins = new Uint32Array(1024);
  for (let i = 0; i < count; i++) bins[Math.min(1023, Math.floor(values[i]! * 4))]!++;
  const want = share * count;
  let seen = 0;
  for (let k = 0; k < 1024; k++) { seen += bins[k]!; if (seen >= want) return (k + 1) / 4; }
  return 256;
}

/**
 * The trimmed mean squared difference of the level's edge points through s,
 * and, when `step` is asked for, one Gauss-Newton step: s improved. Infinity
 * when too few points fall inside the new copy.
 */
function score(level: Level, s: Similarity, step: boolean): { error: number; next?: Similarity } {
  const { now, gx, gy, points, values, residual, signed, jac } = level;
  const { width: w, height: h, data } = now;
  const { a, b, tx, ty } = s;
  const n = values.length;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const px = points[i * 2]!, py = points[i * 2 + 1]!;
    const qx = a * px - b * py + tx, qy = b * px + a * py + ty;
    if (!(qx >= 0.5 && qy >= 0.5 && qx <= w - 0.5 && qy <= h - 0.5)) continue;
    // Bilinear weights at q, shared by the value and its two gradients.
    const sx = qx - 0.5, sy = qy - 0.5, x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    const k00 = y0 * w + x0, k01 = x0 + 1 < w ? k00 + 1 : k00, k10 = y0 + 1 < h ? k00 + w : k00, k11 = x0 + 1 < w ? k10 + 1 : k10;
    const w00 = (1 - fx) * (1 - fy), w01 = fx * (1 - fy), w10 = (1 - fx) * fy, w11 = fx * fy;
    const r = data[k00]! * w00 + data[k01]! * w01 + data[k10]! * w10 + data[k11]! * w11 - values[i]!;
    residual[count] = Math.abs(r);
    signed[count] = r;
    if (step) {
      const ix = gx[k00]! * w00 + gx[k01]! * w01 + gx[k10]! * w10 + gx[k11]! * w11;
      const iy = gy[k00]! * w00 + gy[k01]! * w01 + gy[k10]! * w10 + gy[k11]! * w11;
      const j = count * 4;
      jac[j] = ix * px + iy * py; jac[j + 1] = iy * px - ix * py; jac[j + 2] = ix; jac[j + 3] = iy;
    }
    count++;
  }
  if (count < 16 || count < n * 0.05) return { error: Infinity };
  const limit = quantile(residual, count, 1 - ALIGN_TRIM_SHARE);
  let total = 0, kept = 0;
  const hh = new Float64Array(16), g = new Float64Array(4);
  for (let c = 0; c < count; c++) {
    const r = residual[c]!;
    if (r > limit) continue;
    total += r * r;
    kept++;
    if (!step) continue;
    const j = c * 4, e = signed[c]!;
    for (let u = 0; u < 4; u++) {
      const ju = jac[j + u]!;
      g[u] = g[u]! + ju * e;
      for (let v = u; v < 4; v++) hh[u * 4 + v] = hh[u * 4 + v]! + ju * jac[j + v]!;
    }
  }
  const error = kept ? total / kept : Infinity;
  if (!step) return { error };
  for (let u = 0; u < 4; u++) for (let v = 0; v < u; v++) hh[u * 4 + v] = hh[v * 4 + u]!;
  const d = solve4(hh, g);
  if (!d) return { error };
  return { error, next: { a: a - d[0]!, b: b - d[1]!, tx: tx - d[2]!, ty: ty - d[3]! } };
}

/** Solves the 4 × 4 system h d = g (Gaussian elimination, partial pivoting). Undefined when singular. */
function solve4(h: Float64Array, g: Float64Array): Float64Array | undefined {
  const m = Array.from({ length: 4 }, (_, r) => [h[r * 4]!, h[r * 4 + 1]!, h[r * 4 + 2]!, h[r * 4 + 3]!, g[r]!]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    if (Math.abs(m[p]![c]!) < 1e-12) return undefined;
    [m[c], m[p]] = [m[p]!, m[c]!];
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const k = m[r]![c]! / m[c]![c]!;
      for (let k2 = c; k2 < 5; k2++) m[r]![k2] = m[r]![k2]! - k * m[c]![k2]!;
    }
  }
  return Float64Array.from({ length: 4 }, (_, r) => m[r]![4]! / m[r]![r]!);
}

/** s in level 0 pixels, as seen at a level 2^l times coarser (and back with 1 / 2^l). */
const atLevel = (s: Similarity, k: number): Similarity => ({ a: s.a, b: s.b, tx: s.tx / k, ty: s.ty / k });

/** Refine s from the coarsest level to level 0; returns it with its trimmed error at level 0. */
function refine(levels: Level[], s: Similarity): { s: Similarity; error: number } {
  let current = s;
  for (let l = levels.length - 1; l >= 0; l--) {
    const k = 2 ** l, level = levels[l]!;
    let here = atLevel(current, k);
    for (let i = 0; i < 40; i++) {
      const { next } = score(level, here, true);
      if (!next) break;
      const moved = Math.max(Math.abs(next.tx - here.tx), Math.abs(next.ty - here.ty),
        Math.max(Math.abs(next.a - here.a), Math.abs(next.b - here.b)) * Math.max(level.old.width, level.old.height));
      here = next;
      if (moved < 0.001) break;
    }
    current = atLevel(here, 1 / k);
  }
  return { s: current, error: score(levels[0]!, current, false).error };
}

// ---------------------------------------------------------------------------
// Accept or reject (plan 3.8)

/**
 * The share of the overlap's pixels that count as changed at the cut-off when
 * the old copy is looked at through s. A share, not a count: a move that
 * pushes most of the picture out of the overlap would leave few changed
 * pixels for that reason alone. With `tolerance` (the new picture is
 * resampled, SPEC decision 102), a pixel counts only when, both ways, it
 * differs from every pixel of the 3 × 3 neighbourhood in the other copy.
 */
function changedShare(old: Gray, now: Gray, s: Similarity, cut: number, tolerance: boolean): number {
  const limit = cut + 0.5, { a, b, tx, ty } = s, { width: W, height: H, data: od } = old;
  const newAt = (x: number, y: number) => sample(now, a * (x + 0.5) - b * (y + 0.5) + tx, b * (x + 0.5) + a * (y + 0.5) + ty);
  let overlap = 0, changed = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const qx = a * (x + 0.5) - b * (y + 0.5) + tx, qy = b * (x + 0.5) + a * (y + 0.5) + ty;
      if (!inside(now, qx, qy)) continue;
      overlap++;
      const o = od[y * W + x]!, n = sample(now, qx, qy);
      if (Math.abs(o - n) <= limit) continue;
      if (tolerance && matchesNear(x, y)) continue;
      changed++;
    }
  }
  return overlap ? changed / overlap : 0;

  /** True when, either way, the pixel matches some neighbour in the other copy. */
  function matchesNear(x: number, y: number): boolean {
    const o = od[y * W + x]!, n = newAt(x, y);
    for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) {
      for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
        if (xx === x && yy === y) continue;
        if (Math.abs(o - newAt(xx, yy)) <= limit || Math.abs(n - od[yy * W + xx]!) <= limit) return true;
      }
    }
    return false;
  }
}

// ---------------------------------------------------------------------------

const IDENTITY: Similarity = { a: 1, b: 0, tx: 0, ty: 0 };

/** s in full pixels, from copies made at r0 (old) and r1 (new) source pixels per copy pixel. */
const toFull = (s: Similarity, r0: number, r1: number): Similarity =>
  ({ a: (s.a * r1) / r0, b: (s.b * r1) / r0, tx: s.tx * r1, ty: s.ty * r1 });

/** The new picture's movement against the old, or undefined for no move. */
export function align(oldPicture: Raster, newPicture: Raster, options: AlignOptions): Alignment | undefined {
  const checkCancel = options.checkCancel ?? (() => {});
  const { width: W, height: H } = oldPicture, { width: w, height: h } = newPicture;
  if (Math.min(W, H, w, h) < ALIGN_MIN_SIDE_PX) return undefined;
  const sameSize = W === w && H === h;
  // The canvas-ratio frame: old pixels per new pixel, the smaller ratio (decision 105).
  const ratio = sameSize ? 1 : Math.min(W / w, H / h);
  // Whole blocks of the old picture, so its copy is quick to make (plan 3.13).
  const r0 = Math.max(1, Math.ceil(Math.sqrt((W * H) / ALIGN_COPY_PIXELS)));
  const old = brightnessCopy(oldPicture, r0);
  // No transform: the new picture in the old frame by the canvas ratio, from the top left.
  const framed = brightnessCopy(newPicture, r0 / ratio);
  const before = changedShare(old, framed, IDENTITY, options.cut, !sameSize);
  checkCancel();
  if (before === 0 || spread(old) < 1 || spread(framed) < 1) return undefined;

  // Each starting frame: the new copy made at its scale, estimated, refined.
  const starts: { frame: 'canvas' | 'crop'; r1: number; now: Gray }[] = [{ frame: 'canvas', r1: r0 / ratio, now: framed }];
  if (!sameSize) {
    const r1 = Math.max(r0, Math.ceil(Math.sqrt((w * h) / ALIGN_COPY_PIXELS)));
    starts.push({ frame: 'crop', r1, now: r1 === r0 / ratio ? framed : brightnessCopy(newPicture, r1) });
  }
  let best: { s: Similarity; error: number; r1: number; now: Gray; levels: Level[] } | undefined;
  for (const start of starts) {
    // Every candidate scored on the coarsest level, then the two best refined on a pyramid smoothed for their scale.
    const { level: coarse, k } = coarsest(old, start.now);
    const candidates = estimate(old, start.now)
      .map((s) => ({ s, error: score(coarse, atLevel(s, k), false).error }))
      .filter((c) => Number.isFinite(c.error))
      .sort((p, q) => p.error - q.error);
    checkCancel();
    for (const candidate of candidates.slice(0, 2)) {
      const levels = pyramid(old, start.now, sizeOf(candidate.s));
      const found = refine(levels, candidate.s);
      if (!best || found.error < best.error) best = { ...found, r1: start.r1, now: start.now, levels };
    }
    checkCancel();
  }
  if (!best || !Number.isFinite(best.error)) return undefined;

  // No move is a candidate too (plan 3.8, the better fit wins): when the canvas-ratio frame fits about
  // as well, a move would only resample for nothing.
  const still: Similarity = { a: r0 / (ratio * best.r1), b: 0, tx: 0, ty: 0 };
  if (score(best.levels[0]!, still, false).error <= ALIGN_STILL_FIT * best.error) return undefined;

  const toNew = toFull(best.s, r0, best.r1);
  // Where the corners go, against no transform (the canvas-ratio frame), in old pixels.
  const corners: [number, number][] = [[0, 0], [W, 0], [0, H], [W, H]];
  const offBy = Math.max(...corners.map(([x, y]) => { const [qx, qy] = apply(toNew, x, y); return Math.hypot(qx * ratio - x, qy * ratio - y); }));
  if (offBy < ALIGN_SAME_PX) return undefined;

  const after = changedShare(old, best.now, best.s, options.cut, true);
  checkCancel();
  if (after > ALIGN_ACCEPT_SHARE * before) {
    // The tolerance can hide most of a sub-pixel offset already, so the shares are also judged without it
    // (decision 129). For equal sizes `before` has no tolerance, so this never accepts more there.
    const beforeRaw = changedShare(old, framed, IDENTITY, options.cut, false);
    const afterRaw = changedShare(old, best.now, best.s, options.cut, false);
    checkCancel();
    if (!(afterRaw <= ALIGN_ACCEPT_SHARE * beforeRaw)) return undefined;
  }

  // What the move adds to the winning frame (plan 3.8): scale left over after the frame.
  const size = sizeOf(toNew);
  const frame: 'canvas' | 'crop' = sameSize || Math.abs(Math.log(size * ratio)) < Math.abs(Math.log(size)) ? 'canvas' : 'crop';
  const scale = frame === 'canvas' ? size * ratio : size;
  if (scale < 1 / ALIGN_MAX_SCALE - 0.005 || scale > ALIGN_MAX_SCALE + 0.005) return undefined;
  const degrees = (Math.atan2(toNew.b, toNew.a) * 180) / Math.PI;
  let dx = 0, dy = 0;
  if (frame === 'canvas') {
    const [qx, qy] = apply(toNew, W / 2, H / 2);
    [dx, dy] = [qx * ratio - W / 2, qy * ratio - H / 2];
    if (Math.abs(dx) > W / 2 + 0.5 || Math.abs(dy) > H / 2 + 0.5) return undefined;
  }
  return { toNew, frame, dx, dy, scale, degrees };
}
