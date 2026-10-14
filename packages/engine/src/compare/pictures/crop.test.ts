// Crops for the area cards (plan 3.11).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Raster } from '../../model/file.ts';
import { crop } from './crop.ts';
import { CROP_MAX_SIDE_PX, CROP_PADDING_PX } from './settings.ts';

function picture(width: number, height: number, at: (x: number, y: number) => readonly number[]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { width, height, data };
}

test('a small area is cut with its padding, kept at full size, inside the picture', () => {
  const p = picture(100, 80, (x, y) => [x, y, 0, 255]);
  const c = crop(p, { x: 20, y: 30, width: 10, height: 5 });
  assert.deepEqual([c.width, c.height], [10 + 2 * CROP_PADDING_PX, 5 + 2 * CROP_PADDING_PX]);
  assert.deepEqual(Array.from(c.data.subarray(0, 4)), [20 - CROP_PADDING_PX, 30 - CROP_PADDING_PX, 0, 255]);
  const corner = crop(p, { x: 0, y: 0, width: 3, height: 3 });
  assert.deepEqual([corner.width, corner.height], [3 + CROP_PADDING_PX, 3 + CROP_PADDING_PX]);
});

test('a large area is shrunk by area average to at most 96 pixels on its longest side', () => {
  const p = picture(1000, 500, (x) => (x % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const c = crop(p, { x: 0, y: 0, width: 1000, height: 500 });
  assert.equal(Math.max(c.width, c.height), CROP_MAX_SIDE_PX);
  assert.equal(c.height, 48);
  // Black and white columns average to mid grey.
  assert.ok(Math.abs(c.data[0]! - 128) <= 2, String(c.data[0]));
});

test('transparent pixels do not bleed their hidden colour; each crop has its own buffer', () => {
  const p = picture(190, 1, (x) => (x < 94 ? [255, 0, 0, 0] : [0, 0, 255, 255]));
  const c = crop(p, { x: 0, y: 0, width: 190, height: 1 });
  assert.equal(c.width, 96);
  // Output pixel 47 averages source pixels 93 (transparent red) and 94 (blue): blue, half covered.
  assert.deepEqual([Math.floor((47 * 190) / 96), Math.floor((48 * 190) / 96)], [93, 95]);
  assert.deepEqual(Array.from(c.data.subarray(47 * 4, 47 * 4 + 4)), [0, 0, 255, 128]);
  assert.equal(c.data.buffer.byteLength, c.width * c.height * 4);
  assert.notEqual(c.data.buffer, p.data.buffer);
});
