// RTF reader: bytes in, DocumentModel out (Stage 13 Part D, docs/STAGE13_PLAN.md).
//
// The file is lexed from its bytes (lexer.ts), its groups are walked once with the reader's own
// stack (body.ts), every byte is decoded through the code page the file declares (codePages.ts),
// and its pictures are checked as the Word reader checks them (pictures.ts). The model is the Word
// reader's: the story's blocks in reading order, headers and footers kept apart from the body,
// each section's page setup, the properties, and the page count. Blocks are located at "Page N"
// when the file has page boundaries, else under the nearest heading above, else at the start of
// the document, exactly as the Word reader does.
//
// Nothing in the file is ever run (the plan's section 5): an embedded object, a field's code and
// every unknown `{\*\...}` group are skipped, and a picture's bytes are never text.
//
// Nothing in the site calls this reader yet: RTF is still on the front desk's list of the formats
// that are recognised but not readable (Stage 13 Part B), because the wording that would let it
// through is the owner's to approve (the plan's 13.8). The engine's own tests reach it.

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { rtfReader, type DestinationAction } from './body.ts';
import { pictureResolver } from './pictures.ts';

/** Every RTF file starts with these five bytes (the front desk's own signature). */
const SIGNATURE = [0x7b, 0x5c, 0x72, 0x74, 0x66];

/**
 * Read one Rich Text Format file.
 *
 * `onDestination` is called with the name of every destination group the reader opens and what it
 * did with it (its text is kept, it is skipped, or it is a declaration); the tests use it to count
 * what the reader keeps and what it never reads.
 */
export function readRtf(
  bytes: Uint8Array, name: string, onDestination?: (destination: string, action: DestinationAction) => void,
): DocumentModel {
  // Bytes that are not an RTF file are damaged, whatever the name says (as the front desk's rule).
  if (!SIGNATURE.every((byte, at) => bytes[at] === byte)) throw damaged();
  const reader = rtfReader(onDestination);
  reader.read(bytes);
  // The page limit (the owner's answer of 2026-12-08 to 13.4: Word's rule): the larger of the
  // count `\info`'s `\nofpages` stores and the pages counted from the document's own boundaries.
  // It is checked before any picture is checked, as the Word reader does. The message is the Word
  // one until the owner approves a wording for RTF (the plan's 13.8).
  const counted = reader.finish();
  const pages = Math.max(counted.storedPages ?? 0, counted.pagesKnown ? counted.pageCount : 0);
  if (pages > LIMITS.documentPages) throw new ReadRefusal(MESSAGES.tooManyPagesWord(pages));

  const content = reader.finish(pictureResolver(counted.pictures));
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'rtf', ...(pages > 0 ? { pageCount: pages } : {}) };
  return {
    kind: 'document', format: 'rtf', details, properties: content.properties,
    story: content.story, headers: content.headers, footers: content.footers, pages: [],
    sections: content.sections,
    ...(content.hasNote ? { notCompared: ['notes' as const] } : {}),
  };
}
