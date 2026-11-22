// Area average and sharpness matching for pictures of different sizes (SPEC decision 124).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import type { Box, Raster } from '../../model/file.ts';
import { compareFiles } from '../../compare.ts';
import { comparePictures, comparisonFrame, regroupPictures, type PictureComparison } from './compare.ts';
import { differenceMap, frameFor, framedCopy, type Frame } from './measure.ts';
import { blurBrightness, fitSharpness } from './match.ts';
import { SHARPEN_SIGMA_CAP_FACTOR } from './settings.ts';

/**
 * A deterministic textured picture: hairline strokes from a fixed sequence on a pale background, drawn at
 * k pixels per unit, so the k-times picture is sharp where the area average of it is not.
 */
function texture(w: number, h: number, k: number): Raster {
  const W = w * k, H = h * k, d = new Uint8ClampedArray(W * H * 4);
  let s = 12345;
  const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < d.length; i += 4) { d[i] = 228; d[i + 1] = 226; d[i + 2] = 222; d[i + 3] = 255; }
  for (let n = 0; n < (w * h) / 20; n++) {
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

const png = async (r: Raster) => new Uint8Array(await sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.length), { raw: { width: r.width, height: r.height, channels: 4 } }).png().toBuffer());

/** The areas the comparison gave before decision 124: the new picture sampled bilinearly as it goes. */
function beforeMatching(oldPicture: Raster, newPicture: Raster): number {
  const frame = frameFor(oldPicture, newPicture);
  const kept: PictureComparison = { findings: [], frame, differenceMap: differenceMap(oldPicture, newPicture, frame) };
  return regroupPictures(oldPicture, newPicture, kept, {}).findings.length;
}

/** The areas with the area average alone, no blur. */
function areaAverageOnly(oldPicture: Raster, newPicture: Raster): number {
  const plain = frameFor(oldPicture, newPicture);
  const frame: Frame = { ...plain, matched: { old: oldPicture, new: framedCopy(newPicture, plain, oldPicture.width, oldPicture.height), sigma: 0, side: 'none' } };
  const kept: PictureComparison = { findings: [], frame, differenceMap: differenceMap(oldPicture, frame.matched!.new, frame) };
  return regroupPictures(oldPicture, newPicture, kept, {}).findings.length;
}

function darkBox(r: Raster, b: Box): void {
  for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) r.data.set([30, 30, 30, 255], (y * r.width + x) * 4);
}
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('an area average lands exactly: each frame pixel is the mean of its footprint, also at a fractional scale', () => {
  const big = texture(251, 195, 4);
  // 1001 x 777 of it into 500 wide: about 2.002 new pixels per frame pixel.
  const src: Raster = { width: 1001, height: 777, data: new Uint8ClampedArray(1001 * 777 * 4) };
  for (let y = 0; y < 777; y++) src.data.set(big.data.subarray(y * big.width * 4, (y * big.width + 1001) * 4), y * 1001 * 4);
  const frame = frameFor({ width: 500, height: 388, data: new Uint8ClampedArray(0) }, src);
  const copy = framedCopy(src, frame, 500, 388), f = 1 / frame.scale;
  for (const [X, Y] of [[0, 0], [123, 45], [499, 387]] as const) {
    let sum = 0, weight = 0;
    for (let y = Math.floor(Y * f); y < Math.min(777, (Y + 1) * f); y++) {
      const wy = Math.min(y + 1, (Y + 1) * f) - Math.max(y, Y * f);
      for (let x = Math.floor(X * f); x < Math.min(1001, (X + 1) * f); x++) {
        const wx = Math.min(x + 1, (X + 1) * f) - Math.max(x, X * f);
        sum += src.data[(y * 1001 + x) * 4]! * wx * wy; weight += wx * wy;
      }
    }
    assert.ok(Math.abs(copy.data[(Y * 500 + X) * 4]! - sum / weight) <= 0.5, `pixel ${X}, ${Y}`);
  }
});

test('a soft picture against a sharp one 4 times its size is Dimensions changed only (decision 124)', async () => {
  const { soft, sharp: big } = softAndSharp(160, 120, 4, 0.8);
  assert.ok(beforeMatching(soft, big) > 10, 'the pair is noisy without the matching');
  const outcome = await compareFiles({ name: 'old.png', bytes: await png(soft) }, { name: 'new.png', bytes: await png(big) });
  assert.equal(outcome.kind, 'result');
  if (outcome.kind === 'result') assert.deepEqual(outcome.changes.map((c) => c.label), ['Dimensions changed']);
});

test('a real edit in a resized pair is still found, in both directions (decision 124)', () => {
  const { soft, sharp: big } = softAndSharp(160, 120, 4, 0.8);
  const dot = { x: 400, y: 160, width: 24, height: 24 };
  darkBox(big, dot);
  const larger = comparePictures(soft, big);
  assert.ok(larger.frame.matched && larger.frame.matched.sigma > 0);
  assert.equal(larger.findings.length, 1);
  assert.ok(overlaps(larger.findings[0]!.newBox, dot));
  // The swapped direction: a sharp old picture against a soft one 4 times smaller with a dot in it.
  const pair = softAndSharp(160, 120, 4, 0.8), smallDot = { x: 40, y: 30, width: 8, height: 8 };
  darkBox(pair.soft, smallDot);
  const smaller = comparePictures(pair.sharp, pair.soft);
  assert.equal(smaller.findings.length, 1);
  assert.ok(overlaps(smaller.findings[0]!.newBox, smallDot));
});

test('same-size pairs are compared as before: no copies, the same map and areas (decision 102)', () => {
  const a = texture(80, 60, 2), b = { ...a, data: a.data.slice() };
  darkBox(b, { x: 50, y: 40, width: 3, height: 3 });
  const c = comparePictures(a, b);
  assert.equal(c.frame.matched, undefined);
  assert.deepEqual(c.frame, frameFor(a, b));
  assert.deepEqual(c.differenceMap, differenceMap(a, b, frameFor(a, b)));
  assert.equal(c.findings.length, 1);
});

test('the sigma cap grows with the frame: a new picture 4 times smaller can be fitted past 2 frame pixels (decision 124)', () => {
  const { soft, sharp: big } = softAndSharp(240, 180, 4, 1);
  const up = fitSharpness(soft, big, frameFor(soft, big));
  assert.equal(up.side, 'new');
  assert.ok(up.sigma > 0 && up.sigma <= SHARPEN_SIGMA_CAP_FACTOR, `new larger: ${up.sigma}`);
  const down = fitSharpness(big, soft, frameFor(big, soft));
  assert.equal(down.side, 'old');
  assert.ok(down.sigma > SHARPEN_SIGMA_CAP_FACTOR && down.sigma <= SHARPEN_SIGMA_CAP_FACTOR * 4, `new smaller: ${down.sigma}`);
  assert.equal(comparePictures(big, soft).findings.length, 0);
});

test('an edit over 30% of the picture keeps the fitted sigma, and is found', () => {
  const { soft, sharp: big } = softAndSharp(160, 120, 4, 0.8);
  const plain = fitSharpness(soft, big, frameFor(soft, big));
  // 32% of the new picture (360 x 270 of 640 x 480, the top left) replaced by its own mirror image, 60 levels
  // darker: still textured, clearly changed. It touches 9 of the fit's 24 tiles; an edit over half the tiles
  // turns the matching off (decision 124).
  const edited = { ...big, data: big.data.slice() }, region = { x: 0, y: 0, width: 360, height: 270 };
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = 0; x < region.width; x++) {
      const from = (y * big.width + region.x + region.width - 1 - x) * 4, to = (y * big.width + region.x + x) * 4;
      for (let c = 0; c < 3; c++) edited.data[to + c] = big.data[from + c]! - 60;
    }
  }
  const fit = fitSharpness(soft, edited, frameFor(soft, edited));
  assert.deepEqual(fit, plain);
  const c = comparePictures(soft, edited);
  assert.ok(c.findings.length > 0 && c.findings.every((f) => overlaps(f.newBox, region)), 'every area is on the edit');
});

test('heavy compression: on a quality 20 copy the matching adds no area over the area average alone', async () => {
  const big = texture(160, 120, 4);
  const average = framedCopy(big, frameFor({ width: 160, height: 120, data: new Uint8ClampedArray(0) }, big), 160, 120);
  const jpeg = await sharp(Buffer.from(average.data.buffer), { raw: { width: 160, height: 120, channels: 4 } }).removeAlpha().jpeg({ quality: 20 }).toBuffer();
  const { data } = await sharp(jpeg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const old: Raster = { width: 160, height: 120, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
  assert.ok(beforeMatching(old, big) > 10);
  assert.equal(comparePictures(old, big).findings.length, areaAverageOnly(old, big));
});

test('a frame over the ceiling keeps the old path: no copies (decision 124, SHARPEN_MAX_FRAME_PIXELS)', () => {
  const { soft, sharp: big } = softAndSharp(160, 120, 4, 0.8);
  assert.ok(comparisonFrame(soft, big, undefined).matched);
  const capped = comparisonFrame(soft, big, undefined, () => {}, 160 * 120 - 1);
  assert.equal(capped.matched, undefined);
  assert.deepEqual(capped, frameFor(soft, big));
});

test('the matching is deterministic: the same pair twice gives the same sigma, map and areas', () => {
  const { soft, sharp: big } = softAndSharp(160, 120, 4, 0.8);
  darkBox(big, { x: 400, y: 160, width: 24, height: 24 });
  const [a, b] = [comparePictures(soft, big), comparePictures(soft, big)];
  assert.equal(a.frame.matched!.sigma, b.frame.matched!.sigma);
  assert.deepEqual(a.differenceMap, b.differenceMap);
  assert.deepEqual(a.findings, b.findings);
});

/**
 * A real photograph (the answer key's market photo), the part of it with its sharp lines, and the same
 * picture at 1.5 times its size. The resampling softens the lines, and the softening shows in only some
 * of the fit's tiles, so the median sits at 1 for the first steps of the search: the search must go on
 * to the sigma that clears them (the ROADMAP's Stage 11 known issue: "1 to 2 stray tiles at some
 * fractional ratios between two pictures' sizes").
 */
test('the fit finds the blur that clears the stray tiles of a fractional ratio (Stage 11 Part G2)', async () => {
  const photo = await sharp(readFileSync(new URL('../../../../../answer-key/pairs/img-34-real-market/old.jpg', import.meta.url)))
    .removeAlpha().extract({ left: 1200, top: 400, width: 320, height: 240 }).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const old: Raster = { width: 320, height: 240, data: new Uint8ClampedArray(photo.data.buffer, photo.data.byteOffset, photo.data.length) };
  const bigger = await sharp(photo.data, { raw: { width: 320, height: 240, channels: 4 } })
    .resize(480, 360, { fit: 'fill', kernel: 'lanczos3' }).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const newer: Raster = { width: 480, height: 360, data: new Uint8ClampedArray(bigger.data.buffer, bigger.data.byteOffset, bigger.data.length) };
  // Without the matching the resampling alone leaves tiles.
  assert.ok(beforeMatching(old, newer) > 0, 'the resampling alone leaves tiles');
  const fit = fitSharpness(old, newer, frameFor(old, newer));
  assert.ok(fit.sigma > 0 && fit.side === 'old', `the fit found a blur on the sharper side: ${fit.sigma} (${fit.side})`);
  assert.equal(comparePictures(old, newer).findings.length, 0, 'no stray tiles');
});
