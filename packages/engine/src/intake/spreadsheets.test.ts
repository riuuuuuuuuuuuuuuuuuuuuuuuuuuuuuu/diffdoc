// The five spreadsheet formats at the front desk (Stage 14 Part B; the plan's Part B and the
// owner's answers of 2026-12-16 to 14.8, 14.11 and 14.13).
//
// Every file here is built by the test itself: a small XLSX zip, a small ODS zip, a Compound File
// container written byte by byte, and text for CSV and TSV. Nothing is fetched and no library
// writes a container.
//
// **No answer changes.** There is no reader for the five formats yet, so a recognised spreadsheet
// is refused exactly as it was refused before this part, with the message it gave then; the tests
// say so for every file here, through both ways into the front desk.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, canPair, readFile, type FileSource } from './intake.ts';
import { detectFormat } from './detect.ts';
import { ODS_MEDIA_TYPE, SPREADSHEET_FORMATS_WITHOUT_READER, recogniseSpreadsheet } from './spreadsheets.ts';
import { SPREADSHEET_ENDINGS, SPREADSHEET_FORMATS, DOCUMENT_FORMATS, RASTER_FORMATS, type FileFormat } from '../model/file.ts';
import { LIMITS } from '../model/limits.ts';
import { MESSAGES } from '../model/messages.ts';
import { biffWorkbookStream, packContainer, wordStream } from './partialSectorFixture.ts';

const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s);

/** The unsupported-format message, word for word (the file's own ending is put in). */
const unsupportedToday = (extension: string) =>
  `DiffDoc doesn't support .${extension} files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.`;

/** A zip of stored entries, in order (CRCs are left at 0: nothing here reads them). */
function zip(entries: readonly (readonly [string, Uint8Array | string])[]): Uint8Array {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = typeof content === 'string' ? bytes(content) : content;
    const n = encoder.encode(name);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, n.length, true);
    local.push(new Uint8Array(header.buffer), n, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, n.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...local, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}

const WORKBOOK = '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets/></workbook>';
const XLSX = zip([
  ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['xl/workbook.xml', WORKBOOK],
  ['xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>'],
]);
const ODS = zip([
  ['mimetype', ODS_MEDIA_TYPE],
  ['META-INF/manifest.xml', '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'],
  ['content.xml', '<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>'],
]);
const XLS = packContainer([{ name: 'Workbook', data: biffWorkbookStream() }]).bytes;
const CSV = bytes('name,age\nAda,36\nGrace,45\n');
const TSV = bytes('name\tage\nAda\t36\nGrace\t45\n');

/** One file of each of the five formats, under its own ending. */
const OWN: readonly (readonly [string, string, Uint8Array])[] = [
  ['xlsx', 'book.xlsx', XLSX],
  ['xls', 'book.xls', XLS],
  ['ods', 'book.ods', ODS],
  ['csv', 'table.csv', CSV],
  ['tsv', 'table.tsv', TSV],
];

const source = (name: string, content: Uint8Array): FileSource => ({
  name, size: content.length,
  slice: (start = 0, end = content.length) => ({ arrayBuffer: async () => new Uint8Array(content.subarray(start, end)).buffer }),
  arrayBuffer: async () => new Uint8Array(content).buffer,
});

test('a file of each of the five formats is recognised under its own ending, from its own bytes', () => {
  for (const [format, name, content] of OWN) {
    assert.equal(recogniseSpreadsheet(content, name), format, name);
    // Under an ending that is not one of the five, or under no ending at all, nothing is
    // recognised: the front desk's own detectFormat decides those (the answer key's
    // `misnamed-19-doc-xls` keeps "DiffDoc doesn't support .xls files." for a DOC named .xls).
    assert.equal(recogniseSpreadsheet(content, 'book.txt'), undefined, `${name} under .txt`);
    assert.equal(recogniseSpreadsheet(content, 'book'), undefined, `${name} under no ending`);
  }
  // XLSX, XLS and ODS are told apart by their own bytes, so under another ending of the five they
  // are not recognised; CSV and TSV have no signature, so for them the ending decides the format
  // (14.11's sub-question): a text file named .tsv is a TSV.
  for (const [format, , content] of OWN) {
    if (format === 'csv' || format === 'tsv') continue;
    for (const other of SPREADSHEET_ENDINGS) {
      if (other === format) continue;
      assert.equal(recogniseSpreadsheet(content, `book.${other}`), undefined, `${format} bytes under .${other}`);
    }
  }
  assert.equal(recogniseSpreadsheet(CSV, 'table.tsv'), 'tsv', 'the ending decides: a comma-separated file named .tsv is a TSV');
});

test('the ending is not enough for the three binary formats: bytes that are another format are not recognised (the plan\'s Part B)', () => {
  const others: readonly (readonly [string, Uint8Array])[] = [
    ['a Word file', zip([['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>']])],
    ['an OpenDocument Text package', zip([['mimetype', 'application/vnd.oasis.opendocument.text'], ['content.xml', '<?xml version="1.0"?><x/>']])],
    ['a plain zip', zip([['notes.txt', 'hello']])],
    ['a Word 97-2003 container', packContainer([{ name: 'WordDocument', data: wordStream() }]).bytes],
    ['a container with no workbook stream', packContainer([{ name: 'Other', data: new Uint8Array(8192).fill(0x43) }]).bytes],
    ['a container whose Workbook stream is not a BIFF workbook', packContainer([{ name: 'Workbook', data: new Uint8Array(8192).fill(0x43) }]).bytes],
    ['a PDF', bytes('%PDF-1.7\n1 0 obj\n')],
    ['a PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])],
    ['binary bytes', new Uint8Array([1, 0, 2])],
    ['the zip signature with no file list', bytes('PK\x03\x04hello')],
    ['an empty file', new Uint8Array(0)],
  ];
  for (const [format, name] of OWN) {
    // XLSX, XLS and ODS are told apart by their own bytes; CSV and TSV have no signature, so for
    // them the ending decides the format (14.11's sub-question) and only bytes that are not text
    // are refused below.
    if (format === 'csv' || format === 'tsv') continue;
    for (const [label, payload] of others) {
      assert.equal(recogniseSpreadsheet(payload, name), undefined, `${name} | ${label}`);
    }
  }
  // A CSV or a TSV is text: any text under the ending is that format, whatever its bytes say
  // (the delimiter is the reader's own work, Part F), and bytes that are not text are not.
  assert.equal(recogniseSpreadsheet(bytes('a;b\n1;2\n'), 'x.csv'), 'csv');
  assert.equal(recogniseSpreadsheet(bytes('a\tb\n1\t2\n'), 'x.tsv'), 'tsv');
  assert.equal(recogniseSpreadsheet(bytes('%PDF-1.7\n1 0 obj\n'), 'x.csv'), 'csv', 'the ending decides: a PDF named .csv is a CSV');
  assert.equal(recogniseSpreadsheet(new Uint8Array([0x61, 0x00, 0x62]), 'x.csv'), undefined, 'a NUL byte in the first 8,192 bytes');
  assert.equal(recogniseSpreadsheet(bytes('PK\x03\x04hello'), 'x.tsv'), undefined, 'the zip signature');
});

test('the front desk refuses every one of the five exactly as it refused it before this part', async () => {
  for (const [format, name, content] of OWN) {
    const refusal = { kind: 'refused', file: 'old', message: unsupportedToday(format) } as const;
    assert.deepEqual(checkFiles({ name, bytes: content }, { name, bytes: content }), refusal, `checkFiles ${name}`);
    assert.deepEqual(await readFile(source(name, content), 'old'), refusal, `readFile ${name}`);
    // The answer of the file's own ending is today's, word for word, and reads its number from LIMITS.
    assert.equal(MESSAGES.unsupportedFormat(format), unsupportedToday(format));
  }
  // A file of one of the five under an ending DiffDoc reads is still read as what its bytes are,
  // and a file of a format DiffDoc reads under one of the five endings keeps its answer too: no
  // answer of the front desk changes in this part.
  assert.deepEqual(checkFiles({ name: 'old.txt', bytes: CSV }, { name: 'new.txt', bytes: CSV }), { kind: 'accepted', old: 'txt', new: 'txt' });
  assert.deepEqual(checkFiles({ name: 'old.py', bytes: CSV }, { name: 'new.py', bytes: CSV }), { kind: 'accepted', old: 'code', new: 'code' });
  assert.deepEqual(detectFormat(CSV, 'a.csv'), { supported: false }, 'detectFormat keeps its own answer');
});

test('the endings beyond the five are still refused as unsupported (14.13)', () => {
  for (const ending of ['xlsm', 'xlsb', 'xltx', 'xlt', 'xlw']) {
    assert.equal(recogniseSpreadsheet(XLSX, `book.${ending}`), undefined, ending);
    assert.deepEqual(checkFiles({ name: `book.${ending}`, bytes: XLSX }, { name: `book.${ending}`, bytes: XLSX }),
      { kind: 'refused', file: 'old', message: unsupportedToday(ending) }, ending);
  }
});

test('the pairing rule of 14.11 is one function: each spreadsheet format with its own', () => {
  const formats: FileFormat[] = [...DOCUMENT_FORMATS, ...RASTER_FORMATS, ...SPREADSHEET_FORMATS, 'svg'];
  for (const a of SPREADSHEET_FORMATS) {
    assert.equal(canPair(a, a), true, `${a} with itself`);
    for (const b of formats) if (b !== a) assert.equal(canPair(a, b), false, `${a} with ${b}`);
  }
  // A CSV and a TSV of the same table are not compared with each other (14.11, option A).
  assert.equal(canPair('csv', 'tsv'), false);
  assert.equal(canPair('tsv', 'csv'), false);
  // The formats without a reader are the five of this stage, and nothing else is on that list.
  assert.deepEqual([...SPREADSHEET_FORMATS_WITHOUT_READER].sort(), ['csv', 'ods', 'tsv', 'xls', 'xlsx']);
  assert.deepEqual([...SPREADSHEET_ENDINGS].sort(), ['csv', 'ods', 'tsv', 'xls', 'xlsx']);
});

test('the limits of 14.17 to 14.19 are in LIMITS', () => {
  assert.equal(LIMITS.sheetCells, 1_000_000);
  assert.equal(LIMITS.fileCells, 1_000_000);
  assert.equal(LIMITS.sheetCount, 200);
});

test('a CSV or a TSV in UTF-16 is recognised by its byte order mark, and is refused as before (Stage 14 Part F, 14.10)', async () => {
  /** UTF-16 bytes of the text, with or without the mark. */
  const utf16 = (text: string, order: 'le' | 'be', mark = true) => {
    const out: number[] = mark ? (order === 'le' ? [0xff, 0xfe] : [0xfe, 0xff]) : [];
    for (const c of text) {
      const code = c.charCodeAt(0);
      out.push(...(order === 'le' ? [code & 0xff, code >> 8] : [code >> 8, code & 0xff]));
    }
    return new Uint8Array(out);
  };
  const le = utf16('name,age\r\nAda,36\r\n', 'le');
  const be = utf16('name\tage\r\nAda\t36\r\n', 'be');
  assert.equal(recogniseSpreadsheet(le, 'x.csv'), 'csv');
  assert.equal(recogniseSpreadsheet(be, 'x.csv'), 'csv');
  assert.equal(recogniseSpreadsheet(le, 'x.tsv'), 'tsv');
  assert.equal(recogniseSpreadsheet(be, 'x.tsv'), 'tsv');
  // Without the mark the zero bytes are not text, and a zero byte anywhere else stays as before.
  assert.equal(recogniseSpreadsheet(utf16('name,age\r\n', 'le', false), 'x.csv'), undefined);
  assert.equal(recogniseSpreadsheet(utf16('name,age\r\n', 'be', false), 'x.tsv'), undefined);
  assert.equal(recogniseSpreadsheet(new Uint8Array([0x61, 0xff, 0xfe, 0x00, 0x62]), 'x.csv'), undefined);
  assert.equal(recogniseSpreadsheet(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x00]), 'x.csv'), undefined);
  // The mark lets only a CSV or a TSV through.
  for (const name of ['x.xlsx', 'x.ods', 'x.xls']) assert.equal(recogniseSpreadsheet(le, name), undefined, name);
  // The front desk's answer is the one it gave before, word for word: CSV and TSV stay refused
  // until Part G, and a UTF-16 file under another ending keeps its own answer.
  for (const [name, content, ending] of [['x.csv', le, 'csv'], ['x.tsv', be, 'tsv']] as const) {
    const refusal = { kind: 'refused', file: 'old', message: unsupportedToday(ending) } as const;
    assert.deepEqual(checkFiles({ name, bytes: content }, { name, bytes: content }), refusal, name);
    assert.deepEqual(await readFile(source(name, content), 'old'), refusal, name);
  }
  assert.deepEqual(checkFiles({ name: 'x.txt', bytes: le }, { name: 'x.txt', bytes: le }), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
});
