// The XLSX reader: bytes in, SheetModel out (Stage 14 Part C, docs/STAGE14_PLAN.md, the plan's
// Part C and the owner's answers of 2026-12-16 and 2026-12-17).
//
// Our own reader on what the engine already ships: the Word reader's package reader (the three zip
// limits, checked on the declared sizes before anything is unpacked and again on the real bytes),
// the Word reader's streaming XML parser (no DOCTYPE, at most LIMITS.xmlMaxDepth levels, damaged
// when not well-formed), its Open Packaging relationships and its document properties. No new
// dependency (14.16).
//
// The parts it asks for are eight kinds and no other: the workbook, the workbook's relationships,
// the shared-string table, the styles, the sheet parts those relationships name, the workbook's
// document properties (`docProps/core.xml`, found through the package's own relationships, never
// by a guessed path; 14.42), the theme part the workbook's relationships name, for its colour
// scheme only (theme.ts; the owner's answer of 2026-12-24, 14.57), and the relationships file of
// each outside link the workbook lists, for the linked file's name only (links.ts; the owner's
// answer of 2026-12-25, 14.69), with the outside link's own part
// (`xl/externalLinks/externalLink1.xml`) only when its relationships name more than one path, for
// the `r:id` of its `<externalBook>` only (its cached values are never kept). A macro
// (`xl/vbaProject.bin`), an embedded object
// (`xl/embeddings/*`), a control (`xl/activeX/*`, `xl/ctrlProps/*`), a drawing, a picture, the
// calculation chain and `docProps/app.xml` are never unpacked, so nothing in them can ever run or be
// read. A formula is kept as the text the file stores (14.5) and is never calculated; a cell that
// shares its formula with another cell keeps the shared text with its relative references moved to
// it (14.62, sharedFormula.ts), and a formula that uses another workbook names it by its file name,
// read from the relationships of the outside link's part (14.69, links.ts).
//
// The bounds (14.17, 14.18, 14.36, 14.41 and 14.62):
// - more than LIMITS.sheetCount sheets is refused before any sheet part is unpacked;
// - the cells of the file are checked against LIMITS.fileCells, and one sheet's cells against
//   LIMITS.sheetCells, BEFORE the cells are kept; the entries of the shared-string table do not
//   count as cells (14.41);
// - the entries of the shared-string table are checked against LIMITS.sharedStringEntries,
//   BEFORE the table is kept; a file over it is refused with the unsafe message;
// - a cheap bound counts the elements that start in the parts without parsing them; only when
//   that bound is over a limit does the reader make the exact count, keeping nothing, so a
//   refusal carries the file's own number and no cell and no string was ever held in memory;
// - the characters the file's shared formulas write out are counted before they are built,
//   against LIMITS.zipUnpackedBytes: one long text shared by many cells would build far more text
//   than the file holds, so a file over it is refused with the unsafe message (14.62); the
//   formulas a linked workbook's file name is written into are counted in the same budget, before
//   any is built (14.69, links.ts).
//
// The date system (14.43, 14.44): the reader records whether the workbook counts its dates from
// 1900 or from 1904 (`workbookPr date1904`), and a date cell keeps the serial the file stored.
// Whether two such cells are the same moment, to the millisecond, is `compare/sheetDates.ts`, which
// the comparer of Part G uses; a number that is not shown as a date is never shifted.

import type { CellFormat, DateSystem, Sheet, SheetModel } from '../../model/sheet.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { hasEncryptedPackage, isCompoundFile } from '../../intake/cfb.ts';
import { openPackage, type Package } from '../docx/package.ts';
import { relationships, type Relationship } from '../docx/opc.ts';
import { readCoreProperties } from '../docx/properties.ts';
import { parsePart } from '../docx/xml.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import { dropCovered, walkSheet } from './cells.ts';
import { readLinks } from './links.ts';
import {
  SHARED_STRINGS, SHEETS_WITHOUT_CELLS, STYLES, THEME_TYPES, WORKBOOK, WORKSHEET_TYPES, attr, path, relationshipId,
} from './names.ts';
import { countElementStarts } from './scan.ts';
import { countSharedStrings, readSharedStrings } from './strings.ts';
import { NO_STYLES, readStyles, type StyleTable } from './styles.ts';
import { readTheme } from './theme.ts';

/** The workbook's own relationships, which name the part of every sheet. */
const WORKBOOK_RELS = 'xl/_rels/workbook.xml.rels';

/** The package's own relationships, which name the part of the document properties (14.42). */
const PACKAGE_RELS = '_rels/.rels';

/** A sheet of the workbook: its name, and the part that holds its cells when it has one. */
interface SheetRef {
  readonly name: string;
  readonly part?: string;
}

/**
 * Read one XLSX file.
 *
 * `onPart` is called with the name of every part the reader unpacks, once each; the tests use it
 * to prove that a macro part, an outside link, an embedded object or a control is never unpacked.
 *
 * The front desk does not send XLSX files here yet: Part C builds the reader, and the part that
 * turns the format on at the front desk is the one that also has the comparer (Part G).
 */
export function readXlsx(bytes: Uint8Array, name: string, onPart?: (part: string) => void): SheetModel {
  // 14.12: a password-protected XLSX is not a zip. It is a Compound File container holding the
  // encrypted package in a stream named EncryptedPackage, the same container a locked Word file
  // uses. DiffDoc never decrypts and never asks for a password.
  if (isCompoundFile(bytes) && hasEncryptedPackage(bytes) === true) {
    throw new ReadRefusal(MESSAGES.passwordProtectedXlsx);
  }

  const pkg = openPackage(bytes);
  const told = new Set<string>();
  const part = (wanted: string): string => {
    if (!told.has(wanted)) { told.add(wanted); onPart?.(wanted); }
    return wanted;
  };

  const workbook = readSheets(pkg, part);
  const sheets = workbook.sheets;
  // The sheets are known before any sheet part is unpacked, so a file with too many sheets is
  // refused before a single cell is read (the owner's answer 14.36).
  if (sheets.length > LIMITS.sheetCount) throw new ReadRefusal(MESSAGES.spreadsheetTooManySheets(sheets.length));

  // The workbook's document properties, through the package's own relationships and never by a
  // guessed path, read as the Word reader reads them: title, subject, author, keywords,
  // description and category; the dates are never read. `docProps/app.xml` is never unpacked
  // (14.42).
  // (The engine's Open Packaging code reads the relationships OF the part it is given, so it is
  // given the package itself, whose relationships file is `_rels/.rels`.)
  let packageRels: Relationship[] = [];
  if (pkg.has(PACKAGE_RELS)) {
    part(PACKAGE_RELS);
    packageRels = relationships(pkg, '');
  }
  const core = packageRels.find((rel) => rel.type.endsWith('/metadata/core-properties'))?.part;
  if (core !== undefined && pkg.has(core)) part(core);
  const properties = readCoreProperties(pkg, packageRels);

  // 14.57: the theme part the workbook's relationships name, for its colours only. A theme that is
  // not related to the workbook, or whose part the package does not hold, is no theme.
  const theme = workbook.theme !== undefined ? readTheme(pkg, part(workbook.theme)) : undefined;
  const styles = pkg.has(STYLES) ? readStyles(pkg, part(STYLES), theme) : NO_STYLES;
  // 14.69: the file name of each workbook the formulas link to, from the relationships of each
  // outside link's part; undefined for a workbook that lists none, whose formulas are never scanned.
  const links = workbook.links.length > 0 ? readLinks(pkg, part, workbook.links, workbook.byId) : undefined;

  // The cheap bound: every <c> and <si> element that starts in the parts the reader will keep.
  // The Word reader's package counts every byte it unpacks against LIMITS.zipUnpackedBytes, and
  // this reader reads a sheet part more than once (once to bound it, once to keep it, and once
  // more for the exact count when the bound is over), so each pass opens the package again: the
  // limit then bounds the bytes of one pass, as it does for the Word reader's single pass.
  let boundStrings = 0;
  let boundCells = 0;
  let boundSheet = 0;
  const scanning = openPackage(bytes);
  if (scanning.has(SHARED_STRINGS)) {
    part(SHARED_STRINGS);
    boundStrings = countElementStarts(scanning, SHARED_STRINGS, 'si');
  }
  for (const sheet of sheets) {
    if (sheet.part === undefined) continue;
    part(sheet.part);
    const cells = countElementStarts(scanning, sheet.part, 'c');
    boundCells += cells;
    boundSheet = Math.max(boundSheet, cells);
  }
  // 14.41: the shared-string table has a cap of its own, and a file over it is refused as unsafe
  // before the table is kept. The cheap bound can only over-count (text that looks like an entry),
  // so the exact count, which keeps nothing, decides.
  if (boundStrings > LIMITS.sharedStringEntries) {
    const entries = countSharedStrings(openPackage(bytes), part(SHARED_STRINGS));
    if (entries > LIMITS.sharedStringEntries) throw unsafe();
  }
  // The cells are counted on their own: the entries of the table are not cells (14.41).
  if (boundCells > LIMITS.fileCells || boundSheet > LIMITS.sheetCells) {
    // The exact count, keeping nothing: the file's own number for the message.
    const counted = countWorkbook(openPackage(bytes), part, sheets, styles);
    if (counted.fileCells > LIMITS.fileCells) {
      throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.fileCells));
    }
    if (counted.sheetCells > LIMITS.sheetCells) {
      throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(counted.fileCells, LIMITS.sheetCells));
    }
  }

  // Keep the table and the cells. The bounds were checked above; the checks here are the backstop
  // that keeps a file inside the limits whatever the cheap bound saw.
  const keeping = openPackage(bytes);
  const shared = keeping.has(SHARED_STRINGS) ? readSharedStrings(keeping, part(SHARED_STRINGS)) : [];
  if (shared.length > LIMITS.sharedStringEntries) throw unsafe();
  let total = 0;
  // 14.62: the characters the file's shared formulas write out, for the whole file (sharedFormula.ts).
  const budget = { characters: 0 };
  // 14.65: the looks the file's merged ranges are given, one object for each look.
  const looks = new Map<string, CellFormat>();

  const read: Sheet[] = [];
  sheets.forEach((sheet, index) => {
    if (sheet.part === undefined) {
      read.push({ name: sheet.name, position: index + 1, cells: [] });
      return;
    }
    // The shared formulas are written out inside the walk, before the covered cells are dropped.
    const walk = walkSheet(keeping, part(sheet.part), styles, shared, true, budget, links);
    total += walk.count;
    if (walk.count > LIMITS.sheetCells) throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(total, LIMITS.sheetCells));
    if (total > LIMITS.fileCells) throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(total, LIMITS.fileCells));
    const cells = dropCovered(walk.cells, walk.merges, styles.defaultFormat, looks);
    const range = usedRange(cells);
    read.push({ name: sheet.name, position: index + 1, cells, ...(range ? { range } : {}) });
  });

  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'xlsx' };
  return {
    kind: 'sheet',
    format: 'xlsx',
    workbook: {
      details,
      properties,
      dateSystem: workbook.dateSystem,
      // 14.56: the workbook's own default look, beside the cells whose formats are differences from it.
      ...(styles.defaultFormat !== undefined ? { defaultFormat: styles.defaultFormat } : {}),
      sheets: read,
    },
  };
}

/** What the workbook part says: its sheets, its date system, its theme, and the outside links it lists (14.69). */
interface WorkbookPart {
  readonly sheets: SheetRef[];
  readonly dateSystem: DateSystem;
  readonly theme?: string;
  /** The `r:id` of each `<externalReference>`, in order: the first is the workbook a formula calls [1]. */
  readonly links: readonly (string | undefined)[];
  /** The workbook's relationships, by their id. */
  readonly byId: ReadonlyMap<string, Relationship>;
}

/** The sheets of the workbook, in file order, each through its own relationship. */
function readSheets(pkg: Package, part: (wanted: string) => string): WorkbookPart {
  if (!pkg.has(WORKBOOK)) throw damaged();
  // The engine's own Open Packaging code reads the relationships OF the part it is given, so it is
  // given the workbook; the hook is told the relationships file itself.
  let rels: Relationship[] = [];
  if (pkg.has(WORKBOOK_RELS)) {
    part(WORKBOOK_RELS);
    rels = relationships(pkg, WORKBOOK);
  }
  const byId = new Map(rels.map((rel) => [rel.id, rel]));
  const sheets: SheetRef[] = [];
  const links: (string | undefined)[] = [];
  const track = path();
  let inSheets = false;
  // 14.43: the 1900 system is the file's default; `workbookPr date1904` says the 1904 one.
  let dateSystem: DateSystem = '1900';
  parsePart(pkg, part(WORKBOOK), {
    open(tag, depth) {
      track.open(tag, depth);
      const local = tag.local;
      if (local === 'workbookPr') {
        const date1904 = attr(tag, 'date1904');
        if (date1904 === '1' || date1904 === 'true') dateSystem = '1904';
        return;
      }
      // 14.69: the outside links, in the order a formula numbers them.
      if (local === 'externalReference' && track.parentOf(depth) === 'externalReferences') {
        links.push(relationshipId(tag));
        return;
      }
      if (local === 'sheets') { inSheets = true; return; }
      if (local !== 'sheet' || !inSheets || track.parentOf(depth) !== 'sheets') return;
      const name = attr(tag, 'name');
      if (name === undefined) throw damaged();
      const id = relationshipId(tag);
      const rel = id === undefined ? undefined : byId.get(id);
      // A sheet that names no relationship, or one that points outside the file, is not a sheet
      // this reader opens: a link outside the file is never followed.
      if (!rel || rel.external !== undefined || rel.part === undefined) throw damaged();
      if (WORKSHEET_TYPES.includes(rel.type)) {
        if (!pkg.has(rel.part)) throw damaged();
        sheets.push({ name, part: rel.part });
      } else if (SHEETS_WITHOUT_CELLS.includes(rel.type)) {
        // A chart sheet or a dialog sheet is a sheet of the workbook with no cell of its own.
        sheets.push({ name });
      } else throw damaged();
    },
    close(tag, depth) {
      track.close(tag, depth);
      if (tag.local === 'sheets') inSheets = false;
    },
  });
  // The workbook's theme part (14.57): the first relationship of the theme type that points to a
  // part the package holds; a link outside the file is never followed.
  const theme = rels.find((rel) => THEME_TYPES.includes(rel.type) && rel.external === undefined && rel.part !== undefined && pkg.has(rel.part))?.part;
  return theme === undefined ? { sheets, dateSystem, links, byId } : { sheets, dateSystem, theme, links, byId };
}

/** The file's own count of cells, made without keeping any of them (the entries of the shared-string table are not cells, 14.41). */
function countWorkbook(
  pkg: Package,
  part: (wanted: string) => string,
  sheets: readonly SheetRef[],
  styles: StyleTable,
): { fileCells: number; sheetCells: number } {
  let cells = 0;
  let sheetCells = 0;
  for (const sheet of sheets) {
    if (sheet.part === undefined) continue;
    const walk = walkSheet(pkg, part(sheet.part), styles, undefined, false);
    cells += walk.count;
    sheetCells = Math.max(sheetCells, walk.count);
  }
  return { fileCells: cells, sheetCells };
}

/** The smallest rectangle that holds a cell: its last row and its last column. */
function usedRange(cells: readonly { row: number; column: number }[]): { rows: number; columns: number } | undefined {
  if (cells.length === 0) return undefined;
  let rows = 0;
  let columns = 0;
  for (const cell of cells) {
    if (cell.row > rows) rows = cell.row;
    if (cell.column > columns) columns = cell.column;
  }
  return { rows, columns };
}
