import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samplesToRgba, to8bit } from './convert.ts';

const pixels = (data: Uint8ClampedArray) => Array.from({ length: data.length / 4 }, (_, i) => Array.from(data.subarray(i * 4, i * 4 + 4)));

test('16-bit becomes 8-bit by (v × 255 + 32767) / 65535', () => {
  for (let v = 0; v < 256; v++) assert.equal(to8bit(v * 257), v); // exact 16-bit copies of 8-bit values come back
  assert.equal(to8bit(128), 0);
  assert.equal(to8bit(129), 1);
  assert.equal(to8bit(65535), 255);
  const rgba16 = samplesToRgba({ width: 1, height: 1, depth: 16, channels: 4, data: Uint16Array.from([65535, 32896, 129, 0]) });
  assert.deepEqual(pixels(rgba16.data), [[255, 128, 1, 0]]);
});

test('grayscale is copied into red, green and blue', () => {
  const gray = samplesToRgba({ width: 2, height: 1, depth: 8, channels: 1, data: Uint8Array.from([7, 200]) });
  assert.deepEqual(pixels(gray.data), [[7, 7, 7, 255], [200, 200, 200, 255]]);
  const grayAlpha = samplesToRgba({ width: 1, height: 1, depth: 16, channels: 2, data: Uint16Array.from([257 * 9, 257 * 100]) });
  assert.deepEqual(pixels(grayAlpha.data), [[9, 9, 9, 100]]);
});

test('packed 1, 2 and 4-bit gray scale to 0..255, each row starting on a new byte', () => {
  // 3 × 2 at 1 bit: rows 101 and 010, each padded to a byte.
  const one = samplesToRgba({ width: 3, height: 2, depth: 1, channels: 1, data: Uint8Array.from([0b10100000, 0b01000000]) });
  assert.deepEqual(pixels(one.data).map((p) => p[0]), [255, 0, 255, 0, 255, 0]);
  const two = samplesToRgba({ width: 4, height: 1, depth: 2, channels: 1, data: Uint8Array.from([0b00011011]) });
  assert.deepEqual(pixels(two.data).map((p) => p[0]), [0, 85, 170, 255]);
  const four = samplesToRgba({ width: 3, height: 1, depth: 4, channels: 1, data: Uint8Array.from([0x0f, 0x80]) });
  assert.deepEqual(pixels(four.data).map((p) => p[0]), [0, 255, 136]);
});

test('a palette expands with its transparency, packed or not', () => {
  const palette = [[255, 0, 0, 0], [0, 255, 0, 128], [0, 0, 255]];
  const byte = samplesToRgba({ width: 4, height: 1, depth: 8, channels: 1, data: Uint8Array.from([0, 1, 2, 9]), palette });
  assert.deepEqual(pixels(byte.data), [[255, 0, 0, 0], [0, 255, 0, 128], [0, 0, 255, 255], [0, 0, 0, 255]]);
  const packed = samplesToRgba({ width: 3, height: 2, depth: 2, channels: 1, data: Uint8Array.from([0b00011000, 0b10000000]), palette });
  assert.deepEqual(pixels(packed.data).map((p) => p[3]), [0, 128, 255, 255, 0, 0]);
});

test('a colour key makes matching gray or RGB pixels transparent', () => {
  const gray = samplesToRgba({ width: 2, height: 1, depth: 16, channels: 1, data: Uint16Array.from([1000, 1001]), key: [1000] });
  assert.deepEqual(pixels(gray.data).map((p) => p[3]), [0, 255]);
  const packed = samplesToRgba({ width: 2, height: 1, depth: 1, channels: 1, data: Uint8Array.from([0b01000000]), key: [1] });
  assert.deepEqual(pixels(packed.data).map((p) => p[3]), [255, 0]);
  const rgb = samplesToRgba({ width: 2, height: 1, depth: 8, channels: 3, data: Uint8Array.from([1, 2, 3, 1, 2, 4]), key: [1, 2, 3] });
  assert.deepEqual(pixels(rgb.data), [[1, 2, 3, 0], [1, 2, 4, 255]]);
});
