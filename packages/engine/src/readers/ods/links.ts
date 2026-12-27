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
