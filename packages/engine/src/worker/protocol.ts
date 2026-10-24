// Messages between the page and the comparison worker (IN-9, PERF-1).

import type { Raster } from '../model/file.ts';
import type { CompareOptions } from '../compare/options.ts';
import type { ComparisonOutcome } from '../model/result.ts';
import type { DocumentView, WordView } from '../view/document.ts';

/**
 * A move of the plane: the point (x, y) goes to (a x - b y + tx, b x + a y + ty). Shift, scale and rotation
 * together, in continuous coordinates where pixel i spans i to i + 1 (the same form as the alignment's).
 */
export interface PictureMove { readonly a: number; readonly b: number; readonly tx: number; readonly ty: number }

/** What the picture views need beside the files (Part F1). Empty for a result with nothing to add. */
export interface PictureInfo {
  /** Where a point of the old picture falls in the new one, in the real pictures' pixels, when the pictures were moved to line up. Absent: the canvas-ratio frame. */
  readonly toNew?: PictureMove;
  /**
   * A file stored with an orientation tag, as its upright pixels (a copy, transferred): browsers differ in how they
   * apply the tag, so the views draw these pixels, not the original file. The picture may be smaller than the real
   * size when it was reduced (decision 99); the views stretch it to the real size.
   */
  readonly upright?: { readonly old?: Raster; readonly new?: Raster };
}

export interface WorkerFile {
  readonly name: string;
  /** Transferred, not copied. */
  readonly bytes: ArrayBuffer;
}

export type ToWorker =
  | {
    readonly type: 'compare';
    readonly id: number;
    readonly old: WorkerFile;
    readonly new: WorkerFile;
    readonly options: CompareOptions;
  }
  /** The last image comparison again at another sensitivity, from the difference map the worker kept (plan 3.12). Answered with `done`, or `failed` when nothing is kept. */
  | { readonly type: 'regroup'; readonly id: number; readonly sensitivity: number };

export type FromWorker =
  | { readonly type: 'progress'; readonly id: number; readonly fraction: number }
  /** `view` is what the document views draw: TXT and Markdown (DocumentView) or Word (WordView). `pictures` is what the picture views draw with: images only. */
  | { readonly type: 'done'; readonly id: number; readonly outcome: ComparisonOutcome; readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo }
  /** Something broke inside the engine. Not a section 8 message; the page decides what to show. */
  | { readonly type: 'failed'; readonly id: number; readonly error: string };
