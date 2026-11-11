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

/** The scanned pair of the answer key: one word changed between two scans. */
const PAIR = new URL('../../../../../answer-key/pairs/pdf-09-scanned-text-edited/', import.meta.url);

/** The page size of the pair, in points. */
const PAGE_W = 595;
const PAGE_H = 842;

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
