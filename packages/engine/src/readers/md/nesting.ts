// How deep a Markdown file nests (SPEC Stage 10 decision 187).
//
// The CommonMark parser reads the content of a block once for every level of
// nesting, so a file that nests deeply costs the parser time and memory in
// proportion to its depth times its size: a file nested 256 levels deep and
// 10 MB long takes the parser minutes and gigabytes (the measurements are in
// review-shots/s10-c1.md). A file that nests deeper than LIMITS.mdMaxDepth is
// therefore refused as unsafe, and the refusal is decided by this count, so
// the parser never sees the file at all.
//
// The count is one pass over the text, and it stops as soon as the depth is
// over the limit. It counts:
// - the blockquotes: the '>' markers at the start of a line (up to three
//   spaces of indentation may come before them);
// - the lists: the list markers in a row at the start of a line (a line may
//   hold several of them, as in "- - - text"), and the list items that are
//   still open from the lines above.
// The lines of a fenced code block are plain text, so they are not counted.

import { LIMITS } from '../../model/limits.ts';

/** A list item's marker: "-", "*", "+", "1." or "1)". Sticky, so it can be tried at one place. */
const LIST_MARKER = /([-*+]|\d{1,9}[.)])([ \t]+|$)/y;

/** The fence of a code block: three or more backticks or tildes at the start of a line. */
const FENCE = / {0,3}(`{3,}|~{3,})/;

/** A line that closes a code block: nothing but the fence. */
const CLOSING_FENCE = / {0,3}(`{3,}|~{3,})[ \t]*$/;

/** How deep the file nests. Stops at the first depth over `limit`, so a refused file is cheap to count. */
export function markdownNestingDepth(source: string, limit: number = LIMITS.mdMaxDepth): number {
  let deepest = 0;
  let quotes = 0; // the blockquote depth of the line being read
  const lists: number[] = []; // the content indent of every list item that is still open
  let fence = ''; // the fence of the code block being read ('' when there is none)

  let start = 0;
  while (start <= source.length) {
    let end = source.indexOf('\n', start);
    if (end < 0) end = source.length;
    const line = source.slice(start, end);
    start = end + 1;

    // The lines of a code block are plain text: they nest nothing.
    if (fence) {
      const closing = CLOSING_FENCE.exec(line);
      const mark = closing?.[1] ?? '';
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
      continue;
    }
    const opening = FENCE.exec(line);
    if (opening?.[1]) {
      fence = opening[1];
      continue;
    }

    const markers = blockquoteMarkers(line);
    if (markers.quotes > 0) quotes = markers.quotes;
    const rest = markers.rest;
    const indent = indentOf(rest);

    let depth = quotes;
    if (!isBlank(rest)) {
      // A list item that is not inside the lists above closes them.
      while (lists.length && (lists[lists.length - 1] ?? 0) > indent) lists.pop();
      const chain = listChain(rest, indent);
      depth += lists.length + chain.count;
      for (const contentIndent of chain.indents) lists.push(contentIndent);
    } else {
      depth += lists.length;
    }

    if (depth > deepest) {
      deepest = depth;
      if (deepest > limit) return deepest;
    }
  }
  return deepest;
}

/** The '>' markers at the start of a line, and the line with them and the space after them taken off. */
function blockquoteMarkers(line: string): { quotes: number; rest: string } {
  let i = 0;
  // Up to three spaces of indentation may come before the first '>'.
  while (i < 3 && line[i] === ' ') i++;
  // A line that does not start with '>' is not a blockquote, and keeps its own indentation.
  if (line[i] !== '>') return { quotes: 0, rest: line };
  let quotes = 0;
  while (line[i] === '>') {
    quotes++;
    i++;
    // The space after a marker belongs to the marker.
    while (line[i] === ' ' || line[i] === '\t') i++;
  }
  return { quotes, rest: line.slice(i) };
}

/** The width of the indentation of a line, with a tab counted to the next stop of four. */
function indentOf(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ' ') width += 1;
    else if (c === '\t') width += 4 - (width % 4);
    else break;
  }
  return width;
}

/** Whether a line holds nothing but spaces and tabs. */
function isBlank(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== ' ' && c !== '\t') return false;
  }
  return true;
}

/**
 * The list markers in a row at the start of a line: "- - - text" is three levels of list.
 * The content indent of every level is returned too, so the lines below are measured against them.
 */
function listChain(rest: string, indent: number): { count: number; indents: number[] } {
  const indents: number[] = [];
  let pos = indent;
  let content = indent;
  for (;;) {
    LIST_MARKER.lastIndex = pos;
    const m = LIST_MARKER.exec(rest);
    if (!m) break;
    const marker = m[1] ?? '';
    const after = m[2] ?? '';
    const spaces = after.length === 0 ? 1 : after.length > 4 ? 1 : after.length;
    content += marker.length + spaces;
    indents.push(content);
    pos += marker.length + after.length;
    if (pos >= rest.length) break;
  }
  return { count: indents.length, indents };
}
