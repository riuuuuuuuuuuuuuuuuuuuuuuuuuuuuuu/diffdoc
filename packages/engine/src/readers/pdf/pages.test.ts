// The PDF page-reading service (Stage 6 Part C1, SPEC Stage 6 decisions 132,
// 139, 142 and 143). By decision 139 these tests compare hashes, image lists
// and thumbnails made in the same run only; they never assert pixel or
// thumbnail values. The fixtures are built by tools/pdf-fixtures/make-page-fixtures.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf } from './fixture.ts';
import { PDFJS_VERSION, openPageReader, readPdfPages, type PageFingerprint } from './pages.ts';
import { loadPdfJs } from './read.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';

const FIXTURES = ['one-image', 'one-image-changed', 'shared-image', 'inline-image', 'image-mask', 'two-images', 'grey-jpeg', 'colour-jpeg', 'text-only', 'textless'] as const;
type Fixture = (typeof FIXTURES)[number];
const fixture = (name: Fixture) => new Uint8Array(readFileSync(new URL(`page-fixtures/${name}.pdf`, import.meta.url)));
const env = nodeEnvironment();

const read = new Map<Fixture, Promise<PageFingerprint[]>>();
const fast = (name: Fixture) => read.get(name) ?? (read.set(name, readPdfPages(fixture(name), env)), read.get(name)!);
const slow = (name: Fixture) => readPdfPages(fixture(name), env, { path: 'slow' });

test('every fixture is under 50 KB', () => {
  for (const name of FIXTURES) assert.ok(fixture(name).length < 50_000, name);
});

test('the fast path and the slow path give equal image hashes, image lists and thumbnails on every fixture (decision 142)', async () => {
  for (const name of FIXTURES) {
    const [a, b] = [await fast(name), await slow(name)];
    assert.equal(a.length, b.length, name);
    a.forEach((page, k) => {
      const other = b[k]!;
      assert.equal(other.slowPath, true, `${name} page ${page.number}: the slow path was asked for`);
      assert.deepEqual(page.images, other.images, `${name} page ${page.number}: images`);
      assert.deepEqual(page.thumbnail, other.thumbnail, `${name} page ${page.number}: thumbnail`);
      assert.deepEqual({ ...page, slowPath: true }, other, `${name} page ${page.number}: the whole fingerprint`);
    });
  }
});

test('the slow path is used for a shared image (from its second page on), an inline image, an image mask and two images; nowhere else', async () => {
  const used = async (name: Fixture) => (await fast(name)).map((p) => p.slowPath);
  assert.deepEqual(await used('shared-image'), [false, true, true]);
  assert.deepEqual(await used('inline-image'), [true]);
  assert.deepEqual(await used('image-mask'), [true]);
  assert.deepEqual(await used('two-images'), [true]);
  for (const name of ['one-image', 'one-image-changed', 'grey-jpeg', 'colour-jpeg', 'text-only', 'textless'] as const) {
    assert.ok((await used(name)).every((s) => !s), name);
  }
});

test('a changed image gets another hash; the same image gets the same hash, on any page, in any file of the run', async () => {
  const [one] = await fast('one-image');
  const [changed] = await fast('one-image-changed');
  assert.equal(one!.images.length, 1);
  assert.notEqual(one!.images[0]!.hash, changed!.images[0]!.hash);
  assert.notDeepEqual(one!.thumbnail, changed!.thumbnail);
  const shared = await fast('shared-image');
  for (const page of shared) assert.equal(page.images[0]!.hash, one!.images[0]!.hash, `shared page ${page.number}`);
  const [two] = await fast('two-images');
  assert.equal(two!.images[0]!.hash, one!.images[0]!.hash);
  assert.notEqual(two!.images[1]!.hash, one!.images[0]!.hash);
});

test('each image has its box on the drawn page (points from the top left) and its decoded size', async () => {
  // pdf.js stores image corners as Float16 where the runtime has Float16Array (Chromium, Node 24+), accurate to about 0.1 point.
  type Box = { x: number; y: number; width: number; height: number; pixelWidth?: number; pixelHeight?: number };
  const boxes = (name: string, got: readonly Box[], want: readonly Box[]) => {
    assert.equal(got.length, want.length, `${name}: number of boxes`);
    got.forEach((g, k) => {
      const w = want[k]!;
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        assert.ok(Math.abs(g[key] - w[key]) <= 0.5, `${name} box ${k} ${key}: got ${g[key]}, want ${w[key]} within 0.5 point`);
      }
      if (w.pixelWidth !== undefined) assert.deepEqual([g.pixelWidth, g.pixelHeight], [w.pixelWidth, w.pixelHeight], `${name} box ${k}: decoded size`);
    });
  };
  const [one] = await fast('one-image');
  boxes('one-image', one!.images, [{ x: 72, y: 200, width: 256, height: 192, pixelWidth: 64, pixelHeight: 48 }]);
  const [two] = await fast('two-images');
  boxes('two-images', two!.images, [{ x: 72, y: 200, width: 256, height: 192 }, { x: 400, y: 576, width: 96, height: 96 }]);
  const [mask] = await fast('image-mask');
  boxes('image-mask', mask!.images, [{ x: 72, y: 264, width: 128, height: 128, pixelWidth: 64, pixelHeight: 64 }]);
  const [inline] = await fast('inline-image');
  assert.deepEqual(inline!.images.map((i) => [i.pixelWidth, i.pixelHeight]), [[16, 16]]);
  const [scan] = await fast('grey-jpeg');
  boxes('grey-jpeg', scan!.images, [{ x: 0, y: 0, width: 400, height: 300, pixelWidth: 400, pixelHeight: 300 }]);
  assert.deepEqual([(await fast('text-only'))[0]!.images, (await fast('textless'))[0]!.images], [[], []]);
});

test('page size, text, text hash and a 32 x 32 thumbnail', async () => {
  const [first, second] = await fast('text-only');
  assert.deepEqual([first!.number, first!.width, first!.height, first!.rotation], [1, 612, 792, 0]);
  assert.equal(first!.text, 'Text only, first page. No pictures here.');
  assert.equal(second!.text, 'Text only, second page.');
  assert.notEqual(first!.textHash, second!.textHash);
  assert.equal(first!.thumbnail.length, 32 * 32);
  const [blank] = await fast('textless');
  assert.equal(blank!.text, '');
  assert.equal(blank!.textHash, (await fast('grey-jpeg'))[0]!.textHash, 'two pages without text have the same text hash');
});

test('header and footer lines are left out of the text, and their rectangles kept (decisions 75, 76)', async () => {
  const pages = await readPdfPages(buildPdf({ pages: [1, 2, 3].map((n) => ({ texts: [
    { text: 'Quarterly report', x: 72, y: 760 },
    { text: `Body text of page ${n}.`, x: 72, y: 600 },
    { text: `Page ${n} of 3`, x: 280, y: 30, size: 10 },
  ] })) }), env);
  assert.deepEqual(pages.map((p) => p.text), ['Body text of page 1.', 'Body text of page 2.', 'Body text of page 3.']);
  for (const page of pages) {
    assert.deepEqual(page.bands.map((b) => b.kind), ['header', 'footer']);
    const footer = page.bands[1]!;
    assert.equal(footer.x, 280);
    assert.ok(Math.abs(footer.y - (30 - 3)) < 1e-9 && Math.abs(footer.height - 13) < 1e-9, JSON.stringify(footer));
  }
  // The shared-image fixture's one line repeats in the header band on all three pages.
  assert.deepEqual((await fast('shared-image')).map((p) => [p.text, p.bands.length]), [['', 1], ['', 1], ['', 1]]);
});

test('reading again in the same run gives the same fingerprints', async () => {
  for (const name of ['shared-image', 'grey-jpeg', 'text-only'] as const) assert.deepEqual(await readPdfPages(fixture(name), env), await fast(name), name);
});

test('both files of a pair are opened with the same options, so the same decoder path (decision 142)', async () => {
  const [a, b] = [await openPageReader(fixture('one-image'), env), await openPageReader(fixture('grey-jpeg'), env)];
  try {
    assert.equal(a.optionsKey, b.optionsKey);
    const options = JSON.parse(a.optionsKey) as Record<string, unknown>;
    assert.equal(options.isOffscreenCanvasSupported, false);
    assert.equal(options.useWasm, false);
    assert.equal(options.disableFontFace, true);
    assert.ok(!('data' in options));
  } finally {
    await a.close();
    await b.close();
  }
});

test('a locked file and a file over the page limit are refused before any page is read', async () => {
  const hex = (n: number, seed: number) => Array.from({ length: n }, (_, k) => ((k * 37 + seed) & 0xff).toString(16).padStart(2, '0')).join('');
  const locked = buildPdf({
    pages: [{ texts: [{ text: 'Locked.', x: 72, y: 700 }] }],
    objects: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <${hex(32, 11)}> /U <${hex(32, 29)}> >>`],
    trailerExtra: `/Encrypt 7 0 R /ID [<${hex(16, 3)}> <${hex(16, 3)}>]`,
  });
  const long = buildPdf({ pages: Array.from({ length: LIMITS.documentPages + 1 }, () => ({ texts: [] })) });
  for (const [bytes, message] of [[locked, MESSAGES.passwordProtected], [long, MESSAGES.tooManyPages(LIMITS.documentPages + 1)]] as const) {
    await assert.rejects(readPdfPages(bytes, env), (e: unknown) => e instanceof ReadRefusal && e.refusal === message);
  }
});

test('a cancelled read stops between pages', async () => {
  const controller = new AbortController();
  const seen: number[] = [];
  await assert.rejects(readPdfPages(fixture('shared-image'), env, {
    signal: controller.signal,
    onPage: (n) => { seen.push(n); if (n === 1) controller.abort(); },
  }), { name: 'AbortError' });
  assert.deepEqual(seen, [1]);
});

// ---------------------------------------------------------------- what decision 142 relies on

test('pdfjs-dist is pinned exactly to the version the fast path was checked against', async () => {
  const engine = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  assert.equal(engine.dependencies['pdfjs-dist'], PDFJS_VERSION, 'no caret or range in packages/engine/package.json');
  assert.equal((await loadPdfJs()).version, PDFJS_VERSION, 'the installed pdf.js');
});

/**
 * pdf.js's internal names (not public API). If this test fails after a pdf.js
 * update, the fast path cannot be trusted: re-check SPEC Stage 6 decision 142.
 */
test('pdf.js internals: image ids start with img_, mask ids with mask_, shared images with g_, and a drawing records one box per image', async () => {
  const pdfjs = await loadPdfJs();
  const draw = async (name: Fixture, pageNumber: number) => {
    const task = pdfjs.getDocument({ data: fixture(name), useWasm: false, isOffscreenCanvasSupported: false, verbosity: 0, standardFontDataUrl: env.assets!.standardFontDataUrl });
    const doc = await task.promise;
    try {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const factory = doc.canvasFactory as { create(w: number, h: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }; destroy(entry: object): void };
      const canvas = factory.create(viewport.width, viewport.height);
      const operators = await page.getOperatorList();
      await page.render({ canvas: canvas.canvas, canvasContext: canvas.context, viewport, recordImages: true }).promise;
      const ids = [...page.objs].map(([id]) => String(id));
      const boxes = (page.imageCoordinates as ArrayLike<number> | null)?.length ?? 0;
      const named = operators.argsArray.flatMap((args: unknown) => (Array.isArray(args) && typeof args[0] === 'string' ? [args[0]] : Array.isArray(args) && typeof args[0]?.data === 'string' ? [args[0].data as string] : []));
      factory.destroy(canvas);
      return { ids, boxes: boxes / 6, named };
    } finally {
      await task.destroy();
    }
  };
  const one = await draw('one-image', 1);
  assert.ok(one.ids.length >= 1 && one.ids.every((id) => id.startsWith('img_')), `one image: ${one.ids}`);
  assert.equal(one.boxes, 1);
  const mask = await draw('image-mask', 1);
  assert.ok(mask.ids.some((id) => id.startsWith('mask_')), `mask: ${mask.ids}`);
  assert.equal(mask.boxes, 0, 'a mask records no box');
  assert.ok(mask.named.some((id) => id.startsWith('mask_')), 'the operator list names the mask by id');
  const shared = await draw('shared-image', 2);
  assert.ok(shared.named.some((id) => id.startsWith('g_')), `shared, page 2: ${shared.named}`);
});
