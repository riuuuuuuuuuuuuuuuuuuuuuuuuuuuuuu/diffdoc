// Pictures inside Word files (Stage 6 Part G, SPEC Stage 6 decision 149).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { compareFiles } from '../compare.ts';
import { readDocx } from '../readers/docx/read.ts';
import { buildDocx, type DocxParts, type FixtureImage } from '../readers/docx/fixture.ts';
import { useDecoder, type PictureDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';
import { vmlSize } from '../readers/docx/body.ts';
import { formatLocation } from '../model/location.ts';
import { MESSAGES } from '../model/messages.ts';
import type { ComparisonOutcome } from '../model/result.ts';
import type { DocumentImage } from '../model/document.ts';
import { buildWordView } from '../view/word.ts';
import { RESIZE_TOLERANCE_PT } from './docImages.ts';

useDecoder(sharpDecoder);

const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const heading = (t: string) => `<w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
const EMU = 12700;
/** A DrawingML picture paragraph: r:embed (or r:link) `id`, shown at `w` by `h` points. */
const drawing = (id: string, w = 300, h = 150, attribute = 'embed') => '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
  + `<wp:extent cx="${w * EMU}" cy="${h * EMU}"/>`
  + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
  + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:${attribute}="${id}"/></pic:blipFill></pic:pic>`
  + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
const legacy = (id: string) => `<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml" style="width:150pt;height:1in"><v:imagedata r:id="${id}"/></v:shape></w:pict></w:r></w:p>`;
const cell = (inner: string) => `<w:tc>${inner}</w:tc>`;
const table = (rows: string[][]) => `<w:tbl>${rows.map((r) => `<w:tr>${r.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`;

const solid = (r: number, w = 60, h = 40) => ({ create: { width: w, height: h, channels: 3 as const, background: { r, g: 90, b: 30 } } });
const png = async (r = 10, level = 6) => new Uint8Array(await sharp(solid(r)).png({ compressionLevel: level }).toBuffer());
/** A picture with a shape on it, so two of them differ in one place. */
const shape = async (x: number) => new Uint8Array(await sharp(solid(240, 120, 80))
  .composite([{ input: await sharp(solid(20, 30, 30)).png().toBuffer(), left: x, top: 20 }]).png().toBuffer());

const img = (id: string, data: Uint8Array, name = `${id}.png`): FixtureImage => ({ id, name, data });
const docx = (parts: DocxParts) => ({ name: 'a.docx', bytes: buildDocx(parts) });
const result = (outcome: ComparisonOutcome) => {
  assert.equal(outcome.kind, 'result', outcome.kind === 'refused' ? outcome.message : '');
  return outcome.kind === 'result' ? outcome : (undefined as never);
};
const cards = async (a: DocxParts, b: DocxParts) => result(await compareFiles(docx(a), docx(b))).changes
  .map((c) => `${c.label} @ ${formatLocation(c.location)}${'oldLocation' in c && c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`);

/** A decoder that counts its calls, around sharp. */
function counting(): { calls: () => number } {
  let calls = 0;
  const decoder: PictureDecoder = async (bytes, type) => { calls++; return sharpDecoder(bytes, type); };
  useDecoder(decoder);
  return { calls: () => calls };
}

test('the reader finds pictures in the body, a table cell, a header and a footer, with display size and place', async () => {
  const a = await png(10);
  const doc = readDocx(buildDocx({
    body: heading('Photos') + para('Intro') + drawing('rA', 300, 150) + table([[para('Head')], [para('Cell') + legacy('rA')]])
      + '<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:footerReference w:type="default" r:id="f1"/></w:sectPr>',
    images: [img('rA', a)],
    headers: [
      { id: 'h1', kind: 'header', body: drawing('rH', 100, 20), images: [img('rH', a, 'logo.png')] },
      { id: 'f1', kind: 'footer', body: para('Footer text') + drawing('rF', 50, 10), images: [img('rF', a, 'small.png')] },
    ],
  }), 'a.docx');
  const pictures = doc.story.filter((b): b is DocumentImage => b.kind === 'image');
  assert.equal(pictures.length, 2);
  assert.deepEqual(pictures.map((p) => p.displaySize), [{ width: 300, height: 150 }, { width: 150, height: 72 }]);
  assert.deepEqual(pictures.map((p) => p.placement), [{ underHeading: 'Photos' }, { underHeading: 'Photos', tableRow: { table: 1, row: 2 } }]);
  assert.deepEqual(pictures.map((p) => p.mediaType), ['image/png', 'image/png']);
  assert.deepEqual(pictures[0]!.bytes, a);
  // The picture follows its paragraph's text and the table it is in.
  assert.deepEqual(doc.story.map((b) => b.kind), ['heading', 'paragraph', 'image', 'table', 'image']);
  assert.deepEqual(doc.headers.map((h) => [h.inlines.length, h.images?.length]), [[0, 1]]);
  assert.deepEqual(doc.footers.map((h) => h.images?.map((i) => i.displaySize)), [[{ width: 50, height: 10 }]]);
  assert.equal(doc.notCompared, undefined);
});

test('a page is known from page breaks: the picture is located on its page', async () => {
  const a = await png(10);
  const doc = readDocx(buildDocx({ body: para('One') + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + drawing('rA'), images: [img('rA', a)] }), 'a.docx');
  assert.deepEqual(doc.story.find((b) => b.kind === 'image')?.placement, { page: 2 });
});

test('VML sizes in points, inches, centimetres and pixels', () => {
  assert.deepEqual(vmlSize('position:absolute;width:225pt;height:140.25pt'), { width: 225, height: 140.25 });
  assert.deepEqual(vmlSize('width:2in;height:72px'), { width: 144, height: 54 });
  assert.equal(vmlSize('width:auto'), undefined);
});

test('identical picture bytes are equal without decoding, whatever their part name or relationship id', async () => {
  const counter = counting();
  const jpeg = new Uint8Array(await sharp(solid(10)).jpeg().toBuffer());
  const out = await cards(
    { body: para('Text') + drawing('rIdOld'), images: [img('rIdOld', jpeg, 'chart.jpeg')] },
    { body: para('Text, edited') + drawing('rIdNew7'), images: [img('rIdNew7', jpeg, 'image1.jpeg')] },
  );
  assert.deepEqual(out, ['Text changed @ Start of document']);
  assert.equal(counter.calls(), 0);
  useDecoder(sharpDecoder);
});

test('added, removed, changed, moved and resized pictures, each one card', async () => {
  const [a, b, c] = [await shape(10), await shape(70), await png(200)];
  const body = (...pics: string[]) => heading('One') + para('First part.') + pics.join('') + heading('Two') + para('Second part.');
  const images = [img('rA', a), img('rB', b), img('rC', c)];
  assert.deepEqual(await cards({ body: body(drawing('rA')), images }, { body: body(drawing('rA'), drawing('rC')), images }), ['Image added @ Under "One"']);
  assert.deepEqual(await cards({ body: body(drawing('rA'), drawing('rC')), images }, { body: body(drawing('rA')), images }), ['Image removed @ Under "One"']);
  assert.deepEqual(await cards({ body: body(drawing('rA')), images }, { body: body(drawing('rB')), images }), ['Image changed @ Under "One"']);
  assert.deepEqual(await cards({ body: body(drawing('rA')), images }, { body: body(drawing('rA', 450, 225)), images }), ['Image resized @ Under "One"']);
  // Moved to under the other heading: one Image moved with both places.
  const moved = heading('One') + para('First part.') + heading('Two') + para('Second part.') + drawing('rA');
  assert.deepEqual(await cards({ body: body(drawing('rA')), images }, { body: moved, images }), ['Image moved @ Under "Two" from Under "One"']);
  // Moved and resized: one Image resized (decision 149).
  const both = heading('One') + para('First part.') + heading('Two') + para('Second part.') + drawing('rA', 450, 225);
  assert.deepEqual(await cards({ body: body(drawing('rA')), images }, { body: both, images }), ['Image resized @ Under "Two"']);
});

test('the resize tolerance: 0.5 pt or less is the same size', async () => {
  const a = await png(10);
  const images = [img('rA', a)];
  assert.equal(RESIZE_TOLERANCE_PT, 0.5);
  assert.deepEqual(await cards({ body: para('x') + drawing('rA', 300, 150), images }, { body: para('x') + drawing('rA', 300.5, 150), images }), []);
  assert.deepEqual(await cards({ body: para('x') + drawing('rA', 300, 150), images }, { body: para('x') + drawing('rA', 301, 150), images }), ['Image resized @ Start of document']);
});

test('a re-encoded picture (different bytes, same pixels) gives no card; re-encoded and shown larger is one Image resized', async () => {
  const [a, b] = [await png(10, 9), await png(10, 0)];
  assert.notDeepEqual(a, b);
  const old = { body: para('x') + drawing('rA'), images: [img('rA', a)] };
  assert.deepEqual(await cards(old, { body: para('x') + drawing('rB'), images: [img('rB', b)] }), []);
  assert.deepEqual(await cards(old, { body: para('x') + drawing('rB', 450, 225), images: [img('rB', b)] }), ['Image resized @ Start of document']);
});

test('bytes and display size both different: one Image changed, not also Image resized', async () => {
  const [a, b] = [await shape(10), await shape(70)];
  assert.deepEqual(await cards(
    { body: para('x') + drawing('rA', 300, 200), images: [img('rA', a)] },
    { body: para('x') + drawing('rB', 150, 100), images: [img('rB', b)] },
  ), ['Image changed @ Start of document']);
});

test('EMF and WMF pictures are compared by their bytes only, and never decoded', async () => {
  const counter = counting();
  const emf = (k: number) => Uint8Array.from([1, 0, 0, 0, 108, 0, 0, 0, k, 2, 3, 4]);
  const doc = (name: string, data: Uint8Array) => ({ body: para('x') + drawing('rA'), images: [img('rA', data, name)] });
  assert.deepEqual(await cards(doc('a.emf', emf(1)), doc('a.emf', emf(1))), []);
  assert.deepEqual(await cards(doc('a.emf', emf(1)), doc('b.emf', emf(2))), ['Image changed @ Start of document']);
  assert.deepEqual(await cards(doc('a.wmf', emf(1)), doc('a.wmf', emf(9))), ['Image changed @ Start of document']);
  const read = readDocx(buildDocx(doc('a.wmf', emf(1))), 'a.docx').story.find((b) => b.kind === 'image');
  assert.deepEqual(read && [read.mediaType, read.formatName], ['application/octet-stream', 'WMF']);
  assert.equal(counter.calls(), 0);
  useDecoder(sharpDecoder);
});

test('a linked picture is never fetched: its link text is compared by the bytes-only rule', async () => {
  const fetched: unknown[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (...args: unknown[]) => { fetched.push(args); throw new Error('no fetch'); }) as typeof fetch;
  try {
    const linked = (target: string) => ({ body: para('x') + drawing('rL', 300, 150, 'link'), images: [{ id: 'rL', link: target }] });
    assert.deepEqual(await cards(linked('https://example.com/a.png'), linked('https://example.com/a.png')), []);
    assert.deepEqual(await cards(linked('https://example.com/a.png'), linked('file:///C:/b.png')), ['Image changed @ Start of document']);
    const read = readDocx(buildDocx(linked('https://example.com/a.png')), 'a.docx').story.find((b) => b.kind === 'image');
    assert.equal(read && new TextDecoder().decode(read.bytes), 'https://example.com/a.png');
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(fetched, []);
});

test('a picture whose header claims more than 120 megapixels refuses the whole file with the size message, before decoding', async () => {
  const huge = new Uint8Array(33);
  huge.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(huge.buffer).setUint32(16, 20_000);
  new DataView(huge.buffer).setUint32(20, 20_000);
  const parts = { body: para('x') + drawing('rA'), images: [img('rA', huge)] };
  assert.throws(() => readDocx(buildDocx(parts), 'a.docx'), (e: Error) => e.message === MESSAGES.pictureTooLarge(400_000_000));
  const outcome = await compareFiles(docx({ body: para('x') }), docx(parts));
  assert.deepEqual(outcome, { kind: 'refused', file: 'new', message: MESSAGES.pictureTooLarge(400_000_000) });
});

test('a picture part that unpacks past the zip limits refuses the file, as every part does (decision 40)', async () => {
  const parts: DocxParts = { body: para('x') + drawing('rA'), images: [], extra: [{ name: 'word/media/rA.png', data: new Uint8Array(30), declaredSize: 300_000_000 }] };
  assert.throws(() => readDocx(buildDocx(parts), 'a.docx'), (e: Error) => e.message === MESSAGES.unsafe);
});

test('a damaged PNG is compared by its bytes only, without refusing the file', async () => {
  const good = await shape(10);
  const cut = good.slice(0, 40);
  assert.deepEqual(await cards(
    { body: para('x') + drawing('rA'), images: [img('rA', good)] },
    { body: para('x') + drawing('rA'), images: [img('rA', cut)] },
  ), ['Image changed @ Start of document']);
});

test('header and footer pictures are compared in their band; one header part in two sections is one card', async () => {
  const [a, b] = [await shape(10), await shape(70)];
  const sections = (header: string) => para('One') + `<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="${header}"/></w:sectPr></w:pPr></w:p>`
    + para('Two') + `<w:sectPr><w:headerReference w:type="default" r:id="${header}"/></w:sectPr>`;
  const withLogo = (data: Uint8Array) => ({ body: sections('h1'), headers: [{ id: 'h1', kind: 'header' as const, body: para('Acme') + drawing('rH'), images: [img('rH', data)] }] });
  assert.deepEqual(await cards(withLogo(a), withLogo(a)), []);
  const out = result(await compareFiles(docx(withLogo(a)), docx(withLogo(b))));
  assert.deepEqual(out.changes.map((c) => `${c.label} @ ${formatLocation(c.location)}`), ['Image changed @ Header, page 1']);
  // A picture-only footer added: Image added in the footer, and no empty Footer added.
  const footer = { body: para('x') + '<w:sectPr><w:footerReference w:type="default" r:id="f1"/></w:sectPr>', headers: [{ id: 'f1', kind: 'footer' as const, body: drawing('rF'), images: [img('rF', a)] }] };
  assert.deepEqual(await cards({ body: para('x') }, footer), ['Image added @ Footer']);
});

test('a picture in a table cell is located at its row', async () => {
  const [a, b] = [await shape(10), await shape(70)];
  const doc = (data: Uint8Array) => ({ body: table([[para('Name'), para('Photo')], [para('Ann'), drawing('rA')]]), images: [img('rA', data)] });
  assert.deepEqual(await cards(doc(a), doc(b)), ['Image changed @ Table 1, row 2']);
});

test('the Word view shows each picture as a row at its place, marked, and its card jumps to it', async () => {
  const [a, b] = [await shape(10), await shape(70)];
  const oldParts = { body: heading('One') + para('Text.') + drawing('rA'), images: [img('rA', a)] };
  const newParts = { body: heading('One') + para('Text.') + drawing('rB', 450, 225) + drawing('rA'), images: [img('rA', a), img('rB', b)] };
  const out = result(await compareFiles(docx(oldParts), docx(newParts)));
  assert.deepEqual(out.changes.map((c) => c.label), ['Image added']);
  const view = buildWordView(readDocx(buildDocx(oldParts), 'a'), readDocx(buildDocx(newParts), 'b'), out.changes);
  const pictureRows = view.rows.filter((r) => r.kind !== 'table' && r.kind !== 'band' && (('new' in r && r.new.picture) || ('old' in r && r.old.picture)));
  assert.deepEqual(pictureRows.map((r) => [r.kind, 'new' in r ? r.new.text : '', 'new' in r ? r.new.mark : '']), [
    ['new', 'Picture · 450 × 225 pt', 'added'],
    ['pair', 'Picture · 300 × 150 pt', 'same'],
  ]);
  assert.equal(view.targets[0], 'new-i0');
});

test('progress of the picture step: only pairs that are decoded count, and the numbers only go up (decision 149 (o))', async () => {
  const [a, b, c, d, e, f] = await Promise.all([shape(10), shape(70), shape(30), shape(50), png(10), png(200)]);
  const emf = (k: number) => ({ id: `rE`, name: 'e.emf', data: Uint8Array.from([1, 0, 0, 0, 108, 0, 0, 0, k]) });
  const same = await png(90);
  const oldParts: DocxParts = {
    body: para('x') + drawing('r1') + para('y') + drawing('r2') + para('z') + drawing('r3') + para('w') + drawing('rE') + para('v') + drawing('rS'),
    images: [img('r1', a), img('r2', c), img('r3', e), emf(1), img('rS', same)],
  };
  const newParts: DocxParts = { ...oldParts, images: [img('r1', b), img('r2', d), img('r3', f), emf(2), img('rS', same)] };
  const calls: [number, number][] = [];
  const fractions: number[] = [];
  const outcome = result(await compareFiles(docx(oldParts), docx(newParts), {}, {
    onWordPictures: (done, pairs) => calls.push([done, pairs]),
    onProgress: (fraction) => fractions.push(fraction),
  }));
  // Three PNG pairs differ; the EMF pair is bytes only and the same picture is never decoded: neither counts.
  assert.deepEqual(calls, [[0, 3], [1, 3], [2, 3], [3, 3]]);
  assert.equal(outcome.changes.filter((card) => card.label === 'Image changed').length, 4);
  for (let k = 1; k < fractions.length; k++) assert.ok(fractions[k]! >= fractions[k - 1]!, `progress went back: ${fractions.join(', ')}`);
  const step = fractions.filter((x) => x > 0.2 && x < 0.3);
  assert.deepEqual(step.map((x) => Math.round(x * 1000) / 1000), [0.233, 0.267]);
});

test('no progress line when no picture pair needs comparing: same bytes, bytes only, or no pictures', async () => {
  const a = await png(10);
  const emf = (k: number) => ({ id: 'rE', name: 'e.emf', data: Uint8Array.from([1, 0, 0, 0, 108, 0, 0, 0, k]) });
  const calls: [number, number][] = [];
  const hooks = { onWordPictures: (done: number, pairs: number) => calls.push([done, pairs]) };
  await compareFiles(docx({ body: para('x') + drawing('rA'), images: [img('rA', a)] }), docx({ body: para('y') + drawing('rA'), images: [img('rA', a)] }), {}, hooks);
  await compareFiles(docx({ body: para('x') + drawing('rE'), images: [emf(1)] }), docx({ body: para('x') + drawing('rE'), images: [emf(2)] }), {}, hooks);
  await compareFiles(docx({ body: para('x') }), docx({ body: para('y') }), {}, hooks);
  assert.deepEqual(calls, []);
});

test('one header part in two sections is decoded and counted once', async () => {
  const [a, b] = [await shape(10), await shape(70)];
  const sections = para('One') + '<w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="h1"/></w:sectPr></w:pPr></w:p>'
    + para('Two') + '<w:sectPr><w:headerReference w:type="default" r:id="h1"/></w:sectPr>';
  const withLogo = (data: Uint8Array) => ({ body: sections, headers: [{ id: 'h1', kind: 'header' as const, body: drawing('rH'), images: [img('rH', data)] }] });
  const calls: [number, number][] = [];
  await compareFiles(docx(withLogo(a)), docx(withLogo(b)), {}, { onWordPictures: (done, pairs) => calls.push([done, pairs]) });
  assert.deepEqual(calls, [[0, 1], [1, 1]]);
});
