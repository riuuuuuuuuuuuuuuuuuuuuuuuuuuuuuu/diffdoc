// Opening Word files safely: SPEC Stage 4 decisions 40, 47, 48 and 49.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPackage } from './package.ts';
import { parsePart } from './xml.ts';
import { readDocx } from './read.ts';
import { buildDocx, buildZip, documentXml } from './fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { checkFiles, readFile, type FileSource } from '../../intake/intake.ts';
import { hasEncryptedPackage } from '../../intake/cfb.ts';
import { compareFiles, compareWithUnfinishedReaders } from '../../compare.ts';

const PAIRS = new URL('../../../../../answer-key/pairs/', import.meta.url);
const pair = (id: string, side: 'old' | 'new', ext: string) => new Uint8Array(readFileSync(new URL(`${id}/${side}.${ext}`, PAIRS)));

/** The message a reader refuses with, or "read" when it reads. */
function outcome(run: () => unknown): string {
  try { run(); return 'read'; } catch (error) {
    if (error instanceof ReadRefusal) return error.refusal;
    throw error;
  }
}
const UNSAFE = MESSAGES.unsafe;
const DAMAGED = MESSAGES.damaged;
const SIMPLE = buildDocx({ body: '<w:p><w:r><w:t>Hello</w:t></w:r></w:p>' });

test('a small valid Word file opens', () => {
  assert.equal(outcome(() => readDocx(SIMPLE, 'a.docx')), 'read');
});

test('the answer-key zip bomb is refused from its declared sizes, before anything is unpacked (unsafe-03)', () => {
  const bomb = pair('unsafe-03-docx-zip-bomb', 'new', 'docx');
  assert.equal(outcome(() => openPackage(bomb)), UNSAFE);
  assert.equal(outcome(() => readDocx(pair('unsafe-03-docx-zip-bomb', 'old', 'docx'), 'old.docx')), 'read');
});

test('a zip whose declared sizes lie is refused after a bounded number of real bytes (decision 49)', () => {
  // Declares 1 KB; really unpacks to 64 MB of spaces inside an XML comment.
  const huge = new TextEncoder().encode(`<?xml version="1.0"?><x><!--${' '.repeat(64_000_000)}--></x>`);
  const liar = buildZip([{ name: 'word/document.xml', data: huge, declaredSize: 1_000 }]);
  const pkg = openPackage(liar);
  let received = 0;
  assert.equal(outcome(() => pkg.read('word/document.xml', (c) => { received += c.length; })), UNSAFE);
  assert.ok(received <= 1_000, `the sink got ${received} bytes`);
  assert.ok(pkg.unpacked < 5_000_000, `unpacked ${pkg.unpacked} bytes before stopping`);
  // An honest zip with the same content is refused for its compression ratio, before unpacking.
  assert.equal(outcome(() => openPackage(buildZip([{ name: 'word/document.xml', data: huge }]))), UNSAFE);
});

test('too many files, or too much declared in total, is refused before unpacking (decision 40)', () => {
  const many = Array.from({ length: LIMITS.zipEntries + 1 }, (_, k) => ({ name: `f${k}.xml`, data: 'x', method: 0 as const }));
  assert.equal(outcome(() => openPackage(buildZip(many))), UNSAFE);
  const big = [1, 2, 3].map((k) => ({ name: `big${k}.bin`, data: 'x', method: 0 as const, declaredSize: 70_000_000, declaredPacked: 70_000_000 }));
  assert.equal(outcome(() => openPackage(buildZip(big))), UNSAFE);
});

test('two entries with the same name among the parts read are unsafe; elsewhere they are left alone (decision 48)', () => {
  const doubled = buildDocx({ body: '<w:p/>', extra: [{ name: 'word/document.xml', data: documentXml('<w:p/>') }] });
  assert.equal(outcome(() => readDocx(doubled, 'a.docx')), UNSAFE);
  const caseOnly = buildDocx({ body: '<w:p/>', extra: [{ name: 'WORD/Document.xml', data: documentXml('<w:p/>') }] });
  assert.equal(outcome(() => readDocx(caseOnly, 'a.docx')), UNSAFE);
  const unread = buildDocx({ body: '<w:p/>', extra: [{ name: 'customXml/item1.xml', data: '<a/>' }, { name: 'customXml/item1.xml', data: '<b/>' }] });
  assert.equal(outcome(() => readDocx(unread, 'a.docx')), 'read');
});

test('a DOCTYPE in any part read is unsafe (decision 48)', () => {
  const withDoctype = buildZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
  ]);
  assert.equal(outcome(() => parsePart(openPackage(withDoctype), '[Content_Types].xml', {})), UNSAFE);
  const entity = buildZip([{ name: 'a.xml', data: '<!DOCTYPE a SYSTEM "file:///etc/passwd"><a>&x;</a>' }]);
  assert.equal(outcome(() => parsePart(openPackage(entity), 'a.xml', {})), UNSAFE);
});

test('nesting deeper than the limit is unsafe, without overflowing the stack (decision 48)', () => {
  const nested = (n: number) => buildZip([{ name: 'a.xml', data: `${'<a>'.repeat(n)}${'</a>'.repeat(n)}` }]);
  assert.equal(outcome(() => parsePart(openPackage(nested(LIMITS.xmlMaxDepth)), 'a.xml', {})), 'read');
  assert.equal(outcome(() => parsePart(openPackage(nested(LIMITS.xmlMaxDepth + 1)), 'a.xml', {})), UNSAFE);
  assert.equal(outcome(() => parsePart(openPackage(nested(100_000)), 'a.xml', {})), UNSAFE);
});

test('broken files are damaged, not unsafe and never a crash', () => {
  const notZip = new Uint8Array(1000).fill(7);
  assert.equal(outcome(() => readDocx(notZip, 'a.docx')), DAMAGED);
  const badXml = buildDocx({ body: '<w:p><w:r>' });
  assert.equal(outcome(() => readDocx(badXml, 'a.docx')), DAMAGED);
  const badDeflate = SIMPLE.slice();
  const at = badDeflate.findIndex((_, i) => i > 200 && badDeflate[i] !== 0);
  badDeflate.fill(0xff, at, at + 40);
  assert.ok(([DAMAGED, UNSAFE] as string[]).includes(outcome(() => readDocx(badDeflate, 'a.docx'))));
  const noMain = buildZip([{ name: '[Content_Types].xml', data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' }]);
  assert.equal(outcome(() => readDocx(noMain, 'a.docx')), DAMAGED);
  const sheet = buildDocx({ body: '<w:p/>', mainType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml' });
  assert.equal(outcome(() => readDocx(sheet, 'a.docx')), DAMAGED);
  const badUtf8 = buildZip([{ name: 'a.xml', data: new Uint8Array([0x3c, 0x61, 0x3e, 0xff, 0xfe, 0x3c, 0x2f, 0x61, 0x3e]) }]);
  assert.equal(outcome(() => parsePart(openPackage(badUtf8), 'a.xml', {})), DAMAGED);
});

/** A minimal Compound File (the container .doc and encrypted Office files use), with one stream. */
function compoundFile(stream: string, loop = false, sector: 512 | 4096 = 512): Uint8Array {
  // Version 3 uses 512-byte sectors, version 4 uses 4096; the header is 512 bytes either way, padded to one sector.
  const out = new Uint8Array(sector * 4);
  const data = new DataView(out.buffer);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  data.setUint16(0x1a, sector === 512 ? 3 : 4, true);
  data.setUint16(0x1c, 0xfffe, true);
  data.setUint16(0x1e, sector === 512 ? 9 : 12, true);
  data.setUint32(0x2c, 1, true); // one FAT sector
  data.setUint32(0x30, 1, true); // directory starts at sector 1
  data.setUint32(0x44, 0xfffffffe, true);
  data.setUint32(0x4c, 0, true); // the FAT is sector 0
  for (let k = 1; k < 109; k++) data.setUint32(0x4c + 4 * k, 0xffffffff, true);
  const fat = sector; // sector 0
  data.setUint32(fat, 0xfffffffd, true);
  data.setUint32(fat + 4, loop ? 1 : 0xfffffffe, true); // directory chain: one sector, or a loop
  for (let k = 2; k < sector / 4; k++) data.setUint32(fat + 4 * k, 0xffffffff, true);
  const dir = sector * 2; // sector 1
  const name = (at: number, text: string, type: number) => {
    for (let i = 0; i < text.length; i++) data.setUint16(at + 2 * i, text.charCodeAt(i), true);
    data.setUint16(at + 0x40, 2 * text.length + 2, true);
    out[at + 0x42] = type;
  };
  name(dir, 'Root Entry', 5);
  name(dir + 128, stream, 2);
  return out;
}

test('the Compound File reader finds EncryptedPackage, and cannot be made to loop', () => {
  assert.equal(hasEncryptedPackage(compoundFile('EncryptedPackage')), true);
  assert.equal(hasEncryptedPackage(compoundFile('WordDocument')), false);
  assert.equal(hasEncryptedPackage(compoundFile('WordDocument', true)), undefined);
  assert.equal(hasEncryptedPackage(compoundFile('EncryptedPackage').subarray(0, 600)), undefined);
  // 4096-byte sectors (version 4 containers).
  assert.equal(hasEncryptedPackage(compoundFile('EncryptedPackage', false, 4096)), true);
  assert.equal(hasEncryptedPackage(compoundFile('WordDocument', false, 4096)), false);
  assert.equal(hasEncryptedPackage(compoundFile('WordDocument', true, 4096)), undefined);
  assert.equal(hasEncryptedPackage(compoundFile('EncryptedPackage', false, 4096).subarray(0, 5000)), undefined);
  assert.equal(hasEncryptedPackage(pair('unsafe-06-docx-password', 'new', 'docx')), true);
});

test('a password-protected Word file gets the password message; a renamed .doc is damaged (decision 47)', () => {
  const docx = (bytes: Uint8Array, name = 'new.docx') => checkFiles({ name: 'old.docx', bytes: SIMPLE }, { name, bytes });
  assert.deepEqual(docx(compoundFile('EncryptedPackage')), { kind: 'refused', file: 'new', message: MESSAGES.passwordProtectedWord });
  assert.deepEqual(docx(pair('unsafe-06-docx-password', 'new', 'docx')), { kind: 'refused', file: 'new', message: MESSAGES.passwordProtectedWord });
  assert.deepEqual(docx(compoundFile('WordDocument')), { kind: 'refused', file: 'new', message: DAMAGED });
  // An encrypted spreadsheet or deck uses the same container: only the name says it is not Word.
  assert.deepEqual(docx(compoundFile('EncryptedPackage'), 'sheet.xlsx'), { kind: 'refused', file: 'new', message: MESSAGES.unsupportedFormat('xlsx') });
  assert.deepEqual(docx(compoundFile('EncryptedPackage'), 'locked'), { kind: 'refused', file: 'new', message: MESSAGES.unsupportedKind });
});

test('a password-protected Word file chosen in the browser gets the same message', async () => {
  const bytes = pair('unsafe-06-docx-password', 'new', 'docx');
  const file: FileSource = {
    name: 'locked.docx', size: bytes.length,
    slice: (start = 0, end = bytes.length) => ({ arrayBuffer: () => Promise.resolve(bytes.slice(start, end).buffer) }),
    arrayBuffer: () => Promise.resolve(bytes.slice().buffer),
  };
  assert.deepEqual(await readFile(file, 'old'), { kind: 'refused', file: 'old', message: MESSAGES.passwordProtectedWord });
});

test('the site compares Word now; PDF still gets the temporary message; Word pairs only with Word (decision 60)', async () => {
  const a = { name: 'a.docx', bytes: SIMPLE };
  assert.equal((await compareFiles(a, a)).kind, 'result');
  const bomb = { name: 'new.docx', bytes: pair('unsafe-03-docx-zip-bomb', 'new', 'docx') };
  assert.deepEqual(await compareFiles(a, bomb), { kind: 'refused', file: 'new', message: UNSAFE });
  const pdf = { name: 'a.pdf', bytes: new TextEncoder().encode('%PDF-1.7\n') };
  assert.deepEqual(await compareFiles(pdf, pdf), { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet });
  assert.equal(MESSAGES.notBuiltYet, "This format isn't supported in this early version yet. Only TXT, MD and DOCX files can be compared right now.");
  for (const other of [pdf, { name: 'b.txt', bytes: new TextEncoder().encode('b') }, { name: 'b.md', bytes: new TextEncoder().encode('# b') }]) {
    assert.deepEqual(await compareFiles(a, other), { kind: 'refused', file: 'both', message: MESSAGES.cannotPair });
  }
});

test('a real repetitive Word file that packs better than 100 to 1, under 20 MB unpacked, is accepted (decision 62)', () => {
  const cell = '<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr><w:p/></w:tc>';
  const rows = Array.from({ length: 5000 }, () => `<w:tr>${cell.repeat(4)}</w:tr>`).join('');
  const form = buildDocx({ body: `<w:p><w:r><w:t>Form</w:t></w:r></w:p><w:tbl>${rows}</w:tbl>` });
  const pkg = openPackage(form);
  let unpacked = 0;
  pkg.read('word/document.xml', (c) => { unpacked += c.length; });
  // Past the old 1 MB floor, under the new 20 MB one.
  assert.ok(unpacked > 1_000_000 && unpacked < LIMITS.zipRatioAfterBytes, `unpacked ${unpacked}`);
  const packedSize = form.length;
  assert.ok(unpacked / packedSize > 100, `ratio ${(unpacked / packedSize).toFixed(0)} to 1`);
  assert.equal(outcome(() => readDocx(form, 'form.docx')), 'read');
});

test('an entry that honestly declares more than 200 MB is refused before anything is unpacked', () => {
  const huge = buildZip([{ name: 'word/document.xml', data: new Uint8Array(210_000_000) }]);
  assert.equal(outcome(() => openPackage(huge)), UNSAFE);
});
