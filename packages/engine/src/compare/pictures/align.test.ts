// The alignment (plan 3.8): estimate, refine, accept or reject.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Raster } from '../../model/file.ts';
import { align } from './align.ts';
import { cornerError, moved, render, shapes } from './drawn.test.ts';
import { cutoffByte } from './measure.ts';
import { SENSITIVITY } from './settings.ts';

const W = 480, H = 360;
const SCENE = shapes(W, H);
const OLD = render(W, H, SCENE);
const options = { cut: cutoffByte(SENSITIVITY) };

test('a shifted picture: the move is found, within half a pixel at every corner', () => {
  const { picture, truth } = moved(W, H, SCENE, { dx: 23, dy: -11 });
  const found = align(OLD, picture, options);
  assert.ok(found);
  assert.equal(found.frame, 'canvas');
  assert.ok(cornerError(found.toNew, truth, W, H) < 0.5);
  assert.deepEqual([found.dx, found.dy, found.scale * 100, found.degrees].map((v) => Math.round(v) + 0), [23, -11, 100, 0]);
});

test('the same picture, or one with only a local edit, is no move', () => {
  assert.equal(align(OLD, { ...OLD, data: OLD.data.slice() }, options), undefined);
  const edited = render(W, H, [...SCENE, { kind: 'box', x: 100, y: 100, w: 30, h: 20, colour: [0, 200, 200] }]);
  assert.equal(align(OLD, edited, options), undefined);
});

test('a move that does not halve the changed pixels is rejected: a different picture is no move', () => {
  const other = render(W, H, shapes(W, H, 99));
  assert.equal(align(OLD, other, options), undefined);
});

test('plain pictures and pictures under 32 pixels a side are not aligned', () => {
  const plain = render(W, H, []);
  assert.equal(align(plain, render(W, H, [{ kind: 'box', x: 50, y: 50, w: 10, h: 10, colour: [0, 0, 0] }]), options), undefined);
  const small = render(31, 40, shapes(31, 40));
  assert.equal(align(small, render(31, 40, shapes(31, 40), (x, y) => [x - 2, y]), options), undefined);
});


/** The old picture's pixels from (x, y), width by height: a cut canvas, content not scaled. */
function cut(r: Raster, x: number, y: number, width: number, height: number): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) data.set(r.data.subarray(((y + row) * r.width + x) * 4, ((y + row) * r.width + x + width) * 4), row * width * 4);
  return { width, height, data };
}

test('a canvas cut on the left or top, content not scaled: the crop frame, and no shift (SPEC decision 92)', () => {
  const found = align(OLD, cut(OLD, 120, 0, 360, 360), options);
  assert.ok(found);
  assert.equal(found.frame, 'crop');
  assert.deepEqual([found.dx, found.dy, Math.round(found.scale * 100), Math.round(found.degrees) + 0], [0, 0, 100, 0]);
  assert.ok(Math.abs(found.toNew.tx + 120) < 0.5 && Math.abs(found.toNew.ty) < 0.5);
  // Cut on the right: the canvas-ratio frame already lines it up, so no move at all.
  assert.equal(align(OLD, cut(OLD, 0, 0, 360, 360), options), undefined);
});

test('a picture resized with its canvas is no move; content scaled inside a resized canvas is the scale left over (plan 3.8)', () => {
  // Half size, the same picture: explained by Dimensions changed alone.
  const half = render(W / 2, H / 2, SCENE.map((s) => ({ ...s, x: s.x / 2, y: s.y / 2, w: s.w / 2, h: s.h / 2 })));
  assert.equal(align(OLD, half, options), undefined);
  // Half size, and the content inside it at 125% about the centre: Image scaled 125%.
  const zoomed = moved(W / 2, H / 2, SCENE.map((s) => ({ ...s, x: s.x / 2, y: s.y / 2, w: s.w / 2, h: s.h / 2 })), { scale: 1.25 }).picture;
  const found = align(OLD, zoomed, options);
  assert.ok(found);
  assert.deepEqual([found.frame, Math.round(found.scale * 100), Math.round(found.dx) + 0, Math.round(found.dy) + 0], ['canvas', 125, 0, 0]);
});
