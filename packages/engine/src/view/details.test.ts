// The File details panel (SPEC 3.11, decision 84).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileDetailRows, formatSize } from './details.ts';
import { compareFiles } from '../compare.ts';
import { summarize } from '../model/result.ts';
import { buildDocx } from '../readers/docx/fixture.ts';
import { buildPdf } from '../readers/pdf/fixture.ts';

const PAIRS = new URL('../../../../answer-key/pairs/', import.meta.url);
const file = (id: string, side: string, ext: string) => ({ name: `${side}.${ext}`, bytes: new Uint8Array(readFileSync(new URL(`${id}/${side}.${ext}`, PAIRS))) });
const rowsOf = async (a: { name: string; bytes: Uint8Array }, b: { name: string; bytes: Uint8Array }) => {
  const outcome = await compareFiles(a, b);
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return { outcome, rows: fileDetailRows(outcome.fileDetails.old, outcome.fileDetails.new).map((r) => `${r.label}: ${r.old} | ${r.new}`) };
};

test('sizes are written as decision 20 says', () => {
  assert.deepEqual([999, 1000, 999_499, 999_500, 1_234_567].map(formatSize), ['999 bytes', '1 KB', '999 KB', '1.0 MB', '1.2 MB']);
});

test('TXT and Markdown: name, size and format, no page count', async () => {
  const { rows } = await rowsOf(file('text-01-words-edited', 'old', 'txt'), file('text-01-words-edited', 'new', 'txt'));
  assert.deepEqual(rows, ['File name: old.txt | new.txt', 'File size: 133 bytes | 136 bytes', 'Format: TXT | TXT']);
  const md = await rowsOf(file('md-03-bold-added', 'old', 'md'), file('md-03-bold-added', 'new', 'md'));
  assert.deepEqual(md.rows.map((r) => r.split(':')[0]), ['File name', 'File size', 'Format']);
  assert.equal(md.rows[2], 'Format: MD | MD');
});

test('Word: the page count decision 50 uses, or "Unknown" when the file does not know its pages', async () => {
  const counted = await rowsOf(file('docx-07-footer-page-numbers', 'old', 'docx'), file('docx-07-footer-page-numbers', 'new', 'docx'));
  assert.equal(counted.rows.at(-1), 'Pages: 3 | 3');
  const unknown = await rowsOf(file('docx-01-text-edited', 'old', 'docx'), file('docx-01-text-edited', 'new', 'docx'));
  assert.equal(unknown.rows.at(-1), 'Pages: Unknown | Unknown');
  const claimed = buildDocx({ body: '<w:p><w:r><w:t>A</w:t></w:r></w:p>', app: '<Pages>7</Pages>' });
  const one = await rowsOf({ name: 'a.docx', bytes: claimed }, { name: 'b.docx', bytes: buildDocx({ body: '<w:p><w:r><w:t>B</w:t></w:r></w:p>' }) });
  assert.equal(one.rows.at(-1), 'Pages: 7 | Unknown');
  assert.equal(one.rows[2], 'Format: DOCX | DOCX');
});

test('PDF: the page count pdf.js reports', async () => {
  const { rows } = await rowsOf(file('pdf-04-page-added', 'old', 'pdf'), file('pdf-04-page-added', 'new', 'pdf'));
  assert.deepEqual(rows.slice(2), ['Format: PDF | PDF', 'Pages: 3 | 4']);
});

test('file details are never changes and never counted, even when every detail differs', async () => {
  const page = (t: string) => ({ texts: [{ text: t, x: 72, y: 700 }] });
  const a = buildPdf({ pages: [page('Same words.')] });
  const b = buildPdf({ info: '/Producer (Another program with a much longer name)', pages: [page('Same words.'), { texts: [] }] });
  const outcome = await compareFiles({ name: 'first.pdf', bytes: a }, { name: 'second.pdf', bytes: b });
  if (outcome.kind !== 'result') return assert.fail();
  assert.notDeepEqual(outcome.fileDetails.old, outcome.fileDetails.new);
  // The added blank page is one Page added (SPEC decision 133, owner decision 2026-11-04); the Producer is no card.
  assert.deepEqual(outcome.changes, [{ type: 'Added', label: 'Page added', contentType: 'Page', significance: 'Major', location: { kind: 'page', page: 2 } }]);
  assert.deepEqual(summarize(outcome.changes), { total: 1, added: 1, removed: 0, modified: 0 });
  // A leave-alone answer-key pair whose files differ in size still has no changes.
  const leave = await rowsOf(file('docx-10-properties-ignored', 'old', 'docx'), file('docx-10-properties-ignored', 'new', 'docx'));
  assert.notEqual(leave.rows[1]!.split(' | ')[0], leave.rows[1]!.split(' | ')[1]);
  assert.deepEqual(leave.outcome.changes, []);
});

test('pictures: Dimensions and Resolution rows, no Pages row', () => {
  const pic = (name: string, format: 'png' | 'jpg', width: number, height: number, resolution?: { x: number; y: number }) => ({
    name, sizeBytes: 5000, format, dimensions: { width, height }, ...(resolution ? { resolution } : {}),
  });
  const rows = (a: ReturnType<typeof pic>, b: ReturnType<typeof pic>) => fileDetailRows(a, b).map((r) => `${r.label}: ${r.old} | ${r.new}`);
  assert.deepEqual(rows(pic('a.png', 'png', 800, 600, { x: 72, y: 72 }), pic('b.jpg', 'jpg', 400, 300, { x: 300, y: 150 })), [
    'File name: a.png | b.jpg', 'File size: 5 KB | 5 KB', 'Format: PNG | JPG',
    'Dimensions: 800 × 600 | 400 × 300', 'Resolution: 72 DPI | 300 × 150 DPI',
  ]);
  // A file that stores none says "Unknown"; with neither storing one the row is hidden.
  assert.equal(rows(pic('a.png', 'png', 8, 6, { x: 300, y: 300 }), pic('b.png', 'png', 8, 6)).at(-1), 'Resolution: 300 DPI | Unknown');
  assert.equal(rows(pic('a.png', 'png', 8, 6), pic('b.png', 'png', 8, 6, { x: 96, y: 96 })).at(-1), 'Resolution: Unknown | 96 DPI');
  assert.deepEqual(rows(pic('a.png', 'png', 8, 6), pic('b.png', 'png', 8, 6)).map((r) => r.split(':')[0]), ['File name', 'File size', 'Format', 'Dimensions']);
});

test('ODT, RTF and DOC: the name, the format and the page count (Stage 13 Part F)', async () => {
  // The files are the three readers' own fixtures: each one stores a page count of 5.
  const { buildOdt } = await import('../readers/odt/fixture.ts');
  const { buildRtf } = await import('../readers/rtf/fixture.ts');
  const { buildDoc } = await import('../readers/doc/docFixture.ts');
  const files = [
    ['odt', buildOdt({ meta: '<meta:document-statistic meta:page-count="5"/>' })],
    ['rtf', buildRtf({ body: '{\\info{\\nofpages5}}\\pard\\plain Hello\\par' })],
    ['doc', buildDoc({ body: [{ text: 'One page' }], dopPages: 5 })],
  ] as const;
  for (const [extension, bytes] of files) {
    const { rows } = await rowsOf({ name: `old.${extension}`, bytes }, { name: `new.${extension}`, bytes });
    assert.equal(rows[0], `File name: old.${extension} | new.${extension}`, extension);
    assert.equal(rows[2], `Format: ${extension.toUpperCase()} | ${extension.toUpperCase()}`, extension);
    assert.equal(rows.at(-1), 'Pages: 5 | 5', extension);
  }
  // A file of one of the three that does not know its pages says "Unknown", as a Word file does.
  const unknown = await rowsOf({ name: 'old.odt', bytes: buildOdt({}) }, { name: 'new.odt', bytes: buildOdt({}) });
  assert.equal(unknown.rows.at(-1), 'Pages: Unknown | Unknown');
});
