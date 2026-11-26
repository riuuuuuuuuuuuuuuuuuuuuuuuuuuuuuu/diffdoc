// The line reader (Stage 12 Part D): bytes in, DocumentModel out.
//
// One block per line. Every line is kept, the empty ones too (the owner's decision
// of 2026-11-26, question 12.9), and the line's own number is the block's place, so
// a change names the line it is on and not the paragraph's first line (the finding
// of probe 7: a word changed on line 12 said "Line 11").
//
// Nothing else happens here: the bytes are decoded, the lines are split, and the
// lines become blocks. The file is never parsed, never evaluated and never run (the
// plan's section 6).
//
// The line endings and the byte order mark are handled as for TXT (Stage 3
// decisions 10 and 11): CRLF and CR become \n, and a byte order mark is dropped.

import type { DocumentModel, Paragraph, RunFormat } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { decodeText } from '../txt/read.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };

export function readCode(bytes: Uint8Array, name: string): DocumentModel {
  const lines = decodeText(bytes).split('\n');
  // A file that ends with a newline has no line after it: the split leaves an empty
  // last piece, which is the end of the last line and not a line of its own. So a
  // file with a final newline and the same file without one hold the same lines.
  if (lines.at(-1) === '') lines.pop();
  const story: Paragraph[] = lines.map((text, i) => ({
    kind: 'paragraph',
    inlines: [{ kind: 'text', text, format: PLAIN }],
    placement: { line: i + 1 },
  }));
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'code' };
  return { kind: 'document', format: 'code', details, properties: {}, story, headers: [], footers: [], pages: [] };
}
