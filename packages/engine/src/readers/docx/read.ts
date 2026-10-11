// Word reader: bytes in, DocumentModel out (ROADMAP Stage 4, docs/STAGE4_PLAN.md).
//
// Part B step 1: the file is opened safely (package.ts, xml.ts) and its main
// document is found and parsed, so damaged and unsafe files are refused.
// The story is read in the next step.

import type { DocumentModel } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { openPackage } from './package.ts';
import { mainDocument } from './opc.ts';
import { parsePart } from './xml.ts';

export function readDocx(bytes: Uint8Array, name: string): DocumentModel {
  const pkg = openPackage(bytes);
  const main = mainDocument(pkg);
  parsePart(pkg, main, {});
  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'docx' };
  return { kind: 'document', format: 'docx', details, properties: {}, story: [], headers: [], footers: [], pages: [] };
}
