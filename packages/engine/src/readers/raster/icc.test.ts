import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertToSrgb, readMatrixProfile } from './icc.ts';
import type { Raster } from '../../model/file.ts';

type Xyz = readonly [number, number, number];

/** A minimal ICC profile: header, tag table, three colorants and one curve shared by all three channels. */
function profile(colorants: readonly [Xyz, Xyz, Xyz], curve: Uint8Array, space = 'RGB '): Uint8Array {
  const xyzTag = (v: Xyz) => {
    const t = new Uint8Array(20), view = new DataView(t.buffer);
    t.set([0x58, 0x59, 0x5a, 0x20]); // 'XYZ '
    v.forEach((n, i) => view.setInt32(8 + i * 4, Math.round(n * 65536)));
    return t;
  };
  const tags: [string, Uint8Array][] = [
    ['rXYZ', xyzTag(colorants[0])], ['gXYZ', xyzTag(colorants[1])], ['bXYZ', xyzTag(colorants[2])],
    ['rTRC', curve], ['gTRC', curve], ['bTRC', curve],
  ];
  let offset = 132 + tags.length * 12;
  const size = offset + tags.reduce((n, [, t]) => n + t.length, 0);
  const out = new Uint8Array(size), view = new DataView(out.buffer);
  const ascii = (at: number, s: string) => out.set(Array.from(s, (ch) => ch.charCodeAt(0)), at);
  view.setUint32(0, size);
  ascii(16, space);
  ascii(20, 'XYZ ');
  view.setUint32(128, tags.length);
  tags.forEach(([name, data], n) => {
    ascii(132 + n * 12, name);
    view.setUint32(136 + n * 12, offset);
    view.setUint32(140 + n * 12, data.length);
    out.set(data, offset);
    offset += data.length;
  });
  return out;
}

/** A 'para' curve. */
function para(fn: number, params: number[]): Uint8Array {
  const t = new Uint8Array(12 + params.length * 4), view = new DataView(t.buffer);
  t.set([0x70, 0x61, 0x72, 0x61]); // 'para'
  view.setUint16(8, fn);
  params.forEach((p, i) => view.setInt32(12 + i * 4, Math.round(p * 65536)));
  return t;
}

/** A 'curv' curve: one entry is a gamma, more entries a table. */
function curv(entries: number[]): Uint8Array {
  const t = new Uint8Array(12 + entries.length * 2), view = new DataView(t.buffer);
  t.set([0x63, 0x75, 0x72, 0x76]); // 'curv'
  view.setUint32(8, entries.length);
  entries.forEach((e, i) => view.setUint16(12 + i * 2, e));
  return t;
}

const SRGB_CURVE = para(3, [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045]);
const SRGB: [Xyz, Xyz, Xyz] = [[0.43607, 0.22249, 0.01392], [0.38515, 0.71687, 0.09708], [0.14307, 0.06061, 0.71410]];
const DISPLAY_P3: [Xyz, Xyz, Xyz] = [[0.515102, 0.241196, -0.001053], [0.291977, 0.692245, 0.041885], [0.157104, 0.066574, 0.784073]];
const ADOBE_RGB: [Xyz, Xyz, Xyz] = [[0.60974, 0.31111, 0.01947], [0.20528, 0.62567, 0.06087], [0.14919, 0.06322, 0.74457]];

const raster = (...px: number[][]): Raster => ({ width: px.length, height: 1, data: Uint8ClampedArray.from(px.flat()) });
const pixels = (r: Raster) => Array.from({ length: r.width }, (_, i) => Array.from(r.data.subarray(i * 4, i * 4 + 4)));
const near = (got: number[][], want: number[][], tolerance = 1) =>
  got.forEach((p, i) => p.forEach((v, c) => assert.ok(Math.abs(v - want[i]![c]!) <= tolerance, `pixel ${i} channel ${c}: ${v}, want ${want[i]![c]}`)));

test('a Display P3 picture is converted to sRGB', () => {
  // sRGB (200, 100, 50) stored as Display P3 is (187, 105, 62) (LittleCMS, through sharp).
  // Pure P3 green is outside sRGB, so it clips; white and black stay; alpha is kept.
  const p = raster([187, 105, 62, 255], [255, 255, 255, 40], [0, 0, 0, 255], [0, 255, 0, 255]);
  convertToSrgb(p, profile(DISPLAY_P3, SRGB_CURVE));
  near(pixels(p), [[200, 100, 50, 255], [255, 255, 255, 40], [0, 0, 0, 255], [0, 255, 0, 255]]);
  assert.equal(pixels(p)[0]![3], 255);
});

test('an Adobe RGB picture (a gamma curve) keeps gray gray and is converted to sRGB', () => {
  const p = raster([128, 128, 128, 255], [255, 0, 0, 255]);
  convertToSrgb(p, profile(ADOBE_RGB, curv([563])));
  const [gray, red] = pixels(p) as [number[], number[]];
  near([gray], [[129, 129, 129, 255]]);
  assert.equal(red[0], 255); // Adobe RGB red is outside sRGB
  assert.ok(red[1] === 0 && red[2] === 0);
});

test('a curve given as a table is followed', () => {
  // A straight-line table is linear light: 128 of 255 is about 188 in sRGB.
  const p = raster([128, 128, 128, 255]);
  convertToSrgb(p, profile(SRGB, curv([0, 65535])));
  near(pixels(p), [[188, 188, 188, 255]]);
});

test('an sRGB profile, no profile and other profiles leave the stored values exactly', () => {
  const stored = [[1, 2, 3, 4], [200, 100, 50, 255], [17, 230, 99, 0]];
  for (const icc of [profile(SRGB, SRGB_CURVE), undefined, profile(DISPLAY_P3, SRGB_CURVE, 'GRAY'), new Uint8Array(50)]) {
    const p = raster(...stored);
    convertToSrgb(p, icc);
    assert.deepEqual(pixels(p), stored);
  }
  assert.equal(readMatrixProfile(profile(DISPLAY_P3, new Uint8Array([0x6d, 0x41, 0x42, 0x20, 0, 0, 0, 0, 0, 0, 0, 0]))), undefined); // a lookup-table curve
});
