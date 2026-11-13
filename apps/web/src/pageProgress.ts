// The progress bar while a PDF pair's pages are read (Stage 6 Part C2). Kept
// apart from Home.tsx so it can be tested without a worker.
import type { PagesProgress } from '@diffdoc/engine';

/** The share of the progress bar for reading a PDF pair's pages; the text comparison takes the rest. */
export const PAGE_SHARE = 0.8;

/**
 * The share of the progress bar for the quick pass (Stage 7 Part E follow-up): the count of the
 * scanned pages is found before the pages are read, so the reading can overlap the reading of the
 * pages. The reading of the scanned pages takes the bar from here to READING_END, and the text
 * comparison takes the rest.
 */
export const QUICK_SHARE = 0.05;

/** The bar never goes past this while the first scanned page is being read. */
export const HALF = 0.5;

/** Where the bar stands when the scanned pages have all been read; the comparison takes the rest. */
export const READING_END = 0.95;

/**
 * The share of the bar that the reading of `pages` scanned pages takes, page by page. It is capped
 * so that the first page is never past the half of the bar: the reading is most of the time, but
 * the bar must not look nearly full while the first page of it is still to be read.
 */
export function scansShare(pages: number): number {
  return Math.min(READING_END - QUICK_SHARE, (HALF - QUICK_SHARE) * pages);
}

/**
 * The bar's fraction while the scanned pages are read: the quick pass took QUICK_SHARE, and each
 * page read moves the bar by an equal share, up to READING_END.
 */
export function scansFraction(done: number, pages: number): number {
  if (pages <= 0) return QUICK_SHARE;
  return QUICK_SHARE + scansShare(pages) * (done / pages);
}

/**
 * The bar's fraction while the text is compared: after the pages of a pair with no scanned pages,
 * and after the reading of the scanned pages when there were any.
 */
export function comparisonFraction(fraction: number, withScans: boolean, pages = 0): number {
  const from = withScans ? QUICK_SHARE + scansShare(pages) : PAGE_SHARE;
  return from + (1 - from) * fraction;
}

/** The last progress of each file, once its first message has come. */
export type PagesSeen = Partial<Record<PagesProgress['file'], { readonly page: number; readonly pages: number }>>;

/**
 * The bar's fraction: the pages read of both files over all their pages, times PAGE_SHARE. Until both files have
 * sent their page count, the total is not known, so the bar waits where it is; it never goes back (Part C2 T5:
 * it did, when the second file's count came after the first file was read).
 */
export function pagesFraction(seen: PagesSeen, previous: number): number {
  const { old, new: neu } = seen;
  if (!old || !neu) return previous;
  const fraction = PAGE_SHARE * ((old.page + neu.page) / Math.max(1, old.pages + neu.pages));
  return Math.max(previous, Math.min(PAGE_SHARE, fraction));
}

/**
 * A Word pair's picture step (decision 149 (o)): the engine reports 0.2 before it and 0.3 after it, so the bar moves
 * from WORD_PICTURES_FROM by WORD_PICTURES_SHARE over the pairs, one step per pair.
 */
export const WORD_PICTURES_FROM = 0.2;
export const WORD_PICTURES_SHARE = 0.1;
