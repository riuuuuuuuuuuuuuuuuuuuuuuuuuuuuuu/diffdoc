// The reading of a scanned page (Stage 7 Part C, step C1): the words of a page with no text of
// its own, their confidences and their boxes in points.
//
// The last test reads the answer key's scanned pair with the real engine (tesseract.js in
// Node), so it needs the English model: "node scripts/fetch-ocr-model.mjs".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawPageGrey, openPageReader } from './pages.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { pxToPt, readScannedPage, type OcrEngine, type OcrReading } from './ocr.ts';
import { createNodeOcrEngine } from './ocr.node.ts';
import { buildPdf } from './fixture.ts';
import { readPdf, readPdfText } from './read.ts';
import type { DocumentModel, Paragraph } from '../../model/document.ts';

/** The scanned pair of the answer key: one word changed between two scans. */
const PAIR = new URL('../../../../../answer-key/pairs/pdf-09-scanned-text-edited/', import.meta.url);

/** The page size of the pair, in points. */
const PAGE_W = 595;
const PAGE_H = 842;

/** A reading engine that counts its readings and gives the words it is told to give. */
function fakeEngine(readings: OcrReading[] = []): OcrEngine & { calls: number } {
  const engine = {
    calls: 0,
    read: async () => { engine.calls++; return readings; },
    close: async () => {},
  };
  return engine;
}

test('a length in pixels at a dpi is points: 300 pixels at 300 dpi is 72 points', () => {
  assert.equal(pxToPt(300, 300), 72);
  assert.ok(Math.abs(pxToPt(2480, 300) - PAGE_W) < 1, `2480 pixels at 300 dpi is ${pxToPt(2480, 300)} points`);
  assert.ok(Math.abs(pxToPt(3509, 300) - PAGE_H) < 1, `3509 pixels at 300 dpi is ${pxToPt(3509, 300)} points`);
});

test('the confidences come back as 0 to 1, the boxes as points, and no word is dropped', async () => {
  const readings: OcrReading[] = [
    { text: 'Tuesday', confidence0to100: 96, bboxPx: { x0: 100, y0: 200, x1: 300, y1: 260 } },
    { text: 'morning', confidence0to100: 40, bboxPx: { x0: 320, y0: 200, x1: 500, y1: 260 } },
  ];
  const engine: OcrEngine = { read: async () => readings, close: async () => {} };
  const words = await readScannedPage(engine, { width: 2480, height: 3509, pixels: new Uint8Array(0) }, 300);
  assert.equal(words.length, 2, 'no word is dropped, not even a unsure one');
  assert.equal(words[0]!.text, 'Tuesday');
  assert.equal(words[0]!.confidence, 0.96);
  assert.equal(words[1]!.confidence, 0.4);
  assert.ok(Math.abs(words[0]!.box.x - pxToPt(100, 300)) < 0.0001);
  assert.ok(Math.abs(words[0]!.box.y - pxToPt(200, 300)) < 0.0001);
  assert.ok(Math.abs(words[0]!.box.width - pxToPt(200, 300)) < 0.0001);
  assert.ok(Math.abs(words[0]!.box.height - pxToPt(60, 300)) < 0.0001);
  assert.ok(Math.abs(words[1]!.box.x - pxToPt(320, 300)) < 0.0001);
  assert.ok(Math.abs(words[1]!.box.width - pxToPt(180, 300)) < 0.0001);
});

/** One scanned page of the pair, read into words in points. */
async function readPage(engine: OcrEngine, name: string) {
  const bytes = new Uint8Array(readFileSync(new URL(name, PAIR)));
  const reader = await openPageReader(bytes, nodeEnvironment());
  try {
    const grey = await drawPageGrey(reader, 1, 300);
    assert.equal(grey.width, 2480, `${name}: the page is drawn 2480 pixels wide at 300 dpi`);
    assert.equal(grey.height, 3509, `${name}: the page is drawn 3509 pixels high at 300 dpi`);
    return await readScannedPage(engine, grey, 300);
  } finally {
    await reader.close();
  }
}

test('the real engine reads the scanned page: Tuesday on the old side, Thursday on the new side, every box inside the page', async () => {
  const engine = createNodeOcrEngine();
  try {
    const oldWords = await readPage(engine, 'old.pdf');
    const newWords = await readPage(engine, 'new.pdf');
    assert.ok(oldWords.length > 0, 'the old page gives words');
    assert.ok(newWords.length > 0, 'the new page gives words');
    assert.ok(oldWords.some((word) => word.text === 'Tuesday'), 'the old page has Tuesday');
    assert.ok(newWords.some((word) => word.text === 'Thursday'), 'the new page has Thursday');
    for (const word of [...oldWords, ...newWords]) {
      assert.ok(word.box.x >= 0 && word.box.y >= 0, `${word.text}: the box starts inside the page`);
      assert.ok(word.box.x + word.box.width <= PAGE_W + 1, `${word.text}: the box ends inside the page`);
      assert.ok(word.box.y + word.box.height <= PAGE_H + 1, `${word.text}: the box ends inside the page`);
      assert.ok(word.confidence >= 0 && word.confidence <= 1, `${word.text}: the confidence is 0 to 1`);
    }
  } finally {
    await engine.close();
  }
});

// ---------------------------------------------------------------- the reader (Stage 7 Part C, step C2a)

/** The scanned page of the answer key, as bytes. */
const scan = (name: string) => new Uint8Array(readFileSync(new URL(name, PAIR)));

/** The paragraphs of a PDF's story. */
const paragraphsOf = (doc: DocumentModel): readonly Paragraph[] => doc.story.filter((b): b is Paragraph => b.kind === 'paragraph');

test('a page with text of its own is never read: the engine is not called at all', async () => {
  const engine = fakeEngine([{ text: 'Tuesday', confidence0to100: 96, bboxPx: { x0: 0, y0: 0, x1: 10, y1: 10 } }]);
  const bytes = buildPdf({ pages: [{ texts: [{ text: 'Water to the east side of the village.', x: 72, y: 700 }] }] });
  const doc = await readPdf(bytes, 'digital.pdf', { ocr: engine });
  assert.equal(engine.calls, 0, 'the engine was called for a page with text');
  assert.equal(doc.story.length, 1);
  assert.equal(doc.story[0]!.placement.readFromScan, undefined);
  assert.deepEqual(doc.notCompared, []);
});

test('a page with no text at all is read, and its words become the page\'s text, marked as read from a scan', async () => {
  const engine = fakeEngine([
    { text: 'Notice', confidence0to100: 96, bboxPx: { x0: 300, y0: 300, x1: 500, y1: 350 } },
    { text: 'to', confidence0to100: 88, bboxPx: { x0: 520, y0: 300, x1: 570, y1: 350 } },
  ]);
  const doc = await readPdf(scan('old.pdf'), 'scan.pdf', { ocr: engine });
  assert.equal(engine.calls, 1, 'the scanned page was read once');
  assert.equal(doc.pages[0]!.scanned, true, 'the page has no text layer of its own');
  assert.deepEqual(doc.notCompared, [], 'the page was read, so there is nothing left out');
  const block = paragraphsOf(doc)[0]!;
  assert.equal(block.placement.readFromScan, true, 'the block says it was read from a scan');
  const runs = block.inlines.map((inline) => inline.kind === 'text' ? inline : undefined);
  assert.equal(runs.length, 2, 'one run per word');
  // The space between the words stands with the word that follows it, so the runs' texts
  // together are the line's text, as it is for a digital page.
  assert.deepEqual(runs.map((run) => run!.text), ['Notice', ' to']);
  assert.deepEqual(runs.map((run) => run!.confidence), [0.96, 0.88], 'every run carries its confidence');
  assert.ok(runs[0]!.box, 'every run carries its box');
  assert.equal(paragraphsOf(doc).map((b) => b.inlines.map((i) => i.kind === 'text' ? i.text : '').join('')).join(' '), 'Notice to');
});

test('the words of a scanned page sit where the digital text of the same page sits: the origin is the bottom left', async () => {
  // A digital page of the same size, with one line of text at a known place.
  const digital = await readPdfText(buildPdf({ pages: [{ texts: [{ text: 'Notice to residents', x: 72, y: 700, size: 12 }] }] }));
  const line = digital.pages[0]!.lines[0]!;
  assert.equal(line.x, 72, 'the digital line starts at x = 72');
  assert.equal(line.baseline, 700, 'the digital line\'s baseline is 700 points from the bottom');

  // The same word, read from a picture of a page of the same size: the reading gives its box in
  // pixels at 300 dpi, from the top left of the drawn page.
  const size = 12;
  const px = (points: number) => (points * 300) / 72; // points as pixels at 300 dpi
  const engine = fakeEngine([{
    text: 'Notice', confidence0to100: 96,
    bboxPx: {
      // The word's box in the page's own coordinates: x 72, its bottom on the baseline 700,
      // 40 points wide and 12 high. The reading gives it from the top left of the drawn page.
      x0: px(72), x1: px(72 + 40),
      y0: px(PAGE_H - 700), y1: px(PAGE_H - 700 + size),
    },
  }]);
  const doc = await readPdf(scan('old.pdf'), 'scan.pdf', { ocr: engine });
  const run = paragraphsOf(doc)[0]!.inlines[0]!;
  assert.ok(run.kind === 'text' && run.box, 'the run carries its box');
  assert.ok(Math.abs(run.box.x - line.x) < 0.01, `the box starts at x = ${run.box.x}, the digital line at ${line.x}`);
  assert.ok(Math.abs((run.box.y + run.box.height) - line.baseline) < 0.01,
    `the box ends at y = ${run.box.y + run.box.height}, the digital baseline at ${line.baseline}`);
});

test('one page is read at a time: the engine is never called while it is busy', async () => {
  let busy = false;
  const engine: OcrEngine = {
    read: async () => {
      assert.equal(busy, false, 'the engine was called while it was busy');
      busy = true;
      await new Promise((resolve) => setTimeout(resolve, 5));
      busy = false;
      return [];
    },
    close: async () => {},
  };
  const grey = { width: 10, height: 10, pixels: new Uint8Array(100) };
  await Promise.all([readScannedPage(engine, grey, 300), readScannedPage(engine, grey, 300)]);
});
