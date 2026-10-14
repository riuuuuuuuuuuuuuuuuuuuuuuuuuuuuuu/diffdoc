import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reduce, reducedSize } from './reduce.ts';
import { finishPicture } from './picture.ts';
import { LIMITS } from '../../model/limits.ts';
import type { Raster } from '../../model/file.ts';

const pixels = (r: Raster) => Array.from({ length: r.width * r.height }, (_, i) => Array.from(r.data.subarray(i * 4, i * 4 + 4)));

/** Runs with a different image limit, as a reader would see it after LIMITS is raised or lowered. */
function withImageLimit(megapixels: number, run: () => void) {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = limits.imageMegapixels;
  limits.imageMegapixels = megapixels;
  try { run(); } finally { limits.imageMegapixels = saved; }
}

test('pictures over 50 megapixels shrink by sqrt(50,000,000 / (width × height)), staying within 50 megapixels', () => {
  assert.equal(reducedSize({ width: 10_000, height: 5_000 }), undefined); // exactly 50 MP: kept
  assert.deepEqual(reducedSize({ width: 8200, height: 6200 }), { width: 8131, height: 6148 });
  assert.deepEqual(reducedSize({ width: 20_000, height: 6_000 }), { width: 12_909, height: 3_872 });
  for (const [w, h] of [[8200, 6200], [10_001, 5_000], [12_000, 10_000], [100_000, 1_200]] as const) {
    const size = reducedSize({ width: w, height: h })!;
    assert.ok(size.width * size.height <= 50_000_000, `${w} × ${h}`);
    const factor = Math.sqrt(50_000_000 / (w * h));
    assert.equal(size.width, Math.floor(w * factor));
    assert.equal(size.height, Math.floor(h * factor));
  }
  // One row cannot shrink in height, so it shrinks in length to the limit.
  assert.deepEqual(reducedSize({ width: 110_000_000, height: 1 }), { width: 50_000_000, height: 1 });
});

test('each reduced pixel is the average of the area it covers, partial pixels weighted', () => {
  // 3 → 2 across: each output pixel covers one and a half source pixels.
  const row = reduce({ width: 3, height: 1, data: Uint8ClampedArray.from([0, 0, 0, 255, 90, 90, 90, 255, 180, 180, 180, 255]) }, { width: 2, height: 1 });
  assert.deepEqual(pixels(row), [[30, 30, 30, 255], [150, 150, 150, 255]]);

  // 7 × 5 → 3 × 2 against a direct computation of every overlap.
  const w = 7, h = 5, W = 3, H = 2;
  const src = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 37) % 256));
  const got = reduce({ width: w, height: h, data: src }, { width: W, height: H });
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let sum = 0, area = 0;
    for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) {
      const k = overlap(sx, sx + 1, (x * w) / W, ((x + 1) * w) / W) * overlap(sy, sy + 1, (y * h) / H, ((y + 1) * h) / H);
      sum += k * src[(sy * w + sx) * 4 + c]!;
      area += k;
    }
    assert.ok(Math.abs(got.data[(y * W + x) * 4 + c]! - sum / area) <= 0.5, `(${x}, ${y}) channel ${c}`);
  }
});

test('colour is averaged weighted by alpha, so a transparent pixel\'s hidden colour does not bleed', () => {
  const out = reduce({ width: 2, height: 1, data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 0]) }, { width: 1, height: 1 });
  assert.deepEqual(pixels(out), [[255, 0, 0, 128]]);
  const clear = reduce({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(9).map((v, i) => (i % 4 === 3 ? 0 : v)) }, { width: 1, height: 1 });
  assert.deepEqual(pixels(clear), [[0, 0, 0, 0]]);
});

test('a reduced picture keeps its real upright size in reducedFrom', () => {
  withImageLimit(0.000_006, () => { // 6 pixels
    const stored: Raster = { width: 6, height: 3, data: new Uint8ClampedArray(6 * 3 * 4).fill(200) };
    const upright = finishPicture(stored, 1, undefined);
    assert.deepEqual([upright.pixels.width, upright.pixels.height], [3, 1]);
    assert.deepEqual(upright.size, { width: 6, height: 3 });
    assert.deepEqual(upright.reducedFrom, { width: 6, height: 3 });
    const turned = finishPicture(stored, 6, undefined);
    assert.deepEqual([turned.pixels.width, turned.pixels.height], [1, 3]);
    assert.deepEqual(turned.reducedFrom, { width: 3, height: 6 });
    assert.deepEqual(turned.size, { width: 3, height: 6 });
  });
  const small = finishPicture({ width: 2, height: 1, data: new Uint8ClampedArray(8) }, 8, undefined);
  assert.equal(small.reducedFrom, undefined);
  assert.deepEqual(small.size, { width: 1, height: 2 });
});
