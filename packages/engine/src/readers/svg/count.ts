// How many elements an SVG file holds, counted before the cleaner builds its tree
// (SPEC Stage 10 decision 189).
//
// The cleaner builds a tree of every element of the file, so a file with more elements
// than LIMITS.svgMaxElements used to be refused only after the tree was built: the memory
// of the refusal was the tree's. This count is one pass over the text, and the file is
// refused before any tree is built.
//
// The count is the number of tags that open an element. Comments, CDATA sections,
// processing instructions, the DOCTYPE and the closing tags are skipped, so the count is
// never higher than the number of elements the parser finds: a valid SVG file with at most
// LIMITS.svgMaxElements elements is never refused by this count.

import { LIMITS } from '../../model/limits.ts';

/** The first character of a name: a letter, an underscore or a colon. */
const NAME_START = /[A-Za-z_:]/;

/**
 * The number of elements in the file. The count stops as soon as it is over `limit`, so a
 * file that is over the limit is cheap to count.
 */
export function countSvgElements(source: string, limit: number = LIMITS.svgMaxElements): number {
  let count = 0;
  let i = 0;
  while (i < source.length) {
    const at = source.indexOf('<', i);
    if (at < 0) break;
    i = at + 1;
    const next = source[at + 1];
    if (next === '!') {
      if (source.startsWith('<!--', at)) {
        // A comment: it holds no element.
        const end = source.indexOf('-->', at + 4);
        i = end < 0 ? source.length : end + 3;
        continue;
      }
      if (source.startsWith('<![CDATA[', at)) {
        // A CDATA section: its text is text, not markup.
        const end = source.indexOf(']]>', at + 9);
        i = end < 0 ? source.length : end + 3;
        continue;
      }
      // The DOCTYPE (with its internal subset) or any other declaration: it holds no element.
      const bracket = source.indexOf('[', at);
      const close = source.indexOf('>', at);
      if (bracket >= 0 && (close < 0 || bracket < close)) {
        const end = source.indexOf(']', bracket);
        i = end < 0 ? source.length : end + 1;
        continue;
      }
      i = close < 0 ? source.length : close + 1;
      continue;
    }
    if (next === '?') {
      // A processing instruction.
      const end = source.indexOf('?>', at + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (next === '/') {
      // A closing tag: it opens no element.
      const end = source.indexOf('>', at);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    if (next === undefined || !NAME_START.test(next)) {
      // Not a tag: a '<' that opens nothing (a file that is not well-formed is damaged
      // anyway, and this count never says more than the parser finds).
      continue;
    }
    // A tag that opens an element.
    count++;
    if (count > limit) return count;
    // The rest of the tag, so a '>' inside a quoted value does not end it early.
    let quote = '';
    while (i < source.length) {
      const c = source[i]!;
      if (quote !== '') {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') { i++; break; }
      i++;
    }
  }
  return count;
}
