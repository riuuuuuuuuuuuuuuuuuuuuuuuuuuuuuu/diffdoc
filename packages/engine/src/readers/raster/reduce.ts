// Pictures over 50 megapixels are compared at reduced size (SPEC section 7,
// Stage 5 decision 99). The factor is sqrt(50,000,000 / (width × height)),
// so the reduced picture is at most 50 megapixels; each output pixel is the
// average of the source area it covers (a box filter, partial pixels weighted
// by how much of them it covers). Colour is averaged weighted by alpha, so
// the hidden colour of transparent pixels does not bleed into their
// neighbours. The work goes a row at a time: the full-size and reduced
// pictures are the only large buffers alive.
//
// Two separable passes with whole-number weights: each source row is first
// reduced across (shares in 1/4096ths, sums in an Int32Array, at most about
// 4 × 10^8 at the 120 megapixel ceiling), then added into the one or two
// output rows it falls in (sums up to about 3 × 10^12, still whole numbers,
// so exact in a Float64Array).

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

/** A whole share of one source pixel. */
const ONE = 4096;

/**
 * For each source index, the output index it starts in and its share there
 * (out of ONE); the rest goes to the next output index. Also each output
 * index's total weight, the sum of the shares it got.
 */
function spans(source: number, target: number) {
  const scale = source / target; // source pixels per output pixel, over 1
  const first = new Int32Array(source), share = new Int32Array(source), total = new Float64Array(target + 1);
  for (let s = 0; s < source; s++) {
    const o = Math.min(target - 1, Math.floor(s / scale));
    const boundary = (o + 1) * scale;
    const q = s + 1 > boundary && o + 1 < target ? Math.round((boundary - s) * ONE) : ONE;
    first[s] = o;
    share[s] = q;
    total[o] = total[o]! + q;
    total[o + 1] = total[o + 1]! + ONE - q;
  }
  return { first, share, total };
}

/** True when the machine stores the low byte of a 32-bit word first. */
const LITTLE_ENDIAN = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
/** Where red, green, blue and alpha sit in a pixel read as one 32-bit word. */
const [R, G, B, A] = LITTLE_ENDIAN ? [0, 8, 16, 24] : [24, 16, 8, 0];

/** A source index ends its output index when the next source index starts another, or it is the last. */
function ends(first: Int32Array): Uint8Array {
  return Uint8Array.from(first, (o, s) => (s === first.length - 1 || first[s + 1] !== o ? 1 : 0));
}

/** The picture reduced to `size` by area averaging. */
export function reduce(raster: Raster, size: Size): Raster {
  const { width: w, height: h, data } = raster;
  const { width: W, height: H } = size;
  const cols = spans(w, W), rows = spans(h, H);
  const colShare = cols.share, colEnds = ends(cols.first), rowEnds = ends(rows.first);
  const colInverse = cols.total.map((t) => 1 / t);
  // Each pixel is read, and written, as one 32-bit word.
  const pixels = data.byteOffset % 4 === 0 ? new Int32Array(data.buffer, data.byteOffset, w * h) : new Int32Array(data.slice().buffer);
  const out = new Uint8ClampedArray(W * H * 4);
  const out32 = new Int32Array(out.buffer);
  // One source row reduced across: alpha-weighted r, g, b, then alpha.
  const row = new Int32Array(W * 4);
  // The output row being built: the sum of the rows reduced across, each times its share.
  const sums = new Float64Array(W * 4);

  for (let sy = 0, y = 0; sy < h; sy++) {
    // Across: the sums for the output column being built stay in local variables, and are
    // written once, when its last source pixel (whole or split) has been added.
    let sr = 0, sg = 0, sb = 0, sa = 0, o = 0;
    for (let sx = 0, p = sy * w; sx < w; sx++, p++) {
      const word = pixels[p]!, a = (word >>> A) & 255;
      const r = ((word >>> R) & 255) * a, g = ((word >>> G) & 255) * a, b = ((word >>> B) & 255) * a;
      if (colEnds[sx] === 0) {
        sr += r * ONE; sg += g * ONE; sb += b * ONE; sa += a * ONE;
        continue;
      }
      const q1 = colShare[sx]!, q2 = ONE - q1;
      row[o] = sr + r * q1; row[o + 1] = sg + g * q1; row[o + 2] = sb + b * q1; row[o + 3] = sa + a * q1;
      sr = r * q2; sg = g * q2; sb = b * q2; sa = a * q2;
      o += 4;
    }
    const n = W * 4;
    if (rowEnds[sy] === 0) {
      for (let i = 0; i < n; i++) sums[i] = sums[i]! + row[i]! * ONE;
      continue;
    }
    // Down: this source row ends output row y. Its first share completes y, which is written;
    // the rest of it starts the next output row.
    const q1 = rows.share[sy]!, q2 = ONE - q1, rowInverse = 1 / rows.total[y]!;
    for (let x = 0, i = 0, p = y * W; x < W; x++, i += 4, p++) {
      const r = sums[i]! + row[i]! * q1, g = sums[i + 1]! + row[i + 1]! * q1, b = sums[i + 2]! + row[i + 2]! * q1, a = sums[i + 3]! + row[i + 3]! * q1;
      sums[i] = row[i]! * q2; sums[i + 1] = row[i + 1]! * q2; sums[i + 2] = row[i + 2]! * q2; sums[i + 3] = row[i + 3]! * q2;
      if (a <= 0) { out32[p] = 0; continue; }
      const toColour = 1 / a;
      // Rounded to the nearest; every value is an average, so within 0 to 255.
      out32[p] = ((((r * toColour + 0.5) | 0) << R) | (((g * toColour + 0.5) | 0) << G) | (((b * toColour + 0.5) | 0) << B)
        | (((a * colInverse[x]! * rowInverse + 0.5) | 0) << A));
    }
    y++;
  }
  return { width: W, height: H, data: out };
}
