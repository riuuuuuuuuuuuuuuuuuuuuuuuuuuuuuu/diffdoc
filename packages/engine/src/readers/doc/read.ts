// Word 97-2003 reader: bytes in, DocumentModel out (Stage 13 Part E, docs/STAGE13_PLAN.md).
//
// The container is opened safely (container.ts: our own bounds on the raw bytes, then `cfb`
// 1.2.2), its File Information Block is read (fib.ts), and the four streams the plan names are
// read by our own code: `WordDocument`, the table stream the FIB names, `Data` and
// `\005SummaryInformation`. The model is the Word reader's: the story's blocks in reading
// order, headers and footers kept apart from the body, each section's page setup, the
// properties, and the page count. Blocks are located at "Page N" when the file has page
// boundaries, else under the nearest heading above, else at the start of the document, exactly
// as the Word reader does.
//
// Nothing in the file is ever run (the plan's section 5): a macro storage, an OLE object and an
// embedded package are never read, a field's code is never text, and a picture's bytes are never
// text.
//
// Nothing in the site calls this reader yet: DOC is still on the front desk's list of the formats
// that are recognised but not readable (Stage 13 Part B), because the wording that would let it
// through is the owner's to approve (the plan's 13.8). The engine's own tests reach it.

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal } from '../refusal.ts';
import { docReader } from './body.ts';
import { DATA_STREAM, SUMMARY_STREAM, openContainer, type ContainerHooks } from './container.ts';
import { readFib } from './fib.ts';
import { readCharSegments, readParaSegments } from './fkp.ts';
import { PieceTable } from './pieces.ts';
import { readPicture } from './pictures.ts';
import { readSummaryInformation } from './properties.ts';
import { readSections, readStoryBounds } from './sections.ts';
import { StyleSheet, readFontNames } from './styles.ts';

/**
 * The Dop's own page count, DopBase.cPg ([MS-DOC] 2.7.2): the last calculated or estimated count
 * of pages in the main document. It sits at offset 48 of the Dop, after the two 4-byte rows of
 * flags, the six 2-byte settings and the three dates, the revision and the editing time.
 */
function claimedPages(table: Uint8Array, fc: number, lcb: number): number | undefined {
  if (lcb < 50 || fc + lcb > table.length) return undefined;
  const view = new DataView(table.buffer, table.byteOffset + fc, lcb);
  const pages = view.getInt16(48, true);
  return pages > 0 ? pages : undefined;
}

/** Whether even and odd pages have different headers and footers: DopBase.fFacingPages (2.7.2). */
function facingPages(table: Uint8Array, fc: number, lcb: number): boolean {
  if (lcb < 2 || fc + lcb > table.length) return false;
  return (table[fc]! & 0x01) !== 0;
}

/**
 * Read one Word 97-2003 file.
 *
 * `hooks` are for the tests: `onOpen` is called immediately before the bytes are given to `cfb`,
 * and `onStream` with the name of every stream the reader takes out of the container.
 */
export function readDoc(bytes: Uint8Array, name: string, hooks?: ContainerHooks): DocumentModel {
  const container = openContainer(bytes, hooks);
  const fib = readFib(container.word);
  const table = container.stream(fib.tableStream);
  if (!table) throw new ReadRefusal(MESSAGES.damaged);
  const data = container.stream(DATA_STREAM);
  const summary = readSummaryInformation(container.stream(SUMMARY_STREAM));

  const pieces = new PieceTable(table, fib.clx.fc, fib.clx.lcb, container.word);
  const styles = new StyleSheet(table, fib.stshf.fc, fib.stshf.lcb);
  const fonts = readFontNames(table, fib.sttbfFfn.fc, fib.sttbfFfn.lcb);
  const chars = readCharSegments(container.word, table, fib.plcfBteChpx.fc, fib.plcfBteChpx.lcb);
  const paras = readParaSegments(container.word, table, fib.plcfBtePapx.fc, fib.plcfBtePapx.lcb);
  const sections = readSections(container.word, table, fib.plcfSed.fc, fib.plcfSed.lcb, fib.ccpText);
  const storyBounds = readStoryBounds(table, fib.plcfHdd.fc, fib.plcfHdd.lcb, fib.ccpHdd);

  const reader = docReader({
    word: container.word, pieces, chars, paras, styles, fonts, sections, storyBounds,
    headerStart: fib.ccpText + fib.ccpFtn,
    ccpHdd: fib.ccpHdd,
    ccpText: fib.ccpText,
    facingPages: facingPages(table, fib.dop.fc, fib.dop.lcb),
  });
  reader.read();

  // The page limit (the owner's answer of 2026-12-08 to 13.4: Word's rule): the larger of the
  // count the file stores and the pages counted from the document's own boundaries. The stored
  // count is the larger of the Dop's own (DopBase.cPg) and the SummaryInformation one
  // (PIDSI_PAGECOUNT). It is checked before any picture is read, as the Word reader does. The
  // message is the Word one until the owner approves a wording for DOC (the plan's 13.8).
  const counted = reader.finish();
  const stored = Math.max(claimedPages(table, fib.dop.fc, fib.dop.lcb) ?? 0, summary.pageCount ?? 0);
  const pages = Math.max(stored, counted.pagesKnown ? counted.pageCount : 0);
  if (pages > LIMITS.documentPages) throw new ReadRefusal(MESSAGES.tooManyPagesWord(pages));

  const cache = new Map<number, ReturnType<typeof readPicture>>();
  const content = reader.finish((index) => {
    if (!cache.has(index)) cache.set(index, readPicture(data, counted.pictures[index] ?? -1));
    return cache.get(index);
  });
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'doc', ...(pages > 0 ? { pageCount: pages } : {}) };
  // The notes, the comments and the text boxes are never compared, and the result says so when
  // the file has them (the Word reader's decision 64).
  const hasTextBox = fib.ccpTxbx > 0 || fib.ccpHdrTxbx > 0;
  const hasNote = content.hasNote || fib.ccpFtn > 0 || fib.ccpEdn > 0 || fib.ccpAtn > 0 || hasTextBox;
  return {
    kind: 'document', format: 'doc', details, properties: summary.properties,
    story: content.story, headers: content.headers, footers: content.footers, pages: [],
    sections: content.sections,
    ...(hasNote ? { notCompared: ['notes' as const] } : {}),
  };
}
