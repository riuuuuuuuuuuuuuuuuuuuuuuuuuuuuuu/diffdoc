// The PDF page-reading service (Stage 6 Part C1, SPEC Stage 6 decisions 131,
// 132, 139, 142 and 143). It runs in the comparison worker and its page
// workers (Chromium), and in Node tests.
//
// Each page is drawn once at 72 dpi with pdf.js's `recordImages`, and read
// into a fingerprint: its size, its text (header and footer bands left out,
// decisions 75 and 76), a 32 x 32 grey thumbnail of the drawing, and its
// images (place on the drawn page, decoded size, a fast hash of the decoded
// pixels). Then the page is cleaned up and its canvas set to 0 x 0; no pixels
// are kept (decision 132).
//
// Where the images come from (decision 142):
// - The fast path: the images pdf.js decoded for the drawing, from
//   `page.objs`, placed by the boxes the drawing recorded
//   (`page.imageCoordinates`). Used only when every object is an image with
//   pdf.js's local id prefix `img_` and there is exactly one box per image.
//   A page with more than one image also takes the slow path: the boxes come
//   in drawing order and the objects in the order pdf.js resolved them, so
//   they cannot be matched one to one.
// - The slow path: `page.getOperatorList` (a second decode of every image),
//   which names every image in drawing order, including images shared across
//   pages (`g_` ids, pdf.js's common objects), inline images and image masks
//   (a mask's data is an id into `page.objs`, `mask_`; it is looked up, never
//   hashed as if it were pixels). Always correct, about twice as slow on scans.
// The id prefixes are pdf.js internals, so pdfjs-dist is pinned exactly and
// `pages.test.ts` fails if they change.
//
// Both files of a pair must be read with the same options and so the same
// decoder path (decision 142): `optionsKey` names them, and the worker pool
// refuses to mix keys.

import type { Raster } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal, unsafe } from '../refusal.ts';
import { FetchBinaryDataFactory, NoFilterFactory, OffscreenCanvasFactory } from './factories.ts';
import { drawGrey, drawRgba, greyOf, cappedScale, type CanvasFactory, type GreyPage } from './draw.ts';
import { hash64, hashText, seedOf } from './hash.ts';
import { splitHeadersFooters } from './layout.ts';
import { DATA_LOST, groupLines, listenForWarnings, loadPdfJs, mergeStarts, refusalFor, startingLetters, textItems, type Item, type PdfPageText } from './read.ts';
import { itemsOfWords, OCR_DPI, wordsOfScannedPage, type ReadScan } from './ocr.ts';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

export type { GreyPage } from './draw.ts';

/** The pdf.js version the fast path was checked against (decision 142). */
export const PDFJS_VERSION = '6.4.299';

/** Thumbnail side, in cells (decision 132). */
export const THUMBNAIL_SIZE = 32;

/** Where pdf.js finds its standard fonts and its no-WebAssembly fallbacks: folder URLs ending with "/". */
export interface PdfAssets {
  readonly standardFontDataUrl: string;
  readonly wasmUrl: string;
}

export interface PageEnvironment {
  /** Absent: pdf.js finds no standard fonts or fallbacks (text is read the same; drawings use its fallback font). */
  readonly assets?: PdfAssets;
  /** In a browser worker, the three factories of decision 131. In Node, absent: pdf.js uses its own. */
  readonly factories?: {
    readonly CanvasFactory: typeof OffscreenCanvasFactory;
    readonly FilterFactory: typeof NoFilterFactory;
    readonly BinaryDataFactory: typeof FetchBinaryDataFactory;
  };
}

/**
 * The environment inside a browser worker. `assetBase` is the site's folder
 * of pdf.js files ("https://example.org/pdfjs/"), which holds `standard_fonts/`
 * and the two fallbacks in `wasm/` (copied there by the web build).
 */
export function browserEnvironment(assetBase: string): PageEnvironment {
  return {
    assets: { standardFontDataUrl: `${assetBase}standard_fonts/`, wasmUrl: `${assetBase}wasm/` },
    factories: { CanvasFactory: OffscreenCanvasFactory, FilterFactory: NoFilterFactory, BinaryDataFactory: FetchBinaryDataFactory },
  };
}

/** One image drawn on a page. */
export interface PageImage {
  /** Its box on the page as drawn at 72 dpi, in points from the drawn page's top left, to 0.1 pt. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The decoded image, in pixels. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** Fast 64-bit hash of the decoded pixels (decision 143). Compared only within one run. */
  readonly hash: string;
}

/** What reading one page gives, before the steps that need every page (bullets, headers and footers). */
export interface PageRead {
  /** Counted from 1. */
  readonly number: number;
  /** Points, as the page is stored. */
  readonly width: number;
  readonly height: number;
  /** /Rotate, in degrees, kept as it is (decision 70). */
  readonly rotation: number;
  /**
   * pdf.js's viewport transform at 72 dpi: a point (x, y) as the page is stored is drawn at
   * (t[0] x + t[2] y + t[4], t[1] x + t[3] y + t[5]), in points from the drawn page's top left. Places the header
   * and footer lines on the drawing (Part E, decision 147), whatever the page's rotation and origin.
   */
  readonly toDrawn: readonly number[];
  readonly items: readonly Item[];
  /**
   * The words of a page that was read from a scan (Stage 7 Part C2b, Part E): the page had no
   * text of its own, so it was drawn at 300 dpi in grey and read. They are kept apart from
   * `items`, so the page's own text (and with it the page's picture key) stays what it was: a
   * page read from a scan gives text cards only, never an Image changed card for its own picture.
   */
  readonly scannedItems?: readonly Item[];
  /** Grey, row by row, THUMBNAIL_SIZE x THUMBNAIL_SIZE: each cell the average of its part of the drawn page. */
  readonly thumbnail: Uint8Array;
  readonly images: readonly PageImage[];
  /** The images came from the operator list (decision 142). */
  readonly slowPath: boolean;
  /** The largest decoded image, in bytes as the renderer holds it; chooses the worker count (decision 144). */
  readonly largestImageBytes: number;
}

/** A header or footer line's rectangle, kept for the picture comparison (decision 134, Part E). */
export interface BandRect {
  readonly kind: 'header' | 'footer';
  /** Points, as the page is stored (origin bottom left): from 0.3 of the font size below the baseline to the font size above it. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PageFingerprint {
  readonly number: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  /** As PageRead.toDrawn. */
  readonly toDrawn: readonly number[];
  /** The page's words without its header and footer lines, single-spaced. */
  readonly text: string;
  readonly textHash: string;
  readonly bands: readonly BandRect[];
  readonly thumbnail: Uint8Array;
  readonly images: readonly PageImage[];
  readonly slowPath: boolean;
  /** The words of a page that was read from a scan (Stage 7 Part C2b), when it was. */
  readonly scannedItems?: readonly Item[];
}

export type ImagePath = 'auto' | 'slow';

/**
 * A page drawn for the views and for the picture comparison: the pixels, and whether the page was
 * drawn smaller than its full size (the cap of Stage 10 Part E2, plan decision 11). The page view
 * says so when it is (MESSAGES.pageDrawnSmaller).
 */
export interface DrawnPage {
  readonly raster: Raster;
  /** The page was drawn smaller than the wanted scale, because its longer side would be over PAGE_DRAW_MAX pixels. */
  readonly smaller: boolean;
}

export interface PageReader {
  readonly pageCount: number;
  /** Names the options the file was opened with; equal keys read with the same decoder path. */
  readonly optionsKey: string;
  /** `path` 'slow' is for tests: the operator list even where the fast path would do. */
  read(page: number, path?: ImagePath): Promise<PageRead>;
  /**
   * The page drawn again at `scale` (decision 132's 150 dpi redraw, Part D), as RGBA. Nothing is kept: the
   * canvas is let go and the page cleaned up before it returns.
   *
   * This is the page as pdf.js draws it, at the scale asked for. The reading of a scanned page draws at
   * 300 dpi this way (decision 9), and the cap of Stage 10 Part E2 does not touch it.
   */
  draw(page: number, scale: number): Promise<Raster>;
  /**
   * The page drawn again at `scale` for the views and for the picture comparison, with the cap of
   * Stage 10 Part E2 (plan decision 11): the longer side of the drawing is at most PAGE_DRAW_MAX
   * pixels, so a page bigger than that is drawn smaller.
   */
  drawCapped(page: number, scale: number): Promise<DrawnPage>;
  /**
   * The pages that have no text of their own (decision 2): the scanned pages. Only the text is asked of
   * each page: no drawing, no fingerprint (Stage 7 Part E follow-up: this quick pass finds the count of
   * the scanned pages, so the reading can overlap the reading of the pages).
   */
  textlessPages(): Promise<readonly number[]>;
  close(): Promise<void>;
}

/** Decision 65's options as decision 131 changes them, without the data. */
function documentOptions(env: PageEnvironment) {
  return {
    useWasm: false,
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    isOffscreenCanvasSupported: false,
    verbosity: 1, // warnings: how pdf.js says it skipped data, refused as the text reader does (decision 72, readPage)
    ...(env.assets ? { standardFontDataUrl: env.assets.standardFontDataUrl, wasmUrl: env.assets.wasmUrl } : {}),
    ...env.factories,
  };
}

const optionsKeyOf = (options: ReturnType<typeof documentOptions>) =>
  JSON.stringify(options, (_, v: unknown) => (typeof v === 'function' ? `[${v.name}]` : v));

/** pdf.js's own failures are refusals (password, damaged); anything else is an engine failure. */
const PDFJS_ERRORS = new Set(['PasswordException', 'InvalidPDFException', 'FormatError', 'XRefParseException']);
function pdfFailure(error: unknown): unknown {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  return typeof name === 'string' && PDFJS_ERRORS.has(name) ? refusalFor(error) : error;
}

type PdfJs = Awaited<ReturnType<typeof loadPdfJs>>;

export interface OpenOptions {
  /**
   * The bytes are handed to pdf.js, which takes their buffer (it is detached here). Only for bytes nobody needs
   * afterwards, such as a file a page worker was sent. Otherwise pdf.js gets a copy.
   */
  readonly take?: boolean;
  /**
   * Reads a picture of a scanned page (Stage 7 Part C2b): the pool's one engine, which reads one
   * page at a time. Without it, a page with no text of its own is left alone, as it always was.
   */
  readonly readScan?: ReadScan;
}

export async function openPageReader(bytes: Uint8Array, env: PageEnvironment, open: OpenOptions = {}): Promise<PageReader> {
  const pdfjs = await loadPdfJs();
  if (pdfjs.version !== PDFJS_VERSION) {
    throw new Error(`pdf.js ${pdfjs.version} is not the pinned ${PDFJS_VERSION}: check SPEC Stage 6 decision 142 before using it`);
  }
  const options = documentOptions(env);
  // What pdf.js says while opening the file does not concern any page: the text reader ignores it too.
  const warnings = listenForWarnings();
  const task = pdfjs.getDocument({ data: open.take ? bytes : bytes.slice(), ...options }); // pdf.js takes the buffer it is given
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
    if (doc.numPages > LIMITS.documentPages) throw new ReadRefusal(MESSAGES.tooManyPages(doc.numPages));
  } catch (error) {
    await task.destroy();
    throw error instanceof ReadRefusal ? error : refusalFor(error);
  } finally {
    warnings.stop();
  }
  return {
    pageCount: doc.numPages,
    optionsKey: optionsKeyOf(options),
    read: (page, path = 'auto') => readPage(pdfjs, doc, page, path, open.readScan).catch((error: unknown) => { throw pdfFailure(error); }),
    draw: (page, scale) => drawPage(pdfjs, doc, page, scale).catch((error: unknown) => { throw pdfFailure(error); }),
    drawCapped: (page, scale) => drawCappedPage(pdfjs, doc, page, scale).catch((error: unknown) => { throw pdfFailure(error); }),
    textlessPages: () => textlessPages(pdfjs, doc).catch((error: unknown) => { throw pdfFailure(error); }),
    close: () => task.destroy(),
  };
}

// ---------------------------------------------------------------- one page

/**
 * A warning that pdf.js skipped data (DATA_LOST, as the text reader reads it). Not one about a task we ended: pdf.js
 * says "ignoring errors during ... Worker task was terminated" when a document is closed while its text is read,
 * which in one thread can reach another port's page (Node tests; a browser without nested workers).
 */
export const damaged = (warning: string) => DATA_LOST.test(warning) && !/Worker task was terminated/.test(warning);

/**
 * One page. Decision 72 as the text reader applies it: a warning that pdf.js skipped data, while the page is opened
 * and its text read, refuses the file (MESSAGES.unsafe). Warnings while it is drawn are not looked at, as the text
 * reader never draws, and are not printed. pdf.js's warnings come only through console.warn, one per thread: a page
 * worker reads one page at a time, so they are that page's own. (Several ports in one thread, as in a browser
 * without nested workers, share them: a damage warning still refuses the pair, but may name the other file.)
 */
async function readPage(pdfjs: PdfJs, doc: PDFDocumentProxy, number: number, path: ImagePath, readScan?: ReadScan): Promise<PageRead> {
  const warnings = listenForWarnings();
  try {
    return await readPageListened(pdfjs, doc, number, path, warnings, readScan);
  } finally {
    warnings.stop();
  }
}

async function readPageListened(pdfjs: PdfJs, doc: PDFDocumentProxy, number: number, path: ImagePath, warnings: { take(): string[] }, readScan?: ReadScan): Promise<PageRead> {
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale: 1 });
  const width = Math.max(1, Math.ceil(viewport.width));
  const height = Math.max(1, Math.ceil(viewport.height));
  const factory = doc.canvasFactory as CanvasFactory;
  const canvas = factory.create(width, height);
  const annotationMode = pdfjs.AnnotationMode.DISABLE; // annotations are never read (decision 131)
  try {
    const items = await textItems(page);
    if (warnings.take().some(damaged)) throw unsafe();
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
    // A page with no text of its own is a scan (decision 2): it is drawn at 300 dpi in grey and
    // read (Stage 7 Part C2b). The picture is let go as soon as it has been read.
    let scannedItems: readonly Item[] | undefined;
    if (!items.length && readScan) {
      const read = await wordsOfScannedPage(
        y1 - y0,
        async (turn) => {
          const rotation = turn ? (page.rotate + turn) % 360 : undefined;
          const grey = await drawGrey(page, factory, OCR_DPI, pdfjs.AnnotationMode.DISABLE, rotation);
          // The height of the picture, in points: the words are turned over in it.
          return { grey, height: turn ? page.getViewport({ scale: 1, rotation }).height : y1 - y0 };
        },
        readScan,
      );
      scannedItems = itemsOfWords(read.words, read.height);
    }
    // The slow path asked for: operator list first, then the drawing, as decision 142 describes it.
    const listed = path === 'slow' ? await listedImages(pdfjs, page, annotationMode) : undefined;
    page.imageCoordinates = null; // pdf.js records boxes only on a page's first recorded drawing
    await page.render({ canvas: canvas.canvas as unknown as HTMLCanvasElement, canvasContext: canvas.context as unknown as CanvasRenderingContext2D, viewport, annotationMode, recordImages: true }).promise;
    const thumbnail = thumbnailOf(canvas.context.getImageData(0, 0, width, height).data, width, height);
    const boxes = boxesOf(page.imageCoordinates as ArrayLike<number> | null, width, height);
    const fast = listed ? undefined : await drawnImages(page, boxes);
    const found = fast ?? placed(listed ?? await listedImages(pdfjs, page, annotationMode), boxes, viewport.transform);
    const images: PageImage[] = [];
    let largestImageBytes = 0;
    for (const { box, image } of await hashAll(found)) {
      if (!image) continue;
      largestImageBytes = Math.max(largestImageBytes, image.bytes);
      images.push({ ...box, pixelWidth: image.width, pixelHeight: image.height, hash: image.hash });
    }
    return {
      number, width: x1 - x0, height: y1 - y0, rotation: page.rotate, toDrawn: [...viewport.transform], items, thumbnail, images, slowPath: !fast, largestImageBytes,
      ...(scannedItems ? { scannedItems } : {}),
    };
  } finally {
    factory.destroy(canvas);
    page.cleanup();
  }
}

/**
 * The pages that have no text of their own (decision 2): the scanned pages.
 *
 * The quick pass of Stage 7 Part E follow-up: only the text is asked of each page, so the count of
 * the scanned pages is known before the pages are read and the reading of the scans can overlap the
 * reading of the pages (as it did in Part C2b). Nothing is drawn and no fingerprint is made here.
 * Measured on a 300-page text PDF (Node 22): 1.8 s against 29.6 s for the full reading of the pages.
 */
async function textlessPages(pdfjs: PdfJs, doc: PDFDocumentProxy): Promise<readonly number[]> {
  const warnings = listenForWarnings();
  const out: number[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      try {
        const items = await textItems(page);
        if (!items.length) out.push(n);
      } finally {
        page.cleanup();
      }
    }
    // The warnings of the quick pass are not judged here: the reading of the pages reads the text
    // again and judges them then (decision 72).
    warnings.take();
    return out;
  } finally {
    warnings.stop();
  }
}

/**
 * One page drawn at `scale`, read back as RGBA; annotations are never drawn (decision 131). The page was read before
 * (readPage applied decision 72 to it), and warnings while drawing are not looked at or printed, as there.
 *
 * This is the drawing without the cap of Stage 10 Part E2 (plan decision 11): the reading of a
 * scanned page draws at 300 dpi this way (decision 9).
 */
async function drawPage(pdfjs: PdfJs, doc: PDFDocumentProxy, number: number, scale: number): Promise<Raster> {
  const warnings = listenForWarnings();
  try {
    return (await drawPageListened(pdfjs, doc, number, scale, false)).raster;
  } finally {
    warnings.stop();
  }
}

/**
 * The page drawn for the views and for the picture comparison, with the cap of Stage 10 Part E2
 * (plan decision 11): the page is drawn smaller when its longer side would be over PAGE_DRAW_MAX
 * pixels, and the drawing says so, so the page view can tell the user (MESSAGES.pageDrawnSmaller).
 * The reading of a scanned page draws at 300 dpi without the cap (decision 9).
 */
async function drawCappedPage(pdfjs: PdfJs, doc: PDFDocumentProxy, number: number, scale: number): Promise<DrawnPage> {
  const warnings = listenForWarnings();
  try {
    return await drawPageListened(pdfjs, doc, number, scale, true);
  } finally {
    warnings.stop();
  }
}

async function drawPageListened(pdfjs: PdfJs, doc: PDFDocumentProxy, number: number, scale: number, capped: boolean): Promise<DrawnPage> {
  const page = await doc.getPage(number);
  const factory = doc.canvasFactory as CanvasFactory;
  try {
    if (!capped) return { raster: await drawRgba(page, factory, scale, pdfjs.AnnotationMode.DISABLE), smaller: false };
    // The page as it is drawn at 72 dpi, so the cap can be applied to it.
    const at72 = page.getViewport({ scale: 1 });
    const used = cappedScale(at72.width, at72.height, scale);
    return { raster: await drawRgba(page, factory, used, pdfjs.AnnotationMode.DISABLE), smaller: used < scale };
  } finally {
    page.cleanup();
  }
}

/**
 * One page drawn at `dpi` and turned into grey (Stage 7 Part C, step C1: the reading of a
 * scanned page). The page is drawn the way drawPage draws it, at `dpi / 72`, and the pixels are
 * the drawing's luma. Nothing is kept: the caller reads the words and lets the picture go.
 */
export async function drawPageGrey(reader: PageReader, page: number, dpi: number): Promise<GreyPage> {
  return greyOf(await reader.draw(page, dpi / 72));
}

/** A 32 x 32 grey thumbnail of an RGBA drawing: each cell the rounded average of its pixels' luma. */
export function thumbnailOf(rgba: ArrayLike<number>, width: number, height: number, n = THUMBNAIL_SIZE): Uint8Array {
  const cellOf = new Uint16Array(width);
  const across = new Float64Array(n);
  for (let x = 0; x < width; x++) {
    cellOf[x] = Math.min(n - 1, Math.floor((x * n) / width));
    across[cellOf[x]!]!++;
  }
  const sums = new Float64Array(n * n);
  const counts = new Float64Array(n * n);
  const row = new Float64Array(n);
  for (let y = 0; y < height; y++) {
    const base = Math.min(n - 1, Math.floor((y * n) / height)) * n;
    row.fill(0);
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) row[cellOf[x]!]! += 299 * rgba[i]! + 587 * rgba[i + 1]! + 114 * rgba[i + 2]!;
    for (let c = 0; c < n; c++) {
      sums[base + c]! += row[c]!;
      counts[base + c]! += across[c]!;
    }
  }
  return Uint8Array.from(sums, (s, k) => (counts[k] ? Math.round(s / (1000 * counts[k]!)) : 255));
}

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const tenth = (v: number) => Math.round(v * 10) / 10;
const boxOfCorners = (xs: readonly number[], ys: readonly number[]): Box => {
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: tenth(left), y: tenth(top), width: tenth(Math.max(...xs) - left), height: tenth(Math.max(...ys) - top) };
};

/**
 * The boxes pdf.js recorded while drawing, one per drawn image, in drawing
 * order: three corners of a parallelogram, each a fraction of the canvas size.
 */
export function boxesOf(coords: ArrayLike<number> | null, width: number, height: number): Box[] {
  const boxes: Box[] = [];
  if (!coords) return boxes;
  for (let k = 0; k + 5 < coords.length; k += 6) {
    const [ax, ay, bx, by, cx, cy] = Array.from({ length: 6 }, (_, j) => coords[k + j]! * (j % 2 ? height : width)) as [number, number, number, number, number, number];
    boxes.push(boxOfCorners([ax, bx, cx, bx + cx - ax], [ay, by, cy, by + cy - ay]));
  }
  return boxes;
}

/** An image to hash: the pdf.js object (or a promise of it) and its box. */
interface Found { readonly box: Box; readonly object: Promise<unknown> }

/** The fast path: the drawing's own decoded images, or undefined when anything does not match (decision 142). */
function drawnImages(page: PDFPageProxy, boxes: readonly Box[]): Found[] | undefined {
  const objects = [...page.objs] as [string, unknown][];
  if (objects.length !== boxes.length || objects.length > 1) return undefined;
  if (!objects.every(([id, object]) => id.startsWith('img_') && isImage(object))) return undefined;
  return objects.map(([, object], k) => ({ box: boxes[k]!, object: Promise.resolve(object) }));
}

const isImage = (o: unknown): o is ImageObject =>
  typeof o === 'object' && o !== null && typeof (o as ImageObject).width === 'number' && typeof (o as ImageObject).height === 'number' &&
  (ArrayBuffer.isView((o as ImageObject).data) || typeof (o as ImageObject).bitmap === 'object');

/** An image as pdf.js holds it after decoding: pixels in `data` (with a `kind`), or a browser `bitmap`. */
interface ImageObject {
  readonly width: number;
  readonly height: number;
  readonly kind?: number;
  readonly data?: ArrayBufferView;
  readonly bitmap?: VideoFrame | ImageBitmap;
}

/** An image placed by the operator list: its object, its matrix on the page, and whether drawing it records a box. */
interface Listed { readonly object: Promise<unknown>; readonly matrix: readonly number[]; readonly records: boolean }

type Matrix = readonly [number, number, number, number, number, number];
const multiply = (m: Matrix, n: readonly number[]): Matrix => [
  m[0] * n[0]! + m[2] * n[1]!, m[1] * n[0]! + m[3] * n[1]!,
  m[0] * n[2]! + m[2] * n[3]!, m[1] * n[2]! + m[3] * n[3]!,
  m[0] * n[4]! + m[2] * n[5]! + m[4], m[1] * n[4]! + m[3] * n[5]! + m[5],
];

/** The object an image operator names: by id ("g_" ids are pdf.js's document-wide objects), or the data itself. */
function objectOf(page: PDFPageProxy, data: unknown, fallback: unknown): Promise<unknown> {
  if (typeof data !== 'string') return Promise.resolve(fallback);
  const store = data.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => { store.get(data, resolve); });
}

/**
 * The slow path: every image the operator list paints, in drawing order, with
 * its matrix (the current transform through save, restore, transform and form
 * matrices). Solid-colour masks are fills, not images, and are left out.
 */
async function listedImages(pdfjs: PdfJs, page: PDFPageProxy, annotationMode: number): Promise<Listed[]> {
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode });
  const O = pdfjs.OPS;
  const out: Listed[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const add = (object: Promise<unknown>, matrix: readonly number[], records: boolean) => out.push({ object, matrix: multiply(ctm, matrix), records });
  const unit = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = (argsArray[i] ?? []) as unknown[];
    if (fn === O.save || fn === O.beginGroup) stack.push(ctm);
    else if (fn === O.restore || fn === O.endGroup) ctm = stack.pop() ?? ctm;
    else if (fn === O.transform) ctm = multiply(ctm, args as number[]);
    else if (fn === O.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(args[0])) ctm = multiply(ctm, args[0] as number[]); }
    else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === O.paintImageXObject) add(objectOf(page, args[0], undefined), unit, true);
    else if (fn === O.paintInlineImageXObject) add(Promise.resolve(args[0]), unit, true);
    else if (fn === O.paintImageXObjectRepeat) {
      const [id, sx, sy, positions] = args as [string, number, number, number[]];
      const object = objectOf(page, id, undefined);
      for (let k = 0; k + 1 < positions.length; k += 2) add(object, [sx, 0, 0, sy, positions[k]!, positions[k + 1]!], false);
    } else if (fn === O.paintInlineImageXObjectGroup) {
      const [image, map] = args as [unknown, { transform: number[] }[]];
      for (const entry of map) add(Promise.resolve(image), entry.transform, false);
    } else if (fn === O.paintImageMaskXObject) {
      const mask = args[0] as { data: unknown };
      add(objectOf(page, mask.data, mask), unit, false);
    } else if (fn === O.paintImageMaskXObjectRepeat) {
      const [mask, sx, kx, ky, sy, positions] = args as [{ data: unknown }, number, number, number, number, number[]];
      const object = objectOf(page, mask.data, mask);
      for (let k = 0; k + 1 < positions.length; k += 2) add(object, [sx, kx, ky, sy, positions[k]!, positions[k + 1]!], false);
    } else if (fn === O.paintImageMaskXObjectGroup) {
      for (const mask of args[0] as { data: unknown; transform: number[] }[]) add(objectOf(page, mask.data, mask), mask.transform, false);
    }
  }
  return out;
}

/**
 * Each listed image's box: the drawing's recorded box when every recording
 * operator recorded one (the same boxes as the fast path), otherwise its
 * matrix's unit square on the drawn page.
 */
function placed(listed: readonly Listed[], boxes: readonly Box[], viewport: readonly number[]): Found[] {
  const recorded = listed.filter((l) => l.records).length === boxes.length;
  let next = 0;
  return listed.map((l) => {
    if (recorded && l.records) return { box: boxes[next++]!, object: l.object };
    const m = multiply(viewport as unknown as Matrix, l.matrix);
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => [m[0] * u! + m[2] * v! + m[4], m[1] * u! + m[3] * v! + m[5]] as const);
    return { box: boxOfCorners(corners.map((c) => c[0]), corners.map((c) => c[1])), object: l.object };
  });
}

/** VideoFrame pixel formats, numbered for the hash seed. */
const FRAME_FORMATS = ['I420', 'I420A', 'I422', 'I422A', 'I444', 'I444A', 'NV12', 'RGBA', 'RGBX', 'BGRA', 'BGRX'];
/** pdf.js gives a mask no kind; any number its ImageKind does not use. */
const MASK_KIND = 9;

interface Hashed { readonly width: number; readonly height: number; readonly hash: string; readonly bytes: number }

/** Hashes each distinct object once; an object that is not an image (a failed decode) gives none. */
async function hashAll(found: readonly Found[]): Promise<{ box: Box; image: Hashed | undefined }[]> {
  const done = new Map<unknown, Promise<Hashed | undefined>>();
  const out: { box: Box; image: Hashed | undefined }[] = [];
  for (const { box, object } of found) {
    const o = await object;
    if (!done.has(o)) done.set(o, isImage(o) ? hashImage(o) : Promise.resolve(undefined));
    out.push({ box, image: await done.get(o)! });
  }
  return out;
}

/**
 * The fast hash of an image's decoded pixels, seeded with its size and kind.
 * - Pixels in `data` (pdf.js's own decoders; every image in Node): hashed as they are.
 * - A VideoFrame (the browser's JPEG decoder, used for colour JPEGs): its own
 *   planes, copied with `copyTo` (no canvas, decision 144's numbers).
 * - Any other bitmap: drawn into a canvas and read back as RGBA.
 */
async function hashImage(image: ImageObject): Promise<Hashed> {
  const { width, height } = image;
  if (image.data) {
    const bytes = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
    return { width, height, bytes: bytes.byteLength, hash: hash64(bytes, seedOf(width, height, image.kind ?? MASK_KIND)) };
  }
  const bitmap = image.bitmap!;
  if (typeof VideoFrame !== 'undefined' && bitmap instanceof VideoFrame && bitmap.format) {
    const planes = new Uint8Array(bitmap.allocationSize());
    await bitmap.copyTo(planes);
    const format = FRAME_FORMATS.indexOf(bitmap.format);
    return { width, height, bytes: width * height * 4, hash: hash64(planes, seedOf(width, height, 100 + (format < 0 ? 99 : format))) };
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const rgba = context.getImageData(0, 0, width, height).data;
  canvas.width = 0;
  canvas.height = 0;
  return { width, height, bytes: rgba.byteLength, hash: hash64(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength), seedOf(width, height, 200)) };
}

// ---------------------------------------------------------------- every page

/**
 * The fingerprints of a file's pages, from every page read, in page order.
 * Lines are grouped once every page is read (a letter bullet counts by how
 * often it starts a line in the whole file, decision 88), and the header and
 * footer lines are found across the pages (decision 75) and left out of the
 * text (decision 76); their rectangles are kept.
 */
export function pageFingerprints(reads: readonly PageRead[]): PageFingerprint[] {
  const starts = new Map<string, number[]>();
  for (const read of reads) mergeStarts(starts, startingLetters(read.items));
  const pages: PdfPageText[] = reads.map((r) => ({ number: r.number, width: r.width, height: r.height, rotation: r.rotation, lines: groupLines(r.items, starts) }));
  const { body, bands } = splitHeadersFooters(pages);
  return reads.map((read, k) => {
    const text = body[k]!.map((line) => line.text).join(' ').replace(/\s+/g, ' ').trim();
    const rects: BandRect[] = bands.flatMap((band) => (band.lines.get(read.number) ?? []).map((line) => ({
      kind: band.kind, x: line.x, y: line.baseline - 0.3 * line.fontSize, width: line.width, height: 1.3 * line.fontSize,
    })));
    return {
      number: read.number, width: read.width, height: read.height, rotation: read.rotation, toDrawn: read.toDrawn,
      text, textHash: hashText(text), bands: rects, thumbnail: read.thumbnail, images: read.images, slowPath: read.slowPath,
      // The words of a page that was read from a scan (Stage 7 Part C2b): they are the page's text.
      ...(read.scannedItems ? { scannedItems: read.scannedItems } : {}),
    };
  });
}

export interface ReadPagesOptions {
  readonly signal?: AbortSignal;
  /** Called after each page is read. */
  readonly onPage?: (page: number, pages: number) => void;
  readonly path?: ImagePath;
}

/** Reads every page of one file in this thread, one at a time (Node tests; the pool for the browser is pagePool.ts). */
export async function readPdfPages(bytes: Uint8Array, env: PageEnvironment, options: ReadPagesOptions = {}): Promise<PageFingerprint[]> {
  options.signal?.throwIfAborted();
  const reader = await openPageReader(bytes, env);
  try {
    const reads: PageRead[] = [];
    for (let n = 1; n <= reader.pageCount; n++) {
      options.signal?.throwIfAborted();
      reads.push(await reader.read(n, options.path));
      options.onPage?.(n, reader.pageCount);
    }
    return pageFingerprints(reads);
  } finally {
    await reader.close();
  }
}
