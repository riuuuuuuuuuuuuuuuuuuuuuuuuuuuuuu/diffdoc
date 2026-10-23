// The image branch of compare.ts: file facts (Stage 5 Part B2), then the pixels (Part C).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { compareFiles, compareWithUnfinishedReaders } from '../compare.ts';
import { useDecoder, type PictureDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';
import { MESSAGES } from '../model/messages.ts';
import { handleRequest, releaseKept } from '../worker/handler.ts';
import { ComparisonWorker, type WorkerLike } from '../worker/client.ts';
import type { FromWorker, ToWorker } from '../worker/protocol.ts';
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

test('the production path compares PNG (and so JPG and WEBP), and SVG still gets the not-built message (decision 116)', async () => {
  const outcome = result(await compareFiles(file('a.png', await png()), file('b.png', await png(200))));
  assert.deepEqual(outcome.changes.map((c) => c.label), ['Area changed']);
  assert.equal(MESSAGES.notBuiltYet, "This format isn't supported in this early version yet. Only TXT, MD, DOCX, PDF, PNG, JPG and WEBP files can be compared right now.");
  const svg = file('a.svg', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'));
  assert.deepEqual(await compareFiles(svg, svg), { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet });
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

test('pictures whose pixels differ never claim "No differences found."; they get an area with crops', async () => {
  useDecoder(sharpDecoder);
  const out = result(await compareWithUnfinishedReaders(file('a.png', await png(10)), file('b.png', await png(200))));
  assert.ok(!out.notices.includes(MESSAGES.noDifferences), out.notices.join('|'));
  const [card, ...rest] = out.changes;
  assert.equal(rest.length, 0);
  assert.ok(card?.label === 'Area changed');
  assert.deepEqual([card.location, card.detail.box], [{ kind: 'area', area: 1, position: 'centre' }, { x: 0, y: 0, width: 40, height: 30 }]);
  assert.deepEqual([card.detail.crops.old.width, card.detail.crops.old.height, card.detail.crops.new.data[0]], [40, 30, 200]);
});

test('"No differences found." only when the pixels were compared and found equal', async () => {
  useDecoder(sharpDecoder);
  const [a, b] = await Promise.all([0, 9].map(async (level) => new Uint8Array(await sharp(colour(10)).png({ compressionLevel: level }).toBuffer())));
  assert.notDeepEqual(a, b);
  const out = result(await compareWithUnfinishedReaders(file('a.png', a!), file('b.png', b!)));
  assert.deepEqual([out.changes, out.notices], [[], [MESSAGES.noDifferences]]);
});

test('whole-file cards come first, then the areas in numbered order; onPictures gets the comparison', async () => {
  useDecoder(sharpDecoder);
  const scene = (dots: readonly (readonly [number, number])[]) => sharp(colour(240, 120, 90)).composite(dots.map(([left, top]) => ({
    input: { create: { width: 12, height: 12, channels: 3 as const, background: { r: 0, g: 0, b: 0 } } }, left, top,
  }))).png();
  const a = new Uint8Array(await scene([]).toBuffer());
  const b = new Uint8Array(await (await scene([[90, 60], [10, 10], [60, 70]])).withMetadata({ density: 300 }).toBuffer());
  let seen: unknown;
  const out = result(await compareWithUnfinishedReaders(file('a.png', a), file('b.png', b), {}, { onPictures: (_o, _n, c) => { seen = c; } }));
  assert.deepEqual(out.changes.map((c) => [c.label, c.location.kind === 'area' ? c.location.area : 0]),
    [['Resolution changed', 0], ['Area added', 1], ['Area added', 2], ['Area added', 3]]);
  assert.deepEqual(out.changes.slice(1).map((c) => (c.label === 'Area added' ? [c.detail.box.x, c.detail.box.y] : [])), [[10, 10], [90, 60], [60, 70]]);
  assert.ok(seen && typeof seen === 'object' && 'findings' in seen && 'differenceMap' in seen);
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

test('the worker handler compares with the function it is given (the development picture worker still reads pictures through compareWithUnfinishedReaders)', async () => {
  useDecoder(sharpDecoder);
  const [a, b] = [await png(10, 72), await png(10, 300)];
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  const messages: FromWorker[] = [];
  const message = { type: 'compare' as const, id: 1, options: {}, old: request('a.png', a), new: request('b.png', b) };
  await handleRequest(message, (m) => messages.push(m));
  const site = messages.at(-1);
  assert.ok(site?.type === 'done' && site.outcome.kind === 'result' && site.outcome.changes[0]?.label === 'Resolution changed');
  messages.length = 0;
  await handleRequest({ ...message, old: request('a.png', a), new: request('b.png', b) }, (m) => messages.push(m), compareWithUnfinishedReaders);
  const done = messages.at(-1);
  assert.ok(done?.type === 'done' && done.outcome.kind === 'result' && done.outcome.changes[0]?.label === 'Resolution changed');
  assert.equal(done.type === 'done' && done.view, undefined);
});

test('the worker hands the area crops to the page as transferable buffers', async () => {
  useDecoder(sharpDecoder);
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  const sent: { message: FromWorker; transfer: Transferable[] }[] = [];
  const message = { type: 'compare' as const, id: 2, options: {}, old: request('a.png', await png(10)), new: request('b.png', await png(200)) };
  await handleRequest(message, (m, transfer = []) => sent.push({ message: m, transfer }), compareWithUnfinishedReaders);
  const last = sent.at(-1)!;
  assert.ok(last.message.type === 'done' && last.message.outcome.kind === 'result');
  const card = last.message.outcome.changes[0];
  assert.ok(card?.label === 'Area changed');
  assert.deepEqual(last.transfer, [card.detail.crops.old.data.buffer, card.detail.crops.new.data.buffer]);
});

test('a moved picture gives Image shifted, scaled and rotated, rounded, before any area; the shift in real pixels (Part D)', async () => {
  const { compareImagePixels } = await import('./image.ts');
  const { moved, render, shapes } = await import('./pictures/drawn.test.ts');
  const [w, h] = [480, 360], list = shapes(w, h);
  const model = (pixels: ImageModel['pixels'], real = { width: w, height: h }): ImageModel => ({
    kind: 'image', format: 'png', pixels, metadata: {}, details: { name: 'x.png', sizeBytes: 1, format: 'png', dimensions: real },
  });
  const old = model(render(w, h, list));
  // The move cards only. These drawn shapes touch each other, and where two colours meet a few
  // one-pixel specks can remain after resampling (decision 102's known limit); they come after the move.
  const cards = (m: Parameters<typeof moved>[3], real?: { width: number; height: number }) => {
    const all = compareImagePixels(real ? model(old.pixels, real) : old, model(moved(w, h, list, m).picture, real)).cards;
    const moves = all.filter((c) => c.label.startsWith('Image '));
    assert.deepEqual(all.slice(0, moves.length), moves);
    return moves.map((c) => [c.label, c.detail]);
  };
  assert.deepEqual(cards({ dx: 23, dy: -11 }), [['Image shifted', { dx: 23, dy: -11 }]]);
  assert.deepEqual(cards({ scale: 1.25 }), [['Image scaled', { percent: 125 }]]);
  assert.deepEqual(cards({ degrees: -10 }), [['Image rotated', { degrees: 10, direction: 'anticlockwise' }]]);
  assert.deepEqual(cards({ dx: 8, degrees: 4 }), [['Image shifted', { dx: 8, dy: 0 }], ['Image rotated', { degrees: 4, direction: 'clockwise' }]]);
  // Compared at half size (decision 99): the shift is given in the real pictures' pixels.
  assert.deepEqual(cards({ dx: 23, dy: -11 }, { width: 2 * w, height: 2 * h }), [['Image shifted', { dx: 46, dy: -22 }]]);
});

test('onPictures gets the alignment of a moved picture, so the views can line the pictures up (Part D)', async () => {
  useDecoder(sharpDecoder);
  const { moved, render, shapes } = await import('./pictures/drawn.test.ts');
  const list = shapes(240, 180);
  const asPng = async (r: ImageModel['pixels']) =>
    new Uint8Array(await sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } }).png().toBuffer());
  let seen: { alignment?: { dx: number; dy: number } } | undefined;
  const out = result(await compareWithUnfinishedReaders(file('a.png', await asPng(render(240, 180, list))),
    file('b.png', await asPng(moved(240, 180, list, { dx: 12, dy: 5 }).picture)), {}, { onPictures: (_o, _n, c) => { seen = c; } }));
  assert.deepEqual(out.changes.map((c) => [c.label, c.label === 'Image shifted' ? c.detail : undefined]), [['Image shifted', { dx: 12, dy: 5 }]]);
  assert.deepEqual([seen?.alignment?.dx, seen?.alignment?.dy].map((v) => Math.round(v ?? NaN)), [12, 5]);
});

test('options.sensitivity is the cut-off: a faint patch is an area at 0.05 and nothing at 0.2 (IMG-7)', async () => {
  useDecoder(sharpDecoder);
  const base = { create: { width: 60, height: 40, channels: 3 as const, background: { r: 120, g: 120, b: 120 } } };
  const patch = { create: { width: 10, height: 10, channels: 3 as const, background: { r: 140, g: 140, b: 140 } } };
  const oldBytes = new Uint8Array(await sharp(base).png().toBuffer());
  const newBytes = new Uint8Array(await sharp(base).composite([{ input: await sharp(patch).png().toBuffer(), left: 20, top: 10 }]).png().toBuffer());
  const labels = async (sensitivity?: number) => result(await compareWithUnfinishedReaders(
    file('a.png', oldBytes), file('b.png', newBytes), sensitivity === undefined ? {} : { sensitivity })).changes.map((c) => c.label);
  assert.deepEqual(await labels(0.05), ['Area added']);
  assert.deepEqual(await labels(0.2), []);
});

/** Two flat JPEGs, the second with a 40-level patch (0.157 on the cut-off scale). */
async function patchedJpegs(): Promise<[Uint8Array, Uint8Array]> {
  const base = { create: { width: 64, height: 48, channels: 3 as const, background: { r: 120, g: 120, b: 120 } } };
  const patch = await sharp({ create: { width: 16, height: 16, channels: 3 as const, background: { r: 160, g: 160, b: 160 } } }).png().toBuffer();
  return [
    new Uint8Array(await sharp(base).jpeg({ quality: 95 }).toBuffer()),
    new Uint8Array(await sharp(base).composite([{ input: patch, left: 24, top: 16 }]).jpeg({ quality: 95 }).toBuffer()),
  ];
}

test('the worker regroups the kept comparison at a new sensitivity without decoding again, and drops it on release or a new comparison (plan 3.12, PRV-6)', async () => {
  let decodes = 0;
  useDecoder(async (bytes, type) => { decodes++; return sharpDecoder(bytes, type); });
  const [a, b] = await patchedJpegs();
  const request = (name: string, bytes: Uint8Array) => ({ name, bytes: bytes.slice().buffer });
  const sent: FromWorker[] = [];
  const post = (m: FromWorker) => { sent.push(m); };
  await handleRequest({ type: 'compare', id: 1, options: {}, old: request('a.jpg', a), new: request('b.jpg', b) }, post, compareWithUnfinishedReaders);
  const labels = (m: FromWorker | undefined) => (m?.type === 'done' && m.outcome.kind === 'result' ? m.outcome.changes.map((c) => c.label) : undefined);
  assert.deepEqual(labels(sent.at(-1)), ['Area added']);
  const decoded = decodes;
  assert.ok(decoded >= 2);

  await handleRequest({ type: 'regroup', id: 2, sensitivity: 0.3 }, post);
  assert.deepEqual(labels(sent.at(-1)), []);
  assert.ok(sent.at(-1)?.type === 'done' && sent.at(-1)!.id === 2);
  await handleRequest({ type: 'regroup', id: 3, sensitivity: 0.05 }, post);
  assert.deepEqual(labels(sent.at(-1)), ['Area added']);
  assert.equal(decodes, decoded, 'regrouping decodes nothing');

  releaseKept();
  await handleRequest({ type: 'regroup', id: 4, sensitivity: 0.05 }, post);
  assert.equal(sent.at(-1)?.type, 'failed');

  // A new comparison drops what was kept, and keeps its own.
  await handleRequest({ type: 'compare', id: 5, options: {}, old: request('a.jpg', a), new: request('b.jpg', b) }, post, compareWithUnfinishedReaders);
  await handleRequest({ type: 'compare', id: 6, options: {}, old: request('a.txt', new TextEncoder().encode('x')), new: request('b.txt', new TextEncoder().encode('y')) }, post);
  await handleRequest({ type: 'regroup', id: 7, sensitivity: 0.05 }, post);
  assert.equal(sent.at(-1)?.type, 'failed');
});

test('ComparisonWorker.regroup asks the worker; release ends a worker that holds pictures; a newer regroup replaces an older (PRV-6)', async () => {
  useDecoder(sharpDecoder);
  const [a, b] = await patchedJpegs();
  const log: string[] = [];
  const worker: WorkerLike = {
    onmessage: null, onerror: null,
    postMessage(message: ToWorker) {
      log.push(message.type);
      setTimeout(() => { void handleRequest(message, (reply) => worker.onmessage?.({ data: reply } as MessageEvent<FromWorker>), compareWithUnfinishedReaders); });
    },
    terminate() { log.push('terminate'); },
  };
  const client = new ComparisonWorker(() => worker);
  assert.equal(await client.regroup(0.3), undefined, 'nothing kept before a comparison');
  const out = await client.compare(file('a.jpg', a), file('b.jpg', b));
  assert.ok(out.kind === 'result' && out.changes.length === 1);
  const first = client.regroup(0.3), second = client.regroup(0.05);
  assert.equal(await first, undefined, 'the older request is replaced');
  const again = await second;
  assert.ok(again?.kind === 'result' && again.changes.length === 1);
  const quiet = await client.regroup(0.3);
  assert.ok(quiet?.kind === 'result' && quiet.changes.length === 0);
  assert.ok(quiet.notices.includes(MESSAGES.noDifferences));
  client.release();
  assert.equal(log.at(-1), 'terminate');
  assert.equal(await client.regroup(0.05), undefined, 'released');
});
