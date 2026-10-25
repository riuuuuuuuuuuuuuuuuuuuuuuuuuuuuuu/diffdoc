// Area average and sharpness matching for pictures of different sizes (SPEC decision 124).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Raster } from '../../model/file.ts';
import { comparePictures, regroupPictures } from './compare.ts';
import { frameFor, framedCopy } from './measure.ts';
import { blurBrightness } from './match.ts';

/**
 * A deterministic textured picture: hairline strokes from a fixed sequence on a pale background, drawn at
 * k pixels per unit, so the k-times picture is sharp where the area average of it is not.
 */
function texture(w: number, h: number, k: number): Raster {
  const W = w * k, H = h * k, d = new Uint8ClampedArray(W * H * 4);
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < d.length; i += 4) { d[i] = 228; d[i + 1] = 226; d[i + 2] = 222; d[i + 3] = 255; }
  for (let n = 0; n < (w * h) / 40; n++) {
    const x = rnd() * w, y = rnd() * h, len = 3 + rnd() * 12, angle = rnd() * Math.PI, v = 40 + rnd() * 120;
    for (let t = 0; t < len * k; t++) {
      const px = Math.floor((x + (Math.cos(angle) * t) / k) * k), py = Math.floor((y + (Math.sin(angle) * t) / k) * k);
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const i = (py * W + px) * 4;
      d[i] = v; d[i + 1] = v * 0.9; d[i + 2] = v * 0.8;
    }
  }
  return { width: W, height: H, data: d };
}

/** The sharp k-times picture and a soft copy at 1 / k: its area average, its brightness blurred by `sigma`. */
function softAndSharp(w: number, h: number, k: number, sigma: number): { soft: Raster; sharp: Raster } {
  const sharp = texture(w, h, k);
  const soft = framedCopy(sharp, frameFor({ width: w, height: h, data: new Uint8ClampedArray(0) }, sharp), w, h);
  blurBrightness(soft, { x: 0, y: 0, width: w, height: h }, sigma);
  return { soft, sharp };
}

test('the slider gives at every position the areas a fresh comparison at that cut-off gives (decision 124, plan 3.12)', () => {
  const { soft, sharp } = softAndSharp(160, 120, 4, 0.8);
  // A real edit too, so there is something to find at every cut-off.
  for (let y = 200; y < 240; y++) for (let x = 300; x < 340; x++) sharp.data.set([30, 30, 30, 255], (y * sharp.width + x) * 4);
  const first = comparePictures(soft, sharp);
  assert.ok(first.frame.matched, 'the matched pictures are kept with the comparison');
  for (const sensitivity of [0.5, 0.2, 0.1235, 0.05]) {
    const slid = regroupPictures(soft, sharp, first, { sensitivity });
    const fresh = comparePictures(soft, sharp, { sensitivity });
    assert.deepEqual(slid.findings, fresh.findings, `at ${sensitivity}`);
    assert.equal(slid.frame.matched, first.frame.matched, 'the same copies, not new ones');
  }
});
