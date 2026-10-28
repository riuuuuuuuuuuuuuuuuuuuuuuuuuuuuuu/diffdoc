// Crop-shifted pictures (SPEC decision 129): a move is also accepted when the changed share without the
// 3 × 3 tolerance halves, and with different canvas sizes a band along the edges is not compared.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Box, Raster } from '../../model/file.ts';
import { align } from './align.ts';
import { comparePictures, type PictureComparison } from './compare.ts';
import { cutoffByte } from './measure.ts';
import { EDGE_BAND_PX, SENSITIVITY } from './settings.ts';

/** A small seeded random generator, so the pictures are the same every run. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A photo-like texture defined everywhere on the plane: per channel, ten waves 5 to 35 px long. */
function texture(seed: number): (x: number, y: number) => number[] {
  const r = random(seed);
  const channels = [0, 1, 2].map(() => Array.from({ length: 10 }, () => {
    const length = 5 + r() * 30, angle = r() * 2 * Math.PI;
    return { fx: (Math.cos(angle) * 2 * Math.PI) / length, fy: (Math.sin(angle) * 2 * Math.PI) / length, phase: r() * 2 * Math.PI, amp: 0.5 + r() };
  }));
  return (x, y) => channels.map((waves) => {
    let v = 0, total = 0;
    for (const w of waves) { v += w.amp * Math.sin(w.fx * x + w.fy * y + w.phase); total += w.amp; }
    return 128 + (127 * 2.2 * v) / total;
  });
}

/** The texture seen through a window `width` × `height` whose top left sits at (dx, dy). */
function sample(f: (x: number, y: number) => number[], width: number, height: number, dx = 0, dy = 0): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...f(x + 0.5 + dx, y + 0.5 + dy), 255], (y * width + x) * 4);
  return { width, height, data };
}

function paint(p: Raster, box: Box, colour: readonly number[]): void {
  for (let y = box.y; y < box.y + box.height; y++) for (let x = box.x; x < box.x + box.width; x++) p.data.set(colour, (y * p.width + x) * 4);
}

function border(p: Raster, px: number, colour: readonly number[]): void {
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) if (x < px || y < px || x >= p.width - px || y >= p.height - px) p.data.set(colour, (y * p.width + x) * 4);
  }
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every area hits the edit (in the new picture), and some area does. */
function onlyTheEdit(result: PictureComparison, edit: Box): void {
  assert.equal(result.findings.length, 1, JSON.stringify(result.findings.map((f) => f.newBox)));
  assert.ok(overlaps(result.findings[0]!.newBox, edit), JSON.stringify(result.findings[0]!.newBox));
}

const W = 320, H = 240, SCENE = texture(7), OLD = sample(SCENE, W, H);
const GREEN = [20, 240, 30, 255];
const EDIT: Box = { x: 150, y: 100, width: 12, height: 12 };

/** A copy cut down to the window at (dx, dy), one pixel short of the old picture's far edges past the shift, with an edit painted in. */
function cropped(dx: number, dy: number, edit?: Box): Raster {
  const now = sample(SCENE, W - Math.ceil(dx) - 1, H - Math.ceil(dy) - 1, dx, dy);
  if (edit) paint(now, edit, GREEN);
  return now;
}

/** The move found, rounded to a tenth of a pixel, as the shift of the new window. */
const shift = (result: PictureComparison) => result.alignment && [-result.alignment.toNew.tx, -result.alignment.toNew.ty].map((v) => Math.round(v * 10) / 10 + 0);

test('a copy cropped 1.5 px right and 1 px down, with one edit: the move is accepted and only the edit is found', () => {
  // The 3 × 3 tolerance hides most of the offset, so the share with it does not halve; without it, it does.
  const result = comparePictures(OLD, cropped(1.5, 1, EDIT));
  assert.deepEqual(shift(result), [1.5, 1]);
  onlyTheEdit(result, EDIT);
});

test('the same with a 3.5 px and a 1 px crop', () => {
  for (const [dx, dy] of [[3.5, 1], [1, 1]] as const) {
    const result = comparePictures(OLD, cropped(dx, dy, EDIT));
    assert.deepEqual(shift(result), [dx, dy]);
    onlyTheEdit(result, EDIT);
  }
});

test('a 2 px border line on both pictures, cropped 1.5 px: no edge area', () => {
  const old = sample(SCENE, W, H), now = cropped(1.5, 1);
  border(old, 2, [250, 250, 250, 255]);
  border(now, 2, [250, 250, 250, 255]);
  const result = comparePictures(old, now);
  assert.ok(result.alignment);
  assert.deepEqual(result.findings, []);
});

test('unchanged: pictures of the same size have no edge band, and an edit at the edge is still found', () => {
  const edited = sample(SCENE, W, H);
  paint(edited, EDIT, GREEN);
  const same = comparePictures(OLD, edited);
  assert.equal(same.alignment, undefined);
  assert.equal(same.frame.edge, undefined);
  onlyTheEdit(same, EDIT);

  // A whole-pixel shift of the same size: the move, as before, and no band.
  const moved = sample(SCENE, W, H, 3, 2);
  paint(moved, EDIT, GREEN);
  const shifted = comparePictures(OLD, moved);
  assert.deepEqual(shift(shifted), [3, 2]);
  assert.equal(shifted.frame.edge, undefined);
  onlyTheEdit(shifted, EDIT);

  const atEdge: Box = { x: 0, y: 100, width: 3, height: 20 };
  const edge = sample(SCENE, W, H);
  paint(edge, atEdge, GREEN);
  onlyTheEdit(comparePictures(OLD, edge), atEdge);
});

test('known limit: with different sizes an edit wholly inside the edge band is not found; one just outside it is', () => {
  const inside: Box = { x: 0, y: 100, width: 3, height: 20 }, outside: Box = { x: EDGE_BAND_PX + 2, y: 160, width: 12, height: 12 };
  const now = cropped(1.5, 1);
  paint(now, inside, GREEN);
  paint(now, outside, GREEN);
  const result = comparePictures(OLD, now);
  assert.equal(result.frame.edge?.px, EDGE_BAND_PX);
  onlyTheEdit(result, outside);
});

test('two unrelated pictures of slightly different sizes: no move', () => {
  const other = sample(texture(99), W - 3, H - 2);
  assert.equal(align(OLD, other, { cut: cutoffByte(SENSITIVITY) }), undefined);
});

test('a crop with a large real edit: the share without the tolerance does not halve, so no move', () => {
  const now = cropped(1.5, 1), other = texture(42);
  for (let y = 0; y < now.height; y++) for (let x = 0; x < 200; x++) now.data.set([...other(x, y), 255], (y * now.width + x) * 4);
  assert.equal(align(OLD, now, { cut: cutoffByte(SENSITIVITY) }), undefined);
});
