// What the worker tells the picture views about the move between the pictures (Part F1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { useDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';
import type { PictureComparison } from '../compare/pictures/compare.ts';
import type { ImageModel } from '../model/picture.ts';
import { handleRequest } from './handler.ts';
import { pictureInfo } from './pictures.ts';
import type { FromWorker } from './protocol.ts';

const model = (compared: number, real: number): ImageModel => ({
  kind: 'image', format: 'png', metadata: {}, details: { name: 'x.png', sizeBytes: 1, format: 'png', dimensions: { width: real, height: real } },
  pixels: { width: compared, height: compared, data: new Uint8ClampedArray(0) },
});
const comparison = (toNew?: { a: number; b: number; tx: number; ty: number }) => ({
  ...(toNew ? { alignment: { toNew, frame: 'canvas', dx: 0, dy: 0, scale: 1, degrees: 0 } } : {}),
}) as unknown as PictureComparison;

test('no accepted move: nothing is sent, the views use the canvas-ratio frame', () => {
  assert.deepEqual(pictureInfo(model(100, 100), model(100, 100), comparison()), {});
});

test('the move is given in real pixels: a reduced new picture is scaled up, a reduced old one is not', () => {
  const move = { a: 1, b: 0, tx: 10, ty: -4 };
  assert.deepEqual(pictureInfo(model(100, 100), model(100, 100), comparison(move)), { toNew: move });
  // new compared at half size (real 200): its pixels are twice as many, the shift twice as long
  assert.deepEqual(pictureInfo(model(100, 100), model(100, 200), comparison(move)), { toNew: { a: 2, b: 0, tx: 20, ty: -8 } });
  // old compared at half size (real 200, compared 100): a real old pixel is half a compared one
  assert.deepEqual(pictureInfo(model(100, 200), model(100, 100), comparison(move)), { toNew: { a: 0.5, b: 0, tx: 10, ty: -4 } });
});

test('the worker sends the move of a shifted picture with the result', async () => {
  useDecoder(sharpDecoder);
  const { moved, render, shapes } = await import('../compare/pictures/drawn.test.ts');
  const list = shapes(240, 180);
  const asPng = async (r: ImageModel['pixels']) =>
    new Uint8Array(await sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } }).png().toBuffer());
  const sent: FromWorker[] = [];
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  await handleRequest({
    type: 'compare', id: 1, options: {},
    old: request('a.png', await asPng(render(240, 180, list))), new: request('b.png', await asPng(moved(240, 180, list, { dx: 12, dy: 5 }).picture)),
  }, (m) => sent.push(m));
  const done = sent.at(-1);
  assert.ok(done?.type === 'done');
  const move = done.pictures?.toNew;
  assert.ok(move);
  assert.deepEqual([move.tx, move.ty].map(Math.round), [12, 5]);
});

test('a file with an orientation tag comes with its upright pixels as a transferred copy; an untagged one does not', async () => {
  useDecoder(sharpDecoder);
  const jpg = async (orientation?: number) => new Uint8Array(await sharp({ create: { width: 40, height: 20, channels: 3, background: { r: 10, g: 90, b: 30 } } })
    .jpeg().withMetadata(orientation ? { density: 72, orientation } : { density: 72 }).toBuffer());
  const sent: { message: FromWorker; transfer: Transferable[] }[] = [];
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  // The new file is stored sideways (tag 6): its upright picture is 20 wide and 40 tall.
  await handleRequest({ type: 'compare', id: 1, options: {}, old: request('a.jpg', await jpg()), new: request('b.jpg', await jpg(6)) },
    (message, transfer = []) => sent.push({ message, transfer }));
  const done = sent.at(-1)!;
  assert.ok(done.message.type === 'done');
  const upright = done.message.pictures?.upright;
  assert.equal(upright?.old, undefined);
  assert.deepEqual([upright?.new?.width, upright?.new?.height], [20, 40]);
  assert.ok(done.transfer.includes(upright!.new!.data.buffer));
});
