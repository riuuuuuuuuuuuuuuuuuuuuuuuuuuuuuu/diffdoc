// The CSV and TSV reader (Stage 14 Part F, docs/STAGE14_PLAN.md, the plan's Part F and section
// 6.4, and the owner's answers 14.9, 14.10, 14.11, 14.16, 14.41, 14.74 and 14.75): what a CSV or
// a TSV becomes in the shared language, the quotes, the line breaks, the separator, the encodings,
// the cell limit and the place of a cell.
//
// Every file here is text written by the test itself, and every expected value is written by hand.
// The real files and LibreOffice's and Python's readings of them are in the part's report
// (review-shots/s14-f.md), from a proof run in /tmp.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCsv } from './read.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { columnLetters, formatLocation } from '../../model/location.ts';
import type { SheetModel } from '../../model/sheet.ts';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);

/** The message a reader refuses with, or "read" when it reads. */
function outcome(run: () => unknown): string {
  try { run(); return 'read'; } catch (error) {
    if (error instanceof ReadRefusal) return error.refusal;
    throw error;
  }
}

/** Every cell of the one sheet as [its A1 address, its text], in the order the reader keeps them. */
function grid(model: SheetModel): [string, string][] {
  return model.workbook.sheets[0]!.cells.map((cell) => {
    assert.equal(cell.value.kind, 'text', 'every value of a CSV is text');
    return [`${columnLetters(cell.column)}${cell.row}`, cell.value.kind === 'text' ? cell.value.text : ''];
  });
}

const cells = (text: string, name = 'table.csv') => grid(readCsv(bytes(text), name));

/** UTF-16 bytes of `text` behind the byte order mark of the given order. */
function utf16(text: string, order: 'le' | 'be'): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out.set(order === 'le' ? [0xff, 0xfe] : [0xfe, 0xff]);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = order === 'le' ? c & 0xff : c >> 8;
    out[3 + i * 2] = order === 'le' ? c >> 8 : c & 0xff;
  }
  return out;
}

test('a CSV is one sheet with no name, at position 1, with no properties, no default look and no date system (14.74)', () => {
  const model = readCsv(bytes('a,b\n1,2\n'), 'Budget.csv');
  assert.deepEqual(model, {
    kind: 'sheet',
    format: 'csv',
    workbook: {
      details: { name: 'Budget.csv', sizeBytes: 8, format: 'csv' },
      properties: {},
      sheets: [{
        name: '',
        position: 1,
        range: { rows: 2, columns: 2 },
        cells: [
          { row: 1, column: 1, value: { kind: 'text', text: 'a' } },
          { row: 1, column: 2, value: { kind: 'text', text: 'b' } },
          { row: 2, column: 1, value: { kind: 'text', text: '1' } },
          { row: 2, column: 2, value: { kind: 'text', text: '2' } },
        ],
      }],
    },
  });
  assert.equal('dateSystem' in model.workbook, false);
  assert.equal('defaultFormat' in model.workbook, false);
  // The ending decides the format (14.11), whatever its case.
  const tsv = readCsv(bytes('a\tb\n'), 'Budget.TSV');
  assert.equal(tsv.format, 'tsv');
  assert.equal(tsv.workbook.details.format, 'tsv');
  assert.deepEqual(grid(tsv), [['A1', 'a'], ['B1', 'b']]);
});

test('every value is text exactly as the file holds it, and the first row is row 1 like any other (14.9)', () => {
  assert.deepEqual(cells('Name,Amount,Date,Flag,Formula\n007, 1.50 ,2026-12-27,TRUE,=SUM(A1:A2)\n'), [
    ['A1', 'Name'], ['B1', 'Amount'], ['C1', 'Date'], ['D1', 'Flag'], ['E1', 'Formula'],
    ['A2', '007'], ['B2', ' 1.50 '], ['C2', '2026-12-27'], ['D2', 'TRUE'], ['E2', '=SUM(A1:A2)'],
  ]);
});

test('a field that holds nothing is not a cell, quoted or not; a field of one space is', () => {
  const model = readCsv(bytes('a,,"",b\n,,\n""\n'), 'f.csv');
  assert.deepEqual(grid(model), [['A1', 'a'], ['D1', 'b']]);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1, columns: 4 });
  // A file of empty fields has no cell, so its sheet has no range.
  assert.deepEqual(readCsv(bytes(',,\n""\n,""\n'), 'f.csv').workbook.sheets[0], { name: '', position: 1, cells: [] });
  assert.deepEqual(readCsv(bytes(''), 'empty.csv').workbook.sheets[0], { name: '', position: 1, cells: [] });
  assert.deepEqual(cells(' ,x'), [['A1', ' '], ['B1', 'x']]);
});

test("a row's number is its place among the records, and rows may have different lengths", () => {
  // A blank line is a row with no cell, and a line break inside quotes does not start a row.
  assert.deepEqual(cells('a\n\nb,"two\nlines"\nc'), [['A1', 'a'], ['A3', 'b'], ['B3', 'two\nlines'], ['A4', 'c']]);
  // The file's last line break adds no row; blank lines after it are rows with no cell.
  assert.deepEqual(readCsv(bytes('a\nb\n'), 'f.csv').workbook.sheets[0]!.range, { rows: 2, columns: 1 });
  assert.deepEqual(readCsv(bytes('a\nb\n\n\n'), 'f.csv').workbook.sheets[0]!.range, { rows: 2, columns: 1 });
  assert.deepEqual(cells('a\nb\n\n\nc'), [['A1', 'a'], ['A2', 'b'], ['A5', 'c']]);
  const ragged = readCsv(bytes('a,b,c\nd\ne,f\n'), 'f.csv');
  assert.deepEqual(grid(ragged), [['A1', 'a'], ['B1', 'b'], ['C1', 'c'], ['A2', 'd'], ['A3', 'e'], ['B3', 'f']]);
  assert.deepEqual(ragged.workbook.sheets[0]!.range, { rows: 3, columns: 3 });
});

test('a row ends at CRLF, LF or CR, mixed as they come, and inside quotes each of them is one "\\n"', () => {
  assert.deepEqual(cells('a\r\nb\nc\rd'), [['A1', 'a'], ['A2', 'b'], ['A3', 'c'], ['A4', 'd']]);
  assert.deepEqual(cells('a\r'), [['A1', 'a']]);
  assert.deepEqual(readCsv(bytes('a\r\n\r\n'), 'f.csv').workbook.sheets[0]!.range, { rows: 1, columns: 1 });
  assert.deepEqual(cells('"1\r\n2","3\r4","5\n6"\r\nx'), [['A1', '1\n2'], ['B1', '3\n4'], ['C1', '5\n6'], ['A2', 'x']]);
  // A CR and then a CRLF are two line breaks.
  assert.deepEqual(cells('a,"x\r\r\ny"\n'), [['A1', 'a'], ['B1', 'x\n\ny']]);
  // A line break right before the closing quote is part of the value (LibreOffice drops the last one).
  assert.deepEqual(cells('a,"x\n",b'), [['A1', 'a'], ['B1', 'x\n'], ['C1', 'b']]);
});

test('quotes follow RFC 4180: a quoted field holds separators, line breaks and doubled quotes', () => {
  assert.deepEqual(cells('"a,b","c""d",e\n'), [['A1', 'a,b'], ['B1', 'c"d'], ['C1', 'e']]);
  assert.deepEqual(cells('"""",x'), [['A1', '"'], ['B1', 'x']]);
  assert.deepEqual(cells('x,"",y'), [['A1', 'x'], ['C1', 'y']]);
  // A quote in the middle of a field that is not quoted is a quote of the value.
  assert.deepEqual(cells('5" disk,b"c,d""e'), [['A1', '5" disk'], ['B1', 'b"c'], ['C1', 'd""e']]);
});

test('a quote closes a quoted field only before the separator, a line break or the end; any other quote is part of the value (fdo48621)', () => {
  // The two lines LibreOffice's own file of broken quotes gives with what they "shall be".
  assert.deepEqual(cells('"abc" d "ef",shall be:,"abc"" d ""ef"\n"a"b, "a",shall be:,"a""b, ""a"\n'), [
    ['A1', 'abc" d "ef'], ['B1', 'shall be:'], ['C1', 'abc" d "ef'],
    ['A2', 'a"b, "a'], ['B2', 'shall be:'], ['C2', 'a"b, "a'],
  ]);
  // A quoted field runs past line breaks and separators to the first quote that closes it.
  assert.deepEqual(cells('x,"open\ny,z\n"closed",w\n'), [['A1', 'x'], ['B1', 'open\ny,z\n"closed'], ['C1', 'w']]);
  assert.deepEqual(cells('"1","BIGODINI \\"BA","x"'), [['A1', '1'], ['B1', 'BIGODINI \\"BA'], ['C1', 'x']]);
  // Runs of quotes: the pairs are taken from the left, and a run of odd length closes the field.
  assert.deepEqual(cells('"x"""""y",b'), [['A1', 'x"""y'], ['B1', 'b']]);
  assert.deepEqual(cells('"""""",b'), [['A1', '""'], ['B1', 'b']]);
});

test('a field that no quote closes is read as if it had no quotes, to the next separator or line break', () => {
  // Text after a closing quote leaves the quote unclosed.
  assert.deepEqual(cells('a,"bc"d,e\n'), [['A1', 'a'], ['B1', '"bc"d'], ['C1', 'e']]);
  assert.deepEqual(cells('a,"bc" x,d'), [['A1', 'a'], ['B1', '"bc" x'], ['C1', 'd']]);
  // A quote never closed takes in nothing after its line, and the rest is read as usual.
  assert.deepEqual(cells('a,"bc\nd,e\nf,g\n'), [['A1', 'a'], ['B1', '"bc'], ['A2', 'd'], ['B2', 'e'], ['A3', 'f'], ['B3', 'g']]);
  assert.deepEqual(cells('x,"y'), [['A1', 'x'], ['B1', '"y']]);
  assert.deepEqual(cells('"a,b\n"c,d\ne,f\n'), [['A1', '"a'], ['B1', 'b'], ['A2', '"c'], ['B2', 'd'], ['A3', 'e'], ['B3', 'f']]);
  assert.deepEqual(cells('a,""",b\n'), [['A1', 'a'], ['B1', '"""'], ['C1', 'b']]);
  assert.deepEqual(cells('a,""b,c'), [['A1', 'a'], ['B1', '""b'], ['C1', 'c']]);
  assert.deepEqual(cells('a,",b\nc,d'), [['A1', 'a'], ['B1', '"'], ['C1', 'b'], ['A2', 'c'], ['B2', 'd']]);
  // After a quote that nothing closes, a later field is still closed by the run right after its
  // own opening quote, and only by it.
  assert.deepEqual(cells('"a\n"",x\n"""",y\n"b"c'), [['A1', '"a'], ['B2', 'x'], ['A3', '"'], ['B3', 'y'], ['A4', '"b"c']]);
});

// A stray quote and then a line break (LibreOffice's ReadCsvLine, sc/source/ui/docshell/impex.cxx: "A
// single unescaped quote somewhere in a quote started field, most likely that was not meant to have
// embedded linefeeds either"): when the last run of quotes a quoted field saw is a stray one, a line
// break ends it with no close, and it is read as if it had no quotes.

test('a stray quote and then a line break: the field is one field of its line, and the rows after it are rows', () => {
  assert.deepEqual(cells('name,note\nAnn,"Hi" she said\nBo,"ok, fine"\nCy,end\n'), [
    ['A1', 'name'], ['B1', 'note'], ['A2', 'Ann'], ['B2', '"Hi" she said'], ['A3', 'Bo'], ['B3', 'ok, fine'], ['A4', 'Cy'], ['B4', 'end'],
  ]);
});

test('a stray quote and then a line break: an inch mark, "24" monitor, above a quoted field', () => {
  assert.deepEqual(cells('item,price\n"24" monitor,199\n"Desk, oak",250\n'), [
    ['A1', 'item'], ['B1', 'price'], ['A2', '"24" monitor'], ['B2', '199'], ['A3', 'Desk, oak'], ['B3', '250'],
  ]);
});

test('a stray quote and then a line break: a quoted word, "Large" size, above a quoted field', () => {
  assert.deepEqual(cells('"Large" size,5\n"Small, blue",3\n'), [['A1', '"Large" size'], ['B1', '5'], ['A2', 'Small, blue'], ['B2', '3']]);
});

test('a stray quote and then an escaped pair, then a line break: the field goes on past the line break', () => {
  // The pair clears the stray quote, so the field runs on to the quote that closes it; the rows
  // after it are read with the rule, a stray quote ending its own line.
  assert.deepEqual(cells('a,"x"y""\nz",b\nc,"p"q\nr,"s"\n'), [
    ['A1', 'a'], ['B1', 'x"y"\nz'], ['C1', 'b'], ['A2', 'c'], ['B2', '"p"q'], ['A3', 'r'], ['B3', 's'],
  ]);
  // The run of the opening quote is a pair after it ("""), so the field goes on too.
  assert.deepEqual(cells('a,"""\nb",c\nd,"e"f\ng,"h"\n'), [
    ['A1', 'a'], ['B1', '"\nb'], ['C1', 'c'], ['A2', 'd'], ['B2', '"e"f'], ['A3', 'g'], ['B3', 'h'],
  ]);
});

test('two stray fields on one line: each is a field of its line, and the quoted field after them is read', () => {
  assert.deepEqual(cells('a,"x"y,"p"q\nr,"s, t"\n'), [['A1', 'a'], ['B1', '"x"y'], ['C1', '"p"q'], ['A2', 'r'], ['B2', 's, t']]);
});

test('a stray quote and then a line break, with CRLF and with CR', () => {
  const expected = [['A1', 'a'], ['B1', '"x"y'], ['C1', '"p"q'], ['A2', 'r'], ['B2', 's, t'], ['A3', 'Ann'], ['B3', '"Hi" she said'], ['A4', 'Bo'], ['B4', 'ok, fine']];
  assert.deepEqual(cells('a,"x"y,"p"q\r\nr,"s, t"\r\nAnn,"Hi" she said\r\nBo,"ok, fine"\r\n'), expected);
  assert.deepEqual(cells('a,"x"y,"p"q\rr,"s, t"\rAnn,"Hi" she said\rBo,"ok, fine"\r'), expected);
});

test('a stray quote and then a line break, in a file whose last line has no line break', () => {
  assert.deepEqual(cells('Ann,"Hi" she said\nBo,"ok, fine"'), [['A1', 'Ann'], ['B1', '"Hi" she said'], ['A2', 'Bo'], ['B2', 'ok, fine']]);
  // A stray quote on that last line is read as it stands.
  assert.deepEqual(cells('Ann,"Hi" she said\nBo,"ok, fine"\nCy,"5" tall'), [
    ['A1', 'Ann'], ['B1', '"Hi" she said'], ['A2', 'Bo'], ['B2', 'ok, fine'], ['A3', 'Cy'], ['B3', '"5" tall'],
  ]);
});

test('the work grows with the file when stray quotes end the lines: a line of 20,000 stray fields is walked once', () => {
  // Each field opens a quote and then holds a stray one, and the line ends: a scan from each field to
  // the end of the line would be 20,000 scans of up to 100,000 characters for each line (measured: the
  // plain rule takes 58 s for one such line; this reader reads ten of them in about a second).
  const line = `${'"a"b,'.repeat(20_000)}\n`;
  const started = performance.now();
  const model = readCsv(bytes(line.repeat(10)), 'f.csv');
  const elapsed = performance.now() - started;
  assert.equal(model.workbook.sheets[0]!.cells.length, 200_000);
  assert.deepEqual(model.workbook.sheets[0]!.cells[199_999], { row: 10, column: 20_000, value: { kind: 'text', text: '"a"b' } });
  assert.ok(elapsed < 5_000, `10 lines of 20,000 stray fields were read in ${elapsed.toFixed(1)} ms`);
});

test('spaces after a closing quote stay in the value; spaces before an opening quote do not, as LibreOffice reads them (tdf80149)', () => {
  assert.deepEqual(cells('a,"bc" ,d\n'), [['A1', 'a'], ['B1', 'bc '], ['C1', 'd']]);
  assert.deepEqual(cells('a,"bc"  \nx'), [['A1', 'a'], ['B1', 'bc  '], ['A2', 'x']]);
  assert.deepEqual(cells('a, "b, c",d\n'), [['A1', 'a'], ['B1', 'b, c'], ['C1', 'd']]);
  assert.deepEqual(cells('a,  "bc"  ,d'), [['A1', 'a'], ['B1', 'bc  '], ['C1', 'd']]);
  // With no quote to close it, the field is read as it stands, its spaces kept.
  assert.deepEqual(cells('a, "bc,d\n'), [['A1', 'a'], ['B1', ' "bc'], ['C1', 'd']]);
  // A tab is not a space.
  assert.deepEqual(cells('a,\t"b",c\nd,e,f'), [['A1', 'a'], ['B1', '\t"b"'], ['C1', 'c'], ['A2', 'd'], ['B2', 'e'], ['C2', 'f']]);
  assert.deepEqual(cells('a\t"b" \tc', 'f.tsv'), [['A1', 'a'], ['B1', 'b '], ['C1', 'c']]);
});

test('the work grows with the file, not with its quotes: a million quotes are read in one scan', () => {
  // 20,000 fields that each open a quote nothing closes: a scan from each quote to the end of the
  // file would be 20,000 scans of up to a megabyte (measured: 18.8 s; this reader: 60 ms).
  const line = `"${'a'.repeat(48)}\n`;
  let started = performance.now();
  const model = readCsv(bytes(line.repeat(20_000)), 'f.csv');
  let elapsed = performance.now() - started;
  assert.equal(model.workbook.sheets[0]!.cells.length, 20_000);
  assert.deepEqual(model.workbook.sheets[0]!.cells[19_999], { row: 20_000, column: 1, value: { kind: 'text', text: line.slice(0, -1) } });
  assert.ok(elapsed < 5_000, `20,000 quotes that close nothing were read in ${elapsed.toFixed(1)} ms`);
  // One field of a million quotes: the opening quote, 499,999 pairs and the closing quote.
  started = performance.now();
  const quotes = grid(readCsv(bytes('"'.repeat(1_000_000)), 'f.csv'));
  elapsed = performance.now() - started;
  assert.deepEqual(quotes, [['A1', '"'.repeat(499_999)]]);
  assert.ok(elapsed < 5_000, `a field of a million quotes was read in ${elapsed.toFixed(1)} ms`);
  // One more quote and nothing closes it: the field is read as it stands.
  assert.deepEqual(grid(readCsv(bytes('"'.repeat(1_000_001)), 'f.csv')), [['A1', '"'.repeat(1_000_001)]]);
});

test('a first line of "sep=" and one character is an instruction: that character is the separator, and row 1 is the line after it (14.75)', () => {
  assert.deepEqual(cells('sep=;\na;b,c\n'), [['A1', 'a'], ['B1', 'b,c']]);
  assert.deepEqual(cells('﻿sep=;\r\na;b'), [['A1', 'a'], ['B1', 'b']]);
  assert.deepEqual(cells('sep=,\na,b\tc', 'f.tsv'), [['A1', 'a'], ['B1', 'b\tc']]);
  assert.deepEqual(cells('sep=|\rx|y'), [['A1', 'x'], ['B1', 'y']]);
  assert.deepEqual(cells('sep=|'), []);
  // Anything else on the first line is data, and the bytes decide the separator.
  assert.deepEqual(cells('sep=;;\na;b'), [['A1', 'sep='], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(cells('SEP=;\na;b'), [['A1', 'SEP='], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(cells('sep=\na,b'), [['A1', 'sep='], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(cells('sep="\na,b'), [['A1', 'sep="'], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(cells(' sep=;\na;b'), [['A1', ' sep='], ['A2', 'a'], ['B2', 'b']]);
});

test('otherwise the bytes decide the separator: the first 100 records that are not blank, or the first of them when no candidate has a share of 60% (14.11, 14.76)', () => {
  assert.deepEqual(cells('a;b;c\n1,5;2,5;3\n'), [['A1', 'a'], ['B1', 'b'], ['C1', 'c'], ['A2', '1,5'], ['B2', '2,5'], ['C2', '3']]);
  // A tab-separated file named .csv is a CSV read with a tab (testTdf82254), and a comma-separated
  // file named .tsv a TSV read with a comma.
  assert.deepEqual(cells('﻿a\tb\tc\n1\t2,5\t3\n'), [['A1', 'a'], ['B1', 'b'], ['C1', 'c'], ['A2', '1'], ['B2', '2,5'], ['C2', '3']]);
  assert.deepEqual(cells('a,b\n1,2\n', 'f.tsv'), [['A1', 'a'], ['B1', 'b'], ['A2', '1'], ['B2', '2']]);
  assert.deepEqual(cells('a|b|c\n'), [['A1', 'a'], ['B1', 'b'], ['C1', 'c']]);
  // Separators inside quotes do not count.
  assert.deepEqual(cells('"x,y,z";w\n'), [['A1', 'x,y,z'], ['B1', 'w']]);
  // Blank records (spaces and tabs only) are passed over to find it, but they are rows of the file.
  assert.deepEqual(cells('\n  \n\t\na;b\n'), [['A2', '  '], ['A3', '\t'], ['A4', 'a'], ['B4', 'b']]);
  // No candidate on that record: a TSV is read with a tab, anything else with a comma.
  assert.deepEqual(cells('hello\na,b\n'), [['A1', 'hello'], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(cells('hello\na,b\n', 'f.tsv'), [['A1', 'hello'], ['A2', 'a,b']]);
  // A tie of shares goes to tab, semicolon, pipe and comma in that order, for both endings.
  assert.deepEqual(cells('a,b\tc\n'), [['A1', 'a,b'], ['B1', 'c']]);
  assert.deepEqual(cells('a,b\tc\n', 'f.tsv'), [['A1', 'a,b'], ['B1', 'c']]);
  assert.deepEqual(cells('a;b|c\n'), [['A1', 'a'], ['B1', 'b|c']]);
  assert.deepEqual(cells('a;b|c\n', 'f.tsv'), [['A1', 'a'], ['B1', 'b|c']]);
});

// The separator of a file with no "sep=" line (14.76): it is chosen from the first 100 records that
// are not blank. A candidate's share is the number of records that hold it at its most common count
// (once or more), out of the records looked at; the highest share wins at 60% or more, and a tie
// goes to tab, then semicolon, then pipe, then comma. Below 60% the first record alone decides.

test('14.76 (a): the first 100 records that are not blank decide, so a title above the table does not, and the records after them do not count', () => {
  // A title with a semicolon, 99 rows of commas, then 300 rows of semicolons.
  const titled = grid(readCsv(bytes('Report; 2026\n' + 'a,b\n'.repeat(99) + 'x;y;z\n'.repeat(300)), 'f.csv'));
  assert.deepEqual(titled.slice(0, 3), [['A1', 'Report; 2026'], ['A2', 'a'], ['B2', 'b']]);
  assert.deepEqual(titled.at(-1), ['A400', 'x;y;z']);
  assert.equal(titled.length, 1 + 99 * 2 + 300);
  // Blank records, of spaces and tabs, are not among the 100 and hold no tab that counts.
  assert.deepEqual(cells('x;y\n' + '\n'.repeat(200) + 'a,b\n'.repeat(5)).slice(0, 3), [['A1', 'x;y'], ['A202', 'a'], ['B202', 'b']]);
  assert.deepEqual(cells('\t\t\na;b\n \t \nc;d\n\t\ne;f\n'), [
    ['A1', '\t\t'], ['A2', 'a'], ['B2', 'b'], ['A3', ' \t '], ['A4', 'c'], ['B4', 'd'], ['A5', '\t'], ['A6', 'e'], ['B6', 'f'],
  ]);
});

test('14.76 (a): the four candidates are counted in one scan, with the reader\'s rule for the quotes, so any of them may stand before an opening quote and after a closing one', () => {
  assert.deepEqual(cells('"a, b, c, d";2\n"e, f";3\n'), [['A1', 'a, b, c, d'], ['B1', '2'], ['A2', 'e, f'], ['B2', '3']]);
  // An inch mark is a letter of its field, and the quoted field after the semicolon closes before
  // the next one, so the commas are inside quotes.
  assert.deepEqual(cells('12" pipe;"Size, large";3\nCable;"Size, small";4\n'), [
    ['A1', '12" pipe'], ['B1', 'Size, large'], ['C1', '3'], ['A2', 'Cable'], ['B2', 'Size, small'], ['C2', '4'],
  ]);
  // A tab before an opening quote, in a file named .csv.
  assert.deepEqual(cells('x\t"a,b"\ny\t"c,d"\n'), [['A1', 'x'], ['B1', 'a,b'], ['A2', 'y'], ['B2', 'c,d']]);
});

test('14.76 (b): a candidate\'s share is the records that hold it at its most common count, not the records that hold it at all', () => {
  // Every record holds a comma, each a different number of times: one record in five at its most
  // common count, 20%. Three records in five hold one semicolon: 60%.
  assert.deepEqual(cells('a,b;c\na,b,c;d\na,b,c,d;e\na,b,c,d,e\na,b,c,d,e,f\n'), [
    ['A1', 'a,b'], ['B1', 'c'], ['A2', 'a,b,c'], ['B2', 'd'], ['A3', 'a,b,c,d'], ['B3', 'e'], ['A4', 'a,b,c,d,e'], ['A5', 'a,b,c,d,e,f'],
  ]);
});

test('14.76 (c): the highest share wins at 60% or more, and a tie goes to tab, then semicolon, then pipe, then comma, for both endings', () => {
  // 60 of 100 records hold one semicolon, so the semicolon wins over the comma of the first record;
  // with 59 of 100 no share reaches 60%, and the first record decides.
  const sixty = grid(readCsv(bytes('x,y\n' + 'a;b\n'.repeat(60) + 'c\n'.repeat(39)), 'f.csv'));
  assert.deepEqual(sixty.slice(0, 3), [['A1', 'x,y'], ['A2', 'a'], ['B2', 'b']]);
  const fiftyNine = grid(readCsv(bytes('x,y\n' + 'a;b\n'.repeat(59) + 'c\n'.repeat(40)), 'f.csv'));
  assert.deepEqual(fiftyNine.slice(0, 3), [['A1', 'x'], ['B1', 'y'], ['A2', 'a;b']]);
  // Three records in five.
  assert.deepEqual(cells('a|b\nc|d\ne|f\ng,h,i\nj;k;l;m\n'), [
    ['A1', 'a'], ['B1', 'b'], ['A2', 'c'], ['B2', 'd'], ['A3', 'e'], ['B3', 'f'], ['A4', 'g,h,i'], ['A5', 'j;k;l;m'],
  ]);
  // Ties: pipe before comma in a TSV, semicolon before comma in a CSV, tab before semicolon.
  assert.deepEqual(cells('a,b|c\nd,e|f\n', 'f.tsv'), [['A1', 'a,b'], ['B1', 'c'], ['A2', 'd,e'], ['B2', 'f']]);
  assert.deepEqual(cells('a,b;c\nd,e;f\n'), [['A1', 'a,b'], ['B1', 'c'], ['A2', 'd,e'], ['B2', 'f']]);
  assert.deepEqual(cells('a;b\tc\nd;e\tf\n'), [['A1', 'a;b'], ['B1', 'c'], ['A2', 'd;e'], ['B2', 'f']]);
});

test('14.76 (d): below 60% the first record alone decides, counted with the reader\'s rule for the quotes; a tie goes to the ending\'s default, and no candidate means the default', () => {
  // Each candidate is on one record in five, 20%. On the first record the inch mark is a letter,
  // and two semicolons stand outside quotes.
  assert.deepEqual(cells('Monitor 24";5;6\na,b\nc|d\ne\tf\ng h\n'), [
    ['A1', 'Monitor 24"'], ['B1', '5'], ['C1', '6'], ['A2', 'a,b'], ['A3', 'c|d'], ['A4', 'e\tf'], ['A5', 'g h'],
  ]);
  // A tie on the first record goes to the ending's default when it is one of the tied, else to
  // comma, tab, semicolon and pipe in that order.
  assert.deepEqual(cells('a\tb,c\nd|e\nf;g\nh\n', 'f.tsv'), [['A1', 'a'], ['B1', 'b,c'], ['A2', 'd|e'], ['A3', 'f;g'], ['A4', 'h']]);
  assert.deepEqual(cells('a;b|c\nd\ne\nf\n'), [['A1', 'a'], ['B1', 'b|c'], ['A2', 'd'], ['A3', 'e'], ['A4', 'f']]);
  // No candidate on the first record.
  assert.deepEqual(cells('hello\na,b\nc\nd\n', 'f.tsv'), [['A1', 'hello'], ['A2', 'a,b'], ['A3', 'c'], ['A4', 'd']]);
  assert.deepEqual(cells('hello\na\tb\nc\nd\n'), [['A1', 'hello'], ['A2', 'a\tb'], ['A3', 'c'], ['A4', 'd']]);
});

test('14.76: an inch mark in a header, "Monitor 24"", in a semicolon file', () => {
  assert.deepEqual(cells('Monitor 24";199;5\nCable 2m;5,50;10\nMouse;9,90;3\n'), [
    ['A1', 'Monitor 24"'], ['B1', '199'], ['C1', '5'], ['A2', 'Cable 2m'], ['B2', '5,50'], ['C2', '10'], ['A3', 'Mouse'], ['B3', '9,90'], ['C3', '3'],
  ]);
});

test('14.76: an inch mark in brackets in a header, "Size (")", in a semicolon file with decimal commas', () => {
  assert.deepEqual(cells('Size (");Qty;Price\n5;10;1,5\n7;3;2,5\n'), [
    ['A1', 'Size (")'], ['B1', 'Qty'], ['C1', 'Price'], ['A2', '5'], ['B2', '10'], ['C2', '1,5'], ['A3', '7'], ['B3', '3'], ['C3', '2,5'],
  ]);
});

test('14.76: an inch mark in a tab-separated file named .csv', () => {
  assert.deepEqual(cells('Monitor 24"\t199\t5\nCable\t5\t10\n'), [
    ['A1', 'Monitor 24"'], ['B1', '199'], ['C1', '5'], ['A2', 'Cable'], ['B2', '5'], ['C2', '10'],
  ]);
});

test('14.76: names written "Smith, John" in a semicolon file', () => {
  assert.deepEqual(cells('Smith, John;35\nDoe, Jane;41\n'), [['A1', 'Smith, John'], ['B1', '35'], ['A2', 'Doe, Jane'], ['B2', '41']]);
});

test('14.76: dates and decimal commas in a semicolon file, as many commas as semicolons on every line', () => {
  assert.deepEqual(cells('01.01.2026;10,50;3,20\n02.01.2026;9,10;1,00\n'), [
    ['A1', '01.01.2026'], ['B1', '10,50'], ['C1', '3,20'], ['A2', '02.01.2026'], ['B2', '9,10'], ['C2', '1,00'],
  ]);
});

test('14.76: a bank statement, two lines of account details with commas above a semicolon table', () => {
  const text = 'Account, DE12 3456\nFrom, 01.01.2026\n\nDate;Text;Amount\n01.01.2026;Shop, Berlin;-1,50\n'
    + '02.01.2026;Rent;-900,00\n03.01.2026;Bakery;-4,20\n04.01.2026;Salary;2500,00\n';
  assert.deepEqual(cells(text), [
    ['A1', 'Account, DE12 3456'], ['A2', 'From, 01.01.2026'],
    ['A4', 'Date'], ['B4', 'Text'], ['C4', 'Amount'],
    ['A5', '01.01.2026'], ['B5', 'Shop, Berlin'], ['C5', '-1,50'],
    ['A6', '02.01.2026'], ['B6', 'Rent'], ['C6', '-900,00'],
    ['A7', '03.01.2026'], ['B7', 'Bakery'], ['C7', '-4,20'],
    ['A8', '04.01.2026'], ['B8', 'Salary'], ['C8', '2500,00'],
  ]);
});

test('the encoding: UTF-8, or UTF-16LE or UTF-16BE behind its byte order mark, and the mark is not part of the text (14.10)', () => {
  assert.deepEqual(cells('﻿a,b'), [['A1', 'a'], ['B1', 'b']]);
  assert.deepEqual(grid(readCsv(utf16('a,é\r\n€,"x,y"\r\n', 'le'), 'f.csv')), [['A1', 'a'], ['B1', 'é'], ['A2', '€'], ['B2', 'x,y']]);
  assert.deepEqual(grid(readCsv(utf16('a\té\n', 'be'), 'f.tsv')), [['A1', 'a'], ['B1', 'é']]);
  assert.deepEqual(grid(readCsv(utf16('sep=;\na;b', 'le'), 'f.csv')), [['A1', 'a'], ['B1', 'b']]);
  // No other encoding is guessed: a Windows-1252 "é" is not UTF-8, and only the first mark is skipped.
  assert.deepEqual(grid(readCsv(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x78]), 'f.csv')), [['A1', 'caf�'], ['B1', 'x']]);
  assert.deepEqual(cells('﻿﻿a'), [['A1', '﻿a']]);
});

test('the cells are counted against the limit while they are read, and the message names the real number (14.41)', () => {
  assert.equal(LIMITS.sheetCells, 1_000_000);
  assert.equal(LIMITS.fileCells, 1_000_000);
  const full = readCsv(bytes('a,'.repeat(LIMITS.sheetCells)), 'full.csv');
  assert.equal(full.workbook.sheets[0]!.cells.length, 1_000_000);
  assert.deepEqual(full.workbook.sheets[0]!.range, { rows: 1, columns: 1_000_000 });
  assert.equal(outcome(() => readCsv(bytes('a,'.repeat(LIMITS.sheetCells + 1)), 'over.csv')), MESSAGES.spreadsheetTooManyCells(1_000_001, LIMITS.fileCells));
  assert.equal(outcome(() => readCsv(bytes('a\n'.repeat(1_500_000)), 'over.csv')),
    'This spreadsheet has 1,500,000 cells. DiffDoc compares spreadsheets up to 1,000,000 cells.');
  // A field that holds nothing is not a cell, so it is not counted.
  assert.deepEqual(grid(readCsv(bytes(`${','.repeat(2_000_000)}a\n${'\n'.repeat(2_000_000)}b`), 'f.csv')), [[`${columnLetters(2_000_001)}1`, 'a'], ['A2000002', 'b']]);
});

test('a place in a CSV or a TSV names no sheet: "Cell B7", "Row 12", "Column C" (14.74)', () => {
  const model = readCsv(bytes('\n\n\n\n\n\nx,y\n'), 'f.csv');
  const b7 = model.workbook.sheets[0]!.cells[1]!;
  assert.equal(formatLocation({ kind: 'cell', sheet: model.workbook.sheets[0]!.name, row: b7.row, column: b7.column }), 'Cell B7');
  assert.equal(formatLocation({ kind: 'cell', sheet: '', row: 12 }), 'Row 12');
  assert.equal(formatLocation({ kind: 'cell', sheet: '', column: 3 }), 'Column C');
  assert.equal(formatLocation({ kind: 'cell', sheet: '', row: 1, column: 703 }), 'Cell AAA1');
  // The sheet itself keeps its form, and a sheet with a name is written as before.
  assert.equal(formatLocation({ kind: 'cell', sheet: '' }), 'Sheet ""');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', row: 7, column: 2 }), 'Sheet "Sales", cell B7');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', row: 12 }), 'Sheet "Sales", row 12');
  assert.equal(formatLocation({ kind: 'cell', sheet: 'Sales', column: 3 }), 'Sheet "Sales", column C');
});
