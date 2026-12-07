// A very long line is drawn shorter, around its change (Stage 12 Part J, round 3, the owner's
// answer of 2026-12-01, 12.32, and round 4, the owner's answer of 2026-12-04, 12.42).
//
// A file that is one huge line is one row in the views, and the browser lays out millions of
// characters in one row: a 5 MB line needs 1.9 GB and 16 seconds in the Raw Changes table alone
// (the measurements are in review-shots/s12-j.md). So a line longer than the cap (LIMITS.longLineChars)
// is drawn shorter: the change and the margin on each side of it, cut at a token boundary, with
// an ellipsis at the cut. One quiet line above the view says so.
//
// **A run with no boundary inside it (12.42).** A line can be one long run of letters or digits (a
// minified file's string, a long identifier): there is no token boundary inside it, so the cut at a
// token boundary leaves the whole run. Then the line is cut at the character, around the *real*
// change: the place where a removed part and the added part after it first differ (the common
// prefix of the two), not the start of the token. The marking does not change: the parts the engine
// marks removed or added stay removed and added, and only their length is cut.
//
// **A line with no real change to centre on (12.44, the owner's answer of 2026-12-07).** A line that
// was added, removed or left unchanged has no removed part followed by an added part, so there is
// nothing to centre the cut on, and a long run in it was still drawn whole. Such a run is cut at the
// character after its first LIMITS.longLineChars characters, with an ellipsis; everything else in
// the line is left as today's cut leaves it.
//
// This file holds the rules, and the screen, the PNG export and the PDF report all call it.
import { LIMITS, tokenEnd, tokenStart, type WordPart } from '@diffdoc/engine';

/** How many characters of a long line are drawn: the change's place and this many on each side. */
export const LONG_LINE_CHARS = LIMITS.longLineChars;

/** How many characters are kept on each side of the change. */
export const MARGIN = Math.floor(LONG_LINE_CHARS / 2);

/**
 * Whether a result holds a line that is too long to draw whole. The screen and the PNG export
 * use the same rule (Stage 12 Part J, round 4, the owner's answer of 12.34).
 *
 * `lines` are the texts of the paragraphs the views draw (12.44): a line that was added, removed or
 * left unchanged is cut as well, so it needs the same note as a change whose value is too long.
 */
export function hasLongLine(changes: readonly { readonly oldValue?: string | undefined; readonly newValue?: string | undefined }[], lines?: readonly string[]): boolean {
  return changes.some((c) => (c.oldValue?.length ?? 0) > LONG_LINE_CHARS || (c.newValue?.length ?? 0) > LONG_LINE_CHARS)
    || (lines?.some((text) => text.length > LONG_LINE_CHARS) ?? false);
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
 * The real change of a line (the owner's answer of 2026-12-04, 12.42): where a removed part and
 * the added part after it first differ, which is the common prefix of the two.
 *
 * It is not the start of the token: a token can be a million characters long (a run of letters with
 * no boundary inside it), and the change can be in its middle. The place is the same in the old text
 * and in the new text, because both parts start at the same place.
 */
export interface RealChange {
  /** The place of the change in the old text and in the new text (the same place in both). */
  readonly at: number;
  /** The offset of the change inside the removed part. */
  readonly removedAt: number;
  /** The offset of the change inside the added part. */
  readonly addedAt: number;
}

/** The real change of a line, or nothing when the line has no removed part followed by an added one. */
export function realChange(words: readonly WordPart[] | undefined): RealChange | undefined {
  if (!words?.length) return undefined;
  let at = 0;
  for (let k = 0; k < words.length; k++) {
    const part = words[k]!;
    if (part.op === 'removed') {
      const next = words[k + 1];
      if (next && next.op === 'added') {
        let common = 0;
        while (common < part.text.length && common < next.text.length && part.text[common] === next.text[common]) common += 1;
        return { at: at + common, removedAt: common, addedAt: common };
      }
    }
    at += part.text.length;
  }
  return undefined;
}

/**
 * Whether the new rule of 12.42 applies: today's cut could not shorten the line, because the run
 * has no token boundary inside it. It applies only where today's cut would leave more than about
 * LIMITS.longLineChars characters, which is where today's cut leaves a part whole that is longer
 * than the limit.
 */
export function needsTheCharacterCut(words: readonly WordPart[] | undefined): boolean {
  if (!words?.length) return false;
  const today = wordsAtToken(words);
  return today.words.some((part) => part.text.length > LONG_LINE_CHARS);
}

/**
 * The text with every run that is longer than the limit cut at the character after its first
 * LIMITS.longLineChars characters, with an ellipsis (the owner's answer of 2026-12-07, 12.44).
 * Everything else is left as it is: the tokens before and after the run, and a run at or under the
 * limit.
 *
 * A run is one token of the text as the engine's tokenizer sees it (a run of letters and numbers, a
 * run of white space, or a single mark), so a run longer than the limit is exactly what today's cut
 * at a token boundary cannot shorten.
 *
 * `cutAtEnd` says that the last cut run ended the text: a caller that would add its own ellipsis at
 * the end (today's cut, which drops what follows the window) then keeps the one mark.
 */
function cutLongRuns(text: string): { text: string; cut: boolean; cutAtEnd: boolean } {
  if (text.length <= LONG_LINE_CHARS) return { text, cut: false, cutAtEnd: false };
  let out = '';
  let at = 0;
  let cut = false;
  let cutAtEnd = false;
  while (at < text.length) {
    const end = tokenEnd(text, at);
    if (end - at > LONG_LINE_CHARS) {
      out += `${text.slice(at, at + LONG_LINE_CHARS)}…`;
      cut = true;
      cutAtEnd = end === text.length;
    } else {
      out += text.slice(at, end);
      cutAtEnd = false;
    }
    at = end;
  }
  return { text: out, cut, cutAtEnd };
}

/**
 * The part of a long text that is drawn: the change's place and the margin on each side of it.
 * The cut is at a token boundary, so a word is never cut in half.
 *
 * When the words say that the run has no boundary inside it (12.42), the cut is at the character,
 * around the real change. When there is no real change to centre on (12.44), today's cut is made as
 * it always is, and a run it could not shorten is cut at the character after its first
 * LIMITS.longLineChars characters.
 */
export function shortText(text: string, at: number | undefined, words?: readonly WordPart[] | undefined): { text: string; cut: boolean } {
  if (text.length <= LONG_LINE_CHARS) return { text, cut: false };
  if (needsTheCharacterCut(words)) {
    const real = realChange(words);
    if (real) return textAtCharacter(text, real.at);
  }
  const place = at === undefined ? 0 : Math.max(0, Math.min(text.length, at));
  const from = tokenStart(text, Math.max(0, place - MARGIN));
  const to = tokenEnd(text, Math.min(text.length, place + MARGIN));
  const drawn = text.slice(from, to);
  const runs = cutLongRuns(drawn);
  return {
    text: `${from > 0 ? '…' : ''}${runs.text}${to < text.length && !runs.cutAtEnd ? '…' : ''}`,
    cut: true,
  };
}

/**
 * The words of a long line that are drawn: the change and the margin on each side of it. The
 * words before and after the change are cut back, with an ellipsis at the cut.
 *
 * When the run has no boundary inside it (12.42), the change's own words are cut at the character,
 * around the real change. When there is no real change to centre on (12.44), every run with no
 * boundary inside it is cut at the character after its first LIMITS.longLineChars characters, and
 * today's cut is then applied as it always is.
 */
export function shortWords(words: readonly WordPart[]): { words: readonly WordPart[]; cut: boolean } {
  if (needsTheCharacterCut(words)) {
    const real = realChange(words);
    if (real) return wordsAtCharacter(words, real);
    return wordsWithRunsCut(words);
  }
  return wordsAtToken(words);
}

/** 12.44 for the words: the runs are cut first, then today's cut, so that the words before and after the change are cut back as they always are. */
function wordsWithRunsCut(words: readonly WordPart[]): { words: readonly WordPart[]; cut: boolean } {
  const runs = words.map((part) => cutLongRuns(part.text));
  if (!runs.some((r) => r.cut)) return wordsAtToken(words);
  const cut = words.map((part, k) => (runs[k]!.cut ? { op: part.op, text: runs[k]!.text } : part));
  return { words: wordsAtToken(cut).words, cut: true };
}

/**
 * Today's cut of the words (12.32): the words before the change and the words after it are cut back
 * at a token boundary, and the change's own words are kept whole.
 */
function wordsAtToken(words: readonly WordPart[]): { words: readonly WordPart[]; cut: boolean } {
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

/**
 * The part of a long text that is drawn (12.42): the window around the real change, cut at the
 * character, with an ellipsis at each cut.
 */
function textAtCharacter(text: string, at: number): { text: string; cut: boolean } {
  const from = Math.max(0, at - MARGIN);
  const to = Math.min(text.length, at + MARGIN);
  return {
    text: `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`,
    cut: true,
  };
}

/**
 * One part, cut to the margin around the change (12.42), with an ellipsis at each cut. The part
 * keeps its mark: the engine's removed words stay removed and its added words stay added.
 */
function cutAtCharacter(part: WordPart, offset: number): WordPart {
  const from = Math.max(0, offset - MARGIN);
  const to = Math.min(part.text.length, offset + MARGIN);
  const head = from > 0 ? '…' : '';
  const tail = to < part.text.length ? '…' : '';
  return { op: part.op, text: `${head}${part.text.slice(from, to)}${tail}` };
}

/**
 * The words around the real change, cut at the character (12.42): the removed and the added parts
 * are cut to the margin around the change, with an ellipsis at each cut. The words before and after
 * the change are cut back as they are today.
 */
function wordsAtCharacter(words: readonly WordPart[], real: RealChange): { words: readonly WordPart[]; cut: boolean } {
  const first = words.findIndex((w) => w.op !== 'same');
  const last = words.findLastIndex((w) => w.op !== 'same');
  if (first < 0 || last < 0) return wordsAtToken(words);
  const headText = words.slice(0, first).map((w) => w.text).join('');
  const tailText = words.slice(last + 1).map((w) => w.text).join('');
  const headFrom = headText.length > MARGIN ? tokenStart(headText, headText.length - MARGIN) : 0;
  const tailTo = tailText.length > MARGIN ? tokenEnd(tailText, MARGIN) : tailText.length;
  const out: WordPart[] = [];
  if (headText) out.push({ op: 'same', text: headText.length > MARGIN ? `…${headText.slice(headFrom)}` : headText });
  for (const part of words.slice(first, last + 1)) {
    if (part.op === 'removed') out.push(cutAtCharacter(part, real.removedAt));
    else if (part.op === 'added') out.push(cutAtCharacter(part, real.addedAt));
    else out.push(part);
  }
  if (tailText) out.push({ op: 'same', text: tailText.length > MARGIN ? `${tailText.slice(0, tailTo)}…` : tailText });
  return { words: out, cut: true };
}
