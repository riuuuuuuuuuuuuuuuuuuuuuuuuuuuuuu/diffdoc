import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles } from './intake.ts';
import { detectFormat } from './detect.ts';
import { MESSAGES } from '../model/messages.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const PDF = bytes('%PDF-1.7\n');

test('detects the real type from the bytes (IN-3)', () => {
  assert.deepEqual(detectFormat(PNG, 'photo.pdf'), { supported: true, format: 'png' });
  assert.deepEqual(detectFormat(PDF, 'notes.txt'), { supported: true, format: 'pdf' });
  assert.deepEqual(detectFormat(bytes('<?xml version="1.0"?>\n<svg xmlns="x"/>'), 'a.txt'), { supported: true, format: 'svg' });
  assert.deepEqual(detectFormat(bytes('hello'), 'a.txt'), { supported: true, format: 'txt' });
  assert.deepEqual(detectFormat(bytes('# hi'), 'a.md'), { supported: true, format: 'md' });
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
    { kind: 'refused', file: 'old', message: "DiffDoc doesn't support .pptx files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." });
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
