// Stage 13 Part B: the three new document formats at the front desk.
//
// Every file here is built by the test itself: a small ODT zip, a few lines of RTF, and Compound
// File containers written byte by byte (the header, the FAT, the directory, the mini-FAT and the
// mini stream). Nothing is fetched and no library writes a container.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, canPair, readFile, type FileSource } from './intake.ts';
import { detectFormat, rtfDepthWithinLimit } from './detect.ts';
import { hasEncryptedPackage, inspectContainer, isCompoundFile } from './cfb.ts';
import { DOCUMENT_FORMATS, NEW_FORMAT_ENDINGS, NOT_READABLE_YET, RASTER_FORMATS, type FileFormat } from '../model/file.ts';
import { LIMITS } from '../model/limits.ts';

const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s);

/** The unsupported-format message, word for word (the file's own ending is put in; the owner's answer 13.18). */
const unsupportedToday = (extension: string) =>
  `DiffDoc doesn't support .${extension} files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.`;
const DAMAGED = "This file is damaged and couldn't be opened.";
const UNSAFE = "This file couldn't be opened safely, so DiffDoc stopped.";
const CANNOT_PAIR = "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.";

// ---------------------------------------------------------------------------
// A zip of stored entries, in order (CRCs are left at 0: nothing here reads them).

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

const ODT_TYPE = 'application/vnd.oasis.opendocument.text';
const CONTENT = '<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0">'
  + '<office:body><office:text><text:p xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">Hello</text:p></office:text></office:body></office:document-content>';

/** A small OpenDocument Text package: `mimetype` first and stored, as the ODF rules say. */
const odt = (type = ODT_TYPE) => zip([
  ['mimetype', type],
  ['META-INF/manifest.xml', '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'],
  ['content.xml', CONTENT],
]);
const ODT = odt();
/** A Word file: the same kind of zip, with a Word main document. */
const DOCX = zip([
  ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>'],
]);
/** A zip that is neither a Word file nor an ODF package. */
const PLAIN_ZIP = zip([['notes.txt', 'hello']]);
/** A zip that claims to be both: a Word main document and an ODT `mimetype`. */
const BOTH = zip([
  ['mimetype', ODT_TYPE],
  ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>'],
]);

const RTF = bytes('{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard Hello\\par}');
/** An RTF with a picture in a `\bin` group: it holds NUL bytes, so it is not text. */
const RTF_WITH_BIN = new Uint8Array([...bytes('{\\rtf1\\ansi{\\pict\\bin22 '), ...new Uint8Array(22), ...bytes('}}')]);
/** An RTF of `depth` nested groups, balanced (the plan's own probe file is 40,011 bytes at 10,000). */
const deepRtf = (depth: number) => bytes(`{\\rtf1${'{'.repeat(depth)}${'}'.repeat(depth)}`);

// ---------------------------------------------------------------------------
// A Compound File container, written by hand.

const SECTOR = 512;
const MINI_SECTOR = 64;
const MINI_CUTOFF = 4096;
const END_OF_CHAIN = 0xfffffffe;
const FREE = 0xffffffff;
const FAT_SECTOR = 0xfffffffd;

interface Stream { readonly name: string; readonly data: Uint8Array }

/**
 * A Compound File container holding `streams`. A stream of 4,096 bytes or more lives in sectors of
 * its own; a smaller one lives in the mini stream. `cycle` makes the first big stream's chain
 * cycle, which a hostile file could do.
 */
function container(streams: readonly Stream[], options: { readonly cycle?: boolean } = {}): Uint8Array {
  const big = streams.filter((s) => s.data.length >= MINI_CUTOFF);
  const small = streams.filter((s) => s.data.length > 0 && s.data.length < MINI_CUTOFF);
  const miniLength = small.reduce((n, s) => n + Math.ceil(s.data.length / MINI_SECTOR) * MINI_SECTOR, 0);
  const miniBytes = new Uint8Array(miniLength);
  const miniFirst = new Map<string, number>();
  let miniAt = 0;
  for (const s of small) {
    miniFirst.set(s.name, miniAt / MINI_SECTOR);
    miniBytes.set(s.data, miniAt);
    miniAt += Math.ceil(s.data.length / MINI_SECTOR) * MINI_SECTOR;
  }
  const sectorsOf = (length: number) => Math.max(1, Math.ceil(length / SECTOR));
  const miniFatEntries = miniLength / MINI_SECTOR;
  const miniFatSectors = miniFatEntries > 0 ? Math.ceil(miniFatEntries / (SECTOR / 4)) : 0;
  const dirSectors = Math.ceil((1 + streams.length) / (SECTOR / 128));
  const miniStreamSectors = Math.ceil(miniLength / SECTOR);
  const bigSectors = big.reduce((n, s) => n + sectorsOf(s.data.length), 0);
  // The FAT holds an entry for every sector, itself included.
  let fatSectors = 1;
  for (;;) {
    const total = fatSectors + miniFatSectors + dirSectors + miniStreamSectors + bigSectors;
    if (Math.ceil(total / (SECTOR / 4)) <= fatSectors) break;
    fatSectors = Math.ceil(total / (SECTOR / 4));
  }
  const total = fatSectors + miniFatSectors + dirSectors + miniStreamSectors + bigSectors;
  const out = new Uint8Array(512 + total * SECTOR);
  const view = new DataView(out.buffer);
  const u16 = (at: number, value: number) => view.setUint16(at, value, true);
  const u32 = (at: number, value: number) => view.setUint32(at, value >>> 0, true);
  const sectorAt = (n: number) => 512 + n * SECTOR;

  // The header.
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  u16(0x18, 0x003e);
  u16(0x1a, 0x0003);
  u16(0x1c, 0xfffe);
  u16(0x1e, 9);
  u16(0x20, 6);
  u32(0x2c, fatSectors);
  const miniFatStart = fatSectors;
  const dirStart = miniFatStart + miniFatSectors;
  const miniStreamStart = dirStart + dirSectors;
  const bigStart = miniStreamStart + miniStreamSectors;
  u32(0x30, dirStart);
  u32(0x38, MINI_CUTOFF);
  u32(0x3c, miniFatSectors > 0 ? miniFatStart : END_OF_CHAIN);
  u32(0x40, miniFatSectors);
  u32(0x44, END_OF_CHAIN);
  u32(0x48, 0);
  for (let k = 0; k < 109; k++) u32(0x4c + 4 * k, k < fatSectors ? k : FREE);

  // The FAT: every chain, and the sectors of the FAT itself.
  const fat = new Uint32Array(total).fill(FREE);
  for (let k = 0; k < fatSectors; k++) fat[k] = FAT_SECTOR;
  const chain = (start: number, count: number) => {
    for (let k = 0; k < count; k++) fat[start + k] = k === count - 1 ? END_OF_CHAIN : start + k + 1;
  };
  chain(miniFatStart, miniFatSectors);
  chain(dirStart, dirSectors);
  chain(miniStreamStart, miniStreamSectors);
  const first = new Map<string, number>();
  let at = bigStart;
  for (const s of big) {
    const count = sectorsOf(s.data.length);
    first.set(s.name, at);
    chain(at, count);
    at += count;
  }
  if (options.cycle && big.length > 0) {
    // The first big stream's chain never ends: it comes back to its own first sector.
    const start = first.get(big[0]!.name)!;
    fat[start + 1] = start;
  }
  for (let index = 0; index < total; index++) {
    const fatSector = Math.floor(index / (SECTOR / 4));
    u32(sectorAt(fatSector) + 4 * (index % (SECTOR / 4)), fat[index]!);
  }

  // The mini-FAT: the chains of the small streams.
  let miniIndex = 0;
  for (const s of small) {
    const count = Math.ceil(s.data.length / MINI_SECTOR);
    for (let k = 0; k < count; k++) {
      const index = miniIndex + k;
      u32(sectorAt(miniFatStart + Math.floor(index / (SECTOR / 4))) + 4 * (index % (SECTOR / 4)), k === count - 1 ? END_OF_CHAIN : index + 1);
    }
    miniIndex += count;
  }

  // The directory: the root entry, then one entry per stream.
  const entry = (index: number, name: string, type: number, secId: number, size: number) => {
    const start = sectorAt(dirStart + Math.floor(index / 4)) + 128 * (index % 4);
    for (let k = 0; k < name.length && k < 31; k++) u16(start + 2 * k, name.charCodeAt(k));
    u16(start + 0x40, (Math.min(name.length, 31) + 1) * 2);
    out[start + 0x42] = type;
    out[start + 0x43] = 1;
    u32(start + 0x44, FREE);
    u32(start + 0x48, FREE);
    u32(start + 0x4c, FREE);
    u32(start + 0x74, secId);
    u32(start + 0x78, size);
    u32(start + 0x7c, 0);
  };
  entry(0, 'Root Entry', 5, miniStreamSectors > 0 ? miniStreamStart : END_OF_CHAIN, miniLength);
  streams.forEach((s, k) => {
    const big_ = s.data.length >= MINI_CUTOFF;
    entry(k + 1, s.name, 2, s.data.length === 0 ? END_OF_CHAIN : big_ ? first.get(s.name)! : miniFirst.get(s.name)!, s.data.length);
  });

  // The data.
  for (const s of big) out.set(s.data, sectorAt(first.get(s.name)!));
  if (miniLength > 0) out.set(miniBytes, sectorAt(miniStreamStart));
  return out;
}

/** A `WordDocument` stream: the 0xA5EC magic, then filler, `length` bytes in all. */
const wordDocument = (length = 8192, magic = [0xec, 0xa5]) => {
  const out = new Uint8Array(length).fill(0x41);
  out.set(magic, 0);
  return out;
};
const DOC = container([
  { name: 'WordDocument', data: wordDocument() },
  { name: '1Table', data: new Uint8Array(8192).fill(0x42) },
]);
/** The same, with a `WordDocument` stream small enough to live in the mini stream. */
const SMALL_DOC = container([{ name: 'WordDocument', data: wordDocument(600) }]);
/** A container that is not a Word file: no `WordDocument` stream. */
const NOT_WORD = container([{ name: 'Workbook', data: new Uint8Array(8192).fill(0x43) }]);
/** A container whose `WordDocument` stream does not start with the magic. */
const NO_MAGIC = container([{ name: 'WordDocument', data: wordDocument(8192, [0x00, 0x00]) }]);
/** A container whose FAT cycles. */
const CYCLE = container([{ name: 'WordDocument', data: wordDocument() }], { cycle: true });
/** A container of `streams` streams (and the root entry): `streams + 1` directory entries. */
const many = (streams: number) => container(Array.from({ length: streams }, (_, k) => ({ name: `s${k}`, data: new Uint8Array(512).fill(0x44) })));

const source = (name: string, content: Uint8Array): FileSource => ({
  name, size: content.length,
  slice: (start = 0, end = content.length) => ({ arrayBuffer: async () => new Uint8Array(content.subarray(start, end)).buffer }),
  arrayBuffer: async () => new Uint8Array(content).buffer,
});

// ---------------------------------------------------------------------------

test('the three byte checks run only under .odt, .rtf or .doc, and every other ending keeps master\'s answer (Stage 13 round 2)', () => {
  assert.deepEqual(detectFormat(ODT, 'probe.odt'), { supported: true, format: 'odt' });
  assert.deepEqual(detectFormat(RTF, 'probe.rtf'), { supported: true, format: 'rtf' });
  assert.deepEqual(detectFormat(DOC, 'probe.doc'), { supported: true, format: 'doc' });
  // A `WordDocument` stream in the mini stream counts too.
  assert.deepEqual(detectFormat(SMALL_DOC, 'probe.doc'), { supported: true, format: 'doc' });
  // An RTF with a `\bin` group holds NUL bytes: the signature comes before the text check.
  assert.deepEqual(detectFormat(RTF_WITH_BIN, 'probe.rtf'), { supported: true, format: 'rtf' });
  assert.deepEqual(detectFormat(ODT, 'probe.rtf'), { supported: true, format: 'odt' });
  assert.deepEqual(detectFormat(ODT, 'probe.doc'), { supported: true, format: 'odt' });
  assert.deepEqual(detectFormat(DOC, 'probe.odt'), { supported: true, format: 'doc' });
  assert.deepEqual(detectFormat(DOC, 'probe.rtf'), { supported: true, format: 'doc' });
  assert.deepEqual(detectFormat(RTF, 'probe.odt'), { supported: true, format: 'rtf' });
  assert.deepEqual(detectFormat(RTF, 'probe.doc'), { supported: true, format: 'rtf' });
  assert.deepEqual(detectFormat(RTF, 'probe.txt'), { supported: true, format: 'txt' });
  assert.deepEqual(detectFormat(RTF, 'probe.md'), { supported: true, format: 'md' });
  assert.deepEqual(detectFormat(RTF, 'probe.py'), { supported: true, format: 'code' });
  assert.deepEqual(detectFormat(RTF, 'probe.json'), { supported: true, format: 'code' });
  assert.deepEqual(detectFormat(RTF, 'probe.docx'), { supported: false });
  assert.deepEqual(detectFormat(RTF, 'probe'), { supported: false });
  assert.deepEqual(detectFormat(RTF_WITH_BIN, 'probe.txt'), { supported: false });
  assert.deepEqual(detectFormat(ODT, 'probe.docx'), { supported: false });
  assert.deepEqual(detectFormat(ODT, 'probe.zip'), { supported: false });
  assert.deepEqual(detectFormat(ODT, 'probe.txt'), { supported: false });
  assert.deepEqual(detectFormat(DOC, 'probe.docx'), { supported: false });
  assert.deepEqual(detectFormat(DOC, 'probe.xls'), { supported: false });
  assert.deepEqual(detectFormat(DOC, 'probe.txt'), { supported: false });
  assert.deepEqual(detectFormat(DOC, 'probe'), { supported: false });
  assert.deepEqual(detectFormat(DOCX, 'probe.odt'), { supported: true, format: 'docx' });
  assert.deepEqual(detectFormat(DOCX, 'probe.doc'), { supported: true, format: 'docx' });
  // What is not one of the three is not one of them, whatever the name says.
  assert.deepEqual(detectFormat(PLAIN_ZIP, 'probe.odt'), { supported: false });
  assert.deepEqual(detectFormat(NOT_WORD, 'probe.doc'), { supported: false });
  assert.deepEqual(detectFormat(NO_MAGIC, 'probe.doc'), { supported: false });
  assert.deepEqual(detectFormat(bytes('hello'), 'probe.rtf'), { supported: false });
  assert.deepEqual(detectFormat(BOTH, 'probe.odt'), { supported: true, format: 'docx' });
  assert.deepEqual(detectFormat(BOTH, 'probe.docx'), { supported: true, format: 'docx' });
});

test('the three new formats are in the model, and nothing is on the not-readable-yet list any more (Stage 13 Part F)', () => {
  for (const format of ['odt', 'rtf', 'doc'] as const) {
    assert.ok(DOCUMENT_FORMATS.includes(format), format);
  }
  assert.deepEqual([...NEW_FORMAT_ENDINGS].sort(), ['doc', 'odt', 'rtf']);
  // Stage 13 Part F turned the three readers on, so the list is empty: every format the engine
  // recognises has a reader.
  assert.deepEqual([...NOT_READABLE_YET], []);
  for (const format of [...DOCUMENT_FORMATS, ...RASTER_FORMATS, 'svg'] as FileFormat[]) {
    assert.ok(!NOT_READABLE_YET.includes(format), format);
  }
});

test('under the three endings the ending decides (13.24), bytes that are something else are damaged (13.26), and the hybrid is refused under every name (13.25)', async () => {
  // Stage 13 Part F: each of the three formats is read under its own ending.
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: ODT }, { name: 'new.odt', bytes: ODT }),
    { kind: 'accepted', old: 'odt', new: 'odt' });
  assert.deepEqual(checkFiles({ name: 'old.rtf', bytes: RTF }, { name: 'new.rtf', bytes: RTF }),
    { kind: 'accepted', old: 'rtf', new: 'rtf' });
  assert.deepEqual(checkFiles({ name: 'old.doc', bytes: DOC }, { name: 'new.doc', bytes: DOC }),
    { kind: 'accepted', old: 'doc', new: 'doc' });
  // The ending decides: a file whose bytes are one of the three is refused under any other name
  // (the owner's answer of 2026-12-12, 13.24). A name that claims one of the three endings on
  // bytes that are not that format is a damaged file (the owner's answer of 2026-12-13, 13.26),
  // the message a misnamed `.docx` already gets.
  assert.deepEqual(checkFiles({ name: 'old.doc', bytes: RTF }, { name: 'new.doc', bytes: RTF }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: RTF }, { name: 'new.odt', bytes: RTF }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.rtf', bytes: ODT }, { name: 'new.rtf', bytes: ODT }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.doc', bytes: ODT }, { name: 'new.doc', bytes: ODT }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: DOC }, { name: 'new.odt', bytes: DOC }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  // A container with no WordDocument is not a Word file.
  assert.deepEqual(checkFiles({ name: 'old.doc', bytes: NOT_WORD }, { name: 'new.doc', bytes: NOT_WORD }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.docx', bytes: NOT_WORD }, { name: 'new.docx', bytes: NOT_WORD }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  // A zip that is neither a Word file nor an ODF package.
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: PLAIN_ZIP }, { name: 'new.odt', bytes: PLAIN_ZIP }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.zip', bytes: PLAIN_ZIP }, { name: 'new.zip', bytes: PLAIN_ZIP }),
    { kind: 'refused', file: 'old', message: unsupportedToday('zip') });
  // The hybrid of a Word file and an ODT package: refused as unsafe under EVERY name and ending.
  for (const name of ['hybrid.odt', 'hybrid.docx', 'hybrid.rtf', 'hybrid.doc', 'hybrid.zip', 'hybrid']) {
    assert.deepEqual(checkFiles({ name, bytes: BOTH }, { name, bytes: BOTH }),
      { kind: 'refused', file: 'old', message: UNSAFE }, name);
    assert.deepEqual(await readFile(source(name, BOTH), 'old'),
      { kind: 'refused', file: 'old', message: UNSAFE }, name);
  }
  // A hybrid against a file that would be read: the hybrid is the one refused.
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: BOTH }, { name: 'new.odt', bytes: ODT }),
    { kind: 'refused', file: 'old', message: UNSAFE });
  // A DOCX named .odt is bytes that are something else under one of the three endings (13.26):
  // it is refused as damaged, whatever it is compared with. (Before Stage 13 Part H round 2 it
  // was read as the Word file its bytes are.)
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: DOCX }, { name: 'new.docx', bytes: DOCX }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'old.odt', bytes: DOCX }, { name: 'new.odt', bytes: ODT }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  // A DOCX under its own name is still read as Word: the rule is about the three endings only.
  assert.deepEqual(checkFiles({ name: 'old.docx', bytes: DOCX }, { name: 'new.docx', bytes: DOCX }),
    { kind: 'accepted', old: 'docx', new: 'docx' });
});

test('the pairing rule of 13.1 is one function: the same format only, by the real formats', () => {
  const formats: FileFormat[] = [...DOCUMENT_FORMATS, ...RASTER_FORMATS, 'svg'];
  const raster = (f: FileFormat) => (RASTER_FORMATS as readonly string[]).includes(f);
  for (const a of formats) {
    for (const b of formats) {
      assert.equal(canPair(a, b), a === b || (raster(a) && raster(b)), `${a} with ${b}`);
    }
  }
  for (const format of ['odt', 'rtf', 'doc'] as const) {
    assert.equal(canPair(format, format), true);
    for (const other of formats) if (other !== format) assert.equal(canPair(format, other), false, `${format} with ${other}`);
  }
});

test('the site-facing answer of each of the three formats is that it is read, under its own ending (Stage 13 Part F)', async () => {
  for (const [extension, content] of [['odt', ODT], ['rtf', RTF], ['doc', DOC]] as const) {
    const name = `probe.${extension}`;
    assert.deepEqual(checkFiles({ name, bytes: content }, { name, bytes: content }),
      { kind: 'accepted', old: extension, new: extension }, extension);
    assert.deepEqual(await readFile(source(name, content), 'old'),
      { kind: 'read', file: { name, bytes: content } }, extension);
    // The pairing rule of 13.1 (the same format only): a .txt and a file of one of the three.
    assert.deepEqual(checkFiles({ name: 'b.txt', bytes: bytes('b') }, { name, bytes: content }),
      { kind: 'refused', file: 'both', message: CANNOT_PAIR }, extension);
  }
  // A file of the three formats under the name of a format DiffDoc reads keeps today's message too.
  assert.deepEqual(checkFiles({ name: 'probe.docx', bytes: ODT }, { name: 'probe.docx', bytes: ODT }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  for (const [name, format] of [['probe.txt', 'txt'], ['probe.md', 'md'], ['probe.py', 'code'], ['probe.json', 'code']] as const) {
    assert.deepEqual(checkFiles({ name, bytes: RTF }, { name, bytes: RTF }),
      { kind: 'accepted', old: format, new: format }, name);
    assert.deepEqual(await readFile(source(name, RTF), 'old'),
      { kind: 'read', file: { name, bytes: RTF } }, name);
  }
  assert.deepEqual(checkFiles({ name: 'probe.py', bytes: RTF_WITH_BIN }, { name: 'probe.py', bytes: RTF_WITH_BIN }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'probe.pdf', bytes: DOC }, { name: 'probe.pdf', bytes: DOC }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'probe.txt', bytes: DOC }, { name: 'probe.txt', bytes: DOC }),
    { kind: 'refused', file: 'old', message: DAMAGED });
});

test('a 10,000-deep RTF is refused as unsafe (13.30), a container with 2,001 entries and a container whose FAT cycles are refused, each in a measured time', async () => {
  // The RTF nesting limit (13.5): a scan of the bytes, before anything could parse the body. The
  // file's bytes and its ending are both RTF, so the owner's answer of 2026-12-13, 13.30, applies:
  // it is refused as unsafe, what a too-deep SVG, JSON or XML file gets and what the RTF reader
  // itself says for the same bytes. (Before 13.30 the front desk answered the unsupported-format
  // message for .rtf here.)
  const deep = deepRtf(10_000);
  let started = performance.now();
  const within = rtfDepthWithinLimit(deep);
  console.log(`  a 10,000-deep RTF (${deep.length} bytes): the depth scan answered in ${(performance.now() - started).toFixed(2)} ms`);
  assert.equal(within, false);
  assert.deepEqual(detectFormat(deep, 'deep.rtf'), { supported: false });
  assert.deepEqual(checkFiles({ name: 'deep.rtf', bytes: deep }, { name: 'deep.rtf', bytes: deep }),
    { kind: 'refused', file: 'old', message: UNSAFE });
  assert.deepEqual(await readFile(source('deep.rtf', deep), 'old'),
    { kind: 'refused', file: 'old', message: UNSAFE });
  // Under `.doc` the same bytes are something else, and stay damaged (13.26).
  assert.deepEqual(checkFiles({ name: 'deep.doc', bytes: deep }, { name: 'deep.doc', bytes: deep }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  // A file whose deepest group is exactly the limit is not refused by it; one group deeper is.
  assert.equal(rtfDepthWithinLimit(deepRtf(LIMITS.rtfMaxDepth - 1)), true);
  assert.equal(rtfDepthWithinLimit(deepRtf(LIMITS.rtfMaxDepth)), false);
  assert.equal(rtfDepthWithinLimit(RTF), true);

  // The container's entry count (13.5): 2,000 entries are read, 2,001 are refused.
  const atLimit = many(LIMITS.cfbEntries - 1);
  const overLimit = many(LIMITS.cfbEntries);
  started = performance.now();
  const at = inspectContainer(atLimit);
  console.log(`  a container of ${LIMITS.cfbEntries} entries (${atLimit.length} bytes): checked in ${(performance.now() - started).toFixed(2)} ms`);
  assert.deepEqual(at, { kind: 'other' });
  started = performance.now();
  const over = inspectContainer(overLimit);
  console.log(`  a container of ${LIMITS.cfbEntries + 1} entries (${overLimit.length} bytes): refused in ${(performance.now() - started).toFixed(2)} ms`);
  assert.deepEqual(over, { kind: 'unreadable', reason: 'entries' });
  // The owner's answer of 2026-12-13, 13.33: a file named .doc whose directory holds more entries
  // than LIMITS.cfbEntries is refused as unsafe (before Stage 13 Part H round 2 it was damaged).
  assert.deepEqual(checkFiles({ name: 'many.doc', bytes: overLimit }, { name: 'many.doc', bytes: overLimit }),
    { kind: 'refused', file: 'old', message: UNSAFE });
  // Under any other ending these files keep today's answer (13.24).
  assert.deepEqual(checkFiles({ name: 'many.odt', bytes: overLimit }, { name: 'many.odt', bytes: overLimit }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'many.rtf', bytes: overLimit }, { name: 'many.rtf', bytes: overLimit }),
    { kind: 'refused', file: 'old', message: DAMAGED });

  // A FAT that cycles: the chain is cut off, so nothing can loop.
  started = performance.now();
  const cycle = inspectContainer(CYCLE);
  console.log(`  a container whose FAT cycles (${CYCLE.length} bytes): refused in ${(performance.now() - started).toFixed(2)} ms`);
  assert.deepEqual(cycle, { kind: 'unreadable', reason: 'chain' });
  assert.deepEqual(detectFormat(CYCLE, 'cycle.doc'), { supported: false });
  // 13.33: a file named .doc whose container's sector chain cycles is refused as unsafe.
  assert.deepEqual(checkFiles({ name: 'cycle.doc', bytes: CYCLE }, { name: 'cycle.doc', bytes: CYCLE }),
    { kind: 'refused', file: 'old', message: UNSAFE });
  assert.deepEqual(checkFiles({ name: 'cycle.odt', bytes: CYCLE }, { name: 'cycle.odt', bytes: CYCLE }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  assert.deepEqual(checkFiles({ name: 'cycle.rtf', bytes: CYCLE }, { name: 'cycle.rtf', bytes: CYCLE }),
    { kind: 'refused', file: 'old', message: DAMAGED });
  // A container with no WordDocument stream stays damaged under .doc (13.33).
  assert.deepEqual(checkFiles({ name: 'not-word.doc', bytes: NOT_WORD }, { name: 'not-word.doc', bytes: NOT_WORD }),
    { kind: 'refused', file: 'old', message: DAMAGED });
});

test('the container check answers for every shape, and the password check of a .docx is untouched', () => {
  assert.equal(isCompoundFile(DOC), true);
  assert.equal(isCompoundFile(bytes('hello')), false);
  assert.deepEqual(inspectContainer(DOC), { kind: 'word' });
  assert.deepEqual(inspectContainer(SMALL_DOC), { kind: 'word' });
  assert.deepEqual(inspectContainer(NOT_WORD), { kind: 'other' });
  assert.deepEqual(inspectContainer(NO_MAGIC), { kind: 'other' });
  assert.deepEqual(inspectContainer(bytes('hello')), { kind: 'unreadable', reason: 'header' });
  // A container named .docx with an EncryptedPackage stream is still a password-protected Word
  // file (SPEC Stage 4 decision 47): nothing in Part B changes that answer.
  const encrypted = container([{ name: 'EncryptedPackage', data: new Uint8Array(8192).fill(0x45) }]);
  assert.equal(hasEncryptedPackage(encrypted), true);
  assert.deepEqual(checkFiles({ name: 'old.docx', bytes: encrypted }, { name: 'new.docx', bytes: encrypted }),
    { kind: 'refused', file: 'old', message: "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again." });
});
