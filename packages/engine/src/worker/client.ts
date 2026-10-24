// The page's side: runs one comparison at a time in a worker, reports
// progress, and cancels (IN-9).
//
// Cancelling stops the worker outright rather than asking it to stop, because
// a long diff cannot read messages while it runs. A fresh worker is made for
// the next comparison, which also releases the old one's memory (PRV-6).

import type { CompareOptions } from '../compare/options.ts';
import type { InputFile } from '../intake/intake.ts';
import { RASTER_FORMATS } from '../model/file.ts';
import type { ComparisonResult, Refusal } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';
import type { FromWorker, PictureInfo, ToWorker } from './protocol.ts';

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
  | (ComparisonResult & { readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo })
  /** The user cancelled. Show MESSAGES.cancelled. */
  | { readonly kind: 'cancelled' }
  /** The engine broke. Not a section 8 situation. */
  | { readonly kind: 'failed'; readonly error: string };

interface Running {
  readonly id: number;
  readonly finish: (outcome: RunOutcome) => void;
  readonly onProgress: (fraction: number) => void;
}

interface Regrouping {
  readonly id: number;
  readonly finish: (outcome: ComparisonResult | undefined) => void;
}

export class ComparisonWorker {
  private worker: WorkerLike | undefined;
  private running: Running | undefined;
  /** The slider's request in flight, if any. A newer one replaces it. */
  private regrouping: Regrouping | undefined;
  /** The worker holds an image comparison's pictures and difference map for the slider (PRV-6). */
  private holdsPictures = false;
  private nextId = 1;
  private readonly createWorker: () => WorkerLike;

  constructor(createWorker: () => WorkerLike) {
    this.createWorker = createWorker;
  }

  /** Compare two files in the background. Starting a new comparison cancels the one running. */
  compare(
    oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, onProgress: (fraction: number) => void = () => {},
  ): Promise<RunOutcome> {
    this.cancel();
    this.dropRegrouping();
    this.holdsPictures = false;
    const id = this.nextId++;
    const worker = this.ensureWorker();
    // Copy into fresh buffers so transferring them never detaches the caller's bytes.
    const oldBytes = oldFile.bytes.slice().buffer;
    const newBytes = newFile.bytes.slice().buffer;
    return new Promise<RunOutcome>((resolve) => {
      this.running = {
        id,
        onProgress,
        finish: (outcome) => {
          this.running = undefined;
          resolve(outcome);
        },
      };
      const request: ToWorker = {
        type: 'compare', id, options,
        old: { name: oldFile.name, bytes: oldBytes },
        new: { name: newFile.name, bytes: newBytes },
      };
      worker.postMessage(request, [oldBytes, newBytes]);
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
   * The result was closed: let go of what the slider kept (PRV-6). The worker is ended, which is the only
   * release a browser guarantees; the next comparison makes a fresh one. Documents keep nothing, so their
   * worker stays.
   */
  release(): void {
    this.dropRegrouping();
    if (!this.holdsPictures || this.running) return;
    this.holdsPictures = false;
    this.worker?.terminate();
    this.worker = undefined;
  }

  /** Stop the running comparison, if any. Its promise resolves with { kind: 'cancelled' }. */
  cancel(): void {
    this.dropRegrouping();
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
      const running = this.running;
      if (!running || message.id !== running.id) return;
      if (message.type === 'progress') running.onProgress(message.fraction);
      else if (message.type === 'done') {
        const { outcome, view, pictures } = message;
        this.holdsPictures = outcome.kind === 'result' && !view && (RASTER_FORMATS as readonly string[]).includes(outcome.fileDetails.old.format);
        running.finish(outcome.kind === 'result' && (view || pictures) ? { ...outcome, ...(view ? { view } : {}), ...(pictures ? { pictures } : {}) } : outcome);
      }
      else running.finish({ kind: 'failed', error: message.error });
    };
    worker.onerror = (event) => {
      this.dropRegrouping();
      this.holdsPictures = false;
      this.worker?.terminate();
      this.worker = undefined;
      this.running?.finish({ kind: 'failed', error: event.message });
    };
    this.worker = worker;
    return worker;
  }
}
