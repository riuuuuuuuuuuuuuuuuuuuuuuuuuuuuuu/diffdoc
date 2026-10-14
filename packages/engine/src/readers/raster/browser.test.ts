import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeStored, decoderIsFaithful, useDecoder, type PictureDecoder } from './browser.ts';
import { sharpDecoder } from './sharp-decoder.node.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';

/** The stand-in with `level` added to the first pixel's red of every picture: what a browser that adds noise does. */
const noisy = (level: number): PictureDecoder => async (bytes, type) => {
  const raster = await sharpDecoder(bytes, type);
  raster.data[0] = raster.data[0]! + (raster.data[0]! < 128 ? level : -level);
  return raster;
};

const refusal = async (run: () => Promise<unknown>) => {
  try { await run(); } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
  return undefined;
};

test('the self-test passes for a faithful decoder and fails for any noise on the WebP', async () => {
  assert.equal(await decoderIsFaithful(sharpDecoder), true);
  assert.equal(await decoderIsFaithful(noisy(1)), false);
  assert.equal(await decoderIsFaithful(async () => { throw new Error('no decoder'); }), false);
});

test('the self-test allows a JPEG 2 levels off, not 3', async () => {
  const jpegOnly = (level: number): PictureDecoder => async (bytes, type) => {
    const raster = await sharpDecoder(bytes, type);
    if (type === 'image/jpeg') for (let i = 0; i < raster.data.length; i += 4) raster.data[i] = raster.data[i]! + (raster.data[i]! < 128 ? level : -level);
    return raster;
  };
  assert.equal(await decoderIsFaithful(jpegOnly(1)), true); // the stand-in is itself up to 1 level off
  assert.equal(await decoderIsFaithful(jpegOnly(3)), false);
});

test('a decoder that fails the self-test stops every picture with the section 8 message', async () => {
  useDecoder(noisy(1));
  assert.equal(await refusal(() => decodeStored(new Uint8Array(10), 'image/jpeg')), MESSAGES.browserAltersPictures);
  useDecoder(sharpDecoder);
  assert.equal(await refusal(() => decodeStored(new Uint8Array(10), 'image/jpeg')), MESSAGES.damaged);
  useDecoder(async () => { throw new TypeError('browser crashed'); });
  // The self-test fails too, so the browser message wins.
  assert.equal(await refusal(() => decodeStored(new Uint8Array(10), 'image/webp')), MESSAGES.browserAltersPictures);
  useDecoder(sharpDecoder);
});

test('without a browser, the browser decoder gives the damaged message, never a crash', async () => {
  const { decodeInBrowser } = await import('./browser.ts');
  assert.equal(await refusal(() => decodeInBrowser(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg')), MESSAGES.damaged);
});
