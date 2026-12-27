// The workbooks the formulas of an XLSX link to (the owner's answer of 2026-12-25, 14.69: "A formula
// that uses another workbook is read with that workbook's file name, as Excel shows it
// ("[Budget2026.xlsx]Sheet1!A1"), so a changed link is a change of the formula. The folder is not
// read, and a Known limits line will say so (Part I). The linked file is never opened.").
//
// A formula names another workbook by a number in brackets: "[1]Sheet1!A1" is cell A1 of Sheet1 in
// the workbook of the first `<externalReference>` of xl/workbook.xml. That entry names, through the
// workbook's relationships, an external link part (xl/externalLinks/externalLink1.xml), and the
// part's own relationship names the file (Target="../Budget2026.xlsx" TargetMode="External").
//
// The cheapest right way, and the one taken: the external link part itself is unpacked only when
// its relationships cannot say which file it links to, and the values it keeps of the linked file
// (its sheetData) are never kept. The part's relationships file is read first, and the link's kind
// is told by the relationship's type: a link to a workbook names its file with a relationship of a
// path type (names.ts, LINK_PATH_TYPES); a DDE link names none, and an OLE link names an object.
//
// - An entry whose part has exactly one relationship of a path type, pointing outside the file, is a
//   linked workbook, and its part is not unpacked.
// - Newer Excel often writes two relationships of a path type for one link: the file's own Target
//   ("Budget2026.xlsx") and the same file by its whole address ("file:///C:\Work\Budget2026.xlsx",
//   [MS-XLSX] 2.6.228 alternateUrls). The one that counts is the one the part's `<externalBook>`
//   names with its `r:id` (the owner's answer of 2026-12-27 to the review of 14.69: "The right one
//   is the one the externalBook element names with its r:id"). So with more than one, the part is
//   unpacked and only that `r:id` is taken from it, from the `<externalBook>` that is the root's
//   child; nothing else of the part is kept. An `<externalBook>` with no `r:id`, or one whose `r:id`
//   names no relationship of a path type pointing outside the file, keeps the entry as written.
// - Any other entry is kept as the formula writes it.
//
// The linked file is never opened and never looked for.
//
// "[N]" becomes the file's name: the Target after its last "/" or "\", with "%20" and the other
// escapes decoded (kept as written when it cannot be decoded, or when it decodes to a control
// character). "[1]Sheet1!A1" is "[Budget2026.xlsx]Sheet1!A1". When the name needs quotes, the whole
// name takes them, with an apostrophe doubled: "'[My Budget.xlsx]Sheet 1'!A1". Kept as written:
// "[0]", a number that starts with 0 ("[01]") or has more than nine digits, a number with no entry,
// a link that is not to a workbook (a DDE or an OLE link), a broken relationship, and a table's
// column ("Table1[1]", "Table1[[#This Row],[1]]"). Nothing here throws a file out as damaged: a link
// that cannot be followed is kept as the file writes it.
//
// The scan reads a text from left to right, with no regular expression, as the shared formulas'
// scan does (sharedFormula.ts). The formulas are written at the end of each sheet, after the shared
// formulas are written out (so a cell that shares a formula with a link has the file's name too),
// and every formula with a link is counted BEFORE any is built, in the same budget as the shared
// formulas (LIMITS.zipUnpackedBytes): one long file name used by a million cells would build far
// more text than the file holds, so a file over it is refused as unsafe with nothing built. A
// workbook with no `<externalReferences>` does no extra work: no part is read and no formula is
// scanned.

import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { SheetCell } from '../../model/sheet.ts';
import { relationships, type Relationship } from '../docx/opc.ts';
import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { ReadRefusal, unsafe } from '../refusal.ts';
import { EXTERNAL_LINK_TYPES, LINK_PATH_TYPES, relationshipId } from './names.ts';
import { afterBracket, afterQuoted, isWordChar, sheetsBang, type FormulaBudget } from './sharedFormula.ts';

/** The file name of each `<externalReference>`, in order ([1] is the first); undefined for one kept as written. */
export type LinkNames = readonly (string | undefined)[];

const QUOTE = 34; // "
const APOSTROPHE = 39; // '
const SQUARE_OPEN = 91; // [
const SQUARE_CLOSE = 93; // ]
const BANG = 33; // !

/** The relationships file of a part: `xl/externalLinks/_rels/externalLink1.xml.rels`. */
const relsOf = (part: string): string => {
  const slash = part.lastIndexOf('/');
  return `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
};

/**
 * The file name of each external reference the workbook lists (`ids`, the `r:id` of each, in order),
 * through the workbook's relationships (`byId`). `part` tells the reader's hook every part it
 * unpacks. Undefined when no entry names a linked workbook, so a formula is never scanned for none.
 * Each relationships file is read once, however many entries name its part.
 */
export function readLinks(
  pkg: Package,
  part: (wanted: string) => string,
  ids: readonly (string | undefined)[],
  byId: ReadonlyMap<string, Relationship>,
): LinkNames | undefined {
  const read = new Map<string, string | undefined>();
  const names = ids.map((id) => {
    const rel = id === undefined ? undefined : byId.get(id);
    if (rel === undefined || rel.part === undefined) return undefined;
    if (!read.has(rel.part)) read.set(rel.part, linkOf(pkg, part, rel));
    return read.get(rel.part);
  });
  return names.some((name) => name !== undefined) ? names : undefined;
}

/** The file name one external reference links to, or undefined when it is kept as written. */
function linkOf(pkg: Package, part: (wanted: string) => string, rel: Relationship | undefined): string | undefined {
  if (rel === undefined || rel.external !== undefined || rel.part === undefined || !EXTERNAL_LINK_TYPES.includes(rel.type)) return undefined;
  // The link's part must be in the package (it is never unpacked), and so must its relationships.
  const rels = relsOf(rel.part);
  if (!pkg.has(rel.part) || !pkg.has(rels)) return undefined;
  let own: Relationship[];
  try {
    part(rels);
    own = relationships(pkg, rel.part);
  } catch (error) {
    // A relationships file that is not well-formed leaves the link as the formula writes it; a bound
    // of the package (the unsafe message) still refuses the file, as it does for every part.
    if (error instanceof ReadRefusal && error.refusal === MESSAGES.damaged) return undefined;
    throw error;
  }
  const paths = own.filter((r) => LINK_PATH_TYPES.includes(r.type));
  if (paths.length === 0) return undefined;
  // One path names the file, and the part is not unpacked; with more than one, the one the part's
  // `<externalBook>` names with its `r:id` does (14.69, [MS-XLSX] 2.6.228).
  let chosen: Relationship | undefined = paths[0];
  if (paths.length > 1) {
    const id = bookId(pkg, part, rel.part);
    chosen = id === undefined ? undefined : paths.find((r) => r.id === id);
  }
  if (chosen === undefined || chosen.external === undefined) return undefined;
  return fileName(chosen.external);
}

/**
 * The `r:id` of the `<externalBook>` that is the child of an external link part's root, or undefined
 * when there is none or it has none. Only that attribute is taken: the part's cached values (its
 * `sheetDataSet`) stream past and are never kept. A part that is not well-formed gives undefined, so
 * the entry is kept as written; a bound of the package (the unsafe message) still refuses the file.
 */
function bookId(pkg: Package, part: (wanted: string) => string, linkPart: string): string | undefined {
  let id: string | undefined;
  let root: string | undefined;
  let found = false;
  try {
    parsePart(pkg, part(linkPart), {
      open(tag, depth) {
        if (depth === 1) root = tag.local;
        if (found || depth !== 2 || root !== 'externalLink' || tag.local !== 'externalBook') return;
        found = true;
        id = relationshipId(tag);
      },
    });
  } catch (error) {
    if (error instanceof ReadRefusal && error.refusal === MESSAGES.damaged) return undefined;
    throw error;
  }
  return id;
}

/**
 * The linked workbook's file name: the Target after its last "/" or "\", decoded ("%20" is a
 * space). Kept as written when it cannot be decoded or decodes to a control character; undefined
 * when the Target ends with "/" or "\" and so names no file.
 */
export function fileName(target: string): string | undefined {
  const cut = Math.max(target.lastIndexOf('/'), target.lastIndexOf('\\'));
  const written = target.slice(cut + 1);
  if (written === '') return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(written);
  } catch {
    return written;
  }
  for (let i = 0; i < decoded.length; i++) {
    const c = decoded.charCodeAt(i);
    if (c < 32 || c === 127) return written;
  }
  return decoded;
}

/**
 * Whether a file name makes the whole name it is part of take quotes: any character but a letter, a
 * digit, "_" and ".". The XLS reader quotes a linked workbook's name by the same rule (xls/formula.ts).
 */
export function needsQuotes(name: string): boolean {
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const plain = (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 46 || c >= 128;
    if (!plain) return true;
  }
  return false;
}

const doubled = (name: string): string => name.replaceAll("'", "''");

/**
 * The number of a "[N]" that opens at `at`, and where it ends (after its "]"), or undefined when it
 * is not one. A number starts with a digit from 1 to 9 ("[0]" and "[01]" are kept as written) and
 * has at most nine digits.
 */
function linkNumber(text: string, at: number): { readonly number: number; readonly end: number } | undefined {
  if (at + 1 >= text.length || text.charCodeAt(at + 1) < 49 || text.charCodeAt(at + 1) > 57) return undefined;
  let number = 0;
  for (let i = at + 1; i < text.length && i - at <= 10; i++) {
    const c = text.charCodeAt(i);
    if (c === SQUARE_CLOSE) return { number, end: i + 1 };
    if (c < 48 || c > 57) return undefined;
    number = number * 10 + (c - 48);
  }
  return undefined;
}

/** One part of a formula that a link's file name replaces, with the pieces it is replaced by. */
interface Replacement {
  readonly start: number;
  readonly end: number;
  readonly pieces: readonly string[];
}

/** Where a formula names a linked workbook by its number, and what each place becomes. */
function replacementsOf(text: string, names: LinkNames): Replacement[] {
  const found: Replacement[] = [];
  const nameOf = (number: number): string | undefined => (number >= 1 && number <= names.length ? names[number - 1] : undefined);
  let at = 0;
  while (at < text.length) {
    const c = text.charCodeAt(at);
    if (c === QUOTE) { at = afterQuoted(text, at, QUOTE); continue; }
    if (c === APOSTROPHE) {
      // A name in quotes that starts with the number: "'[1]Sheet 1'!A1".
      const end = afterQuoted(text, at, APOSTROPHE);
      if (end < text.length && text.charCodeAt(end) === BANG && text.charCodeAt(at + 1) === SQUARE_OPEN) {
        const link = linkNumber(text, at + 1);
        const name = link === undefined ? undefined : nameOf(link.number);
        if (name !== undefined) found.push({ start: at + 1, end: link!.end, pieces: ['[', doubled(name), ']'] });
      }
      at = end;
      continue;
    }
    if (c === SQUARE_OPEN) {
      const end = afterBracket(text, at);
      // A table's column ("Table1[1]", "Table1[[#This Row],[1]]") follows the table's name, and is
      // skipped whole; a linked workbook's number opens a reference, before a sheet's name or "!".
      const previous = at > 0 ? text.charCodeAt(at - 1) : -1;
      if (!isWordChar(previous) && previous !== SQUARE_CLOSE) {
        const link = linkNumber(text, at);
        const bang = link !== undefined && link.end === end ? sheetsBang(text, end) : -1;
        const name = bang === -1 ? undefined : nameOf(link!.number);
        if (name !== undefined) {
          found.push(needsQuotes(name)
            ? { start: at, end: bang, pieces: ["'[", doubled(name), ']', text.slice(end, bang), "'"] }
            : { start: at, end, pieces: ['[', name, ']'] });
        }
      }
      at = end;
      continue;
    }
    at++;
  }
  return found;
}

/** The length of a formula's text once each place of `found` is replaced. */
function lengthOf(text: string, found: readonly Replacement[]): number {
  let length = text.length;
  for (const replacement of found) {
    length -= replacement.end - replacement.start;
    for (const piece of replacement.pieces) length += piece.length;
  }
  return length;
}

/** A formula's text with each place of `found` replaced. */
function built(text: string, found: readonly Replacement[]): string {
  let out = '';
  let from = 0;
  for (const replacement of found) {
    out += text.slice(from, replacement.start);
    for (const piece of replacement.pieces) out += piece;
    from = replacement.end;
  }
  return out + text.slice(from);
}

/**
 * Write every linked workbook's number in the formulas of one sheet's cells as the workbook's file
 * name (14.69). Every formula with a link is counted first, with nothing built, and a file whose
 * formulas would be over the bound is refused as unsafe before any is built; the count is the whole
 * text of each such formula, in the file's one budget. A formula with no link is left as it is and
 * counts nothing. The cells are the walk's own objects, not yet in any model, so each formula is
 * written in place, as the shared formulas are.
 */
export function linkFormulas(cells: SheetCell[], names: LinkNames, budget: FormulaBudget): void {
  let any = false;
  for (const cell of cells) {
    const text = cell.formula;
    if (text === undefined || text.indexOf('[') < 0) continue;
    const found = replacementsOf(text, names);
    if (found.length === 0) continue;
    any = true;
    budget.characters += lengthOf(text, found);
    if (budget.characters > LIMITS.zipUnpackedBytes) throw unsafe();
  }
  if (!any) return;
  for (let k = 0; k < cells.length; k++) {
    const text = cells[k]!.formula;
    if (text === undefined || text.indexOf('[') < 0) continue;
    const found = replacementsOf(text, names);
    if (found.length > 0) (cells[k] as { formula?: string }).formula = built(text, found);
  }
}
