// The PDF reader, Part C1: opening safely and reading lines (SPEC Stage 4 decisions 65 to 70).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { readPdfText, groupLines, type PdfTask } from './read.ts';
import { buildPdf } from './fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';

/** The message a read is refused with, or "read". */
async function outcome(bytes: Uint8Array, options: Parameters<typeof readPdfText>[1] = {}): Promise<string> {
  try { await readPdfText(bytes, options); return 'read'; } catch (e) {
    if (e instanceof ReadRefusal) return e.refusal;
    if (e instanceof Error && e.name === 'AbortError') return 'aborted';
    throw e;
  }
}

const TWO_PAGES = buildPdf({ pages: [
  { texts: [{ text: 'Second line', x: 72, y: 680 }, { text: 'world', x: 110, y: 700 }, { text: 'Hello', x: 72, y: 700 }] },
  { texts: [{ text: 'Page two', x: 72, y: 700 }], width: 612, height: 792, rotate: 90 },
] });
const many = (n: number) => Array.from({ length: n }, (_, k) => ({ texts: [{ text: `Page ${k + 1}`, x: 72, y: 700 }] }));

test('a normal two-page PDF: lines on the right page, top to bottom, left to right, with their places', async () => {
  const pdf = await readPdfText(TWO_PAGES);
  assert.equal(pdf.pageCount, 2);
  assert.deepEqual(pdf.pages.map((p) => p.lines.map((l) => l.text)), [['Hello world', 'Second line'], ['Page two']]);
  const [first] = pdf.pages[0]!.lines;
  assert.equal(first!.x, 72);
  assert.equal(first!.baseline, 700);
  assert.equal(first!.fontSize, 12);
  assert.ok(first!.width > 50 && first!.width < 80, `width ${first!.width}`);
  assert.deepEqual(pdf.pages.map((p) => [p.number, p.width, p.height, p.rotation]), [[1, 595, 842, 0], [2, 612, 792, 90]]);
});

test('lines: one baseline is one line, joined with a space only where the gap is wide', () => {
  const item = (text: string, x: number, y: number, width: number) => ({ text, x, y, width, size: 10 });
  assert.deepEqual(groupLines([item('ab', 10, 100, 10), item('cd', 20.5, 100.5, 10), item('ef', 40, 100, 10), item('next', 10, 88, 20)])
    .map((l) => l.text), ['abcd ef', 'next']);
});

test('more than 300 pages is refused with the page message before any page text is read', async () => {
  let pagesRead = 0;
  const message = await outcome(buildPdf({ pages: many(301) }), { onPage: () => { pagesRead++; } });
  assert.equal(message, MESSAGES.tooManyPages(301));
  assert.equal(message, `This PDF has 301 pages. DiffDoc compares up to ${LIMITS.documentPages} pages.`);
  assert.equal(pagesRead, 0);
  assert.equal(await outcome(buildPdf({ pages: many(300) })), 'read');
});

test('known limit: a page tree that claims fewer pages than it holds is believed (decision 70)', async () => {
  const pdf = await readPdfText(buildPdf({ pages: many(301), claimedCount: 5 }));
  assert.equal(pdf.pageCount, 5);
  assert.deepEqual(pdf.pages.map((p) => p.lines[0]?.text), ['Page 1', 'Page 2', 'Page 3', 'Page 4', 'Page 5']);
});

test('a password-protected PDF gets the password message; no password is tried', async () => {
  // Hand-built like unsafe-06: a real standard security handler entry whose check
  // values match no password, so the empty password pdf.js tries first fails.
  const hex = (n: number, seed: number) => Array.from({ length: n }, (_, k) => ((k * 37 + seed) & 0xff).toString(16).padStart(2, '0')).join('');
  const locked = buildPdf({
    pages: many(1),
    objects: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <${hex(32, 11)}> /U <${hex(32, 29)}> >>`],
    trailerExtra: `/Encrypt 7 0 R /ID [<${hex(16, 3)}> <${hex(16, 3)}>]`,
  });
  assert.equal(await outcome(locked), MESSAGES.passwordProtected);
});

test('damaged files: unsafe-01, text saved as a PDF, and a PDF cut in half', async () => {
  const unsafe01 = new Uint8Array(readFileSync(new URL('../../../../../answer-key/pairs/unsafe-01-damaged-pdf/new.pdf', import.meta.url)));
  assert.equal(await outcome(unsafe01), MESSAGES.damaged);
  assert.equal(await outcome(new TextEncoder().encode('just some text, saved as report.pdf')), MESSAGES.damaged);
  assert.equal(await outcome(TWO_PAGES.slice(0, Math.floor(TWO_PAGES.length / 2))), MESSAGES.damaged);
});

test('clean-up: ligatures become plain letters, soft hyphens go, nothing else changes', async () => {
  const pdf = await readPdfText(buildPdf({
    differences: '[128 /fi /uni00AD /ffl /uniFB00]',
    pages: [{ texts: [{ text: 'of\x80ce co\x81operate wa\x82e \x83 Caf\xe9 µ', x: 72, y: 700 }] }],
  }));
  assert.deepEqual(pdf.pages[0]!.lines.map((l) => l.text), ['office cooperate waffle ff Café µ']);
});

test('properties: title, author, subject and keywords, trimmed; empty ones, creator, producer and dates left out', async () => {
  const pdf = await readPdfText(buildPdf({
    pages: many(1),
    info: '/Title (  Bridge report ) /Author (   ) /Subject (Inspection) /Keywords (bridge, deck) /Creator (Writer) /Producer (Tool) /CreationDate (D:20260101000000Z)',
  }));
  assert.deepEqual(pdf.properties, { title: 'Bridge report', subject: 'Inspection', keywords: 'bridge, deck' });
});

test('cancel stops the reading between pages, and the document is destroyed', async () => {
  const cancel = new AbortController();
  let pagesRead = 0;
  let task: PdfTask | undefined;
  const message = await outcome(buildPdf({ pages: many(20) }), {
    signal: cancel.signal, onTask: (t) => { task = t; }, onPage: () => { pagesRead++; if (pagesRead === 2) cancel.abort(); },
  });
  assert.equal(message, 'aborted');
  assert.equal(pagesRead, 2);
  assert.equal(task?.destroyed, true);
});

test('the document is destroyed after success and after a refusal', async () => {
  for (const [bytes, expected] of [[TWO_PAGES, 'read'], [buildPdf({ pages: many(301) }), MESSAGES.tooManyPages(301)]] as const) {
    let task: PdfTask | undefined;
    assert.equal(await outcome(bytes, { onTask: (t) => { task = t; } }), expected);
    assert.equal(task?.destroyed, true, expected);
  }
});

test('JavaScript in a PDF never runs; the text still reads', async () => {
  const flag = '__diffdocPdfScriptRan';
  const js = `globalThis.${flag} = true; app.alert('ran');`;
  const pdf = await readPdfText(buildPdf({
    pages: [{ texts: [{ text: 'Script inside', x: 72, y: 700 }] }],
    // Object 7: the open action; object 8: the document-level JavaScript name tree.
    objects: [`<< /S /JavaScript /JS (${js}) >>`, `<< /Names [(start) << /S /JavaScript /JS (${js}) >>] >>`],
    catalogExtra: '/OpenAction 7 0 R /Names << /JavaScript 8 0 R >> /AA << /WC << /S /JavaScript /JS (' + js + ') >> >>',
  }));
  assert.deepEqual(pdf.pages[0]!.lines.map((l) => l.text), ['Script inside']);
  assert.equal((globalThis as Record<string, unknown>)[flag], undefined);
});

test('a link to an http address is never followed: no network request at all', async () => {
  let requests = 0;
  const saved = { fetch: globalThis.fetch, httpRequest: http.request, httpGet: http.get, httpsRequest: https.request, httpsGet: https.get };
  globalThis.fetch = (() => { requests++; return Promise.reject(new Error('no network')); }) as typeof fetch;
  const count = ((..._args: unknown[]) => { requests++; throw new Error('no network'); }) as never;
  Object.assign(http, { request: count, get: count });
  Object.assign(https, { request: count, get: count });
  try {
    const pdf = await readPdfText(buildPdf({
      pages: [{ texts: [{ text: 'Linked page', x: 72, y: 700 }], extra: '/Annots [7 0 R]' }],
      objects: ['<< /Type /Annot /Subtype /Link /Rect [72 690 200 712] /A << /S /URI /URI (http://example.com/track?file=secret) >> >>'],
      catalogExtra: '/OpenAction << /S /URI /URI (https://example.com/open) >>',
    }));
    assert.deepEqual(pdf.pages[0]!.lines.map((l) => l.text), ['Linked page']);
  } finally {
    globalThis.fetch = saved.fetch;
    Object.assign(http, { request: saved.httpRequest, get: saved.httpGet });
    Object.assign(https, { request: saved.httpsRequest, get: saved.httpsGet });
  }
  assert.equal(requests, 0);
});

test('a PDF with more text than the character cap is refused as unsafe', async () => {
  let task: PdfTask | undefined;
  assert.equal(await outcome(TWO_PAGES, { maxCharacters: 12, onTask: (t) => { task = t; } }), MESSAGES.unsafe);
  assert.equal(task?.destroyed, true);
  assert.equal(LIMITS.pdfMaxTextCharacters, 20_000_000);
});

test('wiring: refusals and real results, on the answer-key path and on the site (decisions 69 and 81)', async () => {
  const { compareFiles } = await import('../../compare.ts');
  const file = (name: string, bytes: Uint8Array) => ({ name, bytes });
  const good = file('a.pdf', TWO_PAGES);
  assert.deepEqual(await compareFiles(good, file('b.pdf', buildPdf({ pages: many(301) }))),
    { kind: 'refused', file: 'new', message: MESSAGES.tooManyPages(301) });
  assert.deepEqual(await compareFiles(file('a.pdf', TWO_PAGES.slice(0, 300)), good),
    { kind: 'refused', file: 'old', message: MESSAGES.damaged });
  const same = await compareFiles(good, good);
  assert.equal(same.kind, 'result');
  assert.deepEqual(same.kind === 'result' && same.changes, []);
  assert.deepEqual(await compareFiles(good, file('b.pdf', buildPdf({ pages: many(301) }))), { kind: 'refused', file: 'new', message: MESSAGES.tooManyPages(301) });
  const site = await compareFiles(good, good);
  assert.deepEqual(site.kind === 'result' && site.changes, []);
});

test('PDF is on the site, and PDF pairs only with PDF (decision 81)', async () => {
  const { compareFiles } = await import('../../compare.ts');
  const good = { name: 'a.pdf', bytes: TWO_PAGES };
  const { buildDocx } = await import('../docx/fixture.ts');
  const others = [
    { name: 'b.docx', bytes: buildDocx({ body: '<w:p><w:r><w:t>b</w:t></w:r></w:p>' }) },
    { name: 'b.txt', bytes: new TextEncoder().encode('b') },
    { name: 'b.md', bytes: new TextEncoder().encode('# b') },
  ];
  for (const other of others) {
    assert.deepEqual(await compareFiles(good, other), { kind: 'refused', file: 'both', message: MESSAGES.cannotPair }, other.name);
    assert.deepEqual(await compareFiles(other, good), { kind: 'refused', file: 'both', message: MESSAGES.cannotPair }, other.name);
  }
});

test('the words a page worker read are the page\'s text (Stage 7 Part C2b)', async () => {
  const bytes = new Uint8Array(readFileSync(new URL('page-fixtures/textless.pdf', import.meta.url)));
  const pdf = await readPdfText(bytes, {
    scanned: new Map([[1, [{
      text: 'Notice to residents', x: 72, y: 700, width: 120, size: 12, confidence: 0.55,
      box: { x: 72, y: 700, width: 120, height: 12 },
    }]]]),
  });
  assert.equal(pdf.pages[0]!.readFromScan, true, 'the page says it was read from a scan');
  assert.deepEqual(pdf.pages[0]!.lines.map((l) => l.text), ['Notice to residents'], 'the words the page worker read are the page\'s text');
  assert.equal(pdf.pages[0]!.lines[0]!.pieces?.[0]?.confidence, 0.55, 'how sure the reader was rides along with the words');
});
