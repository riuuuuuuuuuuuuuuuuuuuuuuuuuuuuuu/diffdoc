// Pictures over 50 megapixels are compared at reduced size (SPEC section 7,
// Stage 5 decision 99). The factor is sqrt(50,000,000 / (width × height)),
// so the reduced picture is at most 50 megapixels; each output pixel is the
// average of the source area it covers (a box filter, partial pixels weighted
// by how much of them it covers). Colour is averaged weighted by alpha, so
// the hidden colour of transparent pixels does not bleed into their
// neighbours. The work goes a row at a time: the full-size and reduced
// pictures are the only large buffers alive.

import { LIMITS } from '../../model/limits.ts';
import type { Raster, Size } from '../../model/file.ts';

const MEGAPIXEL = 1_000_000; // SPEC section 7

/** The reduced size for a picture over the limit, or undefined when it is within it. */
export function reducedSize(size: Size): Size | undefined {
  const limit = LIMITS.imageMegapixels * MEGAPIXEL;
  const pixels = size.width * size.height;
  if (pixels <= limit) return undefined;
  const factor = Math.sqrt(limit / pixels);
  const height = Math.max(1, Math.floor(size.height * factor));
  // A picture a few pixels high or wide cannot shrink below one row or column; its length then gives way.
  const width = Math.min(Math.max(1, Math.floor(size.width * factor)), Math.floor(limit / height));
  return { width, height: Math.min(height, Math.floor(limit / width)) };
}

/** For each source index, the one or two output indices it falls in and the share of it each gets. */
function spans(source: number, target: number) {
  const scale = source / target; // source pixels per output pixel, over 1
  const first = new Int32Array(source), firstShare = new Float64Array(source), secondShare = new Float64Array(source);
  for (let s = 0; s < source; s++) {
    const o = Math.min(target - 1, Math.floor(s / scale));
    const boundary = (o + 1) * scale;
    first[s] = o;
    if (s + 1 > boundary && o + 1 < target) {
      firstShare[s] = boundary - s;
      secondShare[s] = s + 1 - boundary;
    } else firstShare[s] = 1;
  }
  return { first, firstShare, secondShare, scale };
}

/** The picture reduced to `size` by area averaging. */
export function reduce(raster: Raster, size: Size): Raster {
  const { width: w, height: h, data } = raster;
  const { width: W, height: H } = size;
  const cols = spans(w, W), rows = spans(h, H);
  const { first: colFirst, firstShare: colShare1, secondShare: colShare2 } = cols;
  const area = cols.scale * rows.scale;
  const out = new Uint8ClampedArray(W * H * 4);
  const row = new Float64Array(W * 4); // one source row, reduced across: alpha-weighted r, g, b, then alpha
  let current = new Float64Array(W * 4), next = new Float64Array(W * 4);
  let y = 0; // the output row `current` builds

  /** Writes output row `outY` from its sums. */
  const flush = (sums: Float64Array, outY: number) => {
    for (let x = 0, o = outY * W * 4; x < W; x++, o += 4) {
      const i = x * 4, weight = sums[i + 3]!;
      if (weight > 0) {
        out[o] = sums[i]! / weight;
        out[o + 1] = sums[i + 1]! / weight;
        out[o + 2] = sums[i + 2]! / weight;
      }
      out[o + 3] = weight / area; // alpha summed over source pixels, averaged over the area covered
    }
  };

  for (let sy = 0; sy < h; sy++) {
    const target = rows.first[sy]!;
    while (target > y) {
      flush(current, y);
      const done = current;
      current = next;
      next = done.fill(0);
      y++;
    }
    row.fill(0);
    for (let sx = 0, i = sy * w * 4; sx < w; sx++, i += 4) {
      const a = data[i + 3]!;
      if (a === 0) continue;
      const r = data[i]! * a, g = data[i + 1]! * a, b = data[i + 2]! * a;
      const o = colFirst[sx]! * 4;
      let share = colShare1[sx]!;
      row[o] = row[o]! + r * share; row[o + 1] = row[o + 1]! + g * share; row[o + 2] = row[o + 2]! + b * share; row[o + 3] = row[o + 3]! + a * share;
      share = colShare2[sx]!;
      if (share > 0) {
        row[o + 4] = row[o + 4]! + r * share; row[o + 5] = row[o + 5]! + g * share; row[o + 6] = row[o + 6]! + b * share; row[o + 7] = row[o + 7]! + a * share;
      }
    }
    const first = rows.firstShare[sy]!, second = rows.secondShare[sy]!;
    for (let i = 0; i < row.length; i++) current[i] = current[i]! + row[i]! * first;
    if (second > 0) for (let i = 0; i < row.length; i++) next[i] = next[i]! + row[i]! * second;
  }
  flush(current, y);
  return { width: W, height: H, data: out };
}
