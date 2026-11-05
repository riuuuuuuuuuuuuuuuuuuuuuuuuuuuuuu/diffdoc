// Messages between the page and the comparison worker (IN-9, PERF-1).

import type { Raster } from '../model/file.ts';
import type { CompareOptions } from '../compare/options.ts';
import type { ComparisonOutcome, ComparisonResult } from '../model/result.ts';
import type { RefusalMessage } from '../model/messages.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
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

export type WorkerFile =
  | {
    readonly name: string;
    /** Transferred, not copied. */
    readonly bytes: ArrayBuffer;
  }
  /**
   * A PDF, as the File the user chose (Stage 6 Part C2): the page workers read its pages first, then this worker
   * reads its bytes once for the text comparison and drops them after it. A Blob is passed by reference, not copied.
   */
  | {
    readonly name: string;
    readonly blob: Blob;
  };

export type ToWorker =
  | {
    readonly type: 'compare';
    readonly id: number;
    readonly old: WorkerFile;
    readonly new: WorkerFile;
    readonly options: CompareOptions;
    /** With Blob files (PDF): the site's folder of pdf.js files ("https://…/pdfjs/"), for the page workers. */
    readonly assetBase?: string;
  }
  /** The last image comparison again at another sensitivity, from the difference map the worker kept (plan 3.12). Answered with `done`, or `failed` when nothing is kept. */
  | { readonly type: 'regroup'; readonly id: number; readonly sensitivity: number }
  /**
   * The page fingerprints of a PDF pair (Stage 6 Part C1, decisions 142 to 145). Answered with `pages-progress`
   * messages, then `pages` or `failed`. `assetBase` is the site's folder of pdf.js files ("https://…/pdfjs/").
   * The files are Blobs (the Files the user chose): this worker passes them on and holds no bytes; each page
   * worker reads its own.
   */
  | {
    readonly type: 'pages';
    readonly id: number;
    readonly old: Blob;
    readonly new: Blob;
    readonly assetBase: string;
    /** For checks: this many page workers, whatever decision 144's rule says. */
    readonly workers?: number;
  };

/** The answer to a `pages` request. */
export type PagesOutcome =
  | { readonly kind: 'pages'; readonly old: PageFingerprint[]; readonly new: PageFingerprint[]; readonly workers: number }
  | { readonly kind: 'refused'; readonly file: 'old' | 'new'; readonly message: RefusalMessage };

export type FromWorker =
  | { readonly type: 'progress'; readonly id: number; readonly fraction: number }
  /** `view` is what the document views draw: TXT and Markdown (DocumentView) or Word (WordView). `pictures` is what the picture views draw with: images only. */
  | { readonly type: 'done'; readonly id: number; readonly outcome: ComparisonOutcome; readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo }
  /** Pages of one file read so far ("Reading page N of M", MESSAGES.readingPage): a `pages` request, or a `compare` request with PDF Blobs. */
  | { readonly type: 'pages-progress'; readonly id: number; readonly file: 'old' | 'new'; readonly page: number; readonly pages: number }
  | { readonly type: 'pages'; readonly id: number; readonly outcome: PagesOutcome }
  /**
   * A PDF pair's result so far, before its pages are drawn and compared as pictures (Stage 6 Part E, decision 145):
   * the page cards and everything else, no image or Page layout changed card yet. `pairs`: how many page pairs will
   * be drawn. `done` follows with the whole result.
   */
  | { readonly type: 'early'; readonly id: number; readonly outcome: ComparisonResult; readonly view?: DocumentView | WordView; readonly pairs: number }
  /** Page pairs drawn and compared so far, after `early` (MESSAGES.checkingPictures). */
  | { readonly type: 'pictures-progress'; readonly id: number; readonly done: number; readonly pairs: number }
  /** Something broke inside the engine. Not a section 8 message; the page decides what to show. */
  | { readonly type: 'failed'; readonly id: number; readonly error: string };
