// Sharpness matching (SPEC decision 124): for two pictures of different sizes with no accepted move, the
// softness difference between them is fitted and the sharper one is blurred once to match, so a sharp
// upscale of a soft picture (or a soft copy of a sharp one) is not read as hundreds of tiny changes.
//
// - Fit data: about SHARPEN_FIT_PIXELS of brightness at the frame's own resolution, in 128 × 128 tiles
//   spread over the compared part (a small frame is cut into at least 4 × 4 tiles covering all of it).
//   The new picture is sampled into each tile as the comparison will see it (measure.ts framedCopy).
// - Which side: only the side with more brightness detail (brightness minus its Gaussian(1) blur) is ever
//   blurred.
// - Criterion: per tile, the pixels that would count as changed at the slider's lowest cut-off
//   (brightness only, with decision 102's 3 × 3 tolerance both ways) after the blur, over the count with no
//   blur, each plus 1; the median over the tiles that vote. A tile votes when its sharper side has at
//   least SHARPEN_TILE_DETAIL of detail, whether or not it differs: a flat sky cannot show softness, and a
//   textured tile that already matches must count against a blur. So an edit, even one that is itself a
//   blur or a sharpening, moves the median only when it covers about half the voting tiles.
// - Search: sigma from SHARPEN_SIGMA_MIN, times SHARPEN_SIGMA_STEP each step, over the whole range to the cap
//   (SHARPEN_SIGMA_CAP_FACTOR × max(1, frame pixels per new pixel)), then one refinement either side of the
//   best. The best score of the whole range wins (Stage 11 Part G2, decision 203: the search used to stop
//   after two steps without a gain, and then it stopped before the sigma that helps when the median sits
//   at 1 for a while). The blur is used only when the median falls by SHARPEN_GAIN.
// - Blur: brightness only. Y is blurred and the change added to R, G and B alike, which leaves I and Q as
//   they were (their weights sum to 0). A Gaussian up to sigma 2, three running boxes above. The fit and
//   the final blur use the same filter code.
// Everything is deterministic: the same pair gives the same sigma and the same areas.

import type { Box, Raster } from '../../model/file.ts';
import { OVER_255 } from '../../model/level.ts';
import { cutoffByte, framedCopy, framedReader, type Frame, type MatchedPictures } from './measure.ts';
import {
  SENSITIVITY_MIN, SHARPEN_FIT_PIXELS, SHARPEN_GAIN, SHARPEN_SIGMA_CAP_FACTOR, SHARPEN_SIGMA_MIN, SHARPEN_SIGMA_STEP, SHARPEN_TILE_DETAIL,
} from './settings.ts';

const LY0 = 0.29889531, LY1 = 0.58662247, LY2 = 0.11448223;

/** Brightness levels over which a pixel is changed at the slider's lowest cut-off: its byte is over cutoffByte(SENSITIVITY_MIN). */
const COUNT_LEVELS = cutoffByte(SENSITIVITY_MIN) + 0.5;

// ---------------------------------------------------------------------------
// The blur (one code path for the fit and for the picture)

/** The Gaussian reaches this many sigmas (the tail beyond is 1.2% of the weight). */
const KERNEL_SIGMAS = 2.5;
/** Above this sigma, three running boxes stand in for the Gaussian, at a cost that does not grow with sigma. */
const BOX_ABOVE = 2;

function kernelFor(sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(KERNEL_SIGMAS * sigma));
  const k = Float64Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const t = k.reduce((a, b) => a + b, 0);
  return Float32Array.from(k, (v) => v / t);
}

/** The half-widths of three boxes whose variances add up to sigma squared (Kovesi's boxes for a Gaussian). */
function boxesFor(sigma: number): number[] {
  const n = 3, ideal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(ideal);
  if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  return Array.from({ length: n }, (_, i) => ((i < m ? wl : wl + 2) - 1) / 2);
}

/** How far the filter for this sigma reaches, in pixels. */
const reach = (sigma: number) => (sigma > BOX_ABOVE ? boxesFor(sigma).reduce((a, b) => a + b, 0) : Math.max(1, Math.ceil(KERNEL_SIGMAS * sigma)));

interface Filter { readonly sigma: number; readonly kernel?: Float32Array; readonly boxes?: number[] }
const filterFor = (sigma: number): Filter => (sigma > BOX_ABOVE ? { sigma, boxes: boxesFor(sigma) } : { sigma, kernel: kernelFor(sigma) });

/** Filter one line (edges repeated) from `src` into `dst`. `pad` is scratch of at least len + 2 × reach + 2. */
function filterLine(src: Float32Array, dst: Float32Array, len: number, f: Filter, pad: Float32Array): void {
  if (f.kernel) {
    const k = f.kernel, r = (k.length - 1) / 2, n = k.length;
    pad.set(src.subarray(0, len), r);
    for (let j = 0; j < r; j++) { pad[j] = src[0]!; pad[r + len + j] = src[len - 1]!; }
    for (let x = 0; x < len; x++) { let v = 0; for (let j = 0; j < n; j++) v += k[j]! * pad[x + j]!; dst[x] = v; }
    return;
  }
  dst.set(src.subarray(0, len));
  for (const r of f.boxes!) {
    pad.set(dst.subarray(0, len), r);
    for (let j = 0; j < r; j++) { pad[j] = dst[0]!; pad[r + len + j] = dst[len - 1]!; }
    const w = 2 * r + 1;
    let sum = 0;
    for (let j = 0; j < w; j++) sum += pad[j]!;
    for (let x = 0; x < len; x++) { dst[x] = sum / w; sum += pad[x + w]! - pad[x]!; }
  }
}

/** The same filter down the columns of a plane (w × h), in place, a row at a time, the rows still needed kept in a ring. */
function filterColumns(p: Float32Array, w: number, h: number, f: Filter): void {
  const row = (y: number) => { const c = Math.min(h - 1, Math.max(0, y)) * w; return p.subarray(c, c + w); };
  if (f.kernel) {
    const k = f.kernel, r = (k.length - 1) / 2, n = k.length;
    // ring[(y + j) % n] holds source row y - r + j while output row y is made.
    const ring = Array.from({ length: n }, (_, j) => Float32Array.from(row(j - r)));
    const line = new Float32Array(w);
    for (let y = 0; y < h; y++) {
      line.fill(0);
      for (let j = 0; j < n; j++) { const src = ring[(y + j) % n]!, c = k[j]!; for (let x = 0; x < w; x++) line[x] = line[x]! + c * src[x]!; }
      // Row y + r + 1 takes the slot of row y - r, which no later row needs, before row y is overwritten.
      ring[y % n]!.set(row(y + r + 1));
      p.set(line, y * w);
    }
    return;
  }
  for (const r of f.boxes!) {
    const win = 2 * r + 1, size = win + 1;
    // The ring holds source rows y - r - 1 .. y + r.
    const ring = Array.from({ length: size }, () => new Float32Array(w)), sum = new Float32Array(w);
    const at = (y: number) => ring[((y + r + 1) % size + size) % size]!;
    for (let y = -r - 1; y <= r; y++) at(y).set(row(y));
    for (let y = -r; y <= r; y++) { const s = at(y); for (let x = 0; x < w; x++) sum[x] = sum[x]! + s[x]!; }
    for (let y = 0; y < h; y++) {
      const out = p.subarray(y * w, y * w + w);
      for (let x = 0; x < w; x++) out[x] = sum[x]! / win;
      if (y + 1 === h) break;
      const drop = at(y - r);
      at(y + r + 1).set(row(y + r + 1));
      const add = at(y + r + 1);
      for (let x = 0; x < w; x++) sum[x] = sum[x]! - drop[x]! + add[x]!;
    }
  }
}

/** A brightness plane blurred (edges repeated), as a new plane. */
function blurPlane(p: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const f = filterFor(sigma), out = new Float32Array(w * h), pad = new Float32Array(w + 2 * reach(sigma) + 2);
  for (let y = 0; y < h; y++) filterLine(p.subarray(y * w, y * w + w), out.subarray(y * w, y * w + w), w, f, pad);
  filterColumns(out, w, h, f);
  return out;
}

/**
 * The brightness of the covered part of `r` blurred in place: the change in Y added to R, G and B alike
 * (premultiplied over black, as decision 97's measure reads a pixel). One float plane the size of the
 * covered part is the only large buffer.
 */
export function blurBrightness(r: Raster, covered: Box, sigma: number, checkCancel: () => void = () => {}): void {
  const { width: W, data } = r, { x: cx, y: cy, width: cw, height: ch } = covered;
  const f = filterFor(sigma), plane = new Float32Array(cw * ch), line = new Float32Array(cw), pad = new Float32Array(cw + 2 * reach(sigma) + 2);
  for (let y = 0; y < ch; y++) {
    if (y % 256 === 0) checkCancel();
    for (let x = 0, i = ((cy + y) * W + cx) * 4; x < cw; x++, i += 4) line[x] = (LY0 * data[i]! + LY1 * data[i + 1]! + LY2 * data[i + 2]!) * OVER_255[data[i + 3]!]!;
    filterLine(line, plane.subarray(y * cw, y * cw + cw), cw, f, pad);
  }
  checkCancel();
  filterColumns(plane, cw, ch, f);
  checkCancel();
  // Written through a plain byte view with explicit rounding and clamping.
  const u8 = new Uint8Array(data.buffer, data.byteOffset, data.length);
  for (let y = 0; y < ch; y++) {
    for (let x = 0, i = ((cy + y) * W + cx) * 4, o = y * cw; x < cw; x++, i += 4) {
      const a = u8[i + 3]!;
      if (a === 0) continue;
      const R = u8[i]!, G = u8[i + 1]!, B = u8[i + 2]!;
      const d = ((plane[o + x]! - (LY0 * R + LY1 * G + LY2 * B) * (a / 255)) * 255) / a;
      const r1 = R + d + 0.5, g1 = G + d + 0.5, b1 = B + d + 0.5;
      u8[i] = r1 < 0 ? 0 : r1 >= 255 ? 255 : r1 | 0;
      u8[i + 1] = g1 < 0 ? 0 : g1 >= 255 ? 255 : g1 | 0;
      u8[i + 2] = b1 < 0 ? 0 : b1 >= 255 ? 255 : b1 | 0;
    }
  }
}

// ---------------------------------------------------------------------------
// The fit

/** Brightness of a box of a raster (premultiplied: over black). */
function brightnessBox(r: Raster, x0: number, y0: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h), W = r.width, d = r.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = ((y0 + y) * W + x0) * 4, o = y * w; x < w; x++, i += 4) out[o + x] = (LY0 * d[i]! + LY1 * d[i + 1]! + LY2 * d[i + 2]!) * OVER_255[d[i + 3]!]!;
  }
  return out;
}

/** The new picture's brightness in a box of the old frame, sampled as framedCopy brings it there (area average or bilinear). */
function framedBrightness(newPicture: Raster, frame: Frame, x0: number, y0: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  if (frame.scale >= 1) {
    const at = framedReader(newPicture, frame), px = new Float64Array(4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { at(x0 + x, y0 + y, px); out[y * w + x] = LY0 * px[0]! + LY1 * px[1]! + LY2 * px[2]!; }
    return out;
  }
  const f = 1 / frame.scale, { width: sw, height: sh, data } = newPicture;
  for (let y = 0; y < h; y++) {
    const ya = (y0 + y) * f, yb = Math.min(sh, (y0 + y + 1) * f);
    for (let x = 0; x < w; x++) {
      const xa = (x0 + x) * f, xb = Math.min(sw, (x0 + x + 1) * f);
      let v = 0, wt = 0;
      for (let ys = Math.floor(ya); ys < yb; ys++) {
        const wy = Math.min(ys + 1, yb) - Math.max(ys, ya);
        for (let xs = Math.floor(xa); xs < xb; xs++) {
          const wx = Math.min(xs + 1, xb) - Math.max(xs, xa), i = (ys * sw + xs) * 4;
          v += (LY0 * data[i]! + LY1 * data[i + 1]! + LY2 * data[i + 2]!) * OVER_255[data[i + 3]!]! * wx * wy; wt += wx * wy;
        }
      }
      out[y * w + x] = wt > 0 ? v / wt : 0;
    }
  }
  return out;
}

/** One tile: both sides' brightness over the tile plus a margin, and the core (the pixels counted) inside it. */
interface Tile { readonly o: Float32Array; readonly n: Float32Array; readonly w: number; readonly h: number; readonly kx0: number; readonly ky0: number; readonly kx1: number; readonly ky1: number }

const TILE = 128;

/** The fit's tiles: spread over the covered part, about `budget` core pixels in all; a frame no larger than that, all of it in at least 4 × 4 tiles. */
function fitTiles(oldPicture: Raster, newPicture: Raster, frame: Frame, margin: number, budget: number): Tile[] {
  const c = frame.covered, tiles: Tile[] = [];
  const add = (tx: number, ty: number, size: number) => {
    const x0 = Math.max(c.x, tx - margin), y0 = Math.max(c.y, ty - margin);
    const x1 = Math.min(c.x + c.width, tx + size + margin), y1 = Math.min(c.y + c.height, ty + size + margin), w = x1 - x0, h = y1 - y0;
    tiles.push({
      o: brightnessBox(oldPicture, x0, y0, w, h), n: framedBrightness(newPicture, frame, x0, y0, w, h), w, h,
      kx0: tx - x0, ky0: ty - y0, kx1: Math.min(w, tx + size - x0), ky1: Math.min(h, ty + size - y0),
    });
  };
  if (c.width * c.height <= budget) {
    const size = Math.max(16, Math.floor(Math.min(c.width, c.height) / 4));
    for (let ty = c.y; ty < c.y + c.height; ty += size) for (let tx = c.x; tx < c.x + c.width; tx += size) add(tx, ty, size);
    return tiles;
  }
  const count = Math.max(1, Math.floor(budget / (TILE * TILE)));
  const across = Math.max(1, Math.round(Math.sqrt((count * c.width) / c.height))), down = Math.max(1, Math.floor(count / across));
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      add(c.x + Math.max(0, Math.floor(((i + 0.5) * c.width) / across - TILE / 2)), c.y + Math.max(0, Math.floor(((j + 0.5) * c.height) / down - TILE / 2)), TILE);
    }
  }
  return tiles;
}

/** The core pixels whose brightness is more than COUNT_LEVELS from all 9 neighbours of the other side, both ways. */
function changedCount(o: Float32Array, q: Float32Array, t: Tile): number {
  const { w, h } = t;
  const far = (v: number, other: Float32Array, x: number, y: number) => {
    for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
      for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) if (Math.abs(v - other[yy * w + xx]!) <= COUNT_LEVELS) return false;
    }
    return true;
  };
  let changed = 0;
  for (let y = t.ky0; y < t.ky1; y++) {
    for (let x = t.kx0, i = y * w + t.kx0; x < t.kx1; x++, i++) {
      if (Math.abs(o[i]! - q[i]!) <= COUNT_LEVELS) continue;
      if (far(o[i]!, q, x, y) && far(q[i]!, o, x, y)) changed++;
    }
  }
  return changed;
}

/** The tile cut to its core plus the filter's reach (and 1 for the tolerance), one side blurred. */
function blurredTile(t: Tile, sigma: number, side: 'old' | 'new'): Tile {
  const m = reach(sigma) + 1;
  const x0 = Math.max(0, t.kx0 - m), y0 = Math.max(0, t.ky0 - m), x1 = Math.min(t.w, t.kx1 + m), y1 = Math.min(t.h, t.ky1 + m), w = x1 - x0, h = y1 - y0;
  const cut = (v: Float32Array) => {
    if (w === t.w && h === t.h) return v;
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) out.set(v.subarray((y0 + y) * t.w + x0, (y0 + y) * t.w + x1), y * w);
    return out;
  };
  const o = cut(t.o), n = cut(t.n);
  return { o: side === 'old' ? blurPlane(o, w, h, sigma) : o, n: side === 'new' ? blurPlane(n, w, h, sigma) : n, w, h, kx0: t.kx0 - x0, ky0: t.ky0 - y0, kx1: t.kx1 - x0, ky1: t.ky1 - y0 };
}

/** RMS brightness detail of one side of a tile's core: brightness minus its Gaussian(1) blur. */
function detail(t: Tile, side: 'old' | 'new'): number {
  const v = side === 'old' ? t.o : t.n, b = blurPlane(v, t.w, t.h, 1);
  let s = 0, n = 0;
  for (let y = t.ky0; y < t.ky1; y++) for (let i = y * t.w + t.kx0, e = y * t.w + t.kx1; i < e; i++) { s += (v[i]! - b[i]!) ** 2; n++; }
  return Math.sqrt(s / n);
}

/** What the fit found. sigma 0 and side 'none': no blur. */
export interface Sharpness { readonly sigma: number; readonly side: 'old' | 'new' | 'none' }

/** The fitted blur for a frame with no move and different canvas sizes (see the top of this file). */
export function fitSharpness(oldPicture: Raster, newPicture: Raster, frame: Frame, checkCancel: () => void = () => {}): Sharpness {
  const none: Sharpness = { sigma: 0, side: 'none' };
  const cap = SHARPEN_SIGMA_CAP_FACTOR * Math.max(1, frame.scale);
  const tiles = fitTiles(oldPicture, newPicture, frame, reach(cap) + 1, SHARPEN_FIT_PIXELS);
  checkCancel();
  const details = tiles.map((t) => [detail(t, 'old'), detail(t, 'new')] as const);
  const voters = tiles.filter((_, i) => Math.max(...details[i]!) >= SHARPEN_TILE_DETAIL);
  const base = voters.map((t) => changedCount(t.o, t.n, t));
  if (base.every((b) => b === 0)) return none;
  // The sharper side: more detail over the voting tiles.
  const sum = (k: 0 | 1) => tiles.reduce((s, _, i) => (Math.max(...details[i]!) >= SHARPEN_TILE_DETAIL ? s + details[i]![k] : s), 0);
  const side = sum(0) > sum(1) ? 'old' : 'new';
  const median = (sigma: number) => {
    const ratios = voters.map((t, i) => { const b = blurredTile(t, sigma, side); return (changedCount(b.o, b.n, b) + 1) / (base[i]! + 1); }).sort((a, b) => a - b);
    return ratios[ratios.length >> 1]!;
  };
  let best = { sigma: 0, score: 1 };
  // The whole range is searched, not the first steps of it (Stage 11 Part G2, decision 203): the median
  // over the voting tiles sits at 1 for a while when the softening shows in only some of them, and the
  // search then used to stop before the sigma that helps (the ROADMAP's "1 to 2 stray tiles at some
  // fractional ratios between two pictures' sizes"). The best score of the whole range wins.
  for (let s = SHARPEN_SIGMA_MIN; s <= cap; s = Math.min(s * SHARPEN_SIGMA_STEP, cap)) {
    const score = median(s);
    if (score < best.score) best = { sigma: s, score };
    checkCancel();
    if (s >= cap) break;
  }
  if (best.sigma > 0) {
    for (const s of [best.sigma / Math.sqrt(SHARPEN_SIGMA_STEP), Math.min(cap, best.sigma * Math.sqrt(SHARPEN_SIGMA_STEP))]) {
      if (s < SHARPEN_SIGMA_MIN || s === best.sigma) continue;
      const score = median(s);
      if (score < best.score) best = { sigma: s, score };
    }
  }
  return best.score <= 1 - SHARPEN_GAIN ? { sigma: best.sigma, side } : none;
}

/**
 * The matched pictures for a frame with no move and different canvas sizes (decision 124), or undefined when
 * the new picture is the smaller one and needs no blur: then the comparison samples it as it goes, as
 * before, and no copy is kept.
 */
export function matchPictures(oldPicture: Raster, newPicture: Raster, frame: Frame, checkCancel: () => void = () => {}): MatchedPictures | undefined {
  const { sigma, side } = fitSharpness(oldPicture, newPicture, frame, checkCancel);
  if (frame.scale >= 1 && side === 'none') return undefined;
  const copy = framedCopy(newPicture, frame, oldPicture.width, oldPicture.height, checkCancel);
  let old = oldPicture;
  if (side === 'new') blurBrightness(copy, frame.covered, sigma, checkCancel);
  if (side === 'old') {
    old = { width: oldPicture.width, height: oldPicture.height, data: oldPicture.data.slice() };
    blurBrightness(old, frame.covered, sigma, checkCancel);
  }
  return { old, new: copy, sigma, side };
}
