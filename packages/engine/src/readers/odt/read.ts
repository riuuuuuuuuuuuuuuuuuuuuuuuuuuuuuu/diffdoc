// ODT reader: bytes in, DocumentModel out (Stage 13 Part C, docs/STAGE13_PLAN.md).
//
// The package is opened safely (the Word reader's package.ts, with the same three zip limits)
// and its parts are parsed as they are unpacked (the Word reader's xml.ts, with the same rules:
// no DOCTYPE, at most 256 levels, damaged when not well-formed). The parts this reader names are
// `mimetype`, `styles.xml`, `content.xml`, `meta.xml` and the picture parts the frames point at;
// no other part is ever unpacked, so a script part, a macro and an embedded object's
// sub-document are never read (the plan's section 5).
//
// The model is the Word reader's: the story's blocks in reading order, headers and footers kept
// apart from the body, each section's page setup, the properties, and the page count. Blocks are
// located at "Page N" when the file has page boundaries, else under the nearest heading above,
// else at the start of the document, exactly as the Word reader does.

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ODT_MEDIA_TYPE } from '../../intake/zip.ts';
import { openPackage } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { odtReader } from './body.ts';
import { readMeta } from './meta.ts';
import { pictureResolver } from './pictures.ts';
import { StyleSet } from './styles.ts';

const MIMETYPE = 'mimetype';
const STYLES = 'styles.xml';
const CONTENT = 'content.xml';
const META = 'meta.xml';

/**
 * Read one OpenDocument Text file.
 *
 * `onPart` is called with the name of every part the reader unpacks; the tests use it to prove
 * that a script part is never read. Nothing in the site calls this reader yet: ODT is still on
 * the front desk's list of the formats that are recognised but not readable (Stage 13 Part B),
 * because the wording that would let it through is the owner's to approve (the plan's 13.8).
 */
export function readOdt(bytes: Uint8Array, name: string, onPart?: (part: string) => void): DocumentModel {
  const pkg = openPackage(bytes);
  const part = (wanted: string) => { onPart?.(wanted); return wanted; };

  // The mimetype part says what the package is: a package that is not an OpenDocument Text file
  // is not one this reader opens.
  if (!pkg.has(MIMETYPE)) throw damaged();
  const decoder = new TextDecoder('utf-8');
  let type = '';
  pkg.read(part(MIMETYPE), (chunk) => { type += decoder.decode(chunk, { stream: true }); });
  type += decoder.decode();
  if (type.trim() !== ODT_MEDIA_TYPE) throw damaged();

  const styles = new StyleSet();
  const reader = odtReader(styles);
  if (pkg.has(STYLES)) parsePart(pkg, part(STYLES), reader.handlers);
  if (!pkg.has(CONTENT)) throw damaged();
  parsePart(pkg, part(CONTENT), reader.handlers);

  const meta = pkg.has(META) ? readMeta(pkg, part(META)) : { properties: {} };
  // The page limit (the owner's answer of 2026-12-08 to 13.4: Word's rule): the larger of the
  // count meta.xml stores and the pages counted from the document's own boundaries. It is
  // checked before any picture is unpacked, as the Word reader does. The message is the Word
  // one until the owner approves a wording for ODT (the plan's 13.8).
  const counted = reader.finish();
  const pages = Math.max(meta.pageCount ?? 0, counted.pagesKnown ? counted.pageCount : 0);
  if (pages > LIMITS.documentPages) throw new ReadRefusal(MESSAGES.tooManyPagesWord(pages));

  const content = reader.finish(pictureResolver(pkg, onPart));
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'odt', ...(pages > 0 ? { pageCount: pages } : {}) };
  return {
    kind: 'document', format: 'odt', details, properties: meta.properties,
    story: content.story, headers: content.headers, footers: content.footers, pages: [],
    sections: content.sections,
    ...(content.hasNote ? { notCompared: ['notes' as const] } : {}),
  };
}
