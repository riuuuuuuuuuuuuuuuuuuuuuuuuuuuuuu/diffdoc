// Word-level comparison of one paragraph: the card "shows exactly which words"
// (SPEC 3.1, DOC-2).

import { diffArrays } from 'diff';
import type { WordPart } from '../model/change.ts';
import { normalizeText, type CompareOptions } from './options.ts';

/** Words, single punctuation marks and runs of whitespace, in order. */
export function tokenize(text: string): string[] {
  return text.match(/\s+|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu) ?? [];
}

const isSpace = (token: string) => /^\s+$/u.test(token);

export function diffWords(oldText: string, newText: string, options: CompareOptions): WordPart[] {
  const comparator = (a: string, b: string) =>
    options.ignoreSpacing && isSpace(a) && isSpace(b) ? true : normalizeText(a, options) === normalizeText(b, options);
  const parts: WordPart[] = [];
  for (const change of diffArrays(tokenize(oldText), tokenize(newText), { comparator })) {
    const op = change.added ? 'added' : change.removed ? 'removed' : 'same';
    const text = change.value.join('');
    const last = parts.at(-1);
    if (last && last.op === op) parts[parts.length - 1] = { op, text: last.text + text };
    else parts.push({ op, text });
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
