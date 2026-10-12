// The page's side: runs one comparison at a time in a worker, reports
// progress, and cancels (IN-9).
//
// Cancelling stops the worker outright rather than asking it to stop, because
// a long diff cannot read messages while it runs. A fresh worker is made for
// the next comparison, which also releases the old one's memory (PRV-6).

import type { CompareOptions } from '../compare/options.ts';
import type { InputFile } from '../intake/intake.ts';
import type { ComparisonResult, Refusal } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** The parts of a browser Worker this client uses. */
export interface WorkerLike {
  postMessage(message: ToWorker, transfer: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export type RunOutcome =
  | Refusal
  /** `view` is what the document views draw: TXT and Markdown, or Word. */
  | (ComparisonResult & { readonly view?: DocumentView | WordView })
  /** The user cancelled. Show MESSAGES.cancelled. */
  | { readonly kind: 'cancelled' }
  /** The engine broke. Not a section 8 situation. */
  | { readonly kind: 'failed'; readonly error: string };

interface Running {
  readonly id: number;
  readonly finish: (outcome: RunOutcome) => void;
  readonly onProgress: (fraction: number) => void;
}

export class ComparisonWorker {
  private worker: WorkerLike | undefined;
  private running: Running | undefined;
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

  /** Stop the running comparison, if any. Its promise resolves with { kind: 'cancelled' }. */
  cancel(): void {
    if (!this.running) return;
    this.worker?.terminate();
    this.worker = undefined;
    this.running.finish({ kind: 'cancelled' });
  }

  /** Stop and release the worker for good. */
  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = undefined;
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const worker = this.createWorker();
    worker.onmessage = (event) => {
      const message = event.data;
      const running = this.running;
      if (!running || message.id !== running.id) return;
      if (message.type === 'progress') running.onProgress(message.fraction);
      else if (message.type === 'done') {
        const { outcome, view } = message;
        running.finish(view && outcome.kind === 'result' ? { ...outcome, view } : outcome);
      }
      else running.finish({ kind: 'failed', error: message.error });
    };
    worker.onerror = (event) => {
      this.worker?.terminate();
      this.worker = undefined;
      this.running?.finish({ kind: 'failed', error: event.message });
    };
    this.worker = worker;
    return worker;
  }
}
