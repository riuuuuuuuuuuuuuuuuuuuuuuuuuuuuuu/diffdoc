// The worker's side of the protocol, kept apart from the worker global so it
// can be tested without a browser.

import { compareFiles, hiddenCounts, SWITCHES, type Recompare } from '../compare.ts';
import type { CompareOptions } from '../compare/options.ts';
import { compareSvgDrawings } from '../compare/svgPictures.ts';
import { buildDocumentView } from '../view/document.ts';
import { buildWordView } from '../view/word.ts';
import { pictureInfo, uprightPictures } from './pictures.ts';
import { PageRefusal, readBlob, readPairPages, type PagePort, type PairPages, type ReadScan, type Side } from '../readers/pdf/pagePool.ts';
import { browserEnvironment, openPageReader, type PageEnvironment } from '../readers/pdf/pages.ts';
import type { OcrEngine } from '../readers/pdf/ocr.ts';
import { REDRAW_SCALE } from '../compare/pageImages.ts';
import type { PdfPageMap } from '../compare/pages.ts';
import type { Raster } from '../model/file.ts';
import type { AreaCard } from '../model/change.ts';
import type { SvgMapping } from '../model/picture.ts';
import { ReadRefusal } from '../readers/refusal.ts';
import { loadFailure, resetLoadFailure } from '../model/load.ts';
import type { InputFile } from '../intake/intake.ts';
import type { DocumentModel } from '../model/document.ts';
import type { ComparisonOutcome, ComparisonResult } from '../model/result.ts';
import type { FromWorker, PictureInfo, SvgAreasOutcome, ToWorker } from './protocol.ts';

/** Progress is sent at most this often, so messages never flood the page. */
const PROGRESS_INTERVAL_MS = 100;

/**
 * The answer of a request that broke: the error, and the flag when a file of ours could not be
 * loaded, so the page can say that the network is the problem (Stage 10 Part B, decision 186).
 */
function failed(id: number, error: unknown): Extract<FromWorker, { type: 'failed' }> {
  return {
    type: 'failed', id,
    error: error instanceof Error ? error.message : String(error),
    ...(loadFailure() ? { load: true as const } : {}),
  };
}

/** The crop buffers of the area cards, moved to the page rather than copied (plan 3.11). */
function cropBuffers(outcome: ComparisonOutcome): ArrayBuffer[] {
  if (outcome.kind !== 'result') return [];
  return outcome.changes.flatMap((c) => (c.label === 'Area added' || c.label === 'Area removed' || c.label === 'Area changed'
    ? [c.detail.crops.old.data.buffer as ArrayBuffer, c.detail.crops.new.data.buffer as ArrayBuffer] : []));
}

/** The upright copies of oriented files, moved to the page like the crops. */
function uprightBuffers(pictures: PictureInfo | undefined): ArrayBuffer[] {
  return [pictures?.upright?.old, pictures?.upright?.new].flatMap((r) => (r ? [r.data.buffer as ArrayBuffer] : []));
}

/** The crop buffers of the SVG picture areas, moved to the page like the image crops. */
function areaBuffers(areas: readonly AreaCard[]): ArrayBuffer[] {
  return areas.flatMap((a) => [a.detail.crops.old.data.buffer as ArrayBuffer, a.detail.crops.new.data.buffer as ArrayBuffer]);
}

/**
 * The last image comparison, kept for the slider (plan 3.12) and nothing else: it holds both decoded
 * pictures and the difference map. Dropped when a new comparison starts, and by `releaseKept`; the page
 * ends the worker when the result closes or the comparison is cancelled (PRV-6, client.ts).
 */
let kept: ((sensitivity: number) => ComparisonResult) | undefined;

/**
 * The number of changes the last image comparison found at the default cut-off (Stage 8 Part D2,
 * SPEC decision 172): the number the slider's hidden line compares against. It is the engine's own
 * count, and the screen never counts (the screen only shows it).
 */
let keptDefaultCount = 0;

/**
 * The files of the last document or SVG comparison, as read, kept for a `recompare` request (Stage 8 Part C3,
 * SPEC decision 170), with the options of that comparison's views. Dropped when a new comparison starts, and by
 * `releaseKept`; the page ends the worker on Cancel and when the result closes (PRV-6, client.ts).
 */
let keptFiles: Recompare | undefined;

export function releaseKept(): void {
  kept = undefined;
  keptFiles = undefined;
  keptDefaultCount = 0;
}

/** Whether the worker holds the files of a comparison for a `recompare` request (for tests). */
export function holdsFiles(): boolean {
  return keptFiles !== undefined;
}

/** The document views of a result (PERF-1: the page never parses a file): Word, ODT, RTF, DOC and PDF, or TXT and Markdown. */
function viewOf(docs: readonly [DocumentModel, DocumentModel] | undefined, outcome: ComparisonOutcome, options: CompareOptions) {
  if (!docs || outcome.kind !== 'result') return undefined;
  const [oldDoc, newDoc] = docs;
  // Stage 13 Parts C, D and E: an ODT, RTF or DOC result is drawn like a Word one (the same bands
  // for headers and footers, the same picture rows). The front desk still refuses all three
  // formats, so the site does not reach this yet.
  return oldDoc.format === 'docx' || oldDoc.format === 'pdf' || oldDoc.format === 'odt' || oldDoc.format === 'rtf' || oldDoc.format === 'doc'
    ? buildWordView(oldDoc, newDoc, outcome.changes, options)
    : buildDocumentView(oldDoc, newDoc, outcome.changes, options);
}

/**
 * The comparison again running in the worker (Stage 8 Part C3, decision 170), so that a newer one or
 * a Cancel stops the work and not only the waiting (decision 170 (e), Stage 10 Part D). The worker
 * itself is not ended: the files it kept stay, and the switches still work.
 */
let runningRecompare: { readonly id: number; readonly controller: AbortController } | undefined;

/**
 * A `recompare` request (decision 170): the kept files compared again with the options asked for, then once more
 * for each switch that is on, for the hidden counts. Progress goes from 0 to 1 over all of them.
 */
async function handleRecompare(request: Extract<ToWorker, { type: 'recompare' }>, post: (message: FromWorker, transfer?: Transferable[]) => void): Promise<void> {
  const { id, options } = request;
  try {
    const recompare = keptFiles;
    if (!recompare) throw new Error('nothing kept to compare again');
    const runs = 1 + SWITCHES.filter((s) => options[s] === true).length;
    let lastSent = -Infinity;
    const onProgress = (fraction: number) => {
      const now = Date.now();
      if (fraction < 1 && now - lastSent < PROGRESS_INTERVAL_MS) return;
      lastSent = now;
      post({ type: 'progress', id, fraction });
    };
    // A newer comparison again replaces the older one: the older work stops (decision 170 (e)).
    runningRecompare?.controller.abort();
    const controller = new AbortController();
    runningRecompare = { id, controller };
    let docs: [DocumentModel, DocumentModel] | undefined;
    let pageMap: PdfPageMap | undefined;
    const outcome = await recompare(options, {
      signal: controller.signal,
      onProgress: (f) => onProgress(f / runs),
      onDocuments: (oldDoc, newDoc) => { docs = [oldDoc, newDoc]; },
      onPdfPages: (map) => { pageMap = map; },
    });
    const hidden = outcome.kind === 'result'
      ? await hiddenCounts(recompare, options, outcome.changes.length, {
        signal: controller.signal,
        onProgress: (f) => onProgress((1 + f * (runs - 1)) / runs),
      })
      : {};
    if (runningRecompare?.id === id) runningRecompare = undefined;
    onProgress(1);
    const view = viewOf(docs, outcome, options);
    post({ type: 'recompared', id, outcome, hidden, ...(view ? { view } : {}), ...(pageMap ? { pdfPages: pageMap } : {}) });
  } catch (error) {
    if (runningRecompare?.id === id) runningRecompare = undefined;
    post(failed(id, error));
  }
}

/**
 * Stop the comparison again that is running (decision 170 (e), Stage 10 Part D). The worker keeps
 * the files it kept, so the switches still work.
 */
function handleStop(request: Extract<ToWorker, { type: 'stop' }>): void {
  if (runningRecompare?.id === request.id) runningRecompare.controller.abort();
}

/**
 * The mapping of the last SVG comparison (Stage 6 Part K, decision 153): how the pixels of the two
 * drawings map back to the files' own units, so an area's box is in the file's units. Kept between
 * the comparison and the `svg-pictures` request that carries the drawn pixels.
 */
let svgMapping: { readonly old: SvgMapping; readonly new: SvgMapping } | undefined;

/**
 * `compare` is compareFiles on the site: every format the front desk accepts has a
 * reader now (Stage 6 Part K2, decision 154).
 */
/** Makes the page workers of a `pages` request: real workers in the browser, in-thread ones in tests. */
export type PagePorts = (assetBase: string) => (readScan?: ReadScan) => PagePort;

/** Reads a PDF pair's pages with the page workers, sending `pages-progress`. The pool terminates its workers at the end. */
function readPages(
  id: number, oldFile: Blob, newFile: Blob, assetBase: string | undefined, workers: number | undefined,
  post: (message: FromWorker, transfer?: Transferable[]) => void, ports: PagePorts | undefined, ocr: OcrEngine | undefined,
): Promise<PairPages> {
  if (!ports || assetBase === undefined) return Promise.reject(new Error('no page workers'));
  const lastSent = { old: -Infinity, new: -Infinity };
  return readPairPages(oldFile, newFile, {
    createPort: ports(assetBase),
    hardwareConcurrency: navigator.hardwareConcurrency,
    ...(workers ? { workers } : {}),
    ...(ocr ? { ocr } : {}),
    onProgress: ({ side, done, pages }) => {
      const now = Date.now();
      if (done < pages && now - lastSent[side] < PROGRESS_INTERVAL_MS) return;
      lastSent[side] = now;
      post({ type: 'pages-progress', id, file: side, page: done, pages });
    },
    // The reading of the scanned pages (Stage 7 Part E, decision 14): the site is told how many
    // there are before the first one is read, and how many have been read since.
    onScans: ({ pages }) => post({ type: 'scans', id, pages }),
    onScanProgress: ({ done, pages }) => post({ type: 'scan-progress', id, done, pages }),
  });
}

/** A Blob's bytes, or the refusal of that file when it cannot be read any more. */
async function bytesOf(file: Blob, side: Side): Promise<Uint8Array> {
  try {
    return await readBlob(file);
  } catch (error) {
    throw error instanceof ReadRefusal ? new PageRefusal(error.refusal, side) : error;
  }
}

/** A PDF pair's page fingerprints (Stage 6 Part C1). Nothing is kept. */
async function handlePages(
  request: Extract<ToWorker, { type: 'pages' }>, post: (message: FromWorker, transfer?: Transferable[]) => void,
  ports: PagePorts | undefined,
): Promise<void> {
  const { id } = request;
  try {
    // The page list of the page views: the pages are read, but a scanned page is not read again
    // (decision 2): the words of a scan are the story's, and the story is built by the comparison.
    const result = await readPages(id, request.old, request.new, request.assetBase, request.workers, post, ports, undefined);
    const thumbnails = [...result.old, ...result.new].map((p) => p.thumbnail.buffer as ArrayBuffer);
    post({ type: 'pages', id, outcome: { kind: 'pages', old: result.old, new: result.new, workers: result.workers } }, thumbnails);
  } catch (error) {
    if (error instanceof PageRefusal) post({ type: 'pages', id, outcome: { kind: 'refused', file: error.side, message: error.refusal } });
    else post(failed(id, error));
  }
}

/**
 * One page of each file, drawn at 150 dpi for the page views (Stage 6 Part F, SPEC decision 148). Each file is read,
 * opened, drawn and closed before the other is opened, so at most one file's bytes are held at a time, and nothing
 * is kept afterwards: the pixels are transferred to the page.
 */
async function handleDraw(
  request: Extract<ToWorker, { type: 'draw' }>, post: (message: FromWorker, transfer?: Transferable[]) => void,
  environment: (assetBase: string) => PageEnvironment,
): Promise<void> {
  const { id } = request;
  const drawn: { old?: Raster; new?: Raster } = {};
  const smaller: { old?: boolean; new?: boolean } = {};
  try {
    for (const side of ['old', 'new'] as const) {
      const wanted = request[side];
      if (!wanted) continue;
      const bytes = await bytesOf(wanted.blob, side);
      let reader;
      try {
        reader = await openPageReader(bytes, environment(request.assetBase), { take: true });
      } catch (error) {
        throw error instanceof ReadRefusal ? new PageRefusal(error.refusal, side) : error;
      }
      try {
        // The cap of Stage 10 Part E2 (plan decision 11): a page bigger than 4,000 px is drawn
        // smaller, and the drawing says so, so the page view can tell the user.
        const page = await reader.drawCapped(wanted.page, REDRAW_SCALE);
        drawn[side] = page.raster;
        if (page.smaller) smaller[side] = true;
      } finally {
        await reader.close();
      }
    }
    post({ type: 'drawn', id, outcome: {
      kind: 'drawn',
      ...drawn,
      ...(smaller.old ? { oldSmaller: true } : {}),
      ...(smaller.new ? { newSmaller: true } : {}),
    } }, [drawn.old, drawn.new].flatMap((r) => (r ? [r.data.buffer as ArrayBuffer] : [])));
  } catch (error) {
    if (error instanceof PageRefusal) post({ type: 'drawn', id, outcome: { kind: 'refused', file: error.side, message: error.refusal } });
    else post(failed(id, error));
  }
}

export async function handleRequest(
  request: ToWorker, post: (message: FromWorker, transfer?: Transferable[]) => void, compare: typeof compareFiles = compareFiles,
  pagePorts?: PagePorts, environment: (assetBase: string) => PageEnvironment = browserEnvironment,
  ocr?: OcrEngine,
): Promise<void> {
  const { id } = request;
  // Each request starts with a clean sheet: a file that could not be loaded belongs to this
  // request (Stage 10 Part B, decision 186).
  resetLoadFailure();
  if (request.type === 'draw') {
    await handleDraw(request, post, environment);
    return;
  }
  if (request.type === 'svg-pictures') {
    try {
      if (!svgMapping) throw new Error('no SVG drawing to compare');
      const compared = compareSvgDrawings(request.old, request.new, svgMapping);
      const outcome: SvgAreasOutcome = { kind: 'areas', areas: compared.areas, note: compared.note };
      post({ type: 'svg-areas', id, outcome }, areaBuffers(compared.areas));
    } catch (error) {
      post(failed(id, error));
    }
    return;
  }
  if (request.type === 'pages') {
    releaseKept();
    await handlePages(request, post, pagePorts);
    return;
  }
  if (request.type === 'recompare') {
    await handleRecompare(request, post);
    return;
  }
  if (request.type === 'stop') {
    // The comparison again that is running stops (decision 170 (e)): the work, not only the waiting.
    handleStop(request);
    return;
  }
  if (request.type === 'regroup') {
    try {
      if (!kept) throw new Error('nothing kept to regroup');
      const outcome = kept(request.sensitivity);
      // The number of changes this cut-off hides, against the default one (decision 172). Never
      // below 0: a cut-off that finds more than the default hides nothing.
      const hidden = Math.max(0, keptDefaultCount - outcome.changes.length);
      post({ type: 'done', id, outcome, hidden }, cropBuffers(outcome));
    } catch (error) {
      post(failed(id, error));
    }
    return;
  }
  releaseKept();
  svgMapping = undefined;
  let lastSent = -Infinity;
  let lastPictures = -Infinity;
  let lastWordPictures = -Infinity;
  let docs: [DocumentModel, DocumentModel] | undefined;
  let pictures: PictureInfo | undefined;
  let pageMap: PdfPageMap | undefined;
  try {
    let oldFile: InputFile;
    let newFile: InputFile;
    let pdfPages: PairPages | undefined;
    if ('blob' in request.old || 'blob' in request.new) {
      // A PDF pair as the user's Files (Stage 6 Part C2): the page workers read the pages first, and only then
      // are the bytes read here, once each, for the text comparison. They are dropped when this request ends.
      if (!('blob' in request.old && 'blob' in request.new)) throw new Error('both files must be Blobs');
      try {
        pdfPages = await readPages(id, request.old.blob, request.new.blob, request.assetBase, undefined, post, pagePorts, ocr);
        oldFile = { name: request.old.name, bytes: await bytesOf(request.old.blob, 'old') };
        newFile = { name: request.new.name, bytes: await bytesOf(request.new.blob, 'new') };
      } catch (error) {
        if (!(error instanceof PageRefusal)) throw error;
        post({ type: 'done', id, outcome: { kind: 'refused', file: error.side, message: error.refusal } });
        return;
      }
    } else {
      oldFile = { name: request.old.name, bytes: new Uint8Array(request.old.bytes) };
      newFile = { name: request.new.name, bytes: new Uint8Array(request.new.bytes) };
    }
    const outcome = await compare(
      oldFile,
      newFile,
      request.options,
      {
        ...(pdfPages ? { pdfPages } : {}),
        // A PDF page with an image to compare is drawn again here, in this worker (Stage 6 Part D, decision 131).
        ...(pdfPages && request.assetBase !== undefined ? { pageEnvironment: environment(request.assetBase) } : {}),
        onProgress: (fraction) => {
          const now = Date.now();
          if (fraction < 1 && now - lastSent < PROGRESS_INTERVAL_MS) return;
          lastSent = now;
          post({ type: 'progress', id, fraction });
        },
        // The reading of a Markdown file starts and stops (decision 188): the page times it and
        // ends the worker when it takes longer than the limit.
        onMarkdownReading: (state, file) => post({ type: 'md-reading', id, state, file }),
        onDocuments: (oldDoc, newDoc) => { docs = [oldDoc, newDoc]; },
        onPdfPages: (map) => { pageMap = map; },
        // Decision 145 (Part E): the page cards before the pages are drawn, laid out as the whole result will be.
        onEarlyResult: (early, pairs) => {
          const view = docs && buildWordView(docs[0], docs[1], early.changes, request.options);
          post({ type: 'early', id, outcome: early, ...(view ? { view } : {}), ...(pageMap ? { pdfPages: pageMap } : {}), pairs });
        },
        // Decision 149 (o): the first and last counts always go; the ones between at most every PROGRESS_INTERVAL_MS.
        onWordPictures: (done, pairs) => {
          const now = Date.now();
          if (done > 0 && done < pairs && now - lastWordPictures < PROGRESS_INTERVAL_MS) return;
          lastWordPictures = now;
          post({ type: 'word-pictures-progress', id, done, pairs });
        },
        onPagePictures: (done, pairs) => {
          const now = Date.now();
          if (done < pairs && now - lastPictures < PROGRESS_INTERVAL_MS) return;
          lastPictures = now;
          post({ type: 'pictures-progress', id, done, pairs });
        },
        onPictures: (oldPicture, newPicture, comparison) => {
          const upright = uprightPictures(oldPicture, newPicture, oldFile.bytes, newFile.bytes);
          pictures = { ...pictureInfo(oldPicture, newPicture, comparison), ...(upright ? { upright } : {}) };
        },
        onRegroup: (regroup) => { kept = regroup; },
        // Decision 170: the files as read, for comparing them again with other options.
        onRecompare: (recompare) => { keptFiles = recompare; },
      },
    );
    if (outcome.kind === 'result' && outcome.pictureDraw) {
      // The drawing the page has to make (decision 137); its mapping is kept for the pixels it sends back.
      svgMapping = { old: outcome.pictureDraw.oldMapping, new: outcome.pictureDraw.newMapping };
    }
    // The number of changes the comparison found at the default cut-off: the slider's hidden line
    // compares against it (decision 172). Only an image comparison has a cut-off.
    if (kept) keptDefaultCount = outcome.kind === 'result' ? outcome.changes.length : 0;
    const keeps = keptFiles !== undefined ? { keeps: true as const } : {};
    // Laid out here too, so the page never parses a file (PERF-1).
    const view = viewOf(docs, outcome, request.options);
    // A file of ours that could not be loaded while the comparison ran: the network is the problem
    // (Stage 10 Part B, decision 186). The result stands, and the screen says so as well.
    const load = loadFailure() ? { load: true as const } : {};
    if (view) {
      post({ type: 'done', id, outcome, view, ...(pageMap ? { pdfPages: pageMap } : {}), ...keeps, ...load });
    } else {
      post({ type: 'done', id, outcome, ...(pictures ? { pictures } : {}), ...keeps, ...load }, [...cropBuffers(outcome), ...uprightBuffers(pictures)]);
    }
  } catch (error) {
    post(failed(id, error));
  }
}
