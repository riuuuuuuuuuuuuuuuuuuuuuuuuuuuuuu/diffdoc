// What one comparison produces: a result the display can show, or a refusal.

import type { AreaCard, ChangeCard } from './change.ts';
import type { FileDetails } from './file.ts';
import type { NotCompared } from './document.ts';
import type { NoticeMessage, RefusalMessage } from './messages.ts';
import type { PictureDraw } from './picture.ts';
import type { SvgSourceView } from './svgView.ts';

export interface ComparisonResult {
  readonly kind: 'result';
  /** Every change, in document or reading order. These and only these are counted (RES-1). */
  readonly changes: readonly ChangeCard[];
  /**
   * SVG only: the areas the picture view draws. A view onto the source changes, never counted (3.9).
   * `note` is the plain-words line ("These look identical." or "3 areas look different."); `failed` says the
   * picture could not be drawn, so there are no areas and no line.
   */
  readonly pictureView?: { readonly areas: readonly AreaCard[]; readonly note?: string; readonly failed?: string };
  /**
   * SVG only: what the page has to draw for the picture comparison (Stage 6 Part K, decision 137): the cleaned
   * text of each side, at the size decision 8 sets. The page draws it and sends the pixels back (decision 153).
   */
  readonly pictureDraw?: PictureDraw;
  /**
   * SVG only: what the source view draws (VIEW-11): the two files' elements, with the changed ones marked.
   * The other answer to the picture view, and the one the count comes from (SPEC 3.9, decision 154).
   */
  readonly svgSource?: SvgSourceView;
  /** SPEC 3.11, old and new side by side. */
  readonly fileDetails: { readonly old: FileDetails; readonly new: FileDetails };
  readonly notices: readonly NoticeMessage[];
  /**
   * PDF: what the files have that is not compared (decision 77). Never counted. The web app does not
   * read it: the notices come from the readers' flags in compare.ts. Kept as data for the Stage 9 exports.
   */
  readonly notCompared?: readonly NotCompared[];
}

export interface Refusal {
  readonly kind: 'refused';
  /** Which file caused it. */
  readonly file: 'old' | 'new' | 'both';
  readonly message: RefusalMessage;
}

export type ComparisonOutcome = ComparisonResult | Refusal;

/** The summary line (RES-1): "12 changes detected · 6 added · 4 removed · 2 modified". */
export interface Summary {
  readonly total: number;
  readonly added: number;
  readonly removed: number;
  readonly modified: number;
}

/**
 * Count the changes being shown. Counts individual changes: groups are display
 * only and never change the numbers; filters do, by changing what is passed in
 * (SPEC section 4, NAV-8).
 */
export function summarize(changes: readonly ChangeCard[]): Summary {
  const count = (type: ChangeCard['type']) => changes.filter((c) => c.type === type).length;
  return { total: changes.length, added: count('Added'), removed: count('Removed'), modified: count('Modified') };
}

/** RES-1 wording, from the mockup. One change reads "1 change detected" (SPEC "Stage 3 decisions"). */
export function summaryLine(s: Summary): string {
  return `${s.total} ${s.total === 1 ? 'change' : 'changes'} detected · ${s.added} added · ${s.removed} removed · ${s.modified} modified`;
}
