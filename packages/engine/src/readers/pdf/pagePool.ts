// Reads the pages of a PDF pair with several workers (Stage 6 Part C1, SPEC
// Stage 6 decision 144), with progress ("Reading page N of M") and Cancel.
//
// - Worker count: at most 4, never more than navigator.hardwareConcurrency,
//   and 2 when the images are large. The first, middle and last pages of each
//   file are read first (they are not read again later); if the largest
//   decoded image on any of them is LARGE_IMAGE_BYTES or more (a colour scan,
//   or a big grey scan: pdf.js holds a grey JPEG as RGB), at most 2 workers
//   read the pair, to hold the renderer's memory down.
// - The files are Blobs (a File the user chose is one), not bytes: each worker
//   reads its own bytes from the Blob and hands them to pdf.js without a copy,
//   so the caller holds no bytes for the page reading. A Blob that cannot be
//   read (the file was changed or moved on disk) ends the run with
//   MESSAGES.fileUnreadable, naming the file.
// - Old and new share the pool. Workers are given a home file in turn (old,
//   new, old, new) and take its pages one at a time; a worker whose file has
//   no pages left to hand out closes it before it opens the other file, so no
//   worker ever holds both files.
// - Results are put back in page order, so the fingerprints do not depend on
//   the worker count. Only the diagnostic `slowPath` flag can: pdf.js shares an
//   image across pages from the second page that uses it, and which page that
//   is inside one worker depends on how the pages were split.
// - Every worker must open both files with the same options (decision 142).
// - Cancel, an error or the end terminates every worker: nothing is kept, no
//   half result is returned.

import { ReadRefusal } from '../refusal.ts';
import { LoadFailure, loadFailure, noteLoadFailure } from '../../model/load.ts';
import { MESSAGES, type RefusalMessage } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { openPageReader, pageFingerprints, type PageEnvironment, type PageFingerprint, type PageRead, type PageReader } from './pages.ts';
import type { OcrEngine, OcrReading, ReadScan } from './ocr.ts';

export type Side = 'old' | 'new';

/**
 * Reads a picture of a scanned page (Stage 7 Part C2b): the pool's one engine, which reads one
 * page at a time. The grey picture is in the page worker's pixels; the words come back to it.
 */
export type { ReadScan };

export const MAX_PAGE_WORKERS = 4;
/** A decoded image this big makes the pair "large" (decision 144): 16 MB, about a 4 MP colour or 5.3 MP grey page. */
export const LARGE_IMAGE_BYTES = 16_000_000;

/** One worker as the pool sees it: in another thread (workerPort) or in this one (inThreadPort). */
export interface PagePort {
  /** Reads the file's bytes itself, from the Blob. */
  open(side: Side, file: Blob): Promise<{ readonly pageCount: number; readonly optionsKey: string }>;
  read(side: Side, page: number): Promise<PageRead>;
  close(side: Side): Promise<void>;
  /**
   * Reads a picture of a scanned page (Stage 7 Part C2b): the pool's one engine. Absent when
   * this port cannot read a picture, and then a page with no text of its own is left alone.
   */
  readScan?: ReadScan;
  /**
   * The pages that have no text of their own (decision 2): the scanned pages. The quick pass of
   * Stage 7 Part E follow-up: only the text is asked of each page, so the count of the scanned
   * pages is known before the pages are read.
   */
  textlessPages?: (side: Side) => Promise<readonly number[]>;
  /** Stops it at once and lets go of everything it holds. */
  terminate(): void;
}

export interface PageProgress {
  readonly side: Side;
  /** Pages of that file read so far. */
  readonly done: number;
  readonly pages: number;
}

export interface PairPagesOptions {
  /**
   * Makes a worker. It is given the way to read a picture of a scanned page (Stage 7 Part C2b):
   * the pool's one engine, which reads one page at a time.
   */
  readonly createPort: (readScan?: ReadScan) => PagePort;
  /** navigator.hardwareConcurrency. */
  readonly hardwareConcurrency?: number;
  /** For tests: this many workers, whatever the rule says. */
  readonly workers?: number;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: PageProgress) => void;
  /** For tests: a lower character cap than LIMITS.pdfMaxTextCharacters. */
  readonly maxCharacters?: number;
  /**
   * The reading engine of scanned pages (Stage 7 Part C2b, decision 9): one engine for the whole
   * pool, so only one copy of the core and the model is in memory. Its files are fetched when
   * the first scanned page is read, and it is let go when the pages are read (or the run ends).
   */
  readonly ocr?: OcrEngine;
  /**
   * The scanned pages that are about to be read (Stage 7 Part E, decision 14): how many there
   * are, before the first one is read, so the site can say how long the reading may take.
   */
  readonly onScans?: (info: { readonly pages: number }) => void;
  /** The scanned pages read so far, of how many (Stage 7 Part E, decision 14). */
  readonly onScanProgress?: (progress: { readonly done: number; readonly pages: number }) => void;
}

export interface PairPages {
  readonly old: PageFingerprint[];
  readonly new: PageFingerprint[];
  readonly workers: number;
  readonly optionsKey: string;
}

/** A file refused while its pages were read: the message, and which file. */
export class PageRefusal extends ReadRefusal {
  readonly side: Side;
  constructor(refusal: RefusalMessage, side: Side) {
    super(refusal);
    this.side = side;
  }
}

/** The pages read first to choose the worker count: the first, middle and last, each once. */
export function samplePages(pageCount: number): number[] {
  return [...new Set([1, Math.ceil(pageCount / 2), pageCount])].filter((n) => n >= 1);
}

/** The rule of decision 144, from the sampled pages of both files. */
export function chooseWorkerCount(hardwareConcurrency: number | undefined, sampled: readonly PageRead[]): number {
  const limit = Math.max(1, Math.min(MAX_PAGE_WORKERS, Math.floor(hardwareConcurrency ?? MAX_PAGE_WORKERS)));
  const large = sampled.some((p) => p.largestImageBytes >= LARGE_IMAGE_BYTES);
  return large ? Math.min(limit, 2) : limit;
}

const abortError = () => new DOMException('The page read was cancelled.', 'AbortError');

/** A Blob's bytes, or MESSAGES.fileUnreadable when the browser cannot read it (the file changed or moved on disk). */
export async function readBlob(file: Blob): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new ReadRefusal(MESSAGES.fileUnreadable);
  }
}

export async function readPairPages(oldFile: Blob, newFile: Blob, options: PairPagesOptions): Promise<PairPages> {
  const { signal } = options;
  signal?.throwIfAborted();
  // One engine for the whole pool (decision 9): the workers take turns with it, and only one
  // reading runs at a time. The engine's files are fetched when the first scanned page is read.
  const engine = options.ocr;
  let chain: Promise<unknown> = Promise.resolve();
  /** The scanned pages read so far: the pool counts them, so the site can count them too. */
  let readScans = 0;
  /** The scanned pages there are, known after the quick pass (Stage 7 Part E follow-up). */
  let toRead = 0;
  /** The scanned pages of each file, known after the quick pass: the limit is per file (decision 5). */
  const scanned: Record<Side, number> = { old: 0, new: 0 };
  const readScan: ReadScan | undefined = engine
    ? (grey) => {
      const next = chain.then(() => engine.read(grey));
      chain = next.catch(() => undefined);
      return next;
    }
    : undefined;
  const files: Record<Side, Blob> = { old: oldFile, new: newFile };
  const ports: PagePort[] = [];
  let stopped = false;
  const stopAll = () => { if (stopped) return; stopped = true; for (const port of ports) port.terminate(); };
  let failCancel: (error: unknown) => void = () => {};
  const cancelled = new Promise<never>((_, reject) => { failCancel = reject; });
  cancelled.catch(() => {});
  const onAbort = () => { stopAll(); failCancel(abortError()); };
  signal?.addEventListener('abort', onAbort, { once: true });

  const keys = new Set<string>();
  const counts: Partial<Record<Side, number>> = {};
  const reads: Record<Side, PageRead[]> = { old: [], new: [] };
  const done: Record<Side, number> = { old: 0, new: 0 };
  const characters: Record<Side, number> = { old: 0, new: 0 };
  const cap = options.maxCharacters ?? LIMITS.pdfMaxTextCharacters;
  const next: Record<Side, number> = { old: 2, new: 2 };
  const opened = new Map<PagePort, Set<Side>>();

  const guard = async <T>(side: Side, work: Promise<T>): Promise<T> => {
    try {
      return await Promise.race([work, cancelled]);
    } catch (error) {
      if (error instanceof ReadRefusal && !(error instanceof PageRefusal)) throw new PageRefusal(error.refusal, side);
      throw error;
    }
  };
  const open = async (port: PagePort, side: Side) => {
    const sides = opened.get(port) ?? new Set<Side>();
    opened.set(port, sides);
    if (sides.has(side)) return;
    sides.add(side);
    const { pageCount, optionsKey } = await guard(side, port.open(side, files[side]));
    keys.add(optionsKey);
    if (keys.size > 1) throw new Error('The two files were opened with different pdf.js options (SPEC Stage 6 decision 142).');
    counts[side] = pageCount;
  };
  const readOne = async (port: PagePort, side: Side, page: number) => {
    const read = await guard(side, port.read(side, page));
    if (stopped) throw abortError();
    reads[side][page - 1] = read;
    // The text reader's character cap, over the file's pages read so far (in any order: the total is what counts).
    for (const item of read.items) characters[side] += item.text.length;
    if (characters[side] > cap) throw new PageRefusal(MESSAGES.unsafe, side);
    done[side]++;
    options.onProgress?.({ side, done: done[side], pages: counts[side]! });
    // A page that was read from a scan (Stage 7 Part E follow-up): the site counts the pages of the
    // reading. It is the page that counts, not the reading: a page read again turned (decision 21)
    // is still one page.
    if (read.scannedItems) options.onScanProgress?.({ done: ++readScans, pages: toRead });
  };
  const add = () => {
    if (stopped) throw abortError(); // never a port after the pool has stopped: nothing would terminate it
    const port = options.createPort(readScan);
    ports.push(port);
    return port;
  };

  try {
    // The sampled pages of each file first (first, middle, last), one file in each of two workers: they choose the
    // worker count, and are not read again. A single worker has nothing to choose: it reads page 1 only, and reads
    // the new file only after it has closed the old one.
    const limit = Math.max(1, Math.min(MAX_PAGE_WORKERS, Math.floor(options.workers ?? options.hardwareConcurrency ?? MAX_PAGE_WORKERS)));
    const first = add();
    const second = limit > 1 ? add() : first;
    if (limit === 1) next.new = 1;
    // The quick pass (Stage 7 Part E follow-up): the pages that have no text of their own (the scanned
    // ones, decision 2) are found before the pages are read, so the count of them is known before the
    // reading starts (decision 14) and the reading of the scans overlaps the reading of the pages, as
    // it did in Part C2b. Only the text is asked of each page: no drawing, no fingerprint.
    const quick = async (side: Side, port: PagePort) => {
      await open(port, side);
      const pages = (await port.textlessPages?.(side)) ?? [];
      toRead += pages.length;
      scanned[side] = pages.length;
      return pages;
    };
    if (limit > 1) {
      await Promise.all([quick('old', first), quick('new', second)]);
    } else {
      // One worker: it holds one file at a time, so the new file is asked after the old one is closed.
      await quick('old', first);
      if (opened.get(first)?.delete('old')) await guard('old', first.close('old'));
      await quick('new', first);
      if (opened.get(first)?.delete('new')) await guard('new', first.close('new'));
    }
    // The limit of 50 scanned pages a file (decision 5): the file is refused now, before any page is
    // drawn or read, so no page is silently skipped and no reading engine is even asked for. The
    // old file is checked first, so the same pair always refuses the same side.
    for (const side of ['old', 'new'] as const) {
      if (scanned[side] > LIMITS.scannedPages) throw new PageRefusal(MESSAGES.tooManyScannedPages(scanned[side]), side);
    }
    // The count of the scanned pages, before the first one is read: the site says how long the
    // reading may take (decision 14).
    options.onScans?.({ pages: toRead });
    await Promise.all((limit > 1 ? ['old', 'new'] as const : ['old'] as const).map(async (side) => {
      const port = side === 'old' ? first : second;
      await open(port, side);
      for (const page of limit === 1 ? [1] : samplePages(counts[side]!)) await readOne(port, side, page);
    }));
    const sampled = [...reads.old, ...reads.new].filter((read) => read !== undefined);
    const workers = limit === 1 ? 1 : options.workers ?? chooseWorkerCount(options.hardwareConcurrency, sampled);
    while (ports.length < workers) add();
    ports.splice(workers).forEach((port) => port.terminate()); // only when forced lower than 2
    const take = (side: Side) => {
      while (next[side] <= counts[side]! && reads[side][next[side] - 1]) next[side]++; // a sampled page, read already
      return next[side] <= counts[side]! ? next[side]++ : undefined;
    };
    await Promise.all(ports.map(async (port, k) => {
      const home: Side = k % 2 === 0 || workers === 1 ? 'old' : 'new';
      for (const side of [home, home === 'old' ? 'new' : 'old'] as const) {
        if (counts[side] === undefined) await open(port, side); // a single worker: the new file, after the old one
        for (let page = take(side); page !== undefined; page = take(side)) {
          await open(port, side);
          await readOne(port, side, page);
        }
        // No pages of this file left to hand out: close it before opening the other file.
        if (opened.get(port)?.delete(side)) await guard(side, port.close(side));
      }
    }));
    signal?.throwIfAborted();
    return { old: pageFingerprints(reads.old), new: pageFingerprints(reads.new), workers, optionsKey: [...keys][0]! };
  } catch (error) {
    throw signal?.aborted ? abortError() : error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    stopAll();
    // The engine is let go when the pages are read, and when the run is cancelled (decision 9).
    await engine?.close().catch(() => undefined);
  }
}

/**
 * A worker in this thread: Node tests, a page worker serving its port, and a browser that cannot start a worker
 * from a worker. Each open reads the file's bytes from its Blob, once, and pdf.js takes them without a copy.
 */
export function inThreadPort(env: PageEnvironment, readScan?: ReadScan): PagePort {
  const readers = new Map<Side, PageReader>();
  return {
    async open(side, file) {
      const reader = await openPageReader(await readBlob(file), env, { take: true, ...(readScan ? { readScan } : {}) });
      readers.set(side, reader);
      return { pageCount: reader.pageCount, optionsKey: reader.optionsKey };
    },
    read: (side, page) => readers.get(side)!.read(page),
    async close(side) {
      const reader = readers.get(side);
      readers.delete(side);
      await reader?.close();
    },
    ...(readScan ? { readScan } : {}),
    textlessPages: (side) => readers.get(side)!.textlessPages(),
    terminate() {
      for (const reader of readers.values()) void reader.close();
      readers.clear();
    },
  };
}

// ---------------------------------------------------------------- across a worker boundary

/**
 * A page worker asks the pool to read a picture of a scanned page (Stage 7 Part C2b): the pool
 * holds the one engine, and the workers take turns with it. The pixels are transferred, not copied.
 */
export interface OcrRequest {
  readonly type: 'ocr-request';
  readonly id: number;
  readonly width: number;
  readonly height: number;
  /** The grey pixels, row by row. */
  readonly pixels: ArrayBuffer;
}

/** The pool's answer: the words the reader found, or why there are none. */
export type OcrReply =
  | { readonly id: number; readonly type: 'ocr-reply'; readonly ok: true; readonly words: readonly OcrReading[] }
  | { readonly id: number; readonly type: 'ocr-reply'; readonly ok: false; readonly error: string };

/** Messages to a page worker (pages.worker.ts). */
export type ToPageWorker =
  /** A Blob is sent as a reference to the same data, not a copy of it. */
  | { readonly id: number; readonly type: 'open'; readonly side: Side; readonly file: Blob; readonly assetBase: string; readonly canReadScan: boolean }
  | { readonly id: number; readonly type: 'read'; readonly side: Side; readonly page: number }
  /** The quick pass (Stage 7 Part E follow-up): the pages that have no text of their own. */
  | { readonly id: number; readonly type: 'textless'; readonly side: Side }
  | { readonly id: number; readonly type: 'close'; readonly side: Side }
  | OcrReply;

export type FromPageWorker =
  /**
   * The page worker is alive and its module has run (Stage 10 Part B, decision 186). A page worker
   * that fails before this message could not load: its script did not arrive, so the network is the
   * problem and not the user's file.
   */
  | { readonly type: 'ready' }
  /**
   * `load`: a file of ours could not be loaded while the page was read (the standard fonts, the
   * wasm fallbacks), so the network is the problem (Stage 10 Part B, decision 186).
   */
  | { readonly id: number; readonly ok: true; readonly result: unknown; readonly load?: true }
  /**
   * `load`: a file of ours could not be loaded in the page worker, so the network is the problem
   * and not the user's file (Stage 10 Part B, decision 186).
   */
  | { readonly id: number; readonly ok: false; readonly error: string; readonly refusal?: RefusalMessage; readonly load?: true }
  | OcrRequest;

/** The parts of a browser Worker a port needs. */
export interface PageWorkerLike {
  postMessage(message: ToPageWorker, transfer: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FromPageWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** Whether a message from a page worker is a request to read a picture of a scanned page. */
const isOcrRequest = (data: FromPageWorker): data is OcrRequest => 'type' in data && data.type === 'ocr-request';

/** A port around a page worker in another thread. */
export function workerPort(worker: PageWorkerLike, assetBase: string, readScan?: ReadScan): PagePort {
  let nextId = 1;
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  /** Set once the worker failed or was stopped: every request after it fails at once. */
  let failure: unknown;
  const failAll = (error: unknown) => { failure ??= error; for (const w of waiting.values()) w.reject(error); waiting.clear(); };
  /** The reading of a picture of a scanned page, for the pool's one engine (Stage 7 Part C2b). */
  const answerOcr = async (request: OcrRequest) => {
    if (!readScan) {
      worker.postMessage({ id: request.id, type: 'ocr-reply', ok: false, error: 'This pool has no reading engine.' }, []);
      return;
    }
    try {
      const words = await readScan({ width: request.width, height: request.height, pixels: new Uint8Array(request.pixels) });
      worker.postMessage({ id: request.id, type: 'ocr-reply', ok: true, words }, []);
    } catch (error) {
      worker.postMessage({ id: request.id, type: 'ocr-reply', ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }, []);
    }
  };
  // Whether the page worker has said that it is ready. A page worker that fails before that could
  // not load: its script did not arrive, so the network is the problem (Stage 10 Part B, decision 186).
  let ready = false;
  worker.onmessage = ({ data }) => {
    if ('type' in data && data.type === 'ready') { ready = true; return; }
    // A file of ours could not be loaded in the page worker: the pool says so too.
    if ('load' in data && data.load) noteLoadFailure();
    if (isOcrRequest(data)) { void answerOcr(data); return; }
    const w = waiting.get(data.id);
    if (!w) return;
    waiting.delete(data.id);
    if (data.ok) w.resolve(data.result);
    else if (data.load) { noteLoadFailure(); w.reject(new LoadFailure(data.error)); }
    else w.reject(data.refusal ? new ReadRefusal(data.refusal) : new Error(data.error));
  };
  worker.onerror = (event) => {
    event.preventDefault?.();
    const message = `A page worker stopped: ${event.message || 'no reason given'}`;
    if (!ready) { noteLoadFailure(); failAll(new LoadFailure(message)); return; }
    failAll(new Error(message));
  };
  const send = <T>(message: WithoutId<ToPageWorker>, transfer: Transferable[] = []) => new Promise<T>((resolve, reject) => {
    if (failure !== undefined) { reject(failure); return; }
    const id = nextId++;
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker.postMessage({ ...message, id } as ToPageWorker, transfer);
  });
  return {
    open: (side, file) => send({ type: 'open', side, file, assetBase, canReadScan: readScan !== undefined }),
    read: (side, page) => send({ type: 'read', side, page }),
    close: (side) => send({ type: 'close', side }),
    ...(readScan ? { readScan } : {}),
    textlessPages: (side) => send<readonly number[]>({ type: 'textless', side }),
    terminate: () => { worker.terminate(); failAll(new DOMException('The page worker was stopped.', 'AbortError')); },
  };
}

/**
 * The page worker's side: answers a port's messages with an in-thread port of its own.
 *
 * A picture of a scanned page is read by the pool's one engine (Stage 7 Part C2b, decision 9):
 * the page worker draws the page and asks the pool to read it, and the workers take turns.
 */
export function servePageWorker(environment: (assetBase: string) => PageEnvironment, post: (message: FromPageWorker, transfer: Transferable[]) => void) {
  /** Whether a file of ours could not be loaded in this worker (the standard fonts, the fallbacks). */
  const loadFlag = () => (loadFailure() ? { load: true as const } : {});
  let port: PagePort | undefined;
  let nextOcrId = 1;
  const pending = new Map<number, { resolve: (words: OcrReading[]) => void; reject: (error: unknown) => void }>();
  /** Asks the pool to read a picture of a scanned page, and waits for its answer. */
  const askPool: ReadScan = (grey) => new Promise<OcrReading[]>((resolve, reject) => {
    const id = nextOcrId++;
    const pixels = grey.pixels.buffer as ArrayBuffer;
    pending.set(id, { resolve, reject });
    post({ type: 'ocr-request', id, width: grey.width, height: grey.height, pixels }, [pixels]);
  });
  return async (message: ToPageWorker) => {
    if (message.type === 'ocr-reply') {
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (message.ok) waiting.resolve([...message.words]);
      else waiting.reject(new Error(message.error));
      return;
    }
    try {
      if (message.type === 'open') {
        // The pool says whether it can read a picture of a scanned page (Stage 7 Part C2b): only
        // then does this worker ask it to.
        port ??= inThreadPort(environment(message.assetBase), message.canReadScan ? askPool : undefined); // reads the Blob itself; pdf.js takes the bytes, no copy
        post({ id: message.id, ok: true, result: await port.open(message.side, message.file), ...loadFlag() }, []);
      } else if (message.type === 'read') {
        const read = await port!.read(message.side, message.page);
        post({ id: message.id, ok: true, result: read, ...loadFlag() }, [read.thumbnail.buffer as ArrayBuffer]);
      } else if (message.type === 'textless') {
        // The quick pass (Stage 7 Part E follow-up): the pages that have no text of their own.
        if (!port) throw new Error('This page worker has no file open.');
        post({ id: message.id, ok: true, result: await port.textlessPages?.(message.side) ?? [], ...loadFlag() }, []);
      } else {
        await port?.close(message.side);
        post({ id: message.id, ok: true, result: undefined }, []);
      }
    } catch (error) {
      post({
        id: message.id, ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        ...(error instanceof ReadRefusal ? { refusal: error.refusal } : {}),
        ...(loadFailure() ? { load: true as const } : {}),
      }, []);
    }
  };
}
