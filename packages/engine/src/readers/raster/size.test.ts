import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkedSize, headerSize } from './size.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';

const be32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** A PNG signature and IHDR, nothing after it: enough for the header. */
const png = (w: number, h: number) =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...ascii('IHDR'), ...be32(w), ...be32(h), 1, 0, 0, 0, 0, 0, 0, 0, 0]);

/** A JPEG with an APP0 segment, a fill byte, then a frame header (SOF2, progressive). */
const jpeg = (w: number, h: number) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xff, 0xc2, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);

/** A RIFF WebP whose first chunk is `chunk` with the given data. */
const webp = (chunk: string, data: number[]) =>
  Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP'), ...ascii(chunk), data.length, 0, 0, 0, ...data, ...new Array(16).fill(0)]);

const refusal = (run: () => unknown) => {
  try { run(); } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
  return undefined;
};

test('width and height come from the header of each format', () => {
  assert.deepEqual(headerSize(png(800, 600), 'png'), { width: 800, height: 600 });
  assert.deepEqual(headerSize(jpeg(4000, 3000), 'jpg'), { width: 4000, height: 3000 });
  // Lossy: frame tag, start code 9d 01 2a, then 14-bit width and height (top two bits are scaling).
  assert.deepEqual(headerSize(webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0x20, 0x43, 0x58, 0x02]), 'webp'), { width: 800, height: 600 });
  // Lossless: signature 2f, then width - 1 in 14 bits and height - 1 in the next 14.
  const bits = (800 - 1) | ((600 - 1) << 14);
  assert.deepEqual(headerSize(webp('VP8L', [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24]), 'webp'), { width: 800, height: 600 });
  // Extended: flags, 3 reserved bytes, then canvas width - 1 and height - 1 in 24 bits each.
  assert.deepEqual(headerSize(webp('VP8X', [0x10, 0, 0, 0, 0x1f, 0x4e, 0, 0x0f, 0x27, 0]), 'webp'), { width: 20000, height: 10000 });
});

test('a header that cannot be read is damaged', () => {
  assert.equal(refusal(() => headerSize(new Uint8Array(40), 'png')), MESSAGES.damaged);
  assert.equal(refusal(() => headerSize(png(0, 600), 'png')), MESSAGES.damaged);
  assert.equal(refusal(() => headerSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2]), 'jpg')), MESSAGES.damaged); // scan before frame
  assert.equal(refusal(() => headerSize(jpeg(4000, 3000).subarray(0, 14), 'jpg')), MESSAGES.damaged);
  assert.equal(refusal(() => headerSize(webp('VP8 ', [0, 0, 0, 1, 2, 3, 0, 0, 0, 0]), 'webp')), MESSAGES.damaged);
  assert.equal(refusal(() => headerSize(webp('ALPH', []), 'webp')), MESSAGES.damaged);
});

test('above 120 megapixels the file is refused with its own size (Stage 11 Part B, decision 198)', () => {
  // 20,000 x 20,000 is 400 megapixels: the message names it, and not the unsafe message.
  assert.equal(refusal(() => checkedSize(png(20_000, 20_000), 'png')), MESSAGES.pictureTooLarge(400_000_000));
  assert.equal(MESSAGES.pictureTooLarge(400_000_000), 'This picture is 400 megapixels. DiffDoc opens pictures up to 120 megapixels.');
  // Just over the ceiling: one decimal, so the message shows that it is over it.
  assert.equal(refusal(() => checkedSize(png(12_000, 10_001), 'png')), MESSAGES.pictureTooLarge(120_012_000));
  assert.equal(MESSAGES.pictureTooLarge(120_012_000), 'This picture is 120.1 megapixels. DiffDoc opens pictures up to 120 megapixels.');
  // Exactly 120 MP is allowed.
  assert.deepEqual(checkedSize(png(12_000, 10_000), 'png'), { width: 12_000, height: 10_000 });
  assert.equal(refusal(() => checkedSize(jpeg(65_535, 65_535), 'jpg')), MESSAGES.pictureTooLarge(65_535 * 65_535));
  assert.equal(refusal(() => checkedSize(webp('VP8X', [0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), 'webp')), MESSAGES.pictureTooLarge(16_777_216 * 16_777_216));
});

test('a picture that is damaged is still the damaged message, and never the size one (decision 198)', () => {
  assert.equal(refusal(() => headerSize(new Uint8Array(40), 'png')), MESSAGES.damaged);
  assert.equal(refusal(() => checkedSize(png(0, 600), 'png')), MESSAGES.damaged);
  assert.equal(refusal(() => checkedSize(jpeg(4000, 3000).subarray(0, 14), 'jpg')), MESSAGES.damaged);
  assert.notEqual(MESSAGES.damaged, MESSAGES.pictureTooLarge(400_000_000));
});
