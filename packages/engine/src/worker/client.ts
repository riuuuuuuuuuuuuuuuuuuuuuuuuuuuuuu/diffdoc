// The page's side: runs one comparison at a time in a worker, reports
// progress, and cancels (IN-9).
//
// Cancelling stops the worker outright rather than asking it to stop, because
// a long diff cannot read messages while it runs. A fresh worker is made for
// the next comparison, which also releases the old one's memory (PRV-6).

import type { CompareOptions } from '../compare/options.ts';
import type { InputFile } from '../intake/intake.ts';
import { LIMITS } from '../model/limits.ts';
import { MESSAGES } from '../model/messages.ts';
import { RASTER_FORMATS, type Raster } from '../model/file.ts';
import type { ComparisonResult, Refusal } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';
import type { DrawnOutcome, DrawRequest, FromWorker, PagesOutcome, PictureInfo, SvgAreasOutcome, ToWorker } from './protocol.ts';
import type { PdfPageMap } from '../compare/pages.ts';
import type { HiddenCounts } from '../compare.ts';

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
  | (ComparisonResult & { readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo; readonly pdfPages?: PdfPageMap; readonly load?: true })
  /** The user cancelled. Show MESSAGES.cancelled. */
  | { readonly kind: 'cancelled' }
  /**
   * The engine broke. Not a section 8 situation.
   * `load`: the comparison worker itself could not be loaded, so the network is the problem and
   * not the user's file (Stage 10 Part B, decision 186: MESSAGES.partNotLoaded).
   */
  | { readonly kind: 'failed'; readonly error: string; readonly load?: true };

/** What a `readPages` call resolves with. */
export type PagesRun = PagesOutcome | { readonly kind: 'cancelled' } | { readonly kind: 'failed'; readonly error: string; readonly load?: true };

/** Pages of one file read so far (MESSAGES.readingPage). */
export interface PagesProgress { readonly file: 'old' | 'new'; readonly page: number; readonly pages: number }

/** A PDF the user chose, passed to the worker as its File (a Blob), not as bytes (Stage 6 Part C2). */
export interface BlobFile { readonly name: string; readonly blob: Blob }

/** A PDF pair's result before its pages are drawn and compared as pictures (Stage 6 Part E, decision 145). */
export type EarlyResult = ComparisonResult & { readonly view?: DocumentView | WordView; readonly pdfPages?: PdfPageMap };

/** What a `drawPages` call resolves with. `dropped`: a newer call, a new comparison or a release replaced it. */
export type DrawnRun = DrawnOutcome | { readonly kind: 'dropped' } | { readonly kind: 'failed'; readonly error: string; readonly load?: true };

/** What a `compareSvgPictures` call resolves with. `dropped`: a newer call, a new comparison or a release replaced it. */
export type SvgAreasRun = SvgAreasOutcome | { readonly kind: 'dropped' } | { readonly kind: 'failed'; readonly error: string; readonly load?: true };

/**
 * What a `recompare` call resolves with (Stage 8 Part C3, SPEC decision 170). `recompared`: the result with the
 * options asked for (or the refusal of a file that could not be drawn any more) and the hidden counts. `dropped`:
 * a newer call, a new comparison, Cancel or a release replaced it, or nothing is kept, and its answer is never used.
 */
export type RecompareRun =
  | {
    readonly kind: 'recompared';
    readonly outcome: Refusal | (ComparisonResult & { readonly view?: DocumentView | WordView; readonly pdfPages?: PdfPageMap });
    readonly hidden: HiddenCounts;
  }
  | { readonly kind: 'dropped' }
  | { readonly kind: 'failed'; readonly error: string; readonly load?: true };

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

/**
 * What a `regroup` call resolves with (Stage 8 Part D2, SPEC decision 172): the result at that
 * cut-off, and the number of changes that cut-off hides, against the default one. The count is the
 * engine's; the screen never counts.
 */
export type RegroupRun = { readonly result: ComparisonResult; readonly hidden: number };

interface Regrouping {
  readonly id: number;
  readonly finish: (outcome: RegroupRun | undefined) => void;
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
  /** A comparison again from the kept files in flight, if any (decision 170). A newer one replaces it. */
  private recomparing: { readonly id: number; readonly finish: (outcome: RecompareRun) => void; readonly onProgress: (fraction: number) => void } | undefined;
  /**
   * The timer of the Markdown reading (SPEC Stage 10 decision 188): the reading of one Markdown
   * file may not take longer than LIMITS.mdReadSeconds. The parser cannot be interrupted from
   * inside, so the reading is timed from the outside and the worker is ended when the time is up.
   */
  private mdTimer: ReturnType<typeof setTimeout> | undefined;
  /** The worker holds a document or SVG comparison's files as read, for `recompare` (decision 170, PRV-6). */
  private holdsFiles = false;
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
    // The worker drops the files it kept when this request arrives (decision 170), so it is not ended for them.
    this.stopRunning();
    this.dropRecomparing();
    this.holdsFiles = false;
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
          this.stopMarkdownReading();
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
    this.stopRunning();
    this.dropRecomparing();
    this.holdsFiles = false;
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
   * map it kept: nothing is decoded or aligned again (plan 3.12). The answer carries the number of changes
   * that cut-off hides, against the default one (decision 172), so the screen never counts. Resolves undefined
   * when a newer call or a release replaced this one, or when nothing is kept.
   */
  regroup(sensitivity: number): Promise<RegroupRun | undefined> {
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
   * The last document or SVG comparison again with other options (Stage 8 Part C3, SPEC decision 170), from the
   * files the worker kept: nothing is read again and no scanned page is read again. The answer carries the hidden
   * counts: for each switch that is on, how many changes come back when only that switch is turned off. Only the
   * latest call is answered: a newer call replaces this one, and so do a new comparison, Cancel and a release
   * (each resolves `dropped`), so an older answer arriving late is never used. Resolves `dropped` at once when
   * nothing is kept or a comparison is running.
   */
  recompare(options: CompareOptions, onProgress: (fraction: number) => void = () => {}): Promise<RecompareRun> {
    this.dropRecomparing();
    if (!this.worker || !this.holdsFiles || this.running) return Promise.resolve({ kind: 'dropped' });
    const id = this.nextId++;
    const worker = this.worker;
    return new Promise<RecompareRun>((resolve) => {
      this.recomparing = { id, onProgress, finish: (outcome) => { this.recomparing = undefined; resolve(outcome); } };
      worker.postMessage({ type: 'recompare', id, options }, []);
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
   * The result was closed (New Comparison): let go of what the slider kept and of the files kept for the switches
   * (PRV-6, decision 170). The worker is ended, which is the only release a browser guarantees; the next comparison
   * makes a fresh one. A worker that keeps nothing stays.
   */
  release(): void {
    this.dropRegrouping();
    this.dropRecomparing();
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
    if (!(this.holdsPictures || this.holdsFiles) || this.running) return;
    this.holdsPictures = false;
    this.holdsFiles = false;
    this.worker?.terminate();
    this.worker = undefined;
  }

  /**
   * Cancel (decision 170 (d)). A comparison running (the first comparison of a pair) is stopped: the worker is ended
   * and its promise resolves with { kind: 'cancelled' }; it had kept nothing yet, and the files of the comparison
   * before it were already let go when it started (PRV-6). A comparison again from the kept files is only no longer
   * waited for: it resolves `dropped`, its answer is never used, the kept files stay and the result shown stays, so
   * the switches still work. Its work in the worker stops too (decision 170 (e), Stage 10 Part D): the worker is
   * not ended, so the files it kept stay.
   */
  cancel(): void {
    const again = this.recomparing;
    this.dropRecomparing();
    this.stopRunning();
    if (again) this.worker?.postMessage({ type: 'stop', id: again.id }, []);
  }

  /** Stop the running comparison, if any. Its promise resolves with { kind: 'cancelled' }. */
  private stopRunning(): void {
    this.dropRegrouping();
    this.dropDrawing();
    this.dropSvgPictures();
    this.stopMarkdownReading();
    if (!this.running) return;
    this.holdsPictures = false;
    this.worker?.terminate();
    this.worker = undefined;
    this.running.finish({ kind: 'cancelled' });
  }

  /**
   * The reading of a Markdown file starts (SPEC Stage 10 decision 188). The parser cannot be
   * interrupted from inside, so the reading is timed from the outside: when it takes longer
   * than LIMITS.mdReadSeconds, the worker is ended (the same way Cancel ends it) and the
   * message is shown.
   */
  private startMarkdownReading(running: Running, file: 'old' | 'new'): void {
    this.stopMarkdownReading();
    this.mdTimer = setTimeout(() => this.markdownTooLong(running, file), LIMITS.mdReadSeconds * 1000);
  }

  /** The reading of the Markdown file is over, or the comparison is over: the timer goes. */
  private stopMarkdownReading(): void {
    if (this.mdTimer === undefined) return;
    clearTimeout(this.mdTimer);
    this.mdTimer = undefined;
  }

  /** The reading took longer than the limit: the worker is ended and the message is shown. */
  private markdownTooLong(running: Running, file: 'old' | 'new'): void {
    this.mdTimer = undefined;
    // A newer comparison replaced this one: its reading has its own timer.
    if (this.running !== running) return;
    this.holdsPictures = false;
    this.holdsFiles = false;
    this.worker?.terminate();
    this.worker = undefined;
    running.finish({ kind: 'refused', file, message: MESSAGES.mdTooComplex });
  }

  /** Stop and release the worker for good. */
  dispose(): void {
    this.cancel();
    this.holdsPictures = false;
    this.holdsFiles = false;
    this.worker?.terminate();
    this.worker = undefined;
  }

  private dropRecomparing(): void {
    this.recomparing?.finish({ kind: 'dropped' });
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
    // Whether the worker has said that it is ready. A worker that fails before that could not
    // load: its script did not arrive, so the network is the problem and not the user's file
    // (Stage 10 Part B, decision 186). A worker that fails after it is the old case: the engine
    // broke, and the file is not the problem.
    let ready = false;
    worker.onmessage = (event) => {
      const message = event.data;
      if (message.type === 'ready') { ready = true; return; }
      const regrouping = this.regrouping;
      if (regrouping && message.id === regrouping.id) {
        regrouping.finish(message.type === 'done' && message.outcome.kind === 'result'
          ? { result: message.outcome, hidden: message.hidden ?? 0 } : undefined);
        return;
      }
      const recomparing = this.recomparing;
      if (recomparing && message.id === recomparing.id) {
        if (message.type === 'progress') recomparing.onProgress(message.fraction);
        else if (message.type === 'recompared') {
          const { outcome, view, pdfPages, hidden } = message;
          recomparing.finish({
            kind: 'recompared', hidden,
            outcome: outcome.kind === 'result' ? { ...outcome, ...(view ? { view } : {}), ...(pdfPages ? { pdfPages } : {}) } : outcome,
          });
        } else if (message.type === 'failed') recomparing.finish({ kind: 'failed', error: message.error, ...(message.load ? { load: true as const } : {}) });
        return;
      }
      const drawing = this.drawing;
      if (drawing && message.id === drawing.id) {
        if (message.type === 'drawn') drawing.finish(message.outcome);
        else if (message.type === 'failed') drawing.finish({ kind: 'failed', error: message.error, ...(message.load ? { load: true as const } : {}) });
        return;
      }
      const svgPictures = this.svgPictures;
      if (svgPictures && message.id === svgPictures.id) {
        if (message.type === 'svg-areas') svgPictures.finish(message.outcome);
        else if (message.type === 'failed') svgPictures.finish({ kind: 'failed', error: message.error, ...(message.load ? { load: true as const } : {}) });
        return;
      }
      const running = this.running;
      if (!running || message.id !== running.id) return;
      if (running.kind === 'pages') {
        if (message.type === 'pages-progress') running.onProgress({ file: message.file, page: message.page, pages: message.pages });
        else if (message.type === 'pages') running.finish(message.outcome);
        else if (message.type === 'failed') running.finish({ kind: 'failed', error: message.error, ...(message.load ? { load: true as const } : {}) });
        return;
      }
      if (message.type === 'md-reading') {
        // The reading of a Markdown file starts or stops (decision 188).
        if (message.state === 'start') this.startMarkdownReading(running, message.file);
        else this.stopMarkdownReading();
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
        this.holdsFiles = message.keeps === true;
        // `load`: a file of ours could not be loaded while the comparison ran (Stage 10 Part B, decision 186).
        const load = message.load ? { load: true as const } : {};
        running.finish(outcome.kind === 'result' && (view || pictures || pdfPages)
          ? { ...outcome, ...(view ? { view } : {}), ...(pictures ? { pictures } : {}), ...(pdfPages ? { pdfPages } : {}), ...load } : outcome);
      }
      else if (message.type === 'failed') running.finish({ kind: 'failed', error: message.error, ...(message.load ? { load: true as const } : {}) });
    };
    worker.onerror = (event) => {
      // The worker was not ready: it could not be loaded (its script did not arrive).
      const load = ready ? {} : { load: true as const };
      this.dropRegrouping();
      this.recomparing?.finish({ kind: 'failed', error: event.message, ...load });
      this.holdsFiles = false;
      this.drawing?.finish({ kind: 'failed', error: event.message, ...load });
      this.holdsPictures = false;
      this.worker?.terminate();
      this.worker = undefined;
      this.running?.finish({ kind: 'failed', error: event.message, ...load });
    };
    this.worker = worker;
    return worker;
  }
}
