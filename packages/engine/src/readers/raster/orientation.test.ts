import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOrientation, exifOrientation, type Orientation } from './orientation.ts';
import type { Raster } from '../../model/file.ts';

// A 3 × 2 picture whose six pixels are told apart by their red value:
//   a b c
//   d e f
const [a, b, c, d, e, f] = [10, 20, 30, 40, 50, 60];
const stored: Raster = {
  width: 3,
  height: 2,
  data: Uint8ClampedArray.from([a, b, c, d, e, f].flatMap((v) => [v, 0, 0, 255])),
};
const rows = (r: Raster) => Array.from({ length: r.height }, (_, y) => Array.from({ length: r.width }, (_, x) => r.data[(y * r.width + x) * 4]));

test('all eight orientations turn a 3 × 2 picture upright as EXIF defines them', () => {
  const upright: Record<Orientation, number[][]> = {
    1: [[a, b, c], [d, e, f]],
    2: [[c, b, a], [f, e, d]], // mirrored left to right
    3: [[f, e, d], [c, b, a]], // half turn
    4: [[d, e, f], [a, b, c]], // mirrored top to bottom
    5: [[a, d], [b, e], [c, f]], // mirrored, then a quarter turn anticlockwise (transpose)
    6: [[d, a], [e, b], [f, c]], // a quarter turn clockwise
    7: [[f, c], [e, b], [d, a]], // mirrored, then a quarter turn clockwise (transverse)
    8: [[c, f], [b, e], [a, d]], // a quarter turn anticlockwise
  };
  for (const o of [1, 2, 3, 4, 5, 6, 7, 8] as const) {
    const out = applyOrientation(stored, o);
    assert.deepEqual(rows(out), upright[o], `orientation ${o}`);
    assert.deepEqual([out.width, out.height], o >= 5 ? [2, 3] : [3, 2]);
    assert.ok(Array.from({ length: 6 }, (_, i) => out.data[i * 4 + 3]).every((v) => v === 255), 'alpha moves with its pixel');
  }
});

/** A TIFF block holding one directory with the given (tag, type, value) entries. */
function tiff(little: boolean, entries: [number, number, number][], prefix = false): Uint8Array {
  const bytes = new Uint8Array(8 + 2 + entries.length * 12 + 4);
  const view = new DataView(bytes.buffer);
  bytes.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  view.setUint16(8, entries.length, little);
  entries.forEach(([tag, type, value], n) => {
    const at = 10 + n * 12;
    view.setUint16(at, tag, little);
    view.setUint16(at + 2, type, little);
    view.setUint32(at + 4, 1, little);
    view.setUint16(at + 8, value, little);
  });
  return prefix ? Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0, 0, ...bytes]) : bytes;
}

test('the orientation tag is read from either byte order, with or without the Exif prefix', () => {
  assert.equal(exifOrientation(tiff(true, [[0x010f, 2, 0], [0x0112, 3, 6]])), 6);
  assert.equal(exifOrientation(tiff(false, [[0x0112, 3, 8]])), 8);
  assert.equal(exifOrientation(tiff(true, [[0x0112, 3, 3]], true)), 3);
});

test('a missing, broken or out-of-range orientation is upright', () => {
  assert.equal(exifOrientation(tiff(true, [[0x010f, 2, 0]])), 1);
  assert.equal(exifOrientation(tiff(true, [[0x0112, 3, 9]])), 1);
  assert.equal(exifOrientation(tiff(true, [[0x0112, 4, 6]])), 1); // wrong type
  assert.equal(exifOrientation(new Uint8Array([0x49, 0x49, 42, 0, 200, 0, 0, 0])), 1); // directory past the end
  assert.equal(exifOrientation(new Uint8Array(3)), 1);
  assert.equal(exifOrientation(tiff(true, [[0x0112, 3, 6]]).subarray(0, 20)), 1); // cut off inside the entry
});
