import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ZIP_TAIL_BYTES, findCentralDirectory, zipNames } from './zip.ts';
import { HEAD_BYTES, detectFormat } from './detect.ts';
import { checkFiles, readFile, type FileSource } from './intake.ts';
import { MESSAGES } from '../model/messages.ts';

/** A zip with stored (not compressed) entries, built by hand. CRCs are left at 0: only the listing is read. */
function zip(entries: Record<string, Uint8Array>, comment = ''): Uint8Array {
  const encoder = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(entries)) {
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
  const c = encoder.encode(comment);
  const directorySize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, central.length / 2, true);
  end.setUint16(10, central.length / 2, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  end.setUint16(20, c.length, true);
  const parts = [...local, ...central, new Uint8Array(end.buffer), c];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** A stand-in for a browser File over real bytes, counting every byte read. */
function file(name: string, bytes: Uint8Array): FileSource & { read: number } {
  const fake = {
    name, size: bytes.length, read: 0,
    slice: (start = 0, end = bytes.length) => ({
      arrayBuffer: () => {
        const part = bytes.slice(start, Math.min(end, bytes.length));
        fake.read += part.length;
        return Promise.resolve(part.buffer);
      },
    }),
    arrayBuffer: () => { fake.read += bytes.length; return Promise.resolve(bytes.slice().buffer); },
  };
  return fake;
}

const padding = (n: number) => new Uint8Array(n).fill(0x41);
const WORD = { '[Content_Types].xml': padding(10), 'word/document.xml': padding(10) };
const DECK = { '[Content_Types].xml': padding(10), 'ppt/slides/slide1.xml': padding(10) };

test('a zip lists its files from its end', () => {
  assert.deepEqual(zipNames(zip(WORD)), ['[Content_Types].xml', 'word/document.xml']);
  assert.deepEqual(zipNames(zip(DECK, 'a comment')), ['[Content_Types].xml', 'ppt/slides/slide1.xml']);
  assert.equal(zipNames(new TextEncoder().encode('PK\x03\x04 not really a zip')), undefined);
});

test('a Word zip is a docx and any other zip is not, whatever the bytes inside say', () => {
  assert.deepEqual(detectFormat(zip(WORD), 'a.docx'), { supported: true, format: 'docx' });
  assert.deepEqual(detectFormat(zip(DECK), 'a.pptx'), { supported: false });
  // The name word/document.xml inside an entry's content is not a Word file.
  assert.deepEqual(detectFormat(zip({ 'notes.txt': new TextEncoder().encode('word/document.xml') }), 'a.zip'), { supported: false });
});

test('a zip that is not a Word file is refused from its end, without reading the rest (decision 25)', async () => {
  const big = zip({ ...DECK, 'ppt/media/huge.bin': padding(5_000_000) });
  const deck = file('deck.pptx', big);
  assert.deepEqual(await readFile(deck, 'old'), { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('pptx') });
  assert.ok(deck.read <= HEAD_BYTES + ZIP_TAIL_BYTES, `read ${deck.read} bytes`);
  const named = file('report.docx', big);
  assert.deepEqual(await readFile(named, 'new'), { kind: 'refused', file: 'new', message: MESSAGES.damaged });
  assert.ok(named.read <= HEAD_BYTES + ZIP_TAIL_BYTES);
});

test('a file list that starts before the last bytes is read on its own', async () => {
  // A full-length comment pushes the whole file list out of the tail.
  const names = Object.fromEntries(Array.from({ length: 200 }, (_, k) => [`ppt/slides/slide${k}.xml`, padding(1)]));
  const big = zip({ ...names, 'ppt/media/huge.bin': padding(1_000_000) }, 'x'.repeat(0xffff));
  const tail = big.subarray(big.length - ZIP_TAIL_BYTES);
  const directory = findCentralDirectory(tail, big.length);
  assert.ok(directory && directory.offset < big.length - ZIP_TAIL_BYTES);
  const deck = file('deck.pptx', big);
  assert.deepEqual(await readFile(deck, 'old'), { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('pptx') });
  assert.ok(deck.read < 200_000, `read ${deck.read} bytes`);
  const word = zip({ ...WORD, 'word/media/huge.bin': padding(1_000_000) }, 'x'.repeat(0xffff));
  const read = await readFile(file('a.docx', word), 'new');
  assert.equal(read.kind, 'read');
});

test('a Word zip is read whole once its file list says so', async () => {
  const word = zip({ ...WORD, 'word/media/huge.bin': padding(100_000) });
  const read = await readFile(file('a.docx', word), 'old');
  assert.equal(read.kind, 'read');
  assert.equal(read.kind === 'read' && read.file.bytes.length, word.length);
});

test('a broken zip named .docx is damaged; a broken zip with another name is unsupported', async () => {
  const broken = new Uint8Array(20_000);
  broken.set([0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual(await readFile(file('a.docx', broken), 'old'), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
  assert.deepEqual(await readFile(file('a.zip', broken), 'old'), { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('zip') });
});

test('the answer-key zip bomb is a Word file to the front desk; its reader refuses it (Stage 4)', async () => {
  const bomb = new Uint8Array(readFileSync(new URL('../../../../answer-key/pairs/unsafe-03-docx-zip-bomb/new.docx', import.meta.url)));
  const chosen = file('new.docx', bomb);
  assert.equal((await readFile(chosen, 'new')).kind, 'read');
  const old = new Uint8Array(readFileSync(new URL('../../../../answer-key/pairs/unsafe-03-docx-zip-bomb/old.docx', import.meta.url)));
  assert.deepEqual(checkFiles({ name: 'old.docx', bytes: old }, { name: 'new.docx', bytes: bomb }),
    { kind: 'accepted', old: 'docx', new: 'docx' });
});
