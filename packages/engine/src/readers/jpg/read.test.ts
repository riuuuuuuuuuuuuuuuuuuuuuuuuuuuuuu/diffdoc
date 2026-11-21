import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readJpg } from './read.ts';
import { useDecoder, type PictureDecoder } from '../raster/browser.ts';
import { sharpDecoder } from '../raster/sharp-decoder.node.ts';
import { applyOrientation, type Orientation } from '../raster/orientation.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { Raster } from '../../model/file.ts';

// A 24 × 16 test picture in flat 8 × 8 blocks, so it survives JPEG nearly unchanged.
const W = 24, H = 16;
const original = Uint8Array.from({ length: W * H * 3 }, (_, i) => {
  const p = Math.floor(i / 3), block = Math.floor((p % W) / 8) + 3 * Math.floor(p / W / 8);
  return (block * 71 + (i % 3) * 97 + 13) % 256;
});
const encode = (orientation?: number) => {
  const s = sharp(Buffer.from(original), { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 100, chromaSubsampling: '4:4:4' });
  return s.withMetadata(orientation ? { orientation } : {}).toBuffer().then((b) => new Uint8Array(b));
};

/** Like Chromium: turns the picture by its orientation tag whatever it is asked. */
const chromiumLike: PictureDecoder = async (bytes) => {
  const { data, info } = await sharp(bytes, { ignoreIcc: true }).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
};

const refusal = async (run: () => Promise<unknown>) => {
  try { await run(); } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
  return undefined;
};
const bytes = (r: Raster) => Array.from(r.data);

test('the size comes from the frame header', async () => {
  useDecoder(sharpDecoder);
  const read = await readJpg(await encode());
  assert.deepEqual(read.size, { width: W, height: H });
  assert.equal(read.reducedFrom, undefined);
  assert.equal(read.animated, false);
  const max = Math.max(...bytes(read.pixels).map((v, i) => (i % 4 === 3 ? 0 : Math.abs(v - original[Math.floor(i / 4) * 3 + (i % 4)]!))));
  assert.ok(max <= 2, `within 2 levels of the original, got ${max}`);
});

test('a picture above the ceiling is refused without decoding', async () => {
  let calls = 0;
  useDecoder(async (b, t) => { calls++; return sharpDecoder(b, t); });
  // SOI, then a baseline frame header claiming 12000 × 12000 (144 megapixels), then a scan and the end.
  const huge = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0x2e, 0xe0, 0x2e, 0xe0, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
  assert.equal(await refusal(() => readJpg(huge)), MESSAGES.pictureTooLarge(144_000_000));
  assert.equal(calls, 0);
  useDecoder(sharpDecoder);
});

test('all eight orientations come out upright, even from a decoder that applies the tag itself', async () => {
  useDecoder(sharpDecoder);
  const stored = (await readJpg(await encode())).pixels;
  for (const decoder of [sharpDecoder, chromiumLike]) {
    useDecoder(decoder);
    for (let o = 1 as Orientation; o <= 8; o++) {
      const read = await readJpg(await encode(o));
      const want = applyOrientation(stored, o);
      assert.deepEqual(read.size, { width: want.width, height: want.height }, `orientation ${o}`);
      assert.deepEqual(bytes(read.pixels), bytes(want), `orientation ${o}`);
    }
  }
  useDecoder(sharpDecoder);
});

test('a truncated file is damaged, even though browsers decode one without complaint', async () => {
  useDecoder(chromiumLike);
  const whole = await encode();
  assert.equal(await refusal(() => readJpg(whole.subarray(0, whole.length - 20))), MESSAGES.damaged);
  assert.equal(await refusal(() => readJpg(whole.subarray(0, 300))), MESSAGES.damaged);
  useDecoder(sharpDecoder);
});

test('an embedded Display P3 profile (APP2) is converted to sRGB by us', async () => {
  useDecoder(sharpDecoder);
  const p3 = new Uint8Array(await sharp(Buffer.from(original), { raw: { width: W, height: H, channels: 3 } })
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).withIccProfile('p3').toBuffer());
  const read = bytes((await readJpg(p3)).pixels);
  // sharp's own decode, which converts with the profile through lcms.
  const reference = await sharp(p3).ensureAlpha().raw().toBuffer();
  const max = Math.max(...read.map((v, i) => Math.abs(v - reference[i]!)));
  assert.ok(max <= 2, `within 2 levels of lcms, got ${max}`);
});
