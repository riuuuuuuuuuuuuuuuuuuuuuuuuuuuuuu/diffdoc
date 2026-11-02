// Reads the pages of a PDF pair with several workers (Stage 6 Part C1, SPEC
// Stage 6 decision 144), with progress ("Reading page N of M") and Cancel.
//
// - Worker count: at most 4, never more than navigator.hardwareConcurrency,
//   and 2 when the images are large. Page 1 of each file is read first; if
//   its largest decoded image is LARGE_IMAGE_BYTES or more (a colour scan, or
//   a big grey scan: pdf.js holds a grey JPEG as RGB), at most 2 workers read
//   the pair, so the renderer stays under 1 GB.
// - Old and new share the pool. Workers are given a home file in turn (old,
//   new, old, new) and take its pages one at a time; a worker whose file has
//   no pages left closes it and helps with the other file.
// - Results are put back in page order, so the fingerprints do not depend on
//   the worker count. Only the diagnostic `slowPath` flag can: pdf.js shares an
//   image across pages from the second page that uses it, and which page that
//   is inside one worker depends on how the pages were split.
// - Every worker must open both files with the same options (decision 142).
// - Cancel, an error or the end terminates every worker: nothing is kept, no
//   half result is returned.

import { ReadRefusal } from '../refusal.ts';
import type { RefusalMessage } from '../../model/messages.ts';
import { openPageReader, pageFingerprints, type PageEnvironment, type PageFingerprint, type PageRead, type PageReader } from './pages.ts';

export type Side = 'old' | 'new';

export const MAX_PAGE_WORKERS = 4;
/** A decoded image this big makes the pair "large" (decision 144): 16 MB, about a 4 MP colour or 5.3 MP grey page. */
export const LARGE_IMAGE_BYTES = 16_000_000;

/** One worker as the pool sees it: in another thread (workerPort) or in this one (inThreadPort). */
export interface PagePort {
  open(side: Side, bytes: Uint8Array): Promise<{ readonly pageCount: number; readonly optionsKey: string }>;
  read(side: Side, page: number): Promise<PageRead>;
  close(side: Side): Promise<void>;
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
  readonly createPort: () => PagePort;
  /** navigator.hardwareConcurrency. */
  readonly hardwareConcurrency?: number;
  /** For tests: this many workers, whatever the rule says. */
  readonly workers?: number;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: PageProgress) => void;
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

/** The rule of decision 144. */
export function chooseWorkerCount(hardwareConcurrency: number | undefined, firstPages: readonly PageRead[]): number {
  const limit = Math.max(1, Math.min(MAX_PAGE_WORKERS, Math.floor(hardwareConcurrency ?? MAX_PAGE_WORKERS)));
  const large = firstPages.some((p) => p.largestImageBytes >= LARGE_IMAGE_BYTES);
  return large ? Math.min(limit, 2) : limit;
}

const abortError = () => new DOMException('The page read was cancelled.', 'AbortError');

export async function readPairPages(oldBytes: Uint8Array, newBytes: Uint8Array, options: PairPagesOptions): Promise<PairPages> {
  const { signal } = options;
  signal?.throwIfAborted();
  const bytes: Record<Side, Uint8Array> = { old: oldBytes, new: newBytes };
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
    const { pageCount, optionsKey } = await guard(side, port.open(side, bytes[side]));
    keys.add(optionsKey);
    if (keys.size > 1) throw new Error('The two files were opened with different pdf.js options (SPEC Stage 6 decision 142).');
    counts[side] = pageCount;
  };
  const readOne = async (port: PagePort, side: Side, page: number) => {
    const read = await guard(side, port.read(side, page));
    if (stopped) throw abortError();
    reads[side][page - 1] = read;
    done[side]++;
    options.onProgress?.({ side, done: done[side], pages: counts[side]! });
  };
  const add = () => { const port = options.createPort(); ports.push(port); return port; };

  try {
    // Page 1 of each file first: it chooses the worker count.
    const limit = Math.max(1, Math.min(MAX_PAGE_WORKERS, Math.floor(options.workers ?? options.hardwareConcurrency ?? MAX_PAGE_WORKERS)));
    const first = add();
    const second = limit > 1 ? add() : first;
    await Promise.all((['old', 'new'] as const).map(async (side) => {
      const port = side === 'old' ? first : second;
      await open(port, side);
      await readOne(port, side, 1);
    }));
    const workers = options.workers ?? chooseWorkerCount(options.hardwareConcurrency, [reads.old[0]!, reads.new[0]!]);
    while (ports.length < workers) add();
    ports.splice(workers).forEach((port) => port.terminate()); // only when forced lower than 2
    const take = (side: Side) => (next[side] <= counts[side]! ? next[side]++ : undefined);
    await Promise.all(ports.map(async (port, k) => {
      const home: Side = k % 2 === 0 || workers === 1 ? 'old' : 'new';
      for (const side of [home, home === 'old' ? 'new' : 'old'] as const) {
        for (let page = take(side); page !== undefined; page = take(side)) {
          await open(port, side);
          await readOne(port, side, page);
        }
        if (opened.get(port)?.has(side)) await guard(side, port.close(side));
      }
    }));
    signal?.throwIfAborted();
    return { old: pageFingerprints(reads.old), new: pageFingerprints(reads.new), workers, optionsKey: [...keys][0]! };
  } catch (error) {
    throw signal?.aborted ? abortError() : error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    stopAll();
  }
}

/**
 * A worker in this thread: Node tests, and a browser that cannot start a worker from a worker. pdf.js gets a
 * copy of the bytes, because the pool opens the same bytes in every port; with `take` (a page worker, whose
 * bytes were sent to it) it gets the bytes themselves.
 */
export function inThreadPort(env: PageEnvironment, take = false): PagePort {
  const readers = new Map<Side, PageReader>();
  return {
    async open(side, bytes) {
      const reader = await openPageReader(bytes, env, { take });
      readers.set(side, reader);
      return { pageCount: reader.pageCount, optionsKey: reader.optionsKey };
    },
    read: (side, page) => readers.get(side)!.read(page),
    async close(side) {
      const reader = readers.get(side);
      readers.delete(side);
      await reader?.close();
    },
    terminate() {
      for (const reader of readers.values()) void reader.close();
      readers.clear();
    },
  };
}

// ---------------------------------------------------------------- across a worker boundary

/** Messages to a page worker (pages.worker.ts). */
export type ToPageWorker =
  | { readonly id: number; readonly type: 'open'; readonly side: Side; readonly bytes: ArrayBuffer; readonly assetBase: string }
  | { readonly id: number; readonly type: 'read'; readonly side: Side; readonly page: number }
  | { readonly id: number; readonly type: 'close'; readonly side: Side };

export type FromPageWorker =
  | { readonly id: number; readonly ok: true; readonly result: unknown }
  | { readonly id: number; readonly ok: false; readonly error: string; readonly refusal?: RefusalMessage };

/** The parts of a browser Worker a port needs. */
export interface PageWorkerLike {
  postMessage(message: ToPageWorker, transfer: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FromPageWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** A port around a page worker in another thread. */
export function workerPort(worker: PageWorkerLike, assetBase: string): PagePort {
  let nextId = 1;
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  /** Set once the worker failed or was stopped: every request after it fails at once. */
  let failure: unknown;
  const failAll = (error: unknown) => { failure ??= error; for (const w of waiting.values()) w.reject(error); waiting.clear(); };
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    waiting.delete(data.id);
    if (data.ok) w.resolve(data.result);
    else w.reject(data.refusal ? new ReadRefusal(data.refusal) : new Error(data.error));
  };
  worker.onerror = (event) => {
    event.preventDefault?.();
    failAll(new Error(`A page worker stopped: ${event.message || 'no reason given'}`));
  };
  const send = <T>(message: WithoutId<ToPageWorker>, transfer: Transferable[] = []) => new Promise<T>((resolve, reject) => {
    if (failure !== undefined) { reject(failure); return; }
    const id = nextId++;
    waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker.postMessage({ ...message, id } as ToPageWorker, transfer);
  });
  return {
    open: (side, bytes) => {
      // The caller keeps its bytes (other workers open them too), so this worker is sent a copy, moved, not cloned.
      const copy = bytes.slice().buffer;
      return send({ type: 'open', side, bytes: copy, assetBase }, [copy]);
    },
    read: (side, page) => send({ type: 'read', side, page }),
    close: (side) => send({ type: 'close', side }),
    terminate: () => { worker.terminate(); failAll(new DOMException('The page worker was stopped.', 'AbortError')); },
  };
}

/** The page worker's side: answers a port's messages with an in-thread port of its own. */
export function servePageWorker(environment: (assetBase: string) => PageEnvironment, post: (message: FromPageWorker, transfer: Transferable[]) => void) {
  let port: PagePort | undefined;
  return async (message: ToPageWorker) => {
    try {
      if (message.type === 'open') {
        port ??= inThreadPort(environment(message.assetBase), true); // the file was sent to this worker: pdf.js takes it, no copy
        post({ id: message.id, ok: true, result: await port.open(message.side, new Uint8Array(message.bytes)) }, []);
      } else if (message.type === 'read') {
        const read = await port!.read(message.side, message.page);
        post({ id: message.id, ok: true, result: read }, [read.thumbnail.buffer as ArrayBuffer]);
      } else {
        await port?.close(message.side);
        post({ id: message.id, ok: true, result: undefined }, []);
      }
    } catch (error) {
      post({
        id: message.id, ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        ...(error instanceof ReadRefusal ? { refusal: error.refusal } : {}),
      }, []);
    }
  };
}
