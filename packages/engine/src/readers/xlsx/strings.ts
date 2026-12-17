// The shared-string table of an XLSX file (Stage 14 Part C, the plan's Part C and the owner's answer
// 14.19: "the entries of the shared-string table count towards the cell limit of 14.17").
//
// A cell of type "s" holds an index into this table instead of its text. One entry is one `<si>`
// element; its text is every `<t>` inside it, joined (a rich-text entry has one `<t>` per run), and
// the phonetic runs (`<rPh>`, which a screen reader uses and a user never sees) are left out.
//
// Nothing here is ever calculated and nothing is ever resolved beyond the index the file wrote.

import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';

/** The text of every entry, in the order the file lists them: entry 0 is the first `<si>`. */
export function readSharedStrings(pkg: Package, part: string): string[] {
  const strings: string[] = [];
  let inEntry = false;
  let inText = 0;
  let phonetic = 0;
  let text = '';
  parsePart(pkg, part, {
    open(tag) {
      const local = tag.local;
      if (local === 'si') { inEntry = true; text = ''; }
      else if (local === 'rPh') phonetic++;
      // Only the text of a <t> outside a phonetic run is the string a user sees.
      else if (local === 't' && inEntry && phonetic === 0) inText++;
    },
    text(piece) { if (inText > 0) text += piece; },
    close(tag) {
      const local = tag.local;
      if (local === 'si') { if (inEntry) strings.push(text); inEntry = false; }
      else if (local === 'rPh') phonetic--;
      else if (local === 't' && inText > 0) inText--;
    },
  });
  return strings;
}

/** How many entries the table holds, counted without keeping any of them. */
export function countSharedStrings(pkg: Package, part: string): number {
  let entries = 0;
  parsePart(pkg, part, { open: (tag) => { if (tag.local === 'si') entries++; } });
  return entries;
}
