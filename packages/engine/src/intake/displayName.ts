// The name the site shows for a file (Stage 12 Part H, the owner's answer of 2026-11-30,
// 12.24: option A, the file's own name from the catalogue's display names).
//
// One function, one rule: the file's own name comes from the catalogue's own lookup (the
// ending first, then the whole name, then the suffix — the rule the front desk uses, never
// a second copy of it), and every other format shows what it shows today.

import { FORMAT_OF_READER, entryForFile } from './codeFormats.ts';
import { extensionOf } from './detect.ts';
import type { FileFormat } from '../model/file.ts';

/**
 * The formats the Text & Code family is read as: the TXT reader, the Markdown reader and the
 * line reader (the catalogue's own mapping, so the family is never written out twice).
 */
const FAMILY_FORMATS: ReadonlySet<FileFormat> = new Set(Object.values(FORMAT_OF_READER));

/**
 * The name the site shows for a file: the **file's own name** for a file of the Text & Code
 * family, and the format in upper case for every other format (PDF, DOCX, PNG, JPG, WEBP, SVG).
 *
 * The name of a file of the family comes from the catalogue's own lookup, so the ending
 * decides first, then the whole name, then the suffix — the rule of the front desk. A file
 * whose ending is one of ours but whose bytes are another format is not of the family: it
 * shows the format its bytes really are.
 *
 * A mixed pair shows **each file's own name** (a .txt with a .py reads "TXT | Python"), even
 * though both files are read by the line reader, and a pasted pair reads "TXT".
 */
export function displayNameOf(name: string, format: FileFormat): string {
  if (FAMILY_FORMATS.has(format)) {
    const entry = entryForFile(name, extensionOf(name));
    if (entry) return entry.displayName;
  }
  return format.toUpperCase();
}
