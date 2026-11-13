// The page's side: runs one comparison at a time in a worker, reports
// progress, and cancels (IN-9).
//
// Cancelling stops the worker outright rather than asking it to stop, because
// a long diff cannot read messages while it runs. A fresh worker is made for
// the next comparison, which also releases the old one's memory (PRV-6).

import type { CompareOptions } from '../compare/options.ts';
import type { InputFile } from '../intake/intake.ts';
import { RASTER_FORMATS, type Raster } from '../model/file.ts';
import type { ComparisonResult, Refusal } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';
import type { DrawnOutcome, DrawRequest, FromWorker, PagesOutcome, PictureInfo, SvgAreasOutcome, ToWorker } from './protocol.ts';
import type { PdfPageMap } from '../compare/pages.ts';

/** The parts of a browser Worker this client uses. */
export interface WorkerLike {
  postMessage(message: ToWorker, transfer: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export type RunOutcome =
  | Refusal
  /** `view` is what the document views draw: TXT and Markdown, or Word. `pictures`: what the picture views draw with (images). */
  | (ComparisonResult & { readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo; readonly pdfPages?: PdfPageMap })
  /** The user cancelled. Show MESSAGES.cancelled. */
  | { readonly kind: 'cancelled' }
  /** The engine broke. Not a section 8 situation. */
  | { readonly kind: 'failed'; readonly error: string };

/** What a `readPages` call resolves with. */
export type PagesRun = PagesOutcome | { readonly kind: 'cancelled' } | { readonly kind: 'failed'; readonly error: string };

/** Pages of one file read so far (MESSAGES.readingPage). */
export interface PagesProgress { readonly file: 'old' | 'new'; readonly page: number; readonly pages: number }

/** A PDF the user chose, passed to the worker as its File (a Blob), not as bytes (Stage 6 Part C2). */
export interface BlobFile { readonly name: string; readonly blob: Blob }

/** A PDF pair's result before its pages are drawn and compared as pictures (Stage 6 Part E, decision 145). */
export type EarlyResult = ComparisonResult & { readonly view?: DocumentView | WordView; readonly pdfPages?: PdfPageMap };

/** What a `drawPages` call resolves with. `dropped`: a newer call, a new comparison or a release replaced it. */
export type DrawnRun = DrawnOutcome | { readonly kind: 'dropped' } | { readonly kind: 'failed'; readonly error: string };

/** What a `compareSvgPictures` call resolves with. `dropped`: a newer call, a new comparison or a release replaced it. */
export type SvgAreasRun = SvgAreasOutcome | { readonly kind: 'dropped' } | { readonly kind: 'failed'; readonly error: string };

/** Page pairs drawn and compared as pictures so far, of `pairs` (MESSAGES.checkingPictures). */
export interface PicturesProgress { readonly done: number; readonly pairs: number }

/** For a PDF pair given as Blobs: where the page workers find pdf.js's files, and their progress. */
export interface PdfPagesOptions {
  /** The site's folder of pdf.js files, ending with "/". */
  readonly assetBase: string;
  readonly onPages?: (progress: PagesProgress) => void;
  /**
   * The scanned pages that are about to be read (Stage 7 Part E, decision 14): how many there are,
   * before the first one is read, so the site can say how long the reading may take.
   */
  readonly onScans?: (info: { readonly pages: number }) => void;
  /** The scanned pages read so far, of how many. */
  readonly onScanProgress?: (progress: { readonly done: number; readonly pages: number }) => void;
  /**
   * The result so far, before the pages are drawn and compared as pictures: the page cards, the text and the rest, no
   * image or Page layout changed card yet. Called at most once, and only when there are pages to draw; the promise
   * then resolves with the whole result, or `cancelled` if the user leaves first.
   */
  readonly onEarly?: (early: EarlyResult, progress: PicturesProgress) => void;
  readonly onPictures?: (progress: PicturesProgress) => void;
}

/** A Word pair's picture step (decision 149 (o)): picture pairs compared so far, of how many. */
export interface WordPicturesProgress { readonly done: number; readonly pairs: number }

/** For a comparison of files given as bytes: the Word picture step's progress (MESSAGES.comparingPictures). */
export interface CompareProgressOptions {
  readonly onWordPictures?: (progress: WordPicturesProgress) => void;
}

type Running =
  | {
    readonly kind: 'compare'; readonly id: number; readonly finish: (outcome: RunOutcome) => void; readonly onProgress: (fraction: number) => void;
    readonly onPages?: ((progress: PagesProgress) => void) | undefined;
    readonly onScans?: ((info: { readonly pages: number }) => void) | undefined;
    readonly onScanProgress?: ((progress: { readonly done: number; readonly pages: number }) => void) | undefined;
    readonly onEarly?: ((early: EarlyResult, progress: PicturesProgress) => void) | undefined;
    readonly onPictures?: ((progress: PicturesProgress) => void) | undefined;
    readonly onWordPictures?: ((progress: WordPicturesProgress) => void) | undefined;
  }
  | { readonly kind: 'pages'; readonly id: number; readonly finish: (outcome: PagesRun) => void; readonly onProgress: (progress: PagesProgress) => void };

interface Regrouping {
  readonly id: number;
  readonly finish: (outcome: ComparisonResult | undefined) => void;
}

export class ComparisonWorker {
  private worker: WorkerLike | undefined;
  private running: Running | undefined;
  /** The slider's request in flight, if any. A newer one replaces it. */
  private regrouping: Regrouping | undefined;
  /** The page views' drawing in flight, if any (Stage 6 Part F). A newer one replaces it. */
  private drawing: { readonly id: number; readonly finish: (outcome: DrawnRun) => void } | undefined;
  /** The two drawn SVGs on their way to the worker, if any (Stage 6 Part K). A newer one replaces it. */
  private svgPictures: { readonly id: number; readonly finish: (outcome: SvgAreasRun) => void } | undefined;
  /** The worker holds an image comparison's pictures and difference map for the slider (PRV-6). */
  private holdsPictures = false;
  private nextId = 1;
  private readonly createWorker: () => WorkerLike;

  constructor(createWorker: () => WorkerLike) {
    this.createWorker = createWorker;
  }

  /**
   * Compare two files in the background. Starting a new comparison cancels the one running. A PDF pair may be given
   * as Blobs (the Files the user chose) with `pdf`: its pages are read by page workers first ("Reading page N of M",
   * `pdf.onPages`), then the worker reads the bytes once for the text comparison. Blobs come only as a pair and
   * only with `pdf` (Part C2 round 3): the worker has no other way to read them.
   */
  compare(oldFile: InputFile, newFile: InputFile, options?: CompareOptions, onProgress?: (fraction: number) => void, more?: CompareProgressOptions): Promise<RunOutcome>;
  compare(oldFile: BlobFile, newFile: BlobFile, options: CompareOptions, onProgress: (fraction: number) => void, pdf: PdfPagesOptions): Promise<RunOutcome>;
  compare(
    oldFile: InputFile | BlobFile, newFile: InputFile | BlobFile, options: CompareOptions = {}, onProgress: (fraction: number) => void = () => {},
    pdf?: PdfPagesOptions | CompareProgressOptions,
  ): Promise<RunOutcome> {
    const pages = pdf && 'assetBase' in pdf ? pdf : undefined;
    this.cancel();
    this.dropRegrouping();
    this.dropDrawing();
    this.dropSvgPictures();
    this.holdsPictures = false;
    const id = this.nextId++;
    const worker = this.ensureWorker();
    // Copy bytes into fresh buffers so transferring them never detaches the caller's bytes. A Blob is not copied.
    const transfer: ArrayBuffer[] = [];
    const sent = (file: InputFile | BlobFile) => {
      if ('blob' in file) return { name: file.name, blob: file.blob };
      const bytes = file.bytes.slice().buffer;
      transfer.push(bytes);
      return { name: file.name, bytes };
    };
    return new Promise<RunOutcome>((resolve) => {
      this.running = {
        kind: 'compare',
        id,
        onProgress,
        onPages: pages?.onPages,
        onScans: pages?.onScans,
        onScanProgress: pages?.onScanProgress,
        onEarly: pages?.onEarly,
        onPictures: pages?.onPictures,
        onWordPictures: pdf && 'onWordPictures' in pdf ? pdf.onWordPictures : undefined,
        finish: (outcome) => {
          this.running = undefined;
          resolve(outcome);
        },
      };
      const request: ToWorker = {
        type: 'compare', id, options, old: sent(oldFile), new: sent(newFile), ...(pages ? { assetBase: pages.assetBase } : {}),
      };
      worker.postMessage(request, transfer);
    });
  }

  /**
   * The page fingerprints of a PDF pair (Stage 6 Part C1), read by page workers inside the worker. Starting it
   * cancels the comparison running; `cancel` stops it and every page worker. `assetBase` is the site's folder of
   * pdf.js files, ending with "/". `workers` forces the page-worker count (checks only). The files are Blobs (the
   * Files the user chose), passed on without their bytes: each page worker reads its own.
   */
  readPages(
    oldFile: Blob, newFile: Blob, assetBase: string, onProgress: (progress: PagesProgress) => void = () => {}, workers?: number,
  ): Promise<PagesRun> {
    this.cancel();
    this.dropRegrouping();
    this.dropDrawing();
    this.dropSvgPictures();
    this.holdsPictures = false;
    const id = this.nextId++;
    const worker = this.ensureWorker();
    return new Promise<PagesRun>((resolve) => {
      this.running = { kind: 'pages', id, onProgress, finish: (outcome) => { this.running = undefined; resolve(outcome); } };
      worker.postMessage({ type: 'pages', id, assetBase, ...(workers ? { workers } : {}), old: oldFile, new: newFile }, []);
    });
  }

  /**
   * The last image result again at another sensitivity (IMG-7), regrouped in the worker from the difference
   * map it kept: nothing is decoded or aligned again (plan 3.12). Resolves undefined when a newer call or a
   * release replaced this one, or when nothing is kept.
   */
  regroup(sensitivity: number): Promise<ComparisonResult | undefined> {
    this.dropRegrouping();
    if (!this.worker || !this.holdsPictures) return Promise.resolve(undefined);
    const id = this.nextId++;
    const worker = this.worker;
    return new Promise((resolve) => {
      this.regrouping = { id, finish: (outcome) => { this.regrouping = undefined; resolve(outcome); } };
      worker.postMessage({ type: 'regroup', id, sensitivity }, []);
    });
  }

  /**
   * One page of each PDF drawn at 150 dpi for the page views (Stage 6 Part F, SPEC decision 148). The files are the
   * Files the user chose: the worker reads, opens, draws and closes them each time and keeps nothing. Only between
   * comparisons: while one runs, this resolves `dropped`. A newer call replaces this one (it resolves `dropped`).
   */
  drawPages(pages: { readonly old?: DrawRequest; readonly new?: DrawRequest }, assetBase: string): Promise<DrawnRun> {
    this.dropDrawing();
    if (this.running) return Promise.resolve({ kind: 'dropped' });
    const id = this.nextId++;
    const worker = this.ensureWorker();
    return new Promise<DrawnRun>((resolve) => {
      this.drawing = { id, finish: (outcome) => { this.drawing = undefined; resolve(outcome); } };
      worker.postMessage({ type: 'draw', id, assetBase, ...(pages.old ? { old: pages.old } : {}), ...(pages.new ? { new: pages.new } : {}) }, []);
    });
  }

  /**
   * The two drawn SVGs, compared as pictures (Stage 6 Part K, decision 153). The page drew the cleaned text
   * of each side (decision 137) and sends the pixels here; the worker compares them and answers with the
   * areas, which are a view onto the source changes and are never counted (SPEC 3.9). The pixels are copied,
   * not transferred, so the page keeps its own copy for the picture views.
   */
  compareSvgPictures(oldPicture: Raster, newPicture: Raster): Promise<SvgAreasRun> {
    this.dropSvgPictures();
    if (this.running) return Promise.resolve({ kind: 'dropped' });
    const id = this.nextId++;
    const worker = this.ensureWorker();
    return new Promise<SvgAreasRun>((resolve) => {
      this.svgPictures = { id, finish: (outcome) => { this.svgPictures = undefined; resolve(outcome); } };
      worker.postMessage({ type: 'svg-pictures', id, old: oldPicture, new: newPicture }, []);
    });
  }

  /**
   * The result was closed: let go of what the slider kept (PRV-6). The worker is ended, which is the only
   * release a browser guarantees; the next comparison makes a fresh one. Documents keep nothing, so their
   * worker stays.
   */
  release(): void {
    this.dropRegrouping();
    this.dropSvgPictures();
    // A page still being drawn for the page views is stopped: its pixels are not wanted any more.
    const drawing = this.drawing !== undefined;
    this.dropDrawing();
    if (drawing && !this.running) {
      this.worker?.terminate();
      this.worker = undefined;
      this.holdsPictures = false;
      return;
    }
    if (!this.holdsPictures || this.running) return;
    this.holdsPictures = false;
    this.worker?.terminate();
    this.worker = undefined;
  }

  /** Stop the running comparison, if any. Its promise resolves with { kind: 'cancelled' }. */
  cancel(): void {
    this.dropRegrouping();
    this.dropDrawing();
    this.dropSvgPictures();
    if (!this.running) return;
    this.holdsPictures = false;
    this.worker?.terminate();
    this.worker = undefined;
    this.running.finish({ kind: 'cancelled' });
  }

  /** Stop and release the worker for good. */
  dispose(): void {
    this.cancel();
    this.holdsPictures = false;
    this.worker?.terminate();
    this.worker = undefined;
  }

  private dropRegrouping(): void {
    this.regrouping?.finish(undefined);
  }

  private dropDrawing(): void {
    this.drawing?.finish({ kind: 'dropped' });
  }

  private dropSvgPictures(): void {
    this.svgPictures?.finish({ kind: 'dropped' });
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const worker = this.createWorker();
    worker.onmessage = (event) => {
      const message = event.data;
      const regrouping = this.regrouping;
      if (regrouping && message.id === regrouping.id) {
        regrouping.finish(message.type === 'done' && message.outcome.kind === 'result' ? message.outcome : undefined);
        return;
      }
      const drawing = this.drawing;
      if (drawing && message.id === drawing.id) {
        if (message.type === 'drawn') drawing.finish(message.outcome);
        else if (message.type === 'failed') drawing.finish({ kind: 'failed', error: message.error });
        return;
      }
      const svgPictures = this.svgPictures;
      if (svgPictures && message.id === svgPictures.id) {
        if (message.type === 'svg-areas') svgPictures.finish(message.outcome);
        else if (message.type === 'failed') svgPictures.finish({ kind: 'failed', error: message.error });
        return;
      }
      const running = this.running;
      if (!running || message.id !== running.id) return;
      if (running.kind === 'pages') {
        if (message.type === 'pages-progress') running.onProgress({ file: message.file, page: message.page, pages: message.pages });
        else if (message.type === 'pages') running.finish(message.outcome);
        else if (message.type === 'failed') running.finish({ kind: 'failed', error: message.error });
        return;
      }
      if (message.type === 'progress') running.onProgress(message.fraction);
      else if (message.type === 'pages-progress') running.onPages?.({ file: message.file, page: message.page, pages: message.pages });
      else if (message.type === 'scans') running.onScans?.({ pages: message.pages });
      else if (message.type === 'scan-progress') running.onScanProgress?.({ done: message.done, pages: message.pages });
      else if (message.type === 'early') {
        running.onEarly?.({ ...message.outcome, ...(message.view ? { view: message.view } : {}), ...(message.pdfPages ? { pdfPages: message.pdfPages } : {}) }, { done: 0, pairs: message.pairs });
      } else if (message.type === 'pictures-progress') running.onPictures?.({ done: message.done, pairs: message.pairs });
      else if (message.type === 'word-pictures-progress') running.onWordPictures?.({ done: message.done, pairs: message.pairs });
      else if (message.type === 'done') {
        const { outcome, view, pictures, pdfPages } = message;
        this.holdsPictures = outcome.kind === 'result' && !view && (RASTER_FORMATS as readonly string[]).includes(outcome.fileDetails.old.format);
        running.finish(outcome.kind === 'result' && (view || pictures || pdfPages)
          ? { ...outcome, ...(view ? { view } : {}), ...(pictures ? { pictures } : {}), ...(pdfPages ? { pdfPages } : {}) } : outcome);
      }
      else if (message.type === 'failed') running.finish({ kind: 'failed', error: message.error });
    };
    worker.onerror = (event) => {
      this.dropRegrouping();
      this.drawing?.finish({ kind: 'failed', error: event.message });
      this.holdsPictures = false;
      this.worker?.terminate();
      this.worker = undefined;
      this.running?.finish({ kind: 'failed', error: event.message });
    };
    this.worker = worker;
    return worker;
  }
}
