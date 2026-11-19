// The picture comparison (plan 3.6, 3.7, 3.14; SPEC decisions 95 to 97, 99, 100).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Raster } from '../../model/file.ts';
import { comparePictures, areaPosition, regroupPictures } from './compare.ts';
import { comparedPixels, cutoffByte, differenceMap, frameFor, pixelDifference } from './measure.ts';
import { mergeDistance, minimumPixels } from './group.ts';
import { MAX_AREAS, SENSITIVITY, SENSITIVITY_MAX } from './settings.ts';

type Rgba = readonly [number, number, number, number];
const BG: Rgba = [244, 241, 234, 255];

function picture(width: number, height: number, fill: Rgba = BG): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { width, height, data };
}

function paint(r: Raster, x: number, y: number, w: number, h: number, colour: Rgba): Raster {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) r.data.set(colour, (yy * r.width + xx) * 4);
  return r;
}

const kinds = (r: ReturnType<typeof comparePictures>) => r.findings.map((f) => f.kind);

test('the measure: 0 identical, 1 black against white, 0.10 for a grey 25.5 levels lighter (decision 100)', () => {
  assert.equal(pixelDifference([9, 80, 200, 255], [9, 80, 200, 255]), 0);
  assert.equal(pixelDifference([0, 0, 0, 255], [255, 255, 255, 255]), 1);
  assert.ok(Math.abs(pixelDifference([100, 100, 100, 255], [125.5, 125.5, 125.5, 255]) - 0.1) < 1e-6);
  // Colour shifts on the same scale, never above 1.
  assert.ok(pixelDifference([255, 0, 0, 255], [0, 0, 255, 255]) <= 1);
  assert.equal(cutoffByte(SENSITIVITY), 31);
});

test('transparency: fully transparent equals fully transparent whatever colour it hides; an alpha change shows (decision 97)', () => {
  assert.equal(pixelDifference([255, 0, 0, 0], [0, 255, 0, 0]), 0);
  // Opaque black against transparent: invisible over black, black against white over white.
  assert.equal(pixelDifference([0, 0, 0, 255], [0, 0, 0, 0]), 1);
  assert.ok(pixelDifference([200, 30, 30, 128], [200, 30, 30, 255]) > SENSITIVITY);
});

test('the difference map is one byte per pixel of the old frame', () => {
  const a = picture(30, 20), b = paint(picture(30, 20), 5, 5, 4, 4, [0, 0, 0, 255]);
  const map = differenceMap(a, b, frameFor(a, b));
  assert.ok(map.data instanceof Uint8Array);
  assert.deepEqual([map.width, map.height, map.data.length], [30, 20, 600]);
  assert.equal(map.data[7 * 30 + 7], Math.round(255 * pixelDifference(BG, [0, 0, 0, 255])));
  assert.equal(map.data[0], 0);
});

test('same size, nothing resampled: pixel to pixel, so a line one pixel wide is found (decision 102)', () => {
  const a = picture(60, 40);
  const one = paint(picture(60, 40), 45, 10, 1, 8, [0, 0, 0, 255]);
  assert.deepEqual(comparePictures(a, one).findings.map((f) => [f.kind, f.newBox]), [['added', { x: 45, y: 10, width: 1, height: 8 }]]);
  // An edge moved by one pixel is a change too: a one-pixel strip on each side. Other shapes
  // stay where they were, so this is not the whole picture moved (Part D).
  const still = (r: Raster) => paint(paint(paint(r, 45, 5, 10, 30, [210, 50, 50, 255]), 2, 33, 30, 5, [46, 158, 91, 255]), 50, 36, 8, 3, [40, 40, 40, 255]);
  const shape = still(paint(picture(60, 40), 10, 10, 20, 20, [30, 111, 217, 255]));
  const moved = still(paint(picture(60, 40), 11, 10, 20, 20, [30, 111, 217, 255]));
  const result = comparePictures(shape, moved);
  assert.equal(result.alignment, undefined);
  assert.ok(result.findings.length > 0);
});

test('resampled: the tolerance holds both ways, so seams vanish, and so do edits under three pixels wide (decision 102)', () => {
  // The new picture at half size is sampled up: its edges blend over a pixel, which is no change.
  const big = paint(picture(800, 600), 560, 70, 160, 110, [30, 111, 217, 255]);
  const half = paint(picture(400, 300), 280, 35, 80, 55, [30, 111, 217, 255]);
  assert.deepEqual(comparePictures(big, half).findings, []);
  // Known limit: a line two pixels wide in the old picture is not found against a resized new one.
  assert.deepEqual(comparePictures(paint(picture(800, 600), 300, 100, 2, 50, [0, 0, 0, 255]), picture(400, 300)).findings, []);
  // Three pixels wide is: its middle column differs both ways.
  assert.equal(comparePictures(paint(picture(800, 600), 300, 100, 3, 50, [0, 0, 0, 255]), picture(400, 300)).findings.length, 1);
});

test('identical pixels in different bytes give no findings', () => {
  const a = paint(picture(40, 30), 3, 3, 10, 10, [1, 2, 3, 255]);
  const b = { ...a, data: a.data.slice() };
  assert.deepEqual(comparePictures(a, b).findings, []);
});

test('a recoloured shape is Area changed, boxed in new-image pixels', () => {
  const a = paint(picture(800, 600), 560, 70, 160, 110, [30, 111, 217, 255]);
  const b = paint(picture(800, 600), 560, 70, 160, 110, [240, 140, 30, 255]);
  const [f, ...rest] = comparePictures(a, b).findings;
  assert.equal(rest.length, 0);
  assert.deepEqual([f!.kind, f!.number, f!.position], ['changed', 1, 'top right']);
  assert.deepEqual(f!.newBox, { x: 560, y: 70, width: 160, height: 110 });
});

test('a shape on plain background is Area added; one taken away is Area removed, boxed in the old picture', () => {
  const plainPicture = picture(200, 150);
  const shape = paint(picture(200, 150), 20, 100, 30, 30, [230, 180, 20, 255]);
  const added = comparePictures(plainPicture, shape).findings;
  assert.deepEqual(added.map((f) => [f.kind, f.position]), [['added', 'bottom left']]);
  const removed = comparePictures(shape, plainPicture).findings;
  assert.deepEqual(removed.map((f) => [f.kind, f.position]), [['removed', 'bottom left']]);
  assert.deepEqual(removed[0]!.oldBox, { x: 20, y: 100, width: 30, height: 30 });
});

test('the ring decides plain, not flatness: a flat shape recoloured is changed, not added', () => {
  const a = paint(picture(100, 100), 30, 30, 40, 40, [30, 111, 217, 255]);
  const b = paint(picture(100, 100), 30, 30, 40, 40, [46, 158, 91, 255]);
  assert.deepEqual(kinds(comparePictures(a, b)), ['changed']);
});

test('a small area keeps the label it has at the default sensitivity; a big one does not (SPEC decision 194)', () => {
  // A region recoloured from light grey to black on a plain background. At the default cut-off the
  // old side does not match the ring's colour, so the area is a change. At the Low end of the
  // slider the cut-off is loose enough for the old side to match the ring, and the plain-region
  // rule alone would read Area added.
  const small = (size: number) => {
    const a = paint(picture(800, 600), 300, 200, size, size, [200, 200, 200, 255]);
    const b = paint(picture(800, 600), 300, 200, size, size, [0, 0, 0, 255]);
    return { a, b };
  };
  const { a, b } = small(50); // 2500 pixels of 480000: 0.5%, a small area.
  const first = comparePictures(a, b);
  assert.deepEqual(kinds(first), ['changed']);
  assert.deepEqual(kinds(regroupPictures(a, b, first, { sensitivity: SENSITIVITY_MAX })), ['changed']);
  // The same comparison started at Low: the label is the one at the default.
  assert.deepEqual(kinds(comparePictures(a, b, { sensitivity: SENSITIVITY_MAX })), ['changed']);
  // A big region (300 x 300 of 800 x 600: 18.75%): the plain-region rule keeps deciding there.
  const big = small(300);
  const bigFirst = comparePictures(big.a, big.b);
  assert.deepEqual(kinds(bigFirst), ['changed']);
  assert.deepEqual(kinds(regroupPictures(big.a, big.b, bigFirst, { sensitivity: SENSITIVITY_MAX })), ['added']);
});

test('a fully transparent region counts as plain, whatever colour it hides (decision 97)', () => {
  const clear = (hidden: number) => picture(80, 60, [hidden, hidden, hidden, 0]);
  const shape = paint(clear(200), 10, 10, 20, 20, [210, 50, 50, 255]);
  assert.deepEqual(kinds(comparePictures(clear(10), shape)), ['added']);
  assert.deepEqual(comparePictures(clear(10), clear(200)).findings, []);
});

test('changed pixels within the merge distance are one area; further apart, two, numbered in reading order', () => {
  assert.equal(mergeDistance(800, 600), 6);
  assert.equal(mergeDistance(100, 100), 4);
  // Grey squares turned black: recoloured, so each box is the whole square.
  const squares = (colour: Rgba, xs: readonly (readonly [number, number])[]) => xs.reduce((r, [x, y]) => paint(r, x, y, 5, 5, colour), picture(200, 100));
  const grey: Rgba = [120, 120, 120, 255], black: Rgba = [0, 0, 0, 255];
  const near = [[10, 10], [17, 10]] as const; // 3 pixels apart
  assert.equal(comparePictures(squares(grey, near), squares(black, near)).findings.length, 1);
  const apart = [[10, 10], [18, 10]] as const; // 4 apart
  assert.equal(comparePictures(squares(grey, apart), squares(black, apart)).findings.length, 2);
  const three = [[150, 10], [10, 60], [10, 12]] as const;
  const found = comparePictures(squares(grey, three), squares(black, three)).findings;
  assert.deepEqual(found.map((f) => [f.number, f.newBox.x, f.newBox.y]), [[1, 150, 10], [2, 10, 12], [3, 10, 60]]);
});

test('minimum size: a change smaller than the minimum is dropped', () => {
  assert.equal(minimumPixels(800, 600), 2);
  assert.equal(minimumPixels(4000, 3000), 60);
  const base = picture(4000, 3000);
  const speck = paint(picture(4000, 3000), 100, 100, 7, 7, [0, 0, 0, 255]); // 49 pixels, under 60
  assert.deepEqual(comparePictures(base, speck).findings, []);
  const blot = paint(picture(4000, 3000), 100, 100, 8, 8, [0, 0, 0, 255]); // 64 pixels
  assert.equal(comparePictures(base, blot).findings.length, 1);
});

test('a 1 × 1 picture whose colour changes is one Area changed, centre, box 0, 0, 1, 1', () => {
  const [f, ...rest] = comparePictures(picture(1, 1, [10, 20, 30, 255]), picture(1, 1, [200, 20, 30, 255])).findings;
  assert.equal(rest.length, 0);
  assert.deepEqual([f!.kind, f!.position, f!.newBox], ['changed', 'centre', { x: 0, y: 0, width: 1, height: 1 }]);
});

test(`more than ${MAX_AREAS} areas: one Area changed covering everything (decision 96)`, () => {
  const base = picture(400, 400);
  const dots = picture(400, 400);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) paint(dots, 5 + x * 19, 5 + y * 19, 3, 3, [0, 0, 0, 255]);
  const found = comparePictures(base, dots).findings;
  assert.deepEqual(found.map((f) => [f.kind, f.newBox]), [['changed', { x: 5, y: 5, width: 364, height: 364 }]]);
});

test('same frame: the same picture at half size gives no areas; an edit in it is boxed in its own pixels', () => {
  const big = paint(picture(800, 600), 560, 70, 160, 110, [30, 111, 217, 255]);
  const half = paint(picture(400, 300), 280, 35, 80, 55, [30, 111, 217, 255]);
  assert.deepEqual(comparePictures(big, half).findings, []);
  paint(half, 20, 200, 40, 40, [0, 0, 0, 255]);
  const found = comparePictures(big, half).findings;
  assert.deepEqual(found.map((f) => [f.kind, f.newBox]), [['added', { x: 20, y: 200, width: 40, height: 40 }]]);
  assert.deepEqual(found[0]!.oldBox, { x: 40, y: 400, width: 80, height: 80 });
});

test('minimum size in the coarser picture: four old-frame pixels are one pixel of a half-size new picture', () => {
  // A 4 × 4 block. Against a half-size picture, sampled up, its 2 × 2 core differs both ways: four
  // old-frame pixels, which are one pixel of the new picture, under the minimum of 2 (decision 104).
  const big = paint(picture(800, 600), 100, 100, 4, 4, [0, 0, 0, 255]);
  assert.equal(comparePictures(big, picture(800, 600)).findings.length, 1);
  assert.deepEqual(comparePictures(big, picture(400, 300)).findings, []);
});

test('strips only one picture covers are not compared (decision 95)', () => {
  // The new picture has another shape of canvas: scaled by the smaller ratio, it covers the old frame's left 600 × 600.
  const old = paint(picture(800, 600), 700, 100, 50, 50, [0, 0, 0, 255]); // only in the strip
  const now = picture(300, 300);
  assert.deepEqual(frameFor(old, now).covered, { x: 0, y: 0, width: 600, height: 600 });
  assert.deepEqual(comparePictures(old, now).findings, []);
});

test('reduced pictures: boxes are found in the reduced pixels and given in real ones (decision 99)', () => {
  const a = picture(100, 80), b = paint(picture(100, 80), 10, 20, 10, 10, [0, 0, 0, 255]);
  const [f] = comparePictures(a, b, { oldSize: { width: 1000, height: 800 }, newSize: { width: 1000, height: 800 } }).findings;
  assert.deepEqual(f!.newBox, { x: 100, y: 200, width: 100, height: 100 });
  assert.deepEqual(f!.newRegion, { x: 10, y: 20, width: 10, height: 10 });
});

test('positions follow the generator: the ninth holding the box centre', () => {
  const size = { width: 800, height: 600 };
  assert.equal(areaPosition({ x: 340, y: 240, width: 120, height: 110 }, size), 'centre');
  assert.equal(areaPosition({ x: 88, y: 413, width: 124, height: 121 }, size), 'bottom left');
  assert.equal(areaPosition({ x: 560, y: 70, width: 160, height: 110 }, size), 'top right');
});

test('the map stores each pixel difference as round(value × 255), transparent or not', () => {
  let seed = 3;
  const next = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed >> 8; };
  const a = picture(64, 64), b = picture(64, 64);
  for (let i = 0; i < a.data.length; i++) { a.data[i] = next() & 255; b.data[i] = (i & 3) === 3 && next() % 3 ? a.data[i]! : next() & 255; }
  const map = differenceMap(a, b, frameFor(a, b));
  for (let p = 0; p < 64 * 64; p++) {
    const px = (r: Raster) => Array.from(r.data.subarray(p * 4, p * 4 + 4));
    assert.equal(map.data[p], Math.round(255 * pixelDifference(px(a), px(b))), `pixel ${p}`);
  }
});

/** RGB to YIQ and back (decision 100's matrix), for building a picture whose colour sits in 2 × 2 blocks. */
const YIQ = [[0.29889531, 0.58662247, 0.11448223], [0.59597799, -0.2741761, -0.32180189], [0.21147017, -0.52261711, 0.31114694]];
const toYiq = (c: readonly number[]) => YIQ.map((row) => row[0]! * c[0]! + row[1]! * c[1]! + row[2]! * c[2]!);
function fromYiq(v: readonly number[]): Rgba {
  // Cramer's rule on the 3 × 3 matrix.
  const det = (m: number[][]) => m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const d = det(YIQ);
  const col = (k: number) => det(YIQ.map((row, r) => row.map((x, c) => (c === k ? v[r]! : x))));
  return [Math.round(col(0) / d), Math.round(col(1) / d), Math.round(col(2) / d), 255];
}

test('JPEG colour in 2 × 2 blocks: colour spread within a block is no change; brightness and colour edits are (decision 106)', () => {
  // A red shape whose left edge (x = 11) falls inside the block of columns 10 and 11.
  const red: Rgba = [210, 50, 50, 255];
  const a = paint(picture(40, 40), 11, 10, 10, 10, red);
  // As a JPEG keeps it: each pixel's own brightness, the block's average colour.
  const b = paint(picture(40, 40), 11, 10, 10, 10, red);
  const [bg, fg] = [toYiq(BG), toYiq(red)];
  for (let y = 10; y < 20; y++) {
    b.data.set(fromYiq([bg[0]!, (bg[1]! + fg[1]!) / 2, (bg[2]! + fg[2]!) / 2]), (y * 40 + 10) * 4);
    b.data.set(fromYiq([fg[0]!, (bg[1]! + fg[1]!) / 2, (bg[2]! + fg[2]!) / 2]), (y * 40 + 11) * 4);
  }
  assert.equal(comparePictures(a, b).findings.length, 1, 'pixel to pixel, the spread colour is a change');
  assert.deepEqual(comparePictures(a, b, { colourInBlocks: true }).findings, []);
  // A dark line one pixel wide changes brightness: still found.
  const line = paint(picture(40, 40), 30, 5, 1, 20, [0, 0, 0, 255]);
  assert.equal(comparePictures(picture(40, 40), line, { colourInBlocks: true }).findings.length, 1);
  // A recoloured shape is still found.
  const green = paint(picture(40, 40), 11, 10, 10, 10, [46, 158, 91, 255]);
  assert.deepEqual(kinds(comparePictures(a, green, { colourInBlocks: true })), ['changed']);
});

test('after a move, the strips only one picture covers are not compared (decision 95), and the move is resampled (decision 102)', async () => {
  const { moved, render, shapes } = await import('./drawn.test.ts');
  const list = shapes(480, 360);
  const old = render(480, 360, list);
  const { picture: now } = moved(480, 360, list, { dx: 40, dy: 0 });
  // Something in the old picture's right strip, which moves out of the new one; and in the new picture's
  // left strip, which the old one never had.
  paint(old, 450, 150, 20, 20, [0, 0, 0, 255]);
  paint(now, 10, 150, 20, 20, [0, 0, 0, 255]);
  const result = comparePictures(old, now);
  assert.deepEqual([result.alignment?.dx, result.alignment?.dy].map((v) => Math.round(v ?? NaN) + 0), [40, 0]);
  assert.deepEqual(result.findings, []);
  const compared = comparedPixels(result.frame, now);
  assert.deepEqual([compared(0, 0), compared(439, 359), compared(440, 100)], [true, true, false]);
});
