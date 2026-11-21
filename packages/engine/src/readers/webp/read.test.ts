import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readWebp } from './read.ts';
import { readPng } from '../png/read.ts';
import { useDecoder } from '../raster/browser.ts';
import { sharpDecoder } from '../raster/sharp-decoder.node.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { Raster } from '../../model/file.ts';

useDecoder(sharpDecoder);

// A 7 × 5 test picture: every pixel a different colour, some half transparent.
const W = 7, H = 5;
const original = Uint8Array.from({ length: W * H * 4 }, (_, i) => (i % 4 === 3 ? (i % 3 ? 255 : 128) : (i * 53 + 17) % 256));
const picture = () => sharp(Buffer.from(original), { raw: { width: W, height: H, channels: 4 } });

const refusal = async (run: () => Promise<unknown>) => {
  try { await run(); } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
  return undefined;
};
const bytes = (r: Raster) => Array.from(r.data);

test('a lossless WebP gives exactly the pixels of the same picture as PNG', async () => {
  const webp = await readWebp(new Uint8Array(await picture().webp({ lossless: true, exact: true }).toBuffer()));
  const png = readPng(new Uint8Array(await picture().png().toBuffer()));
  assert.deepEqual(webp.size, { width: W, height: H });
  assert.equal(webp.animated, false);
  assert.deepEqual(bytes(webp.pixels), bytes(png.pixels));
  assert.deepEqual(bytes(webp.pixels), Array.from(original));
});

test('a lossy WebP and an orientation tag read', async () => {
  const lossy = await readWebp(new Uint8Array(await picture().webp({ quality: 90 }).withMetadata({ orientation: 6 }).toBuffer()));
  assert.deepEqual(lossy.size, { width: H, height: W });
});

test('a picture above the ceiling is refused without decoding', async () => {
  let calls = 0;
  useDecoder(async (b, t) => { calls++; return sharpDecoder(b, t); });
  // VP8X canvas 12000 × 12000 (144 megapixels): width - 1 and height - 1 in 24 bits.
  const v = 12000 - 1, size = [v & 255, (v >> 8) & 255, v >> 16];
  const huge = Uint8Array.from([...Buffer.from('RIFF'), 22, 0, 0, 0, ...Buffer.from('WEBPVP8X'), 10, 0, 0, 0, 0, 0, 0, 0, ...size, ...size, 0, 0, 0, 0]);
  assert.equal(await refusal(() => readWebp(huge)), MESSAGES.pictureTooLarge(144_000_000));
  assert.equal(calls, 0);
  useDecoder(sharpDecoder);
});

test('a truncated file is damaged', async () => {
  const whole = new Uint8Array(await picture().webp({ quality: 90 }).toBuffer());
  assert.equal(await refusal(() => readWebp(whole.subarray(0, whole.length - 10))), MESSAGES.damaged);
  assert.equal(await refusal(() => readWebp(whole.subarray(0, 32))), MESSAGES.damaged);
});

test('an animated WebP gives its first frame and the animated flag', async () => {
  const frame = (red: number) => sharp({ create: { width: 4, height: 3, channels: 4, background: { r: red, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
  const animated = new Uint8Array(await sharp([await frame(10), await frame(200)], { join: { animated: true } }).webp({ lossless: true }).toBuffer());
  const read = await readWebp(animated);
  assert.equal(read.animated, true);
  assert.deepEqual(read.size, { width: 4, height: 3 });
  assert.deepEqual(bytes(read.pixels).slice(0, 4), [10, 0, 0, 255]);
});
