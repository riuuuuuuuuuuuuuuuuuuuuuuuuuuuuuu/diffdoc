// Messages between the page and the comparison worker (IN-9, PERF-1).

import type { Raster } from '../model/file.ts';
import type { AreaCard } from '../model/change.ts';
import type { CompareOptions } from '../compare/options.ts';
import type { ComparisonOutcome, ComparisonResult } from '../model/result.ts';
import type { RefusalMessage } from '../model/messages.ts';
import type { PageFingerprint } from '../readers/pdf/pages.ts';
import type { DocumentView, WordView } from '../view/document.ts';
import type { PdfPageMap } from '../compare/pages.ts';
import type { HiddenCounts } from '../compare.ts';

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
   * The last document or SVG comparison again with other options, from the files the worker kept (Stage 8 Part
   * C3, SPEC decision 170): nothing is read again and no scanned page is read again. Answered with `progress`
   * messages, then `recompared`, or `failed` when nothing is kept.
   */
  | { readonly type: 'recompare'; readonly id: number; readonly options: CompareOptions }
  /**
   * Stop the comparison again that is running (SPEC decision 170 (e), Stage 10 Part D): the worker
   * stops the work, not only the page's waiting for the answer. The files it kept stay, so the
   * switches still work.
   */
  | { readonly type: 'stop'; readonly id: number }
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
  }
  /**
   * One page of each file drawn for the page views (Stage 6 Part F, SPEC decision 148), at 150 dpi. Each file is the
   * File the user chose: read, opened, drawn and closed here, one file after the other, so this worker keeps nothing.
   * A side with no page (a page only the other file has) is left out. Answered with `drawn` or `failed`.
   */
  | {
    readonly type: 'draw';
    readonly id: number;
    readonly old?: DrawRequest;
    readonly new?: DrawRequest;
    readonly assetBase: string;
  }
  /**
   * The two drawn SVGs (Stage 6 Part K, decision 153): the page drew the cleaned text of each side
   * (decision 137) and sends the pixels here, so this worker can compare them as pictures (SVG-3).
   * Answered with `svg-areas` or `failed`.
   */
  | { readonly type: 'svg-pictures'; readonly id: number; readonly old: Raster; readonly new: Raster };

/** One page of one file to draw. `page` counts from 1. */
export interface DrawRequest { readonly blob: Blob; readonly page: number }

/**
 * The answer to a `draw` request: the pages drawn (their pixels transferred), or the refusal of a file that cannot be read any more.
 * `oldSmaller` and `newSmaller`: the page was drawn smaller than its full size, because its longer side would be over the
 * 4,000 px cap of Stage 10 Part E2 (plan decision 11). The page view says so (MESSAGES.pageDrawnSmaller).
 */
export type DrawnOutcome =
  | { readonly kind: 'drawn'; readonly old?: Raster; readonly new?: Raster; readonly oldSmaller?: boolean; readonly newSmaller?: boolean }
  | { readonly kind: 'refused'; readonly file: 'old' | 'new'; readonly message: RefusalMessage };

/** The answer to a `pages` request. */
export type PagesOutcome =
  | { readonly kind: 'pages'; readonly old: PageFingerprint[]; readonly new: PageFingerprint[]; readonly workers: number }
  | { readonly kind: 'refused'; readonly file: 'old' | 'new'; readonly message: RefusalMessage };

/**
 * The answer to an `svg-pictures` request: the areas of the two drawings and the plain-words line that
 * says what the picture shows (SPEC 3.9). The areas are a view onto the source changes, never counted.
 */
export type SvgAreasOutcome = {
  readonly kind: 'areas';
  readonly areas: readonly AreaCard[];
  readonly note: string;
};

export type FromWorker =
  /**
   * The worker is alive and its module has run (Stage 10 Part B, decision 186). A worker that
   * fails before this message could not load: its script did not arrive, so the network is the
   * problem and not the user's file. A worker that fails after it is the old case: the engine broke.
   */
  | { readonly type: 'ready' }
  | { readonly type: 'progress'; readonly id: number; readonly fraction: number }
  /**
   * The reading of a Markdown file starts or stops (SPEC Stage 10 decision 188). The parser
   * cannot be interrupted from inside, so the page times the reading from the outside and
   * ends the worker when it takes longer than LIMITS.mdReadSeconds.
   */
  | { readonly type: 'md-reading'; readonly id: number; readonly state: 'start' | 'end'; readonly file: 'old' | 'new' }
  /** `view` is what the document views draw: TXT and Markdown (DocumentView) or Word (WordView). `pictures` is what the picture views draw with: images only. */
  /** `pdfPages`: a PDF result's page list and image boxes, for the page views (Part F). */
  /** `keeps`: the worker kept the files of this comparison for a `recompare` request (decision 170). */
  /** `hidden`: the number of changes this cut-off hides, compared with the default one. Only the answer to a `regroup` request carries it (the image slider's hidden line, decision 172). */
  /** `load`: a file of ours could not be loaded while the comparison ran, so the network is the problem (Stage 10 Part B, decision 186). */
  | { readonly type: 'done'; readonly id: number; readonly outcome: ComparisonOutcome; readonly view?: DocumentView | WordView; readonly pictures?: PictureInfo; readonly pdfPages?: PdfPageMap; readonly keeps?: true; readonly hidden?: number; readonly load?: true }
  /**
   * The answer to a `recompare` request (decision 170): the result with the options asked for, laid out for the
   * views like `done`, and the hidden counts (for each switch that is on, how many changes come back when only
   * that switch is turned off).
   */
  | { readonly type: 'recompared'; readonly id: number; readonly outcome: ComparisonOutcome; readonly view?: DocumentView | WordView; readonly pdfPages?: PdfPageMap; readonly hidden: HiddenCounts }
  /** Pages of one file read so far ("Reading page N of M", MESSAGES.readingPage): a `pages` request, or a `compare` request with PDF Blobs. */
  | { readonly type: 'pages-progress'; readonly id: number; readonly file: 'old' | 'new'; readonly page: number; readonly pages: number }
  /**
   * The scanned pages that are about to be read (Stage 7 Part E, decision 14): how many there are,
   * before the first one is read, so the site can say how long the reading may take.
   */
  | { readonly type: 'scans'; readonly id: number; readonly pages: number }
  /** The scanned pages read so far, of how many ("Reading pages: N of M", MESSAGES.readingScans). */
  | { readonly type: 'scan-progress'; readonly id: number; readonly done: number; readonly pages: number }
  | { readonly type: 'pages'; readonly id: number; readonly outcome: PagesOutcome }
  /**
   * A PDF pair's result so far, before its pages are drawn and compared as pictures (Stage 6 Part E, decision 145):
   * the page cards and everything else, no image or Page layout changed card yet. `pairs`: how many page pairs will
   * be drawn. `done` follows with the whole result.
   */
  | { readonly type: 'early'; readonly id: number; readonly outcome: ComparisonResult; readonly view?: DocumentView | WordView; readonly pdfPages?: PdfPageMap; readonly pairs: number }
  | { readonly type: 'drawn'; readonly id: number; readonly outcome: DrawnOutcome }
  /** The areas of two drawn SVGs, and the plain-words line (SPEC 3.9). */
  | { readonly type: 'svg-areas'; readonly id: number; readonly outcome: SvgAreasOutcome }
  /** A Word pair's picture pairs compared so far (MESSAGES.comparingPictures, decision 149 (o)). */
  | { readonly type: 'word-pictures-progress'; readonly id: number; readonly done: number; readonly pairs: number }
  /** Page pairs drawn and compared so far, after `early` (MESSAGES.checkingPictures). */
  | { readonly type: 'pictures-progress'; readonly id: number; readonly done: number; readonly pairs: number }
  /**
   * Something broke inside the engine. Not a section 8 message; the page decides what to show.
   * `load`: a file of ours could not be loaded, so the network is the problem and not the user's
   * file (Stage 10 Part B, decision 186: MESSAGES.partNotLoaded).
   */
  | { readonly type: 'failed'; readonly id: number; readonly error: string; readonly load?: true };
