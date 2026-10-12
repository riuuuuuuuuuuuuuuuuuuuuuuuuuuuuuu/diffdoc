// Messages between the page and the comparison worker (IN-9, PERF-1).

import type { CompareOptions } from '../compare/options.ts';
import type { ComparisonOutcome } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';

export interface WorkerFile {
  readonly name: string;
  /** Transferred, not copied. */
  readonly bytes: ArrayBuffer;
}

export type ToWorker = {
  readonly type: 'compare';
  readonly id: number;
  readonly old: WorkerFile;
  readonly new: WorkerFile;
  readonly options: CompareOptions;
};

export type FromWorker =
  | { readonly type: 'progress'; readonly id: number; readonly fraction: number }
  /** `view` is what the document views draw: TXT and Markdown (DocumentView) or Word (WordView). */
  | { readonly type: 'done'; readonly id: number; readonly outcome: ComparisonOutcome; readonly view?: DocumentView | WordView }
  /** Something broke inside the engine. Not a section 8 message; the page decides what to show. */
  | { readonly type: 'failed'; readonly id: number; readonly error: string };
