// The ODS reader: bytes in, SheetModel out (Stage 14 Part D, docs/STAGE14_PLAN.md, the plan's
// Part D and section 6.2, and the owner's answers of 2026-12-16 and 2026-12-17).
//
// Our own reader on what the engine already ships: the Word reader's package reader (the three
// zip limits, checked on the declared sizes before anything is unpacked and again on the real
// bytes), the Word reader's streaming XML parser (no DOCTYPE, at most LIMITS.xmlMaxDepth levels,
// damaged when not well-formed), the ODT reader's check for an encrypted package and the ODT
// reader's meta.xml. No new dependency (14.16).
//
// The parts it asks for are five and no other: `META-INF/manifest.xml` (only to see whether the
// package says it is encrypted), `mimetype`, `content.xml`, `styles.xml` and `meta.xml`. A macro
// (`Basic/`), a script (`Scripts/`), an embedded object's replacement (`ObjectReplacements/`, and
// the object itself under `Object N/`), a picture (`Pictures/`), a thumbnail, `settings.xml` and
// `manifest.rdf` are never unpacked, so nothing in them can ever run or be read. A formula is kept
// as the text the file stores (14.5) and is never calculated.
//
// The bounds (14.17, 14.18, 14.36 and 14.48):
// - the cells of the file are counted against LIMITS.fileCells, and one sheet's cells against
//   LIMITS.sheetCells, BEFORE the cells are kept: the first walk of content.xml keeps no cell and
//   no value, and the last keeps them;
// - more than LIMITS.sheetCount sheets is refused with the sheet message, from the same count,
//   before a cell is kept;
// - a repeat whose count would pass a limit is refused by the count, never expanded first; the
//   keeping walk checks again before it expands a row;
// - an empty cell that has only a format is a cell inside its sheet's data area only (14.48): a
//   file whose first count is over a limit is counted again with those cells clipped to the data
//   areas, and that exact count decides; a file inside the limits under the first count is inside
//   them under the exact one too, because clipping only drops cells, so it is not counted twice.
//
// The date system: an ODS writes its dates out, so `Workbook.dateSystem` stays absent (the shared
// language says so), and a date cell keeps the text the file stored.

import type { SheetModel } from '../../model/sheet.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ODS_MEDIA_TYPE } from '../../intake/spreadsheets.ts';
import { openPackage } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { hasEncryptedPart } from '../odt/read.ts';
import { readMeta } from '../odt/meta.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { walkTables } from './cells.ts';
import { CONTENT, META, MIMETYPE, STYLES } from './names.ts';
import { StyleSet } from './styles.ts';

/** How much of the mimetype part is read; the media type is far shorter than this. */
const MIMETYPE_CHARS = 256;

/**
 * Read one ODS file.
 *
 * `onPart` is called with the name of every part the reader unpacks, once each; the tests use it
 * to prove that a macro, a script, an embedded object, a picture or the settings are never
 * unpacked.
 *
 * The front desk does not send ODS files here yet: Part D builds the reader, and the part that
 * turns the format on at the front desk is the one that also has the comparer (Part G).
 */
export function readOds(bytes: Uint8Array, name: string, onPart?: (part: string) => void): SheetModel {
  const pkg = openPackage(bytes);
  const told = new Set<string>();
  const part = (wanted: string): string => {
    if (!told.has(wanted)) { told.add(wanted); onPart?.(wanted); }
    return wanted;
  };

  // 14.12: a password-protected ODS says so in its manifest, the package's index, which is the
  // one part that can be read before any other. DiffDoc never decrypts and never asks for a
  // password. (A package with no manifest is not refused: the manifest is only an index.)
  if (hasEncryptedPart(pkg, (read) => { part(read); })) throw new ReadRefusal(MESSAGES.passwordProtectedOds);

  // The mimetype part says what the package is: a package that is not an OpenDocument Spreadsheet
  // file is not one this reader opens.
  if (!pkg.has(MIMETYPE)) throw damaged();
  const decoder = new TextDecoder('utf-8');
  let type = '';
  pkg.read(part(MIMETYPE), (chunk) => {
    type += decoder.decode(chunk, { stream: true });
    if (type.length > MIMETYPE_CHARS) throw damaged();
  });
  type += decoder.decode();
  if (type.trim() !== ODS_MEDIA_TYPE) throw damaged();

  if (!pkg.has(CONTENT)) throw damaged();
  // The named styles and the data styles they name, then the first walk of content.xml: its
  // automatic styles (so a cell style declared in content.xml wins over one of the same name in
  // styles.xml) and the exact count of sheets and cells, keeping no cell and no value.
  //
  // The Word reader's package counts every byte it unpacks against LIMITS.zipUnpackedBytes, and
  // this reader walks content.xml twice (once to count, once to keep), so each walk opens the
  // package again: the limit then bounds the bytes of one walk, as it does for the Word reader's
  // single pass, and a content part bigger than half the limit is read.
  const styles = new StyleSet();
  const counting = openPackage(bytes);
  if (counting.has(STYLES)) parsePart(counting, part(STYLES), styles.handlers);
  // The first walk of content.xml: its automatic styles (so a cell style declared in content.xml
  // wins over one of the same name in styles.xml) and the count of the cells the file holds when
  // every formatted empty cell counts wherever it is, keeping no cell and no value. The same walk
  // finds every sheet's data area, the last row and the last column that hold a value (14.48).
  //
  // The Word reader's package counts every byte it unpacks against LIMITS.zipUnpackedBytes, and
  // this reader walks content.xml more than once, so each walk opens the package again: the limit
  // then bounds the bytes of one walk, as it does for the Word reader's single pass, and a content
  // part bigger than half the limit is read.
  const rough = walkTables(counting, part(CONTENT), styles, false, styles.handlers);
  // The sheets are counted before a cell is kept, so a file with too many sheets is refused
  // before a single cell is read (the owner's answer 14.36).
  if (rough.tables > LIMITS.sheetCount) throw new ReadRefusal(MESSAGES.spreadsheetTooManySheets(rough.tables));
  // 14.48: an empty cell that has only a format is a cell inside its sheet's data area only.
  // Dropping the others can only lower a count, so a file inside the limits under the first count
  // is inside them under the exact one as well and needs no second count. A file over them is
  // counted again with the formatted empty cells clipped to the data areas, and that exact count
  // is the one the refusal names; no cell is kept before it is known.
  let counted = rough;
  if (rough.fileCells > LIMITS.fileCells || rough.sheetCells > LIMITS.sheetCells) {
    counted = walkTables(openPackage(bytes), CONTENT, styles, false, undefined, rough.areas);
  }
  // One message serves both cell limits, and it names the file's own count (14.36).
  if (counted.fileCells > LIMITS.fileCells) {
    throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.fileCells));
  }
  if (counted.sheetCells > LIMITS.sheetCells) {
    throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.sheetCells));
  }

  // The document properties, read as the ODT reader reads them: title, subject, author, keywords
  // and description; the dates and the editing counters are never read.
  const properties = pkg.has(META) ? readMeta(pkg, part(META)).properties : {};

  // Keep the cells. The bounds were checked above; the checks inside the walk are the backstop
  // that keeps a file inside the limits whatever the count saw.
  const walk = walkTables(openPackage(bytes), CONTENT, styles, true, undefined, counted.areas);

  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'ods' };
  return {
    kind: 'sheet',
    format: 'ods',
    workbook: {
      details, properties,
      // 14.56: the workbook's own default look, beside the cells whose formats are differences from it.
      ...(styles.defaultFormat !== undefined ? { defaultFormat: styles.defaultFormat } : {}),
      sheets: walk.sheets,
    },
  };
}
