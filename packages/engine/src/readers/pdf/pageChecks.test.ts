// The text reader's two read-time checks, applied by the page reading too (Stage 6 Part C2 round 3, R4): the
// character cap (LIMITS.pdfMaxTextCharacters) and decision 72 (a page pdf.js could not fully read). The page
// reading runs first in the browser, so a file the text reader will refuse stops early, with the same message.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf, type FixturePage } from './fixture.ts';
import { inThreadPort, PageRefusal, readPairPages, type PagePort } from './pagePool.ts';
import { damaged, type PageRead } from './pages.ts';
import { readPdfPages } from './pages.ts';
import { listenForWarnings, readPdfText } from './read.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';

const env = nodeEnvironment();
const page = (text: string): FixturePage => ({ texts: [{ text, x: 72, y: 700 }] });
/** A page whose content stream says it is compressed but is not: pdf.js warns "Invalid stream" and reads it empty. */
const BROKEN: FixturePage = { texts: [], rawContent: { data: 'BT not flate ET', filter: '/FlateDecode' } };
const pages = (n: number, broken?: number) => Array.from({ length: n }, (_, k) => (k + 1 === broken ? BROKEN : page(`Entry ${k + 1}: the river was calm today.`)));
const blob = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>]);

/** In-thread ports that count the pages they are asked to read. */
function counting() {
  let reads = 0;
  const createPort = (): PagePort => {
    const inner = inThreadPort(env);
    return { ...inner, read: (side, n) => { reads++; return inner.read(side, n); } };
  };
  return { createPort, reads: () => reads };
}

const textRefusal = async (bytes: Uint8Array, maxCharacters?: number) => {
  try {
    await readPdfText(bytes, maxCharacters === undefined ? {} : { maxCharacters });
    return 'read';
  } catch (error) {
    return error instanceof ReadRefusal ? error.refusal : String(error);
  }
};

test('decision 72: a page pdf.js could not fully read refuses the file in the page reading, as in the text reader', async () => {
  const broken = buildPdf({ pages: pages(3, 2) });
  assert.equal(await textRefusal(broken), MESSAGES.unsafe);
  await assert.rejects(readPdfPages(broken, env), (e) => e instanceof ReadRefusal && e.refusal === MESSAGES.unsafe);
  // A page with no text at all is not damage: read as empty, as the text reader does.
  const blank = buildPdf({ pages: [page('One.'), { texts: [] }, page('Three.')] });
  assert.equal(await textRefusal(blank), 'read');
  assert.equal((await readPdfPages(blank, env)).length, 3);
});

test('decision 72 in a pair: the file is named, and the pages after the damage are not read', async () => {
  const fine = blob(buildPdf({ pages: pages(30) }));
  const broken = blob(buildPdf({ pages: pages(30, 2) }));
  const ports = counting();
  await assert.rejects(readPairPages(fine, broken, { createPort: ports.createPort, workers: 1 }),
    (e) => e instanceof PageRefusal && e.side === 'new' && e.refusal === MESSAGES.unsafe);
  // One worker reads the 30 old pages, then the new file from page 1: it stops at page 2.
  assert.ok(ports.reads() < 60, `read ${ports.reads()} pages`);
  assert.equal(ports.reads(), 32);
});

test('the character cap: a pair over it stops early with the text reader\'s message, naming the file', async () => {
  const many = buildPdf({ pages: pages(40) });
  const perPage = 'Entry 10: the river was calm today.'.length;
  const cap = perPage * 5;
  assert.equal(await textRefusal(many, cap), MESSAGES.unsafe);
  const ports = counting();
  const small = blob(buildPdf({ pages: pages(2) }));
  await assert.rejects(readPairPages(blob(many), small, { createPort: ports.createPort, workers: 1, maxCharacters: cap }),
    (e) => e instanceof PageRefusal && e.side === 'old' && e.refusal === MESSAGES.unsafe);
  assert.ok(ports.reads() <= 7, `read ${ports.reads()} pages`);
  // Under the cap, the same pair reads in full.
  const read = await readPairPages(blob(many), small, { createPort: counting().createPort, workers: 1, maxCharacters: perPage * 40 + 1000 });
  assert.deepEqual([read.old.length, read.new.length], [40, 2]);
});

test('a cancel during the last sampled page: no port is made after the pool stopped, every port is terminated', async () => {
  let made = 0;
  let terminated = 0;
  const empty = (page: number): PageRead => ({ number: page, width: 612, height: 792, rotation: 0, toDrawn: [1, 0, 0, -1, 0, 792], items: [], thumbnail: new Uint8Array(1024), images: [], slowPath: false, largestImageBytes: 0 });
  const createPort = (): PagePort => {
    made++;
    return {
      open: async () => ({ pageCount: 9, optionsKey: 'same' }),
      // The new file's pages come slower, so its last sampled page ends the sampling.
      read: (side, page) => new Promise((resolve) => setTimeout(() => resolve(empty(page)), side === 'new' ? 5 : 0)),
      close: async () => {},
      terminate: () => { terminated++; },
    };
  };
  const controller = new AbortController();
  await assert.rejects(readPairPages(blob(new Uint8Array(1)), blob(new Uint8Array(1)), {
    createPort, hardwareConcurrency: 8, signal: controller.signal,
    onProgress: (p) => { if (p.side === 'new' && p.done === 3) controller.abort(); },
  }), { name: 'AbortError' });
  assert.equal(made, 2, 'only the two sampling ports');
  assert.equal(terminated, made);
});

test('warning listeners nest: each sees the warnings while it listens, and the console is put back after the last', () => {
  const before = console.warn;
  const printed: unknown[] = [];
  console.warn = (...args: unknown[]) => { printed.push(args[0]); };
  const patched = console.warn;
  try {
    const a = listenForWarnings();
    const b = listenForWarnings();
    console.warn('Warning: Invalid stream');
    a.stop(); // stopped first, out of order
    console.warn('Warning: later');
    console.warn('not a pdf.js warning');
    assert.deepEqual([b.take(), a.take()], [['Warning: Invalid stream', 'Warning: later'], ['Warning: Invalid stream']]);
    b.stop();
    assert.equal(console.warn, patched);
    console.warn('Warning: after');
    assert.deepEqual(printed, ['not a pdf.js warning', 'Warning: after']);
  } finally {
    console.warn = before;
  }
});

test('a warning about a task we ended is not damage; the text reader\'s damage warnings are', () => {
  assert.equal(damaged('Warning: getTextContent - ignoring errors during "GetTextContent: page 0" task: "Error: Worker task was terminated".'), false);
  assert.equal(damaged('Warning: Invalid stream: "FormatError: Invalid zlib header"'), true);
  assert.equal(damaged('Warning: getTextContent - ignoring errors during "GetTextContent: page 1" task: "FormatError: Bad encoding".'), true);
  assert.equal(damaged('Warning: Unable to load font data'), false);
});
