// Exact PDF rules before the screens (Part C3 steps 1 and 1d): footer totals,
// the warning hook, which damage refuses a file (decision 72) and when two
// paragraphs join across a page break (decision 76).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPdf, readPdfText } from './read.ts';
import { buildPdf, type FixturePage, type FixtureText } from './fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import { isTextBlock, textOf } from '../../compare/text.ts';

const at = (text: string, y = 700): FixtureText => ({ text, x: 72, y });
const page = (...texts: FixtureText[]): FixturePage => ({ texts });
const latin = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
async function outcome(data: Uint8Array): Promise<string> {
  try {
    const pdf = await readPdfText(data);
    return `read ${JSON.stringify(pdf.pages.map((p) => p.lines.map((l) => l.text)))}`;
  } catch (e) {
    if (e instanceof ReadRefusal) return e.refusal;
    throw e;
  }
}

// ---- Step 1a: footer totals (spec 3.6, decision 75)

const withFooter = (footer: (n: number) => string, info = '') =>
  buildPdf({ info, pages: Array.from({ length: 3 }, (_, k) => page(at(`Body of page ${k + 1}.`, 742), at(footer(k + 1), 40))) });

test('"Page N of 10" becoming "Page N of 12" on every page is one Footer changed at the first page, running throughout', async () => {
  const result = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: withFooter((n) => `Page ${n} of 10`) }, { name: 'b.pdf', bytes: withFooter((n) => `Page ${n} of 12`) });
  if (result.kind !== 'result') return assert.fail(result.message);
  assert.equal(result.changes.length, 1);
  const [card] = result.changes;
  assert.equal(`${card!.label} @ ${formatLocation(card!.location)}`, 'Footer changed @ Footer, page 1');
  assert.equal(card!.label === 'Footer changed' && card!.detail.runsThroughout, true);
  assert.deepEqual([card!.oldValue, card!.newValue], ['Page 1 of 10', 'Page 1 of 12']);
  assert.deepEqual(card!.label === 'Footer changed' && card!.detail.words.filter((w) => w.op !== 'same').map((w) => w.text.trim()), ['10', '12']);
});

test('a lone page number counting up in the footer is no change', async () => {
  // The files differ (their producer, which is never compared), so this is a real comparison, not identical bytes.
  const result = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: withFooter((n) => `${n}`, '/Producer (A)') }, { name: 'b.pdf', bytes: withFooter((n) => `${n}`, '/Producer (B)') });
  assert.deepEqual(result.kind === 'result' && [result.changes, result.notices], [[], [MESSAGES.noDifferences, MESSAGES.pdfPicturesAndLayoutNotCompared]]);
  const doc = await readPdf(withFooter((n) => `${n}`), 'x.pdf');
  assert.deepEqual(doc.footers[0]!.inlines.map((i) => i.kind), ['field']);
});

// ---- Step 1b: the warning hook is always put back

async function watchWarn(run: () => Promise<unknown>) {
  const before = console.warn;
  await run().catch(() => undefined);
  return console.warn === before;
}

test('the hook on pdf.js warnings is put back exactly after a normal read, a refusal and a cancel', async () => {
  const normal = buildPdf({ pages: [page(at('Fine.'))] });
  const broken = buildPdf({ pages: [page(at('Fine.')), { texts: [], rawContent: { data: 'BT not flate ET', filter: '/FlateDecode' } }] });
  assert.equal(await watchWarn(() => readPdfText(normal)), true, 'after a normal read');
  assert.equal(await watchWarn(() => readPdfText(broken)), true, 'after a refusal');
  const cancel = new AbortController();
  const many = buildPdf({ pages: Array.from({ length: 20 }, (_, k) => page(at(`Page ${k + 1}.`))) });
  assert.equal(await watchWarn(() => readPdfText(many, { signal: cancel.signal, onPage: (n) => { if (n === 2) cancel.abort(); } })), true, 'after a cancel');
  // Nothing leaks: a warning printed afterwards reaches the console as before.
  const seen: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { seen.push(String(args[0])); };
  try { console.warn('Warning: printed after the read'); } finally { console.warn = original; }
  assert.deepEqual(seen, ['Warning: printed after the read']);
});

test('two comparisons in a row, one refused and one normal, both give the right answer', async () => {
  const broken = buildPdf({ pages: [page(at('Fine.')), { texts: [], rawContent: { data: 'BT not flate ET', filter: '/FlateDecode' } }] });
  const a = buildPdf({ pages: [page(at('The cat sat.'))] });
  const b = buildPdf({ pages: [page(at('The cat ran.'))] });
  const first = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: broken });
  assert.deepEqual(first, { kind: 'refused', file: 'new', message: MESSAGES.unsafe });
  const second = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: b });
  assert.deepEqual(second.kind === 'result' && second.changes.map((c) => c.label), ['Text changed']);
});

// ---- Step 1d: decision 72, exactly which damage refuses a file

const three = () => latin(buildPdf({ pages: [page(at('Page one')), page(at('Page two')), page(at('Page three'))] }));

test('refused: a page content stream pdf.js cannot decode (an "Invalid stream" warning)', async () => {
  const garbage = buildPdf({ pages: [page(at('Page one')), { texts: [], rawContent: { data: 'BT not flate ET', filter: '/FlateDecode' } }, page(at('Page three'))] });
  assert.equal(await outcome(garbage), MESSAGES.unsafe);
});

test('refused: a page whose object sits at a wrong recorded position (pdf.js fails to read the page)', async () => {
  const lines = three().split('\n');
  const xref = lines.indexOf('xref');
  const entry = lines[xref + 2 + 8]!; // object 8: page two's content stream
  lines[xref + 2 + 8] = String(Number(entry.slice(0, 10)) + 5).padStart(10, '0') + entry.slice(10);
  assert.equal(await outcome(bytes(lines.join('\n'))), MESSAGES.unsafe);
});

test('not refused: a reference to an object that does not exist is an empty page, as the PDF format says', async () => {
  assert.equal(await outcome(bytes(three().replace('/Contents 8 0 R', '/Contents 99 0 R'))), 'read [["Page one"],[],["Page three"]]');
});

test('not refused: a missing font (pdf.js falls back to a default font and the text still reads)', async () => {
  assert.equal(await outcome(bytes(three().replace('BT /F1 12 Tf 72 700 Td (Page two)', 'BT /F9 12 Tf 72 700 Td (Page two)'))),
    'read [["Page one"],["Page two"],["Page three"]]');
});

test('not refused: a wrong table position at the end of the file, which pdf.js rebuilds while opening', async () => {
  const shifted = three().replace(/startxref\n(\d+)/, (_m, n) => `startxref\n${Number(n) + 7}`);
  assert.equal(await outcome(bytes(shifted)), 'read [["Page one"],["Page two"],["Page three"]]');
});

// ---- Step 1d: decision 76, the four cases at a page break

const FULL = 'This line of body text runs right across the width of the text area on this page and has no full';
const pageBreak = async (last: string, next: string) => {
  const doc = await readPdf(buildPdf({ pages: [page(at('A first paragraph that sets the width of this column of text on the page.', 742), at(last, 712)), page(at(next, 742))] }), 'x.pdf');
  return doc.story.filter(isTextBlock).slice(1).map((b) => `p${b.placement.page}: ${textOf(b)}`);
};

test('(a) ends with a full stop, next starts in lowercase: joined', async () => {
  assert.deepEqual(await pageBreak('It ends here.', 'and this goes on.'), ['p1: It ends here. and this goes on.']);
});

test('(b) ends with a full stop, next starts with a capital: apart', async () => {
  assert.deepEqual(await pageBreak('It ends here.', 'A new paragraph.'), ['p1: It ends here.', 'p2: A new paragraph.']);
});

test('(c) no full stop, the line runs to the end, next starts in lowercase: joined', async () => {
  assert.deepEqual(await pageBreak(FULL, 'stop until the next page.'), [`p1: ${FULL} stop until the next page.`]);
});

test('(d) no full stop, a short line, next starts with a capital: apart', async () => {
  assert.deepEqual(await pageBreak('Thanks', 'Chapter Two'), ['p1: Thanks', 'p2: Chapter Two']);
});

test('and: no full stop, the line runs to the end, next starts with a capital: joined', async () => {
  assert.deepEqual(await pageBreak(FULL, 'Anna Lee checked it.'), [`p1: ${FULL} Anna Lee checked it.`]);
});
