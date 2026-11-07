// Word reader: bytes in, DocumentModel out (ROADMAP Stage 4, docs/STAGE4_PLAN.md).
//
// The file is opened safely (package.ts, xml.ts), its main document is found
// through the package relationships (opc.ts), its styles are read
// (styles.ts), and its body becomes the story (body.ts). Blocks are located
// at "Page N" when the file has page boundaries, else under the nearest
// heading above, else at the start of the document (SPEC section 5, Stage 4
// decisions 39 and 42).
//
// Headers and footers are read per section (headers.ts); document
// properties and the page limit as properties.ts says. Word stays off the site until
// they are (decision 51).

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { openPackage } from './package.ts';
import { RELATIONSHIP, mainDocument, relationships } from './opc.ts';
import { parsePart } from './xml.ts';
import { readStyles } from './styles.ts';
import { bodyReader } from './body.ts';
import { readNumbering } from './numbering.ts';
import { readTheme } from './theme.ts';
import { evenAndOddHeaders, readHeadersAndFooters } from './headers.ts';
import { claimedPages, readCoreProperties } from './properties.ts';
import { hasNotesOrComments } from './notes.ts';
import { pictureResolver } from './pictures.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal } from '../refusal.ts';

export function readDocx(bytes: Uint8Array, name: string): DocumentModel {
  const pkg = openPackage(bytes);
  const main = mainDocument(pkg);
  // The page limit (decisions 38 and 50): app.xml's claim alone can refuse before the body is read.
  const packageRels = relationships(pkg, '');
  const claimed = claimedPages(pkg, packageRels);
  const tooMany = (pages: number) => new ReadRefusal(MESSAGES.tooManyPagesWord(pages));
  if (claimed !== undefined && claimed > LIMITS.documentPages) throw tooMany(claimed);
  const related = relationships(pkg, main);
  const styles = readStyles(pkg, related.find((r) => r.type === `${RELATIONSHIP}/styles`)?.part);
  const numbering = readNumbering(pkg, related.find((r) => r.type === `${RELATIONSHIP}/numbering`)?.part);
  const theme = readTheme(pkg, related.find((r) => r.type === `${RELATIONSHIP}/theme`)?.part);
  const body = bodyReader(styles, numbering, theme);
  parsePart(pkg, main, body.handlers);
  // The page limit is checked from the text's boundaries before any picture is unpacked.
  const counted = body.finish();
  const pages = Math.max(claimed ?? 0, counted.pagesKnown ? counted.pageCount : 0);
  if (pages > LIMITS.documentPages) throw tooMany(pages);
  // Pictures (Stage 6 Part G, decision 149): their bytes, through the main document's relationships.
  const { story, sections, pagesKnown, sectionFirstPage, hasTextBox } = body.finish(pictureResolver(pkg, main));
  const evenPages = evenAndOddHeaders(pkg, related.find((r) => r.type === `${RELATIONSHIP}/settings`)?.part);
  const { headers, footers, hasTextBox: headerTextBox } = readHeadersAndFooters(
    { pkg, related, styles, numbering, theme, evenPages }, sections, pagesKnown ? sectionFirstPage : undefined);
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'docx', ...(pages > 0 ? { pageCount: pages } : {}) };
  const properties = readCoreProperties(pkg, packageRels);
  // Decision 64: say what the file has that is not compared. Pictures are compared since Stage 6 Part G (decision 149).
  const notCompared: 'notes'[] = [];
  if (hasTextBox || headerTextBox || hasNotesOrComments(pkg, related)) notCompared.push('notes');
  return {
    kind: 'document', format: 'docx', details, properties, story, headers, footers, pages: [],
    sections: sections.map((s) => s.layout),
    ...(notCompared.length ? { notCompared } : {}),
  };
}
