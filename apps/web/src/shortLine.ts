// A very long line is drawn shorter, around its change (Stage 12 Part J, round 3, the owner's
// answer of 2026-12-01, 12.32).
//
// A file that is one huge line is one row in the views, and the browser lays out millions of
// characters in one row: a 5 MB line needs 1.9 GB and 16 seconds in the Raw Changes table alone
// (the measurements are in review-shots/s12-j.md). So a line longer than the cap (LIMITS.longLineChars)
// is drawn shorter: the change and the margin on each side of it, cut at a token boundary, with
// an ellipsis at the cut. One quiet line above the view says so.
import { LIMITS, tokenEnd, tokenStart, type WordPart } from '@diffdoc/engine';

/** How many characters of a long line are drawn: the change's place and this many on each side. */
export const LONG_LINE_CHARS = LIMITS.longLineChars;

/** How many characters are kept on each side of the change. */
export const MARGIN = Math.floor(LONG_LINE_CHARS / 2);

/**
 * Whether a result holds a line that is too long to draw whole. The screen and the PNG export
 * use the same rule (Stage 12 Part J, round 4, the owner's answer 12.34).
 */
export function hasLongLine(changes: readonly { readonly oldValue?: string | undefined; readonly newValue?: string | undefined }[]): boolean {
  return changes.some((c) => (c.oldValue?.length ?? 0) > LONG_LINE_CHARS || (c.newValue?.length ?? 0) > LONG_LINE_CHARS);
}

/**
 * Where the change is in the two texts: the start of the first removed word and of the first
 * added word.
 */
export function changePlaces(words: readonly WordPart[] | undefined): { removed: number | undefined; added: number | undefined } {
  if (!words) return { removed: undefined, added: undefined };
  let at = 0;
  let removed: number | undefined;
  let added: number | undefined;
  for (const part of words) {
    if (part.op === 'removed' && removed === undefined) removed = at;
    if (part.op === 'added' && added === undefined) added = at;
    at += part.text.length;
  }
  return { removed, added };
}

/**
 * The part of a long text that is drawn: the change's place and the margin on each side of it.
 * The cut is at a token boundary, so a word is never cut in half.
 */
export function shortText(text: string, at: number | undefined): { text: string; cut: boolean } {
  if (text.length <= LONG_LINE_CHARS) return { text, cut: false };
  const place = at === undefined ? 0 : Math.max(0, Math.min(text.length, at));
  const from = tokenStart(text, Math.max(0, place - MARGIN));
  const to = tokenEnd(text, Math.min(text.length, place + MARGIN));
  return {
    text: `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`,
    cut: true,
  };
}

/**
 * The words of a long line that are drawn: the change and the margin on each side of it. The
 * words before and after the change are cut back, with an ellipsis at the cut.
 */
export function shortWords(words: readonly WordPart[]): { words: readonly WordPart[]; cut: boolean } {
  const first = words.findIndex((w) => w.op !== 'same');
  if (first < 0) {
    // Nothing changed in these words: the text is one long run. Cut it at the cap.
    const text = words.map((w) => w.text).join('');
    if (text.length <= LONG_LINE_CHARS) return { words, cut: false };
    const to = tokenEnd(text, Math.min(text.length, LONG_LINE_CHARS));
    return { words: [{ op: 'same', text: `${text.slice(0, to)}…` }], cut: true };
  }
  const last = words.findLastIndex((w) => w.op !== 'same');
  const out = words.slice(first, last + 1);
  // Every word before the first change and every word after the last one: they are the context
  // around the change, and they are kept (cut back to the margin) so that the line still reads.
  const headText = words.slice(0, first).map((w) => w.text).join('');
  const tailText = words.slice(last + 1).map((w) => w.text).join('');
  // The words before the change: the margin, cut back to a token boundary.
  const headFrom = headText.length > MARGIN ? tokenStart(headText, headText.length - MARGIN) : 0;
  const tailTo = tailText.length > MARGIN ? tokenEnd(tailText, MARGIN) : tailText.length;
  const cutHead = headText.length > MARGIN;
  const cutTail = tailText.length > MARGIN;
  if (headText) out.unshift({ op: 'same', text: cutHead ? `…${headText.slice(headFrom)}` : headText });
  if (tailText) out.push({ op: 'same', text: cutTail ? `${tailText.slice(0, tailTo)}…` : tailText });
  return { words: out, cut: cutHead || cutTail };
}
