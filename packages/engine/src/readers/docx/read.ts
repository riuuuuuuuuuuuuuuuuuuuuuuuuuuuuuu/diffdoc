// Word reader: bytes in, DocumentModel out (ROADMAP Stage 4, docs/STAGE4_PLAN.md).
//
// The file is opened safely (package.ts, xml.ts), its main document is found
// through the package relationships (opc.ts), its styles are read
// (styles.ts), and its body becomes the story (body.ts). Blocks are located
// at "Page N" when the file has page boundaries, else under the nearest
// heading above, else at the start of the document (SPEC section 5, Stage 4
// decisions 39 and 42).
//
// Not read yet (Part B2): tables as tables, headers and footers, page
// fields, document properties and the page limit. Word stays off the site
// until they are (decision 51).

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { openPackage } from './package.ts';
import { RELATIONSHIP, mainDocument, relationships } from './opc.ts';
import { parsePart } from './xml.ts';
import { readStyles } from './styles.ts';
import { bodyReader } from './body.ts';
import { readNumbering } from './numbering.ts';

export function readDocx(bytes: Uint8Array, name: string): DocumentModel {
  const pkg = openPackage(bytes);
  const main = mainDocument(pkg);
  const related = relationships(pkg, main);
  const styles = readStyles(pkg, related.find((r) => r.type === `${RELATIONSHIP}/styles`)?.part);
  const numbering = readNumbering(pkg, related.find((r) => r.type === `${RELATIONSHIP}/numbering`)?.part);
  const body = bodyReader(styles, numbering);
  parsePart(pkg, main, body.handlers);
  const { story } = body.finish();
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'docx' };
  return { kind: 'document', format: 'docx', details, properties: {}, story, headers: [], footers: [], pages: [] };
}
