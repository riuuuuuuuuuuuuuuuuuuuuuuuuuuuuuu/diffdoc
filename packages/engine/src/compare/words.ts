// Word-level comparison of one paragraph: the card "shows exactly which words"
// (SPEC 3.1, DOC-2).

import { diffArrays } from 'diff';
import type { WordPart } from '../model/change.ts';
import { markBetweenDigits, normalizeText, type CompareOptions } from './options.ts';

/** Words, single punctuation marks and runs of whitespace, in order. */
export function tokenize(text: string): string[] {
  return text.match(/\s+|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu) ?? [];
}

const isSpace = (token: string) => /^\s+$/u.test(token);

/**
 * A mark between two digits gets a key of its own (Stage 8 plan decision 6): the mark is part of
 * the number, so a dot that became a comma is a change, and a dot that stayed a dot is not. The
 * mark itself is in the key, so the two marks are not the same.
 */
const DIGIT_MARK = '\u0002';

/** One token of a text, with the key the diff compares by. */
interface Item {
  /** The token as it is written. */
  readonly token: string;
  /** The text as the switches see it. */
  readonly key: string;
}

/**
 * The tokens of a text, each with the key the diff compares by: the text as the switches see
 * it, except for a dot or a comma between two digits, which keeps a key of its own.
 */
function items(text: string, options: CompareOptions): Item[] {
  const tokens = tokenize(text);
  return tokens.map((token, at) => {
    const betweenDigits = options.ignorePunctuation && (token === '.' || token === ',')
      && markBetweenDigits(tokens[at - 1] ?? '', tokens[at + 1] ?? '');
    return { token, key: betweenDigits ? `${DIGIT_MARK}${token}` : normalizeText(token, options) };
  });
}


/** Whether the character is a word character (a letter or a number), as the tokenizer sees it. */
const isWordChar = (c: string) => /[\p{L}\p{N}]/u.test(c);
/** Whether the character is white space, as the tokenizer sees it. */
const isSpaceChar = (c: string) => /\s/u.test(c);

/**
 * Whether the place at `at` is a token boundary of the text: the characters around it are not in
 * one token. The tokenizer's rules: a run of white space, a run of letters and numbers (with an
 * apostrophe inside), or a single mark.
 */
function isBoundary(text: string, at: number): boolean {
  if (at <= 0 || at >= text.length) return true;
  const before = text[at - 1]!;
  const after = text[at]!;
  if (isSpaceChar(before) && isSpaceChar(after)) return false;
  if (isWordChar(before) && isWordChar(after)) return false;
  if ((after === "'" || after === '\u2019') && isWordChar(before) && at + 1 < text.length && isWordChar(text[at + 1]!)) return false;
  if ((before === "'" || before === '\u2019') && isWordChar(after) && at >= 2 && isWordChar(text[at - 2]!)) return false;
  return true;
}

/**
 * The start of the token that ends at `at`. The site uses it to cut a very long line at a token
 * boundary (Stage 12 Part J, round 3, the owner's answer 12.32).
 */
export function tokenStart(text: string, at: number): number {
  let b = at;
  while (b > 0 && !isBoundary(text, b)) b -= 1;
  return b;
}

/**
 * The end of the token that starts at `at`. The site uses it to cut a very long line at a token
 * boundary (Stage 12 Part J, round 3, the owner's answer 12.32).
 */
export function tokenEnd(text: string, at: number): number {
  let b = at + 1;
  while (b < text.length && !isBoundary(text, b)) b += 1;
  return b;
}

/**
 * The part of two texts that differs: the common start and the common end are taken off, cut back
 * to a token boundary, so that only the middle is diffed (Stage 12 Part J, round 3, the owner's
 * answer 12.31). The cut is at the same place in both texts, because it must be a token boundary
 * in both, and the common parts are the same characters in both.
 */
export function commonMiddle(oldText: string, newText: string): { start: number; endOld: number; endNew: number } {
  const shortest = Math.min(oldText.length, newText.length);
  let prefix = 0;
  while (prefix < shortest && oldText[prefix] === newText[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < shortest - prefix && oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix += 1;
  // The cut at the start: the largest place at or before the common start that is a token
  // boundary in both texts.
  let start = prefix;
  while (start > 0 && !(isBoundary(oldText, start) && isBoundary(newText, start))) start -= 1;
  // The cut at the end: the largest common end that is a token boundary in both texts.
  let end = suffix;
  while (end > 0 && !(isBoundary(oldText, oldText.length - end) && isBoundary(newText, newText.length - end))) end -= 1;
  return { start, endOld: oldText.length - end, endNew: newText.length - end };
}

/**
 * The words of two texts, marked as removed, added and the same: the whole text is diffed, as
 * the engine has always done.
 */
function wholeDiff(oldText: string, newText: string, options: CompareOptions, signal?: AbortSignal): WordPart[] {
  const parts: WordPart[] = [];
  for (const change of diffArrays(items(oldText, options), items(newText, options), { comparator: (a, b) => a.key === b.key })) {
    signal?.throwIfAborted(); // the comparison can be stopped between the changes (Stage 10 Part D)
    const op = change.added ? 'added' : change.removed ? 'removed' : 'same';
    const text = change.value.map((item) => item.token).join('');
    const last = parts.at(-1);
    if (last && last.op === op) parts[parts.length - 1] = { op, text: last.text + text };
    else parts.push({ op, text });
  }
  for (let k = 0; k < parts.length; k++) if (parts[k]!.op !== 'same') parts[k] = alignToLines(parts, k);
  return parts.filter((p) => p.text !== '');
}

/**
 * The words of two texts, marked as removed, added and the same.
 *
 * Stage 12 Part J, round 3 (the owner's answer 12.31): the common start and the common end of
 * the two texts are taken off before the diff, cut back to a token boundary, so that a file
 * that is one huge line is not diffed word by word from its first word to its last. One token of
 * context is kept on each side, so that the first and the last token of the middle are keyed as
 * they are in the whole text (the mark between two digits needs its neighbours). The two parts
 * are put back afterwards, so the result is the same parts as before.
 *
 * **The trim is only used when it cannot change the parts.** The diff of a part and the diff of
 * the whole can word one change differently when the part has a word in common (the two diffs
 * match the words around it in a different order), and the cards must be exactly the same as
 * before. So the trim is used only when the part that was diffed has **no** word in common; in
 * every other case the whole text is diffed, as the engine has always done.
 */
export function diffWords(oldText: string, newText: string, options: CompareOptions, signal?: AbortSignal): WordPart[] {
  const { start, endOld, endNew } = commonMiddle(oldText, newText);
  const ctxStart = start > 0 ? tokenStart(oldText, start) : 0;
  const ctxEndOld = endOld < oldText.length ? tokenEnd(oldText, endOld) : oldText.length;
  const ctxEndNew = endNew < newText.length ? tokenEnd(newText, endNew) : newText.length;
  const oldItems = items(oldText.slice(ctxStart, ctxEndOld), options);
  const newItems = items(newText.slice(ctxStart, ctxEndNew), options);
  const oldHead = start > ctxStart ? 1 : 0;
  const newHead = start > ctxStart ? 1 : 0;
  const oldTail = ctxEndOld > endOld ? 1 : 0;
  const newTail = ctxEndNew > endNew ? 1 : 0;
  const middleOld = oldItems.slice(oldHead, oldItems.length - oldTail);
  const middleNew = newItems.slice(newHead, newItems.length - newTail);
  const middle: WordPart[] = [];
  for (const change of diffArrays(middleOld, middleNew, { comparator: (a, b) => a.key === b.key })) {
    signal?.throwIfAborted(); // the comparison can be stopped between the changes (Stage 10 Part D)
    const op = change.added ? 'added' : change.removed ? 'removed' : 'same';
    const text = change.value.map((item) => item.token).join('');
    const last = middle.at(-1);
    if (last && last.op === op) middle[middle.length - 1] = { op, text: last.text + text };
    else middle.push({ op, text });
  }
  // The trim is only used when it cannot change the parts (see above).
  if (middle.some((p) => p.op === 'same')) return wholeDiff(oldText, newText, options, signal);
  const parts: WordPart[] = [];
  if (start > 0) parts.push({ op: 'same', text: oldText.slice(0, start) });
  parts.push(...middle);
  if (endOld < oldText.length) {
    const text = oldText.slice(endOld);
    const last = parts.at(-1);
    if (last && last.op === 'same') parts[parts.length - 1] = { op: 'same', text: last.text + text };
    else parts.push({ op: 'same', text });
  }
  for (let k = 0; k < parts.length; k++) if (parts[k]!.op !== 'same') parts[k] = alignToLines(parts, k);
  return parts.filter((p) => p.text !== '');
}

/**
 * An inserted or removed run can often sit in several places with the same
 * result: "a\n- b\n- c" to "a\n- x\n- b\n- c" may add "x\n- " or "\n- x".
 * The diff picks one without looking at lines, and may take the "- " that
 * starts the next unchanged line. When the run sits between unchanged text
 * and can slide onto whole lines, slide it there, so a new line is marked as
 * a whole line and its unchanged neighbours not at all. Changes `parts` in
 * place (the neighbours give or take the slid text) and returns the run.
 */
function alignToLines(parts: WordPart[], k: number): WordPart {
  const part = parts[k]!;
  const before = parts[k - 1];
  const after = parts[k + 1];
  if (!part.text.includes('\n') || (before && before.op !== 'same') || (after && after.op !== 'same')) return part;
  const prev = before?.text ?? '';
  const next = after?.text ?? '';
  const whole = (text: string, prevText: string, nextText: string) =>
    ((prevText === '' || prevText.endsWith('\n')) && text.endsWith('\n'))
    || (text.startsWith('\n') && (nextText === '' || nextText.startsWith('\n')));
  if (whole(part.text, prev, next)) return part;
  // Slide left by s: the run's last s characters are also the end of the text before it.
  for (let s = 1; s <= Math.min(prev.length, part.text.length - 1); s++) {
    const tail = part.text.slice(-s);
    if (!prev.endsWith(tail)) break;
    const text = tail + part.text.slice(0, -s);
    if (whole(text, prev.slice(0, -s), tail + next)) return slide(parts, k, text, prev.slice(0, -s), tail + next);
  }
  // Slide right by s: the run's first s characters are also the start of the text after it.
  for (let s = 1; s <= Math.min(next.length, part.text.length - 1); s++) {
    const head = part.text.slice(0, s);
    if (!next.startsWith(head)) break;
    const text = part.text.slice(s) + head;
    if (whole(text, prev + head, next.slice(s))) return slide(parts, k, text, prev + head, next.slice(s));
  }
  return part;
}

function slide(parts: WordPart[], k: number, text: string, prev: string, next: string): WordPart {
  if (parts[k - 1]) parts[k - 1] = { op: 'same', text: prev };
  if (parts[k + 1]) parts[k + 1] = { op: 'same', text: next };
  return { op: parts[k]!.op, text };
}

/** The words a word diff added or removed, without whitespace. */
export function changedWords(parts: readonly WordPart[], op: 'added' | 'removed'): string[] {
  return parts.filter((p) => p.op === op).flatMap((p) => tokenize(p.text).filter((t) => !isSpace(t)));
}

// ---------------------------------------------------------------- the look-alike rule

/**
 * The groups of characters a reader of a scan confuses (Stage 7 Part D, decision 19):
 * `O`/`0`, `l`/`1`/`I`, `S`/`5` and `B`/`8`. `rn`/`m` and `cl`/`d` are off the list: they are
 * real word pairs (morning, cold against cord).
 */
const LOOK_ALIKE: readonly (readonly string[])[] = [['O', '0'], ['l', '1', 'I'], ['S', '5'], ['B', '8']];

const isDigit = (c: string): boolean => c >= '0' && c <= '9';

/**
 * Two characters a reader confuses: the same one, or two of one group. A digit against
 * another digit is never hidden (decision 19): 5 against 6 is a change.
 */
function alikeChars(a: string, b: string): boolean {
  if (a === b) return true;
  if (isDigit(a) && isDigit(b)) return false;
  return LOOK_ALIKE.some((group) => group.includes(a) && group.includes(b));
}

/**
 * Whether two texts differ only by characters a reader of a scan confuses: the same length
 * with only such differences, or one with a dot or a comma more or less. A dot or a comma
 * between two digits is never a look-alike (1.50 against 150, 1,500 against 1500), so those
 * are always reported (decision 19).
 *
 * The rule applies only when both sides were read from a scan; the caller decides that.
 */
export function lookAlike(a: string, b: string): boolean {
  if (a === b) return false;
  if (a.length === b.length) {
    for (let i = 0; i < a.length; i++) if (!alikeChars(a[i]!, b[i]!)) return false;
    return true;
  }
  if (a.length + 1 === b.length) return oneDotOrCommaMore(a, b);
  if (b.length + 1 === a.length) return oneDotOrCommaMore(b, a);
  return false;
}

/**
 * The longer of two texts has one character more, and it is a dot or a comma: it is not
 * between two digits, and the rest of the two texts is the same, letter for letter.
 */
function oneDotOrCommaMore(long: string, short: string): boolean {
  for (let at = 0; at <= short.length; at++) {
    const extra = long[at];
    if (extra !== '.' && extra !== ',') continue;
    const before = at > 0 ? long[at - 1]! : '';
    const after = long[at + 1] ?? '';
    if (isDigit(before) && isDigit(after)) continue; // a dot or a comma between two digits
    let alike = true;
    for (let i = 0; i < at && alike; i++) alike = alikeChars(long[i]!, short[i]!);
    for (let i = at; alike && i < short.length; i++) alike = alikeChars(long[i + 1]!, short[i]!);
    if (alike) return true;
  }
  return false;
}
