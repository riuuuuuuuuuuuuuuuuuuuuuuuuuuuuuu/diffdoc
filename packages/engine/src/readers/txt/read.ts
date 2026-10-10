// Plain text reader: bytes in, DocumentModel out.
//
// A paragraph is a run of non-blank lines; blank lines (empty or only spaces
// and tabs) separate paragraphs. Each paragraph remembers the line it starts
// on, which becomes its "Line 12" location (SPEC section 5).

import type { DocumentModel, Paragraph, RunFormat } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };

export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}

export function readTxt(bytes: Uint8Array, name: string): DocumentModel {
  const lines = decodeText(bytes).split('\n');
  const story: Paragraph[] = [];
  let start = -1;
  const flush = (end: number) => {
    if (start < 0) return;
    const text = lines.slice(start, end).join('\n');
    story.push({
      kind: 'paragraph',
      inlines: [{ kind: 'text', text, format: PLAIN }],
      placement: { line: start + 1 },
    });
    start = -1;
  };
  lines.forEach((line, i) => {
    if (line.trim() === '') flush(i);
    else if (start < 0) start = i;
  });
  flush(lines.length);

  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'txt' };
  return { kind: 'document', format: 'txt', details, properties: {}, story, headers: [], footers: [], pages: [] };
}
