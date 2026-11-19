// PDF images on paired pages (Stage 6 Part D, SPEC Stage 6 decision 146).
// By decision 139 the PDF tests compare what one run makes; the card tests
// here use rasters made in code.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxesOf, openPageReader, readPdfPages, type PageFingerprint, type PageImage } from '../readers/pdf/pages.ts';
import { PAGE_DRAW_MAX } from '../readers/pdf/draw.ts';
import { nodeEnvironment } from '../readers/pdf/pdfjs-assets.node.ts';
import type { Raster } from '../model/file.ts';
import type { PagePairing } from './pages.ts';
import { drawnSize72, matchPageImages, pageDrawScale, pagePictureCards, POSITION_TOLERANCE_PT, REDRAW_SCALE, type PageDrawer } from './pageImages.ts';

const image = (x: number, y: number, width: number, height: number, hash = 'a'): PageImage =>
  ({ x, y, width, height, pixelWidth: 400, pixelHeight: 250, hash });

const kinds = (m: ReturnType<typeof matchPageImages>) =>
  ({ moved: m.moved.length, resized: m.resized.length, suspects: m.suspects.length, added: m.added.length, removed: m.removed.length });
const NONE = { moved: 0, resized: 0, suspects: 0, added: 0, removed: 0 };

test('the position tolerance is above 1 point (Float16 corners, decision 146)', () => {
  assert.ok(POSITION_TOLERANCE_PT > 1);
});

test('the same image at the same place is no change; within the tolerance too', () => {
  assert.deepEqual(kinds(matchPageImages([image(72, 234.5, 300, 187.5)], [image(72, 234.5, 300, 187.5)])), NONE);
  const t = POSITION_TOLERANCE_PT * 0.9;
  assert.deepEqual(kinds(matchPageImages([image(72, 234.5, 300, 187.5)], [image(72 + t, 234.5 - t, 300 + t, 187.5 - t)])), NONE);
});

test('the same pixels elsewhere: moved; at another size: resized, never both, never a suspect', () => {
  assert.deepEqual(kinds(matchPageImages([image(72, 234.5, 300, 187.5)], [image(72, 334.5, 300, 187.5)])), { ...NONE, moved: 1 });
  assert.deepEqual(kinds(matchPageImages([image(72, 267, 200, 125)], [image(72, 267, 300, 187.5)])), { ...NONE, resized: 1 });
  assert.deepEqual(kinds(matchPageImages([image(72, 267, 200, 125)], [image(300, 500, 300, 187.5)])), { ...NONE, resized: 1 });
});

test('different pixels: overlapping boxes are a suspect; apart, removed and added', () => {
  assert.deepEqual(kinds(matchPageImages([image(72, 234.5, 300, 187.5, 'a')], [image(72, 234.5, 300, 187.5, 'b')])), { ...NONE, suspects: 1 });
  assert.deepEqual(kinds(matchPageImages([image(72, 50, 100, 100, 'a')], [image(300, 500, 100, 100, 'b')])), { ...NONE, added: 1, removed: 1 });
  assert.deepEqual(kinds(matchPageImages([], [image(72, 50, 100, 100)])), { ...NONE, added: 1 });
  assert.deepEqual(kinds(matchPageImages([image(72, 50, 100, 100)], [])), { ...NONE, removed: 1 });
});

test('one logo drawn twice: the copy that stayed is no change, the other one moved', () => {
  const m = matchPageImages([image(20, 20, 40, 40, 'logo'), image(500, 20, 40, 40, 'logo')], [image(20, 20, 40, 40, 'logo'), image(500, 120, 40, 40, 'logo')]);
  assert.deepEqual(kinds(m), { ...NONE, moved: 1 });
  assert.equal(m.moved[0]![0].x, 500);
});

/** Rounds to the nearest Float16 (ties to even), as Math.f16round does where it exists (Node 24+, Chromium). */
function f16(v: number): number {
  if (v === 0 || !Number.isFinite(v)) return v;
  const a = Math.abs(v);
  const step = a < 2 ** -14 ? 2 ** -24 : 2 ** (Math.floor(Math.log2(a)) - 10);
  const q = a / step;
  const r = q - Math.floor(q) === 0.5 ? (Math.floor(q) % 2 === 0 ? Math.floor(q) : Math.ceil(q)) : Math.round(q);
  return Math.sign(v) * r * step;
}

/** pdf.js's recorded corners of an upright box (fractions of the canvas), stored as Float32 (Node 22) or Float16. */
function recorded(x: number, y: number, w: number, h: number, page: { width: number; height: number }, round: (v: number) => number): PageImage {
  const fx = (v: number) => round(v / page.width);
  const fy = (v: number) => round(v / page.height);
  const [box] = boxesOf([fx(x), fy(y + h), fx(x + w), fy(y + h), fx(x), fy(y)], page.width, page.height);
  return { ...box!, pixelWidth: 400, pixelHeight: 250, hash: 'a' };
}

test('Float32 corners (Node 22) and Float16 corners (Chromium, Node 24+) give the same answer', () => {
  const pages = [{ width: 595, height: 842 }, { width: 612, height: 792 }];
  const boxes = [[72, 234.5, 300, 187.5], [520, 22, 40, 40], [0, 0, 595, 842], [301.3, 611.7, 123.4, 77.7], [12.5, 700.25, 33.3, 55.1]] as const;
  const changes = [[0, 0, 1], [0.05, 0, 1], [0.3, -0.3, 1], [0, 0.7, 1], [0, 100, 1], [-50, 0, 1], [0, 0, 1.5], [0, -60, 1.5]] as const;
  const f32 = Math.fround;
  let largest = 0;
  for (const page of pages) {
    for (const [x, y, w, h] of boxes) {
      for (const [dx, dy, scale] of changes) {
        if (x + dx + w * scale > page.width || y + dy + h * scale > page.height || x + dx < 0 || y + dy < 0) continue;
        const answer = (round: (v: number) => number) =>
          kinds(matchPageImages([recorded(x, y, w, h, page, round)], [recorded(x + dx, y + dy, w * scale, h * scale, page, round)]));
        const node22 = answer(f32);
        assert.deepEqual(answer(f16), node22, `${page.width} x ${page.height}, box ${[x, y, w, h]}, change ${[dx, dy, scale]}`);
        const expected = scale !== 1 ? { ...NONE, resized: 1 } : Math.max(Math.abs(dx), Math.abs(dy)) > POSITION_TOLERANCE_PT ? { ...NONE, moved: 1 } : NONE;
        assert.deepEqual(node22, expected, `${page.width} x ${page.height}, box ${[x, y, w, h]}, change ${[dx, dy, scale]}`);
        const a = recorded(x, y, w, h, page, f32);
        const b = recorded(x, y, w, h, page, f16);
        largest = Math.max(largest, Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
      }
    }
  }
  // The test means something: Float16 moves the same box by more than 0.1 pt, and less than the tolerance.
  assert.ok(largest > 0.1 && largest < POSITION_TOLERANCE_PT, `largest Float16 difference ${largest} pt`);
});

// ---------------------------------------------------------------- cards

const page = (number: number, images: PageImage[], text = 'Some words on the page'): PageFingerprint => ({
  number, width: 595, height: 842, rotation: 0, toDrawn: [1, 0, 0, -1, 0, 842], text, textHash: '', bands: [], thumbnail: new Uint8Array(1024), images, slowPath: false,
});
const pairing = (pairs: [number, number, boolean?][]): PagePairing => ({ pairs: pairs.map(([o, n, moved]) => ({ old: o, new: n, moved: !!moved })), added: [], removed: [] });

/** A white A4 page at 150 dpi, with grey squares at the given points. */
function drawn(spots: readonly (readonly [number, number])[] = []): Raster {
  const width = Math.ceil(595 * REDRAW_SCALE);
  const height = Math.ceil(842 * REDRAW_SCALE);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [px, py] of spots) {
    for (let y = Math.round(py * REDRAW_SCALE); y < Math.round(py * REDRAW_SCALE) + 12; y++) {
      for (let x = Math.round(px * REDRAW_SCALE); x < Math.round(px * REDRAW_SCALE) + 12; x++) data.fill(60, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return { width, height, data };
}

function drawer(pages: Record<string, Raster>, log: string[] = []): () => Promise<PageDrawer> {
  return async () => {
    log.push('opened');
    return { draw: async (side, n) => { log.push(`${side} ${n}`); return pages[`${side} ${n}`]!; } };
  };
}

test('areas inside one image box make one Image changed, located at its new page', async () => {
  const spots = [[100, 260], [200, 300], [300, 380], [150, 400]] as const;
  const cards = await pagePictureCards(pairing([[2, 3]]), [page(1, []), page(2, [image(72, 234.5, 300, 187.5, 'a')])],
    [page(1, []), page(2, []), page(3, [image(72, 234.5, 300, 187.5, 'b')])], drawer({ 'old 2': drawn(), 'new 3': drawn(spots) }));
  assert.deepEqual(cards.map((c) => [c.label, c.location]), [['Image changed', { kind: 'page', page: 3 }]]);
});

test('different pixels that look the same at 150 dpi are no change; moved, they are Image moved', async () => {
  const pages = { 'old 1': drawn([[100, 260]]), 'new 1': drawn([[100, 260]]) };
  const same = await pagePictureCards(pairing([[1, 1]]), [page(1, [image(72, 234.5, 300, 187.5, 'a')])], [page(1, [image(72, 234.5, 300, 187.5, 'b')])], drawer(pages));
  assert.deepEqual(same, []);
  const moved = await pagePictureCards(pairing([[1, 1]]), [page(1, [image(72, 234.5, 300, 187.5, 'a')])], [page(1, [image(72, 244.5, 300, 187.5, 'b')])],
    drawer({ 'old 1': drawn([[100, 260]]), 'new 1': drawn([[100, 270]]) }));
  assert.deepEqual(moved.map((c) => c.label), ['Image moved']);
});

test('nothing is drawn unless a page has a suspect, and pages without text are left alone', async () => {
  const log: string[] = [];
  const cards = await pagePictureCards(pairing([[1, 1], [2, 2]]),
    [page(1, [image(72, 234.5, 300, 187.5, 'a')]), page(2, [image(0, 0, 595, 842, 'scan-a')], '')],
    [page(1, [image(72, 334.5, 300, 187.5, 'a'), image(72, 600, 50, 50, 'c')]), page(2, [image(0, 0, 595, 842, 'scan-b')], '')], drawer({}, log));
  assert.deepEqual(log, []);
  assert.deepEqual(cards.map((c) => [c.label, c.type, c.contentType]), [['Image moved', 'Modified', 'Image'], ['Image added', 'Added', 'Image']]);
});

test('a removed image is located at its old page; a moved page\'s image cards at its new one', async () => {
  const cards = await pagePictureCards(pairing([[1, 1], [3, 2, true]]),
    [page(1, []), page(2, []), page(3, [image(72, 100, 50, 50, 'x'), image(200, 100, 50, 50, 'y')])],
    [page(1, []), page(2, [image(72, 300, 50, 50, 'x')])], drawer({}));
  assert.deepEqual(cards.map((c) => [c.label, c.location, c.oldLocation]), [
    ['Image removed', { kind: 'page', page: 3 }, undefined],
    ['Image moved', { kind: 'page', page: 2 }, { kind: 'page', page: 3 }],
  ]);
});

// ---------------------------------------------------------------- real PDFs

const key = (pair: string, side: 'old' | 'new') => new Uint8Array(readFileSync(new URL(`../../../../answer-key/pairs/${pair}/${side}.pdf`, import.meta.url)));

test('a PDF page drawn again at 150 dpi: an A4 page is 1240 x 1755', async () => {
  const reader = await openPageReader(key('pdf-06-image-swapped', 'old'), nodeEnvironment());
  try {
    const raster = await reader.draw(2, REDRAW_SCALE);
    assert.deepEqual([raster.width, raster.height, raster.data.length], [1240, 1755, 1240 * 1755 * 4]);
  } finally {
    await reader.close();
  }
});

test('the scale of a page is its own: a big page is drawn smaller (Stage 10 Part E2)', () => {
  // A0: 841 x 1189 mm, 2,384 x 3,370 points.
  const a0 = { ...page(1, []), width: 2384, height: 3370, toDrawn: [1, 0, 0, -1, 0, 3370] };
  assert.deepEqual(drawnSize72(a0), { width: 2384, height: 3370 });
  assert.equal(pageDrawScale(a0, REDRAW_SCALE), PAGE_DRAW_MAX / 3370);
  assert.ok(3370 * pageDrawScale(a0, REDRAW_SCALE) <= PAGE_DRAW_MAX);
  // A page that fits is drawn at 150 dpi, as it always was.
  assert.deepEqual(drawnSize72(page(1, [])), { width: 595, height: 842 });
  assert.equal(pageDrawScale(page(1, []), REDRAW_SCALE), REDRAW_SCALE);
});

test('the answer-key image pairs, read and matched in one run', async () => {
  const env = nodeEnvironment();
  const images = async (pair: string, side: 'old' | 'new') => (await readPdfPages(key(pair, side), env)).at(-1)!.images;
  const match = async (pair: string) => kinds(matchPageImages(await images(pair, 'old'), await images(pair, 'new')));
  assert.deepEqual(await match('pdf-16-image-added'), { ...NONE, added: 1 });
  assert.deepEqual(await match('pdf-17-image-moved'), { ...NONE, moved: 1 });
  assert.deepEqual(await match('pdf-18-image-resized'), { ...NONE, resized: 1 });
  assert.deepEqual(await match('pdf-19-image-recompressed'), { ...NONE, suspects: 1 });
  assert.deepEqual(await match('pdf-06-image-swapped'), { ...NONE, suspects: 1 });
  assert.deepEqual(await match('pdf-22-small-logo-swapped'), { ...NONE, suspects: 1 });
});
