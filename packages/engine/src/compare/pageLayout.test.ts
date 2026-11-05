// PDF Page layout changed (Stage 6 Part E, SPEC Stage 6 decision 147). By
// decision 139 the tests compare what one run makes: the masks and checks
// with fingerprints and rasters made in code, the cards with PDFs built here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf, type FixturePage, type FixtureText } from '../readers/pdf/fixture.ts';
import { nodeEnvironment } from '../readers/pdf/pdfjs-assets.node.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import type { Raster } from '../model/file.ts';
import { compareWithUnfinishedReaders } from '../compare.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import { LAYOUT_TOLERANCE_PT, layoutCheck, layoutDiffers, layoutMasks, maskPage } from './pageLayout.ts';
import { POSITION_TOLERANCE_PT, REDRAW_SCALE } from './pageImages.ts';

// ---------------------------------------------------------------- checks and masks

const fingerprint = (more: Partial<PageFingerprint> = {}): PageFingerprint => ({
  number: 1, width: 595, height: 842, rotation: 0, toDrawn: [1, 0, 0, -1, 0, 842], text: 'Words on the page', textHash: '',
  bands: [], thumbnail: new Uint8Array(1024), images: [], slowPath: false, ...more,
});

test('the layout tolerance is the image place tolerance, above the Float16 error (decisions 146, 147)', () => {
  assert.equal(LAYOUT_TOLERANCE_PT, POSITION_TOLERANCE_PT);
  assert.ok(LAYOUT_TOLERANCE_PT > 0.4 + 0.5);
});

test('a page size or rotation change needs no drawing; the same thumbnail and image hashes need none either', () => {
  assert.equal(layoutCheck(fingerprint(), fingerprint({ width: 612, height: 792 })), 'size');
  assert.equal(layoutCheck(fingerprint(), fingerprint({ rotation: 90 })), 'size');
  assert.equal(layoutCheck(fingerprint({ rotation: -90 }), fingerprint({ rotation: 270 })), undefined);
  // A4 as two programs write it: the same paper.
  assert.equal(layoutCheck(fingerprint({ width: 595.276, height: 841.89 }), fingerprint()), undefined);
  assert.equal(layoutCheck(fingerprint(), fingerprint()), undefined);
  const thumbnail = new Uint8Array(1024);
  thumbnail[500] = 7;
  assert.equal(layoutCheck(fingerprint(), fingerprint({ thumbnail })), 'draw');
  const image = { x: 72, y: 72, width: 100, height: 100, pixelWidth: 10, pixelHeight: 10, hash: 'a' };
  assert.equal(layoutCheck(fingerprint({ images: [image] }), fingerprint({ images: [{ ...image, hash: 'b' }] })), 'draw');
});

test('a header or footer line is masked across the whole page, on upright and turned pages', () => {
  const band = { kind: 'footer' as const, x: 280, y: 27, width: 60, height: 13 };
  const pad = LAYOUT_TOLERANCE_PT;
  // Upright A4: stored y 27 to 40 is drawn 802 to 815 from the top.
  const [upright] = layoutMasks(fingerprint({ bands: [band] }), fingerprint());
  assert.deepEqual(upright, { x: -pad, y: 842 - 40 - pad, width: 595 + 2 * pad, height: 13 + 2 * pad });
  // Turned a quarter clockwise (pdf.js's transform for /Rotate 90): the line runs down the drawing, at x 27 to 40.
  const [turned] = layoutMasks(fingerprint({ rotation: 90, toDrawn: [0, 1, 1, 0, 0, 0], bands: [band] }), fingerprint({ rotation: 90 }));
  assert.deepEqual(turned, { x: 27 - pad, y: -pad, width: 13 + 2 * pad, height: 595 + 2 * pad });
});

test('image boxes of both pages are masked with the tolerance; masking paints white, inside the page only', () => {
  const image = (x: number) => ({ x, y: 100, width: 50, height: 40, pixelWidth: 10, pixelHeight: 10, hash: 'a' });
  const masks = layoutMasks(fingerprint({ images: [image(72)] }), fingerprint({ images: [image(300)] }));
  const pad = LAYOUT_TOLERANCE_PT;
  assert.deepEqual(masks, [{ x: 72 - pad, y: 100 - pad, width: 50 + 2 * pad, height: 40 + 2 * pad }, { x: 300 - pad, y: 100 - pad, width: 50 + 2 * pad, height: 40 + 2 * pad }]);
  const raster: Raster = { width: 10, height: 10, data: new Uint8ClampedArray(400) };
  maskPage(raster, [{ x: -5, y: 8, width: 100, height: 100 }], 1);
  assert.equal(raster.data[(8 * 10) * 4], 255);
  assert.equal(raster.data[(7 * 10 + 9) * 4], 0);
});

/** A white A4 page at 150 dpi with grey squares at the given points (top left of each, in points). */
function drawn(spots: readonly (readonly [number, number])[]): Raster {
  const width = Math.ceil(595 * REDRAW_SCALE);
  const height = Math.ceil(842 * REDRAW_SCALE);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [px, py] of spots) {
    for (let y = Math.round(py * REDRAW_SCALE); y < Math.round(py * REDRAW_SCALE) + 20; y++) {
      data.fill(40, (y * width + Math.round(px * REDRAW_SCALE)) * 4, (y * width + Math.round(px * REDRAW_SCALE) + 20) * 4);
    }
  }
  return { width, height, data };
}

test('drawn pages: a moved block differs; a change only inside a mask does not', () => {
  assert.equal(layoutDiffers(drawn([[100, 300]]), drawn([[136, 300]]), fingerprint(), fingerprint(), REDRAW_SCALE), true);
  assert.equal(layoutDiffers(drawn([[100, 300]]), drawn([[100, 300]]), fingerprint(), fingerprint(), REDRAW_SCALE), false);
  const footer = { kind: 'footer' as const, x: 280, y: 27, width: 60, height: 13 };
  // A footer digit drawn differently: the footer strip is masked (842 - 40 = 802 pt from the top).
  assert.equal(layoutDiffers(drawn([[100, 300], [300, 805]]), drawn([[100, 300], [310, 805]]), fingerprint({ bands: [footer] }), fingerprint({ bands: [footer] }), REDRAW_SCALE), false);
  // Inside an image box of either page.
  const image = { x: 90, y: 290, width: 30, height: 30, pixelWidth: 10, pixelHeight: 10, hash: 'a' };
  assert.equal(layoutDiffers(drawn([[100, 300]]), drawn([[101, 301]]), fingerprint({ images: [image] }), fingerprint(), REDRAW_SCALE), false);
});

// ---------------------------------------------------------------- PDFs built here

const env = nodeEnvironment();
async function compare(a: Uint8Array, b: Uint8Array): Promise<string[]> {
  const outcome = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: b }, {}, { pageEnvironment: env });
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return outcome.changes.map(brief);
}
const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}${c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;

const BODY = [
  ['The harbour bridge was inspected over three days in early spring.', 'The team walked the full length of the deck.'],
  ['Most of the structure is in good condition today.', 'The steel girders show only light surface rust.'],
  ['Two expansion joints on the eastern approach are worn.', 'They still move freely but the seals are cracked.'],
];
/** Paragraphs of two lines, 18 pt apart, 36 pt between paragraphs; `dx[k]` moves paragraph k sideways. */
function body(paragraphs: readonly (readonly string[])[], dx: readonly number[] = [], top = 700): FixtureText[] {
  const out: FixtureText[] = [];
  let y = top;
  paragraphs.forEach((lines, k) => {
    for (const text of lines) { out.push({ text, x: 72 + (dx[k] ?? 0), y }); y -= 18; }
    y -= 18;
  });
  return out;
}
const titled = (title: string, more: FixtureText[] = []): FixtureText[] => [{ text: title, x: 72, y: 740, size: 16 }, ...more];

test('a paragraph moved sideways is one Page layout changed, nothing else (pdf-07 in small)', async () => {
  const a = buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY)) }] });
  const b = buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY, [0, 36])) }] });
  assert.deepEqual(await compare(a, b), ['Page layout changed @ Page 1']);
});

test('a page size change is Page layout changed on every page (decision 4: one card per page)', async () => {
  const pages = (size: { width: number; height: number }): FixturePage[] =>
    // Titles that differ: the same title "numbers aside" near the top of a US Letter page would be a header (decision 75).
    ['Deck', 'Steelwork'].map((title) => ({ texts: titled(title, body(BODY)), ...size }));
  assert.deepEqual(await compare(buildPdf({ pages: pages({ width: 595, height: 842 }) }), buildPdf({ pages: pages({ width: 612, height: 792 }) })),
    ['Page layout changed @ Page 1', 'Page layout changed @ Page 2']);
});

test('a page size card shows the old and new size in whole points, and every page that changed the same way shares one group', async () => {
  const pages = (sizes: { width: number; height: number }[]): FixturePage[] =>
    sizes.map((size, k) => ({ texts: titled(['Deck', 'Steelwork', 'Joints'][k]!, body(BODY)), ...size }));
  const a4 = { width: 595.276, height: 841.89 }, letter = { width: 612, height: 792 }, other = { width: 595, height: 760 };
  const outcome = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: buildPdf({ pages: pages([a4, a4, a4]) }) },
    { name: 'b.pdf', bytes: buildPdf({ pages: pages([letter, letter, other]) }) }, {}, { pageEnvironment: env });
  assert.ok(outcome.kind === 'result');
  assert.deepEqual(outcome.changes.map((c) => [c.label, c.oldValue, c.newValue]), [
    ['Page layout changed', '595 × 842 pt', '612 × 792 pt'],
    ['Page layout changed', '595 × 842 pt', '612 × 792 pt'],
    ['Page layout changed', '595 × 842 pt', '595 × 760 pt'],
  ]);
  const [g1, g2, g3] = outcome.changes.map((c) => c.group);
  assert.ok(g1 !== undefined && g1 === g2 && g3 !== undefined && g3 !== g1);
});

test('a turned page shows its drawn size and the turn; a drawn layout card has no values and no group', async () => {
  const page = (rotate: number): FixturePage => ({ texts: titled('Bridge report', body(BODY)), rotate });
  const turned = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: buildPdf({ pages: [page(0)] }) }, { name: 'b.pdf', bytes: buildPdf({ pages: [page(90)] }) }, {}, { pageEnvironment: env });
  assert.deepEqual(turned.kind === 'result' && turned.changes.map((c) => [c.oldValue, c.newValue]), [['595 × 842 pt', '842 × 595 pt, turned 90°']]);
  const shifted = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY)) }] }) },
    { name: 'b.pdf', bytes: buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY, [0, 36])) }] }) }, {}, { pageEnvironment: env });
  assert.deepEqual(shifted.kind === 'result' && shifted.changes.map((c) => [c.label, c.oldValue, c.newValue, c.group]), [['Page layout changed', undefined, undefined, undefined]]);
});

test('a page turned is Page layout changed (decision 70, plan P4)', async () => {
  const page = (rotate: number): FixturePage => ({ texts: titled('Bridge report', body(BODY)), rotate });
  assert.deepEqual(await compare(buildPdf({ pages: [page(0)] }), buildPdf({ pages: [page(90)] })), ['Page layout changed @ Page 1']);
});

test('an unchanged re-save is no card', async () => {
  const pages = [1, 2].map((n) => ({ texts: titled(`Section ${n}`, body(BODY)) }));
  assert.deepEqual(await compare(buildPdf({ pages, info: '/Producer (A)' }), buildPdf({ pages, info: '/Producer (B)' })), []);
});

/** Three pages with a header and a "Page N of M" footer. */
const banded = (header: string, footer: (n: number, of: number) => string, titles: readonly string[], dx: readonly number[] = []) => buildPdf({
  pages: titles.map((title, k) => ({ texts: [
    { text: header, x: 72, y: 800, size: 9 },
    ...titled(title, body(BODY, dx)),
    { text: footer(k + 1, titles.length), x: 72, y: 40, size: 9 },
  ] })),
});
const TITLES = ['Deck', 'Steelwork', 'Joints', 'Bearings'];

test('an edited header and footer give their own cards and no Page layout changed on any page', async () => {
  const a = banded('Northwind | Quarterly report', (n, of) => `Confidential | Page ${n} of ${of}`, TITLES.slice(0, 3));
  const b = banded('Northwind | Annual report, final', (n, of) => `Internal use only | Page ${n} of ${of}`, TITLES.slice(0, 3));
  assert.deepEqual(await compare(a, b), ['Header changed @ Header, page 1', 'Footer changed @ Footer, page 1']);
});

test('a page inserted with "Page N of M" footers: Page added, Footer changed, no Page layout changed on the later pages (pdf-21)', async () => {
  const a = banded('Northwind', (n, of) => `Page ${n} of ${of}`, TITLES);
  const b = banded('Northwind', (n, of) => `Page ${n} of ${of}`, [...TITLES.slice(0, 2), 'Appendix', ...TITLES.slice(2)]);
  assert.deepEqual(await compare(a, b), ['Footer changed @ Footer, page 1', 'Page added @ Page 3']);
});

test('a page with a text change gets no Page layout changed, even if it also moved sideways', async () => {
  const edited = [BODY[0]!, [BODY[1]![0]!, 'The steel girders show heavy surface rust.'], BODY[2]!];
  const a = buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY)) }] });
  const b = buildPdf({ pages: [{ texts: titled('Bridge report', body(edited, [0, 0, 36])) }] });
  const cards = await compare(a, b);
  assert.ok(cards.length >= 1 && cards.every((c) => !c.startsWith('Page layout changed')), cards.join('; '));
});

test('a moved page and an added page give no Page layout changed, even when drawn differently', async () => {
  const page = (title: string, dx: number[] = []): FixturePage => ({ texts: titled(title, body([[`${title} has its own first line of words here.`, 'And a second line.'], ...BODY], dx)) });
  const a = buildPdf({ pages: [page('Deck'), page('Steelwork'), page('Joints'), page('Bearings')] });
  const b = buildPdf({ pages: [page('Deck'), page('Bearings', [36]), page('Steelwork'), page('Joints'), page('Appendix')] });
  assert.deepEqual(await compare(a, b), ['Page moved @ Page 2 from Page 4', 'Page added @ Page 5']);
});

test('a page without text is never given Page layout changed (decision 146: maybe a scan, Stage 7)', async () => {
  const a = buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY)) }, { texts: [], width: 595, height: 842 }] });
  const b = buildPdf({ pages: [{ texts: titled('Bridge report', body(BODY)) }, { texts: [], width: 612, height: 792 }] });
  assert.deepEqual(await compare(a, b), []);
});

// ---------------------------------------------------------------- the answer key

const key = (pair: string, side: 'old' | 'new') => ({ name: `${side}.pdf`, bytes: new Uint8Array(readFileSync(new URL(`../../../../answer-key/pairs/${pair}/${side}.pdf`, import.meta.url))) });
const pair = async (id: string) => {
  const outcome = await compareWithUnfinishedReaders(key(id, 'old'), key(id, 'new'), {}, { pageEnvironment: env });
  return outcome.kind === 'result' ? outcome.changes.map(brief) : [outcome.message];
};

test('the answer key in the browser environment (fonts served): pdf-07, pdf-08, pdf-14, pdf-19, pdf-21', async () => {
  assert.deepEqual(await pair('pdf-07-layout-shifted'), ['Page layout changed @ Page 1']);
  assert.deepEqual(await pair('pdf-08-header-footer-edited'), ['Header changed @ Header, page 1', 'Footer changed @ Footer, page 1']);
  assert.deepEqual(await pair('pdf-14-resaved-same'), []);
  assert.deepEqual(await pair('pdf-19-image-recompressed'), []);
  assert.deepEqual(await pair('pdf-21-page-numbers-insert'), ['Footer changed @ Footer, page 1', 'Page added @ Page 3']);
});
