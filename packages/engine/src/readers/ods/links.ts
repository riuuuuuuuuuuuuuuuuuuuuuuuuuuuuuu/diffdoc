// The workbooks the formulas of an ODS link to (the owner's answer of 2026-12-25, 14.69: "A formula
// that uses another workbook is read with that workbook's file name, as Excel shows it
// ("[Budget2026.xlsx]Sheet1!A1"), so a changed link is a change of the formula. The folder is not
// read, and a Known limits line will say so (Part I). The linked file is never opened."), and the
// owner's answer of 2026-12-27 to the review of 14.69: an ODS keeps the whole path,
// `of:=['file:///tmp/a/Budget2025.ods'#$Sheet1.A1]*2`, so the same workbook in another folder must
// not be a change.
//
// OpenFormula (ODF 1.2 part 2, 5.8) names another document by its address in apostrophes, followed
// by "#": `['file:///tmp/a/Budget2025.ods'#$Sheet1.A1]`. So inside a formula, a name in apostrophes
// that is followed by "#" keeps only what stands after its last "/" or "\", decoded as the XLSX
// reader decodes a linked file's name (the same function, xlsx/links.ts `fileName`):
// `of:=['Budget2025.ods'#$Sheet1.A1]*2`. An apostrophe in the name is written twice, as the file
// writes it. Kept as written: a sheet's name in apostrophes (`['Sheet 1'.A1]`, never followed by
// "#"), a text in double quotes ("..."), an address that names a folder and no file, and a name in
// apostrophes that is never closed.
//
// One scan from left to right, with no regular expression, as the XLSX reader's scans do; a formula
// with no "#" is not scanned at all. Nothing is ever longer than the file wrote it: the name after
// the last "/" or "\" is a part of the address, decoding only shortens it ("%20" is one space), and
// an apostrophe written twice is one character of the address read back as two, so no budget is
// needed. The linked file is never opened and never looked for, and nothing here refuses a file.

import { fileName } from '../xlsx/links.ts';

const QUOTE = 34; // "
const APOSTROPHE = 39; // '
const HASH = 35; // #

/** Where a mark that opens at `at` is closed, with a doubled mark inside it; -1 when it is never closed. */
function closing(text: string, at: number, mark: number): number {
  let i = at + 1;
  while (i < text.length) {
    if (text.charCodeAt(i) === mark) {
      if (text.charCodeAt(i + 1) === mark) { i += 2; continue; }
      return i;
    }
    i++;
  }
  return -1;
}

/**
 * The formula with each linked document named by its file name only (14.69). The same text when it
 * names no other document.
 */
export function linkedFormula(formula: string): string {
  if (formula.indexOf('#') < 0) return formula;
  let out = '';
  let from = 0;
  let at = 0;
  while (at < formula.length) {
    const c = formula.charCodeAt(at);
    if (c === QUOTE) {
      const end = closing(formula, at, QUOTE);
      if (end < 0) break;
      at = end + 1;
      continue;
    }
    if (c === APOSTROPHE) {
      const end = closing(formula, at, APOSTROPHE);
      if (end < 0) break;
      if (formula.charCodeAt(end + 1) === HASH) {
        const written = formula.slice(at + 1, end);
        const name = fileName(written.replaceAll("''", "'"));
        if (name !== undefined) {
          const kept = name.replaceAll("'", "''");
          if (kept !== written) {
            out += formula.slice(from, at + 1) + kept;
            from = end;
          }
        }
      }
      at = end + 1;
      continue;
    }
    at++;
  }
  return from === 0 ? formula : out + formula.slice(from);
}

// The copy LibreOffice keeps of a linked workbook's sheet (the owner's answer of 2026-12-27, 14.77:
// "The copy of a linked workbook's sheet that LibreOffice keeps hidden inside an ODS is not read,
// because LibreOffice never shows it as a sheet. The formula that uses the link and its result are
// compared as always."). LibreOffice writes it as one more table of the spreadsheet, named with the
// link's whole address and the sheet's name, `'file:///tmp/a/Budget2025.ods'#Sheet1`, and when it
// opens the file it tells that table by its NAME alone and keeps it as the link's cache, never as a
// sheet (sc/source/filter/xml/xmltabi.cxx, lcl_isExternalRefCache). A sheet a person linked with
// Sheet > Insert Sheet from File has a table:table-source too, but an ordinary name, and it is shown.

/**
 * The prefixes LibreOffice reads as a URL's scheme (tools/source/fsys/urlobj.cxx, the table of
 * INetURLObject::getPrefix), each with the length of its scheme as INetURLObject::GetScheme writes
 * it (the table of getSchemeInfo): "file:" is written "file://", seven characters. LibreOffice's
 * own comment says why there is more than "file:" (#i114504): "Other schemes besides "file:" are
 * also allowed."
 */
const SCHEMES: readonly (readonly [string, number])[] = [
  ['.component:', 11], ['.uno:', 5], ['cid:', 4], ['data:', 5], ['db:', 3], ['file:', 7], ['ftp:', 6],
  ['hid:', 4], ['http:', 7], ['https:', 8], ['javascript:', 11], ['ldap:', 7], ['macro:', 6],
  ['mailto:', 7], ['private:', 8], ['private:factory/', 8], ['private:helpid/', 8], ['private:java/', 8],
  ['private:searchfolder:', 8], ['private:trashcan:', 8], ['sftp:', 7], ['smb:', 6],
  ['staroffice.component:', 11], ['staroffice.db:', 3], ['staroffice.factory:', 8], ['staroffice.helpid:', 8],
  ['staroffice.hid:', 4], ['staroffice.java:', 8], ['staroffice.macro:', 6], ['staroffice.private:', 8],
  ['staroffice.searchfolder:', 8], ['staroffice.trashcan:', 8], ['staroffice.uno:', 5], ['staroffice:', 8],
  ['telnet:', 9], ['vnd.libreoffice.cmis:', 23], ['vnd.sun.star.cmd:', 17], ['vnd.sun.star.expand:', 20],
  ['vnd.sun.star.help:', 20], ['vnd.sun.star.hier:', 18], ['vnd.sun.star.pkg:', 19], ['vnd.sun.star.tdoc:', 18],
  ['vnd.sun.star.webdav:', 22],
];

/** Whether `text` starts at `at` with `prefix`, the letters A to Z read as a to z (rtl::toAsciiLowerCase). */
function startsWithScheme(text: string, at: number, prefix: string): boolean {
  if (text.length - at < prefix.length) return false;
  for (let k = 0; k < prefix.length; k++) {
    let c = text.charCodeAt(at + k);
    if (c >= 0x41 && c <= 0x5a) c += 0x20;
    if (c !== prefix.charCodeAt(k)) return false;
  }
  return true;
}

/**
 * Whether a table of the spreadsheet named `name` is the copy LibreOffice keeps of a linked
 * workbook's sheet (14.77), by LibreOffice's own rule, step for step:
 * - the name starts with an apostrophe, and a scheme LibreOffice knows follows it (any case);
 * - the scheme's own length, as LibreOffice writes it, is passed over ("file:" counts as
 *   "file://", so the two characters after "file:" are passed over too);
 * - in the rest, the first "#" stands right after an apostrophe that is also in the rest (that
 *   apostrophe closes the address; an apostrophe before it is a letter of the address, as in
 *   `'file:///it's.ods'#Sheet1`);
 * - and a sheet's name of at least one character follows that "#" ("#" and apostrophes in it
 *   included).
 * Anything else is an ordinary sheet: `It's #1`, `'Sheet'#1`, `'abc:///x.ods'#Sheet1` (no scheme
 * LibreOffice knows), `'file:///x.ods'#` (no sheet's name) and `'file:///x#y.ods'#S` (a "#" in the
 * address).
 */
export function isLinkedSheetCopy(name: string): boolean {
  if (name.charCodeAt(0) !== APOSTROPHE) return false;
  // getPrefix takes the longest prefix that matches; every prefix that matches one name names the
  // same scheme, so the longest gives the length.
  let skip = -1;
  let matched = 0;
  for (const [prefix, length] of SCHEMES) {
    if (prefix.length > matched && startsWithScheme(name, 1, prefix)) { matched = prefix.length; skip = length; }
  }
  if (skip < 0) return false;
  const from = skip + 1;
  const hash = name.indexOf('#', from);
  // The "#" must follow a character of the rest, and that character must be an apostrophe.
  if (hash <= from || name.charCodeAt(hash - 1) !== APOSTROPHE) return false;
  return hash + 1 < name.length;
}
