// The cheap bound on how many cells and shared strings a workbook holds (Stage 14 Part C, the
// plan's Part C: "the bounds: the three zip limits, the XML depth, the cell limits, the
// shared-string count", checked before the cells are kept).
//
// The bound counts the elements that start in a part, from its text, without parsing it. It never
// misses one: every element start is "<", an optional prefix, the name and a delimiter, and a
// character walk finds each of those whether the part is read in one piece or in many. Text that
// only looks like an element (inside a comment, a CDATA section or an attribute value) is counted
// too, so the bound is never lower than the number a parse finds.
//
// The reader keeps nothing while it counts, so a file over the cell limit is refused before its
// cells are ever held in memory. Only when this bound is over the limit does the reader make the
// exact count (the same walk that keeps the cells, with the keeping switched off), which gives the
// file's own number for the message.

import type { Package } from '../docx/package.ts';
import { ReadRefusal, damaged } from '../refusal.ts';

/**
 * Decode one part as it is unpacked and hand its text to `sink`, piece by piece (the Word reader's
 * own rules: a byte order mark names the encoding, and bytes that are not text are damaged).
 */
export function streamText(pkg: Package, part: string, sink: (text: string) => void): void {
  let decoder: TextDecoder | undefined;
  try {
    pkg.read(part, (chunk) => {
      decoder ??= new TextDecoder(chunk[0] === 0xff && chunk[1] === 0xfe ? 'utf-16le'
        : chunk[0] === 0xfe && chunk[1] === 0xff ? 'utf-16be' : 'utf-8', { fatal: true });
      sink(decoder.decode(chunk, { stream: true }));
    });
    if (decoder) sink(decoder.decode());
  } catch (error) {
    if (error instanceof ReadRefusal) throw error;
    throw damaged();
  }
}

/** How many elements named `local` start in a part. Never lower than the number a parse finds. */
export function countElementStarts(pkg: Package, part: string, local: string): number {
  const longest = local.length;
  let count = 0;
  // 0: looking for "<". 1: inside a name before any colon. 2: inside the name after a colon.
  let state: 0 | 1 | 2 = 0;
  let name = '';
  let longer = false;
  streamText(pkg, part, (text) => {
    for (let at = 0; at < text.length; at++) {
      const ch = text[at]!;
      if (ch === '<') { state = 1; name = ''; longer = false; continue; }
      if (state === 0) continue;
      if (ch === ':') { state = 2; name = ''; longer = false; continue; }
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '/' || ch === '>') {
        if (!longer && name === local) count++;
        state = 0;
        continue;
      }
      // A name longer than the one we count cannot be it; remember only that it was longer.
      if (name.length < longest) name += ch;
      else longer = true;
    }
  });
  return count;
}
