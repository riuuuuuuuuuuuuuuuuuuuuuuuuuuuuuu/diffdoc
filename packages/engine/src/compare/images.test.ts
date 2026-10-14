// The image branch of compare.ts (Stage 5 Part B2): file facts only, no pixel comparison yet.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { compareFiles, compareWithUnfinishedReaders } from '../compare.ts';
import { useDecoder, type PictureDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';
import { MESSAGES } from '../model/messages.ts';
import { handleRequest } from '../worker/handler.ts';
import type { FromWorker } from '../worker/protocol.ts';
import { LIMITS } from '../model/limits.ts';
import type { ImageModel } from '../model/picture.ts';
import type { ComparisonOutcome } from '../model/result.ts';

const colour = (r: number, w = 40, h = 30) => ({ create: { width: w, height: h, channels: 3 as const, background: { r, g: 90, b: 30 } } });
const png = async (r = 10, dpi = 72, w = 40, h = 30) => new Uint8Array(await sharp(colour(r, w, h)).withMetadata({ density: dpi }).png().toBuffer());
const jpg = async (exif: Record<string, string> = {}, orientation?: number, w = 40, h = 30) =>
  new Uint8Array(await (Object.keys(exif).length ? sharp(colour(10, w, h)).jpeg().withExif({ IFD0: exif }) : sharp(colour(10, w, h)).jpeg())
    .withMetadata(orientation ? { density: 72, orientation } : { density: 72 }).toBuffer());
const webp = async (frames = 1) => new Uint8Array(await (frames === 1
  ? sharp(colour(10)).webp({ lossless: true })
  : sharp(await Promise.all([10, 200].map((r) => sharp(colour(r)).png().toBuffer())), { join: { animated: true } }).webp({ lossless: true })).toBuffer());

const file = (name: string, bytes: Uint8Array) => ({ name, bytes });
const result = (outcome: ComparisonOutcome) => {
  assert.equal(outcome.kind, 'result', outcome.kind === 'refused' ? outcome.message : '');
  return outcome.kind === 'result' ? outcome : (undefined as never);
};

test('the production path still refuses PNG, JPG and WEBP as not built yet', async () => {
  const outcome = await compareFiles(file('a.png', await png()), file('b.png', await png(200)));
  assert.deepEqual(outcome, { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet });
});

test('a changed resolution, size and format give their cards, and the pictures go to onPictures', async () => {
  useDecoder(sharpDecoder);
  let seen: ImageModel[] = [];
  const out = result(await compareWithUnfinishedReaders(file('a.png', await png(10, 72, 40, 30)), file('b.jpg', await jpg({}, undefined, 20, 15)), {},
    { onPictures: (o, n) => { seen = [o, n]; } }));
  assert.deepEqual(out.changes.map((c) => c.label), ['Format changed', 'Dimensions changed']);
  assert.deepEqual(out.changes.map((c) => c.oldValue), ['PNG', '40 × 30']);
  assert.deepEqual(out.fileDetails.old.dimensions, { width: 40, height: 30 });
  assert.deepEqual(seen.map((p) => p.format), ['png', 'jpg']);
  assert.deepEqual(seen.map((p) => [p.pixels.width, p.pixels.height]), [[40, 30], [20, 15]]);
  assert.deepEqual(out.notices, []);
});

test('PNG against PNG at another DPI is a Resolution changed; File details carry the DPI', async () => {
  useDecoder(sharpDecoder);
  const out = result(await compareWithUnfinishedReaders(file('a.png', await png(10, 72)), file('b.png', await png(10, 300))));
  assert.deepEqual(out.changes.map((c) => [c.label, c.oldValue, c.newValue]), [['Resolution changed', '72 DPI', '300 DPI']]);
  assert.deepEqual([out.fileDetails.old.resolution, out.fileDetails.new.resolution], [{ x: 72, y: 72 }, { x: 300, y: 300 }]);
});

test('EXIF camera data: a changed model is a Metadata changed, minor, in the shared group', async () => {
  useDecoder(sharpDecoder);
  const out = result(await compareWithUnfinishedReaders(file('a.jpg', await jpg({ Model: 'A' })), file('b.jpg', await jpg({ Model: 'B' }))));
  assert.equal(out.changes.length, 1);
  const [card] = out.changes;
  assert.deepEqual([card!.label, card!.significance, card!.oldValue, card!.newValue], ['Metadata changed', 'Minor', 'A', 'B']);
});

test('byte-identical files are identical, and nothing is decoded', async () => {
  let decoded = 0;
  const counting: PictureDecoder = async (b, t) => { decoded++; return sharpDecoder(b, t); };
  useDecoder(counting);
  const bytes = await jpg({ Model: 'A' }, 6, 40, 30);
  const out = result(await compareWithUnfinishedReaders(file('a.jpg', bytes), file('b.jpg', bytes.slice())));
  assert.deepEqual([out.changes, out.notices, decoded], [[], [MESSAGES.identical], 0]);
  // Dimensions come from the header, turned upright by the orientation tag.
  assert.deepEqual(out.fileDetails.old.dimensions, { width: 30, height: 40 });
  useDecoder(sharpDecoder);
});

test('an animated WebP gets the first-frame notice, on either side', async () => {
  useDecoder(sharpDecoder);
  const still = await webp(1), moving = await webp(2);
  for (const [a, b] of [[still, moving], [moving, still]] as const) {
    const out = result(await compareWithUnfinishedReaders(file('a.webp', a), file('b.webp', b)));
    assert.ok(out.notices.includes(MESSAGES.animatedFirstFrame), out.notices.join('|'));
  }
  const none = result(await compareWithUnfinishedReaders(file('a.webp', still), file('b.png', await png())));
  assert.ok(!none.notices.includes(MESSAGES.animatedFirstFrame));
});

test('a picture over the megapixel limit gets the reduced-size notice, on either side, and keeps its real size', async () => {
  useDecoder(sharpDecoder);
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = limits.imageMegapixels;
  try {
    limits.imageMegapixels = 0.001; // 1,000 pixels
    const small = await png(10, 72, 20, 20), big = await png(10, 72, 100, 100);
    for (const [a, b] of [[small, big], [big, small]] as const) {
      const out = result(await compareWithUnfinishedReaders(file('a.png', a), file('b.png', b)));
      assert.ok(out.notices.includes(MESSAGES.reducedSize));
      assert.ok(out.changes.some((c) => c.label === 'Dimensions changed'));
    }
    const calm = result(await compareWithUnfinishedReaders(file('a.png', small), file('b.png', await png(200, 72, 20, 20))));
    assert.ok(!calm.notices.includes(MESSAGES.reducedSize));
  } finally {
    limits.imageMegapixels = saved;
  }
});

test('pictures whose pixels differ never claim "No differences found."', async () => {
  useDecoder(sharpDecoder);
  const out = result(await compareWithUnfinishedReaders(file('a.png', await png(10)), file('b.png', await png(200))));
  assert.ok(!out.notices.includes(MESSAGES.noDifferences), out.notices.join('|'));
});

test('a picture whose header claims more than the ceiling is refused as unsafe, and a cut-off one as damaged', async () => {
  useDecoder(sharpDecoder);
  const good = await png();
  const bomb = good.slice();
  new DataView(bomb.buffer).setUint32(16, 20000);
  new DataView(bomb.buffer).setUint32(20, 20000);
  assert.deepEqual(await compareWithUnfinishedReaders(file('a.png', good), file('b.png', bomb)), { kind: 'refused', file: 'new', message: MESSAGES.unsafe });
  const cut = good.slice(0, Math.floor(good.length * 0.6));
  assert.deepEqual(await compareWithUnfinishedReaders(file('a.png', cut), file('b.png', good)), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
});

test('a browser that alters picture data stops a JPEG comparison with its message', async () => {
  const noisy: PictureDecoder = async (b, t) => { const r = await sharpDecoder(b, t); r.data[0] = r.data[0]! + 9; return r; };
  useDecoder(noisy);
  try {
    const out = await compareWithUnfinishedReaders(file('a.jpg', await jpg({ Model: 'A' })), file('b.jpg', await jpg({ Model: 'B' })));
    assert.deepEqual(out, { kind: 'refused', file: 'old', message: MESSAGES.browserAltersPictures });
  } finally {
    useDecoder(sharpDecoder);
  }
});

test('the worker handler compares with the function it is given (the development picture worker)', async () => {
  useDecoder(sharpDecoder);
  const [a, b] = [await png(10, 72), await png(10, 300)];
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  const messages: FromWorker[] = [];
  const message = { type: 'compare' as const, id: 1, options: {}, old: request('a.png', a), new: request('b.png', b) };
  await handleRequest(message, (m) => messages.push(m));
  assert.deepEqual(messages.at(-1), { type: 'done', id: 1, outcome: { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet } });
  messages.length = 0;
  await handleRequest({ ...message, old: request('a.png', a), new: request('b.png', b) }, (m) => messages.push(m), compareWithUnfinishedReaders);
  const done = messages.at(-1);
  assert.ok(done?.type === 'done' && done.outcome.kind === 'result' && done.outcome.changes[0]?.label === 'Resolution changed');
  assert.equal(done.type === 'done' && done.view, undefined);
});
