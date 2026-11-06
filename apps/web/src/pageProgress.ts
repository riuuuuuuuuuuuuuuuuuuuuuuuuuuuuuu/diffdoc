// The progress bar while a PDF pair's pages are read (Stage 6 Part C2). Kept
// apart from Home.tsx so it can be tested without a worker.
import type { PagesProgress } from '@diffdoc/engine';

/** The share of the progress bar for reading a PDF pair's pages; the text comparison takes the rest. */
export const PAGE_SHARE = 0.8;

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
