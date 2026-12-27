// The documents an ODS formula links to (the owner's answer of 2026-12-25, 14.69, and of 2026-12-27
// to its review): a name in apostrophes that is followed by "#" keeps only what stands after its last
// "/" or "\", decoded as the XLSX reader decodes a linked file's name; everything else stays as the
// file writes it. Every expected value is written by hand.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedFormula } from './links.ts';

test('14.69: an ODS formula names another document by its file name only, so the folder is not read', () => {
  // The review's case: the whole path, as LibreOffice writes it.
  assert.equal(linkedFormula("of:=['file:///tmp/a/Budget2025.ods'#$Sheet1.A1]*2"), "of:=['Budget2025.ods'#$Sheet1.A1]*2");
  // The same workbook in another folder is the same formula; another workbook is another one.
  assert.equal(linkedFormula("of:=['file:///tmp/b/Budget2025.ods'#$Sheet1.A1]*2"), "of:=['Budget2025.ods'#$Sheet1.A1]*2");
  assert.equal(linkedFormula("of:=['file:///tmp/a/Budget2026.ods'#$Sheet1.A1]*2"), "of:=['Budget2026.ods'#$Sheet1.A1]*2");
  // A relative address, a Windows address and a backslash; a name with no folder stays as it is.
  assert.equal(linkedFormula("of:=['../Reports/Budget.ods'#$Sheet1.A1]"), "of:=['Budget.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///C:/Users/a/Budget.xlsx'#$Sheet1.A1]"), "of:=['Budget.xlsx'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['C:\\Work\\Budget.ods'#$Sheet1.A1]"), "of:=['Budget.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['Budget.ods'#$Sheet1.A1]"), "of:=['Budget.ods'#$Sheet1.A1]");
  // A range, and two links in one formula.
  assert.equal(linkedFormula("of:=SUM(['file:///x/A.ods'#$Sheet1.A1:.B3])+['file:///y/B.ods'#$'Sheet 2'.C4]"),
    "of:=SUM(['A.ods'#$Sheet1.A1:.B3])+['B.ods'#$'Sheet 2'.C4]");
});

test('14.69: the file name is decoded, an apostrophe in it is written twice, and a name that cannot be decoded is kept as the folder-less text', () => {
  assert.equal(linkedFormula("of:=['file:///tmp/My%20Budget.ods'#$Sheet1.A1]"), "of:=['My Budget.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///tmp/Caf%C3%A9.ods'#$Sheet1.A1]"), "of:=['Café.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///tmp/Bob''s.ods'#$Sheet1.A1]"), "of:=['Bob''s.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///tmp/Bob%27s.ods'#$Sheet1.A1]"), "of:=['Bob''s.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///it''s/a/B.ods'#$Sheet1.A1]"), "of:=['B.ods'#$Sheet1.A1]");
  // An escape that cannot be decoded, and one that decodes to a control character, keep the text after the last "/".
  assert.equal(linkedFormula("of:=['file:///tmp/Budget%ZZ.ods'#$Sheet1.A1]"), "of:=['Budget%ZZ.ods'#$Sheet1.A1]");
  assert.equal(linkedFormula("of:=['file:///tmp/Line%0ABreak.ods'#$Sheet1.A1]"), "of:=['Line%0ABreak.ods'#$Sheet1.A1]");
});

test('14.69: kept as the file writes it: a sheet\'s name in apostrophes, a text in quotes, a folder with no file, and a name never closed', () => {
  for (const formula of [
    "of:=['Sheet 1'.A1]",
    "of:=[$'file:///tmp/a/x.ods'.A1]",
    'of:="\'file:///tmp/a/B.ods\'#$Sheet1.A1"',
    'of:="a""\'file:///tmp/B.ods\'#"&[.A1]',
    "of:=['file:///tmp/folder/'#$Sheet1.A1]",
    "of:=['file:///tmp/a/B.ods#$Sheet1.A1]",
    'of:=IF(ISNA([.A1]);#N/A;1)',
    'of:=SUM([.A1:.B2])',
    'msoxl:=\'C:\\Work\\[Budget.xlsx]Sheet1\'!A1',
  ]) assert.equal(linkedFormula(formula), formula, formula);
  // A text in quotes that is never closed ends the scan: what follows it is text.
  assert.equal(linkedFormula('of:="abc&[\'file:///tmp/B.ods\'#$Sheet1.A1]'), 'of:="abc&[\'file:///tmp/B.ods\'#$Sheet1.A1]');
  // The same formula with no "#" is the same string, not a copy of it.
  const plain = 'of:=SUM([.A1:.A9])';
  assert.equal(linkedFormula(plain), plain);
});

test('14.69: one scan from left to right: a million apostrophes never closed, and 100,000 links in one formula, are each read once, and nothing grows', () => {
  const unclosed = `of:=${"'".repeat(1_000_001)}#`;
  assert.equal(linkedFormula(unclosed), unclosed);
  const many = Array.from({ length: 100_000 }, (_, k) => `['file:///d${k}/B.ods'#$S.A1]`).join('+');
  const out = linkedFormula(`of:=${many}`);
  assert.equal(out, `of:=${Array.from({ length: 100_000 }, () => "['B.ods'#$S.A1]").join('+')}`);
  assert.ok(out.length < many.length);
});
