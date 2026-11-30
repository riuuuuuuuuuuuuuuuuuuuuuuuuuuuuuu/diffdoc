import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, readFile, type FileSource } from './intake.ts';
import { HEAD_BYTES, detectFormat } from './detect.ts';
import { MESSAGES } from '../model/messages.ts';
import { LIMITS } from '../model/limits.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const PDF = bytes('%PDF-1.7\n');

test('detects the real type from the bytes (IN-3)', () => {
  assert.deepEqual(detectFormat(PNG, 'photo.pdf'), { supported: true, format: 'png' });
  assert.deepEqual(detectFormat(PDF, 'notes.txt'), { supported: true, format: 'pdf' });
  assert.deepEqual(detectFormat(bytes('<?xml version="1.0"?>\n<svg xmlns="x"/>'), 'a.txt'), { supported: true, format: 'svg' });
  // A DOCTYPE with an internal subset (the entities of an entity bomb) is still an SVG:
  // the reader refuses it as unsafe, not the front desk as damaged (Stage 6 decision 137).
  assert.deepEqual(detectFormat(bytes('<!DOCTYPE svg [<!ENTITY a "aa">]>\n<svg xmlns="x"/>'), 'a.svg'), { supported: true, format: 'svg' });
  assert.deepEqual(detectFormat(bytes('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<svg xmlns="x"/>'), 'a.svg'), { supported: true, format: 'svg' });
  assert.deepEqual(detectFormat(bytes('hello'), 'a.txt'), { supported: true, format: 'txt' });
  assert.deepEqual(detectFormat(bytes('# hi'), 'a.md'), { supported: true, format: 'md' });
  assert.deepEqual(detectFormat(bytes('hello'), 'A.TXT'), { supported: true, format: 'txt' });
  assert.deepEqual(detectFormat(bytes('a,b'), 'a.csv'), { supported: false });
  assert.deepEqual(detectFormat(PDF, 'README'), { supported: true, format: 'pdf' });
  assert.deepEqual(detectFormat(new Uint8Array([1, 0, 2]), 'a.bin'), { supported: false });
  assert.deepEqual(detectFormat(bytes('PK\x03\x04ppt/slides/slide1.xml'), 'deck.pptx'), { supported: false });
});

test('accepts two text files', () => {
  assert.deepEqual(checkFiles({ name: 'a.txt', bytes: bytes('a') }, { name: 'b.txt', bytes: bytes('b') }),
    { kind: 'accepted', old: 'txt', new: 'txt' });
});

test('refuses files that cannot be paired, blaming the misnamed one (IN-4)', () => {
  assert.deepEqual(checkFiles({ name: 'old.pdf', bytes: PDF }, { name: 'new.pdf', bytes: PNG }),
    { kind: 'refused', file: 'new', message: MESSAGES.cannotPair });
  assert.deepEqual(checkFiles({ name: 'a.txt', bytes: bytes('a') }, { name: 'b.pdf', bytes: PDF }),
    { kind: 'refused', file: 'both', message: MESSAGES.cannotPair });
});

test('any raster image pairs with any other (locked decision 6)', () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(checkFiles({ name: 'a.png', bytes: PNG }, { name: 'b.jpg', bytes: jpg }).kind, 'accepted');
});

test('refuses unsupported formats with the section 8 wording', () => {
  const deck = bytes('PK\x03\x04ppt/slides/slide1.xml');
  assert.deepEqual(checkFiles({ name: 'deck.pptx', bytes: deck }, { name: 'b.txt', bytes: bytes('b') }),
    { kind: 'refused', file: 'old', message: "DiffDoc doesn't support .pptx files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files." });
});

test('the Text & Code family endings count as text; an ending that is not ours is still refused (Stage 12 Part D)', () => {
  const refusal = (name: string) => checkFiles({ name, bytes: bytes('a,b\n1,2') }, { name: 'b.txt', bytes: bytes('b') });
  // .csv is Stage 14's, and it is not in the table yet: it is still refused.
  assert.deepEqual(refusal('data.csv'), { kind: 'refused', file: 'old',
    message: `DiffDoc doesn't support .csv files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files.` });
  // .json, .html and .log are ours (Stage 12): they are read by the line reader.
  for (const extension of ['json', 'html', 'log']) {
    assert.deepEqual(refusal(`data.${extension}`), { kind: 'accepted', old: 'code', new: 'code' }, extension);
  }
});

test('a .markdown file is Markdown, the same as .md (Stage 3 decision 27)', () => {
  assert.deepEqual(detectFormat(bytes('# hi'), 'notes.markdown'), { supported: true, format: 'md' });
  assert.deepEqual(detectFormat(bytes('# hi'), 'NOTES.MARKDOWN'), { supported: true, format: 'md' });
  assert.deepEqual(checkFiles({ name: 'a.markdown', bytes: bytes('# a') }, { name: 'b.md', bytes: bytes('# b') }),
    { kind: 'accepted', old: 'md', new: 'md' });
  // Bytes that are not text, named .markdown, are a damaged Markdown file.
  assert.deepEqual(checkFiles({ name: 'a.markdown', bytes: new Uint8Array([1, 0, 2]) }, { name: 'b.md', bytes: bytes('b') }),
    { kind: 'refused', file: 'old', message: MESSAGES.damaged });
});

test('extensions are case-insensitive', () => {
  assert.deepEqual(checkFiles({ name: 'A.TXT', bytes: bytes('a') }, { name: 'b.Txt', bytes: bytes('b') }),
    { kind: 'accepted', old: 'txt', new: 'txt' });
  assert.deepEqual(checkFiles({ name: 'DATA.CSV', bytes: bytes('a') }, { name: 'b.txt', bytes: bytes('b') }),
    { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('csv') });
});

test('a file with no extension and no known type never gets a dot before its name', () => {
  const zip = bytes('PK\x03\x04hello.txt');
  const r = checkFiles({ name: 'a.txt', bytes: bytes('a') }, { name: 'README', bytes: zip });
  assert.deepEqual(r, { kind: 'refused', file: 'new',
    message: "DiffDoc doesn't support this kind of file. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files." });
  // Plain text with no extension is not text either: only the name says a file is text.
  assert.deepEqual(checkFiles({ name: 'README', bytes: bytes('hello') }, { name: 'b.txt', bytes: bytes('b') }),
    { kind: 'refused', file: 'old', message: MESSAGES.unsupportedKind });
});

test('a real PDF or image with no extension is recognised from its bytes', () => {
  assert.deepEqual(checkFiles({ name: 'scan', bytes: PDF }, { name: 'b.pdf', bytes: PDF }),
    { kind: 'accepted', old: 'pdf', new: 'pdf' });
  assert.deepEqual(checkFiles({ name: 'photo', bytes: PNG }, { name: 'b.png', bytes: PNG }),
    { kind: 'accepted', old: 'png', new: 'png' });
});

test('a name claiming a V1 format on bytes that are not that format is a damaged file', () => {
  const r = (name: string, content: Uint8Array) => checkFiles({ name, bytes: content }, { name: 'b.txt', bytes: bytes('b') });
  assert.deepEqual(r('report.pdf', bytes('just text')), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
  assert.deepEqual(r('deck.docx', bytes('PK\x03\x04ppt/slides/slide1.xml')), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
  assert.deepEqual(r('a.txt', new Uint8Array([1, 0, 2])), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
});

/** A stand-in for a browser File. Reading more than `readable` bytes of it throws. */
function fakeFile(name: string, size: number, readable: number, fill = 0x61): FileSource & { read: number } {
  const take = (n: number) => {
    if (n > readable) throw new Error(`read ${n} bytes of ${name}, which must never be loaded`);
    fake.read += n;
    return Promise.resolve(new Uint8Array(n).fill(fill).buffer);
  };
  const fake = {
    name, size, read: 0,
    slice: (start = 0, end = size) => ({ arrayBuffer: () => take(Math.min(end, size) - start) }),
    arrayBuffer: () => take(size),
  };
  return fake;
}

test('a file over 50 MB is refused from its size alone, before any byte is read (IN-5)', async () => {
  const huge = fakeFile('huge.pdf', 9_000_000_000, 0);
  assert.deepEqual(await readFile(huge, 'old'),
    { kind: 'refused', file: 'old', message: 'This file is 9000 MB. DiffDoc compares files up to 50 MB.' });
  assert.equal(huge.read, 0);
});

test('a file over its format limit is refused after reading only its first bytes (IN-5)', async () => {
  const text = fakeFile('big.txt', 12_400_000, HEAD_BYTES);
  assert.deepEqual(await readFile(text, 'new'),
    { kind: 'refused', file: 'new', message: 'This file is 12 MB. DiffDoc compares files up to 10 MB.' });
  assert.equal(text.read, HEAD_BYTES);
  const csv = fakeFile('big.csv', 40_000_000, HEAD_BYTES);
  assert.deepEqual(await readFile(csv, 'old'), { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('csv') });
});

test('a file within its limits is read whole', async () => {
  const small = fakeFile('small.txt', 20, 20);
  const read = await readFile(small, 'old');
  assert.equal(read.kind, 'read');
  assert.equal(read.kind === 'read' && read.file.bytes.length, 20);
});

test('size limits use MB = 1,000,000 bytes (SPEC section 7)', () => {
  const at = (n: number, s = 'a') => ({ name: `big.txt`, bytes: new Uint8Array(n).fill(s.charCodeAt(0)) });
  assert.equal(checkFiles(at(10_000_000), at(1)).kind, 'accepted');
  assert.deepEqual(checkFiles(at(1), at(12_400_000)),
    { kind: 'refused', file: 'new', message: 'This file is 12 MB. DiffDoc compares files up to 10 MB.' });
  const huge = { name: 'big.pdf', bytes: new Uint8Array(53_411_808) };
  assert.deepEqual(checkFiles(huge, at(1)),
    { kind: 'refused', file: 'old', message: 'This file is 53 MB. DiffDoc compares files up to 50 MB.' });
});

test('a size that would round down to the limit shows one decimal, rounded up', () => {
  const at = (n: number, name = 'big.txt') => ({ name, bytes: new Uint8Array(n).fill(97) });
  const message = (n: number, name?: string) => {
    const r = checkFiles(at(n, name), at(1));
    return r.kind === 'refused' ? r.message : r.kind;
  };
  assert.equal(message(10_300_000), 'This file is 10.3 MB. DiffDoc compares files up to 10 MB.');
  assert.equal(message(10_000_001), 'This file is 10.1 MB. DiffDoc compares files up to 10 MB.');
  assert.equal(message(10_499_999), 'This file is 10.5 MB. DiffDoc compares files up to 10 MB.');
  assert.equal(message(10_500_000), 'This file is 11 MB. DiffDoc compares files up to 10 MB.');
  assert.equal(message(50_200_000, 'big.pdf'), 'This file is 50.2 MB. DiffDoc compares files up to 50 MB.');
});

// Stage 10 decision 188: a Markdown file is compared up to 1 MB, a text file up to 10 MB.
test('a Markdown file is refused over 1 MB, and a text file over that is not', () => {
  const md = (n: number) => ({ name: 'big.md', bytes: new Uint8Array(n).fill(97) });
  const txt = (n: number) => ({ name: 'big.txt', bytes: new Uint8Array(n).fill(97) });
  assert.equal(checkFiles(md(1_000_000), md(1)).kind, 'accepted');
  assert.deepEqual(checkFiles(md(1_000_001), md(1)),
    { kind: 'refused', file: 'old', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' });
  assert.equal(checkFiles(txt(1_000_001), txt(1)).kind, 'accepted');
  assert.equal(checkFiles(txt(10_000_001), txt(1)).kind, 'refused');
});

test('a Markdown file over 1 MB is refused before any byte of it is parsed', async () => {
  const big = fakeFile('big.md', 1_000_001, HEAD_BYTES);
  assert.deepEqual(await readFile(big, 'new'),
    { kind: 'refused', file: 'new', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' });
  assert.equal(big.read, HEAD_BYTES);
});

// Stage 12 Part E4, the owner's answer of 2026-11-27, decision 12.15: a file read by the line
// reader is compared up to 1 MB, the same byte rule as the Markdown limit.
test('a code file is refused over 1 MB, and one of exactly 1 MB is not', () => {
  const js = (n: number) => ({ name: 'big.js', bytes: new Uint8Array(n).fill(97) });
  assert.equal(checkFiles(js(1_000_000), js(1)).kind, 'accepted');
  assert.deepEqual(checkFiles(js(1_000_001), js(1)),
    { kind: 'refused', file: 'old', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' });
  // The same wording as the Markdown refusal, and the number read from LIMITS.
  assert.equal(MESSAGES.fileTooLarge(1_000_001, LIMITS.codeBytes), 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.');
});

test('a code file over 1 MB is refused before any byte of it is read', async () => {
  const big = fakeFile('big.js', 1_000_001, HEAD_BYTES);
  assert.deepEqual(await readFile(big, 'new'),
    { kind: 'refused', file: 'new', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' });
  assert.equal(big.read, HEAD_BYTES);
});

test('the pair the line reader reads is held to 1 MB on both sides (decision 12.15)', () => {
  const txt = (n: number) => ({ name: 'big.txt', bytes: new Uint8Array(n).fill(97) });
  const md = (n: number) => ({ name: 'big.md', bytes: new Uint8Array(n).fill(97) });
  // A .txt with a .md: the pairing rule gives the line reader, so the .txt is held to 1 MB too,
  // and the refusal names the file that is over the limit.
  assert.deepEqual(checkFiles(txt(2_000_000), md(1)),
    { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  assert.deepEqual(checkFiles(md(1), txt(2_000_000)),
    { kind: 'refused', file: 'new', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  // A .txt with a .py: the same rule.
  const py = (n: number) => ({ name: 'big.py', bytes: new Uint8Array(n).fill(97) });
  assert.deepEqual(checkFiles(txt(2_000_000), py(1)),
    { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  // A .txt with a .txt: the TXT reader, and its 10 MB, are untouched.
  assert.equal(checkFiles(txt(2_000_000), txt(1)).kind, 'accepted');
  assert.equal(checkFiles(txt(10_000_000), txt(1)).kind, 'accepted');
  assert.deepEqual(checkFiles(txt(10_000_001), txt(1)),
    { kind: 'refused', file: 'old', message: 'This file is 10.1 MB. DiffDoc compares files up to 10 MB.' });
  // A .md with a .md: the Markdown limit, untouched.
  assert.equal(checkFiles(md(1_000_000), md(1)).kind, 'accepted');
  assert.deepEqual(checkFiles(md(1_000_001), md(1)),
    { kind: 'refused', file: 'old', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' });
});

// Stage 12 Part H, the owner's answer of 2026-11-30, 12.18: only two plain TXT files are
// compared up to LIMITS.textBytes (10 MB). Every other text or code pair is held to
// LIMITS.codeBytes (1 MB) on both sides, and the reader does not change.
test('only two plain TXT files are compared up to 10 MB (12.18)', () => {
  const at = (n: number, name: string) => ({ name, bytes: new Uint8Array(n).fill(97) });
  // A .txt pair keeps the 10 MB.
  assert.equal(checkFiles(at(2_000_000, 'a.txt'), at(2_000_000, 'b.txt')).kind, 'accepted');
  assert.equal(checkFiles(at(10_000_000, 'a.txt'), at(1, 'b.txt')).kind, 'accepted');
  assert.deepEqual(checkFiles(at(10_000_001, 'a.txt'), at(1, 'b.txt')),
    { kind: 'refused', file: 'old', message: 'This file is 10.1 MB. DiffDoc compares files up to 10 MB.' });
  // The other endings the TXT reader reads, and the whole name with no ending, are held to 1 MB
  // on their own.
  for (const name of ['a.text', 'a.rst', 'a.tex', 'a.bib', 'a.org', 'a.adoc', 'a.asciidoc', 'a.mdx',
    '.cursorrules']) {
    assert.deepEqual(checkFiles(at(2_000_000, name), at(1, 'b.txt')),
      { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' }, name);
  }
  // A CMakeLists.txt is a .txt file: the ending decides, so it keeps the 10 MB (the review of
  // round 3 found this: the first reading of the rule held it to 1 MB, which contradicted the
  // Known limits line and the owner's answer 12.18).
  assert.equal(checkFiles(at(2_000_000, 'CMakeLists.txt'), at(2_000_000, 'CMakeLists.txt')).kind, 'accepted');
  assert.equal(checkFiles(at(2_000_000, 'CMakeLists.txt'), at(2_000_000, 'b.txt')).kind, 'accepted');
  // But a pair that is not two plain TXT files is held to 1 MB on both sides.
  assert.deepEqual(checkFiles(at(2_000_000, 'CMakeLists.txt'), at(1, 'b.py')),
    { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  assert.deepEqual(checkFiles(at(2_000_000, 'CMakeLists.txt'), at(2_000_000, 'b.py')),
    { kind: 'refused', file: 'new', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  // A .txt of 2 MB with a .rst is refused: the pair is not two plain TXT files.
  assert.deepEqual(checkFiles(at(2_000_000, 'a.txt'), at(1, 'b.rst')),
    { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  assert.deepEqual(checkFiles(at(1, 'a.rst'), at(2_000_000, 'b.txt')),
    { kind: 'refused', file: 'new', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  // A .md and a .py pair: unchanged.
  assert.deepEqual(checkFiles(at(2_000_000, 'a.md'), at(1, 'b.py')),
    { kind: 'refused', file: 'old', message: 'This file is 2 MB. DiffDoc compares files up to 1 MB.' });
  assert.equal(checkFiles(at(1_000_000, 'a.py'), at(1, 'b.py')).kind, 'accepted');
  // The boundary of the 1 MB limit: exactly 1,000,000 bytes is compared, 1,000,001 is not.
  for (const name of ['a.py', 'a.rst', 'a.text', 'a.md']) {
    assert.equal(checkFiles(at(1_000_000, name), at(1, 'b.txt')).kind, 'accepted', name);
    assert.deepEqual(checkFiles(at(1_000_001, name), at(1, 'b.txt')),
      { kind: 'refused', file: 'old', message: 'This file is 1.1 MB. DiffDoc compares files up to 1 MB.' }, name);
  }
  // The reader of a .rst pair does not change: it is still the TXT reader.
  assert.deepEqual(checkFiles(at(10, 'a.rst'), at(10, 'b.rst')), { kind: 'accepted', old: 'txt', new: 'txt' });
  // The pasted texts are two plain TXT files, so a paste keeps the 10 MB.
  assert.equal(checkFiles(at(10_000_000, 'Pasted old text.txt'), at(1, 'Pasted new text.txt')).kind, 'accepted');
  assert.deepEqual(checkFiles(at(10_000_001, 'Pasted old text.txt'), at(1, 'Pasted new text.txt')),
    { kind: 'refused', file: 'old', message: 'This file is 10.1 MB. DiffDoc compares files up to 10 MB.' });
});
