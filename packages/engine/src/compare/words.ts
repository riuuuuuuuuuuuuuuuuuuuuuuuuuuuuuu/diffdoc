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
  return parts;
}

/** The words a word diff added or removed, without whitespace. */
export function changedWords(parts: readonly WordPart[], op: 'added' | 'removed'): string[] {
  return parts.filter((p) => p.op === op).flatMap((p) => tokenize(p.text).filter((t) => !isSpace(t)));
}
