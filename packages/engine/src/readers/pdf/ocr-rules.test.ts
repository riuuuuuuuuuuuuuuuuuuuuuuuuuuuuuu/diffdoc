// The reading's rules for a scanned page (Stage 7 Part D, step D1): the speck rule (decision
// 15), the drop of a word the reader is not sure of, after the layout (decision 16), the
// look-alike list (decision 19) and the page's text size (decision 18's cause).
//
// The tests here use a reading engine that gives the words it is told to give, so that every
// rule can be checked on its own: a word box of two pixels, a word read with 30 % confidence, a
// letter read as another one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSpeck, itemsOfWords, readScannedPage, type OcrEngine, type OcrReading, type OcrWord } from './ocr.ts';
import { readPdf } from './read.ts';
import { buildPdf } from './fixture.ts';
import { createNodeOcrEngine } from './ocr.node.ts';
import type { DocumentModel, Paragraph } from '../../model/document.ts';

/** The scanned pair of the answer key: one word changed between two scans. */
const PAIR = new URL('../../../../../answer-key/pairs/pdf-09-scanned-text-edited/', import.meta.url);

/** The page size of the pair, in points. */
const PAGE_W = 595;
const PAGE_H = 842;

/** A reading engine that gives the words it is told to give. */
const engineOf = (readings: readonly OcrReading[]): OcrEngine => ({ read: async () => [...readings], close: async () => {} });

/** The pixels at 300 dpi of a point. */
const px = (points: number) => (points * 300) / 72;

/** A word of a reading: its text, its confidence and its box in points. */
interface Word { readonly text: string; readonly confidence: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** A reading of the words, at 300 dpi. */
const readingOf = (words: readonly Word[]): OcrReading[] => words.map((word) => ({
  text: word.text,
  confidence0to100: word.confidence * 100,
  bboxPx: { x0: px(word.x), y0: px(word.y), x1: px(word.x + word.width), y1: px(word.y + word.height) },
}));

/** The paragraphs of a document's story. */
const paragraphsOf = (doc: DocumentModel): readonly Paragraph[] => doc.story.filter((b): b is Paragraph => b.kind === 'paragraph');

// ---------------------------------------------------------------- the speck rule (decision 15)

test('a speck is a mark of the scan: a 2 by 2 pixel colon is dropped', async () => {
  const colon: OcrReading = { text: ':', confidence0to100: 85, bboxPx: { x0: 100, y0: 100, x1: 102, y1: 102 } };
  assert.equal(isSpeck(colon), true, 'a 2 by 2 pixel mark with no letter or digit is a speck');
  const words = await readScannedPage(engineOf([colon]), { width: 10, height: 10, pixels: new Uint8Array(0) }, 300);
  assert.equal(words.length, 0, 'the speck is dropped before the layout');
});

test('a 2 by 2 pixel one is not a speck: a word with a digit is never dropped', async () => {
  const one: OcrReading = { text: '1', confidence0to100: 85, bboxPx: { x0: 100, y0: 100, x1: 102, y1: 102 } };
  assert.equal(isSpeck(one), false, 'a word with a digit is never a speck');
  const words = await readScannedPage(engineOf([one]), { width: 10, height: 10, pixels: new Uint8Array(0) }, 300);
  assert.equal(words.length, 1, 'the word is kept');
  assert.equal(words[0]!.text, '1');
});

test('a 40 by 3 pixel dash is not a speck: a wide mark is never dropped', async () => {
  const dash: OcrReading = { text: '-', confidence0to100: 0, bboxPx: { x0: 100, y0: 100, x1: 140, y1: 103 } };
  assert.equal(isSpeck(dash), false, 'a wide mark is not a speck');
  const words = await readScannedPage(engineOf([dash]), { width: 10, height: 10, pixels: new Uint8Array(0) }, 300);
  assert.equal(words.length, 1, 'the mark is kept');
  assert.equal(words[0]!.text, '-');
});

// ---------------------------------------------------------------- the drop after the layout (decision 16)

test('a word read with 30 % confidence is dropped after the layout, and its paragraph is not split', async () => {
  const words = readingOf([
    { text: 'Water', confidence: 0.96, x: 72, y: 684, width: 40, height: 10 },
    { text: 'to', confidence: 0.3, x: 116, y: 684, width: 12, height: 10 },
    { text: 'the', confidence: 0.96, x: 132, y: 684, width: 20, height: 10 },
    { text: 'village', confidence: 0.96, x: 72, y: 700, width: 45, height: 10 },
  ]);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engineOf(words) });
  const blocks = paragraphsOf(doc);
  assert.equal(blocks.length, 1, 'the dropped word does not split the paragraph');
  const runs = blocks[0]!.inlines.map((inline) => inline.kind === 'text' ? inline : undefined);
  assert.deepEqual(runs.map((run) => run!.text), ['Water', '', ' the', ' village'],
    'the dropped word keeps its place in the layout but is left out of the text');
  assert.equal(runs[1]!.dropped, true, 'the run says it was dropped');
  assert.equal(runs[1]!.confidence, 0.3, 'the run keeps its confidence');
  assert.ok(runs[1]!.box, 'the run keeps its box, so a change at that place can be marked "Unsure"');
  assert.equal(runs[0]!.dropped, undefined, 'a word the reader is sure of is not dropped');
});

test('a word read with 40 % confidence is kept: the cut-off is under 40 %', async () => {
  const words = readingOf([
    { text: 'Water', confidence: 0.96, x: 72, y: 684, width: 40, height: 10 },
    { text: 'to', confidence: 0.4, x: 116, y: 684, width: 12, height: 10 },
  ]);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engineOf(words) });
  const runs = paragraphsOf(doc)[0]!.inlines.map((inline) => inline.kind === 'text' ? inline : undefined);
  assert.deepEqual(runs.map((run) => run!.text), ['Water', ' to']);
  assert.equal(runs[1]!.dropped, undefined, 'a word read with 40 % is kept');
});

// ---------------------------------------------------------------- the page's size (decision 18's cause)

test('one tall word box does not move the size of a scanned page', () => {
  const word = (text: string, height: number): OcrWord => ({ text, confidence: 0.96, box: { x: 0, y: 0, width: 20, height } });
  const line = [word('The', 9), word('deck', 9), word('surface', 9), word('was', 9), word('walked', 9)];
  const without = itemsOfWords([word('Deck', 12), ...line], PAGE_H);
  const withOutlier = itemsOfWords([word('Deck', 12), ...line, word('walked', 16)], PAGE_H);
  assert.equal(without[0]!.size, withOutlier[0]!.size, 'the size is the same with and without the tall box');
});

test('the size of a scanned page is the same on both sides of a pair', () => {
  // The words of one line of `pdf-30` page 1, as the two sides read them: the old side reads
  // "walked" with a box 68 pixels high, the new side with a box 37 pixels high.
  const words = (walked: number): OcrWord[] => [
    { text: 'The', confidence: 0.96, box: { x: 71, y: 690, width: 20, height: 9 } },
    { text: 'deck', confidence: 0.96, box: { x: 95, y: 690, width: 20, height: 9 } },
    { text: 'surface', confidence: 0.96, box: { x: 120, y: 690, width: 20, height: 9 } },
    { text: 'was', confidence: 0.96, box: { x: 145, y: 690, width: 20, height: 9 } },
    { text: 'walked', confidence: 0.96, box: { x: 170, y: 690, width: 35, height: walked } },
  ];
  const old = itemsOfWords(words(16.32), PAGE_H)[0]!.size;
  const newSide = itemsOfWords(words(8.88), PAGE_H)[0]!.size;
  assert.equal(old, newSide, 'the tall box does not make the two sides differ');
});

// ---------------------------------------------------------------- the turned page (decision 21)
/** A reading engine that counts its readings and gives the words it is told to give. */
const counting = (readings: readonly (readonly OcrReading[])[], calls: number[]): OcrEngine => ({
  read: async () => {
    const at = calls.length;
    calls.push(at);
    return [...(readings[at] ?? readings[readings.length - 1] ?? [])];
  },
  close: async () => {},
});

/** The words of a reading: one word, with the confidence and the box. */
const oneWord = (text: string, confidence: number): OcrReading[] => [
  { text, confidence0to100: confidence, bboxPx: { x0: 300, y0: 300, x1: 500, y1: 350 } },
];

test('a page the reader is sure of is read once only', async () => {
  const calls: number[] = [];
  const engine = counting([oneWord('Water', 95)], calls);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engine });
  assert.equal(calls.length, 1, 'the page was read once');
  assert.equal(paragraphsOf(doc)[0]!.inlines.map((i) => i.kind === 'text' ? i.text : '').join(''), 'Water');
});

test('a page the reader is unsure of is read again turned, and the best reading wins', async () => {
  const calls: number[] = [];
  // The first reading (the page as it lies) is the unsure one; the readings of the turned
  // page are the sure ones.
  const engine = counting([oneWord('sideways', 47), oneWord('Water', 96), oneWord('Water', 96), oneWord('Water', 96)], calls);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engine });
  assert.equal(calls.length, 4, 'the page was read as it lies and turned 90, 180 and 270 degrees');
  assert.equal(paragraphsOf(doc)[0]!.inlines.map((i) => i.kind === 'text' ? i.text : '').join(''), 'Water',
    'the reading with the best median wins');
});

test('the real engine reads a page that was turned in the orientation that reads best', async () => {
  // The new side of `pdf-29`: the same scan turned 90 degrees. Read as it lies the reader is
  // not sure of it (a median of 47), so it is read again turned, and the reading that reads
  // best (the median of 96) is the one the page gets.
  const turned = new URL('../../../../../answer-key/pairs/pdf-29-scanned-page-turned/', import.meta.url);
  const bytes = new Uint8Array(readFileSync(new URL('new.pdf', turned)));
  const engine = createNodeOcrEngine();
  try {
    const doc = await readPdf(bytes, 'scan.pdf', { ocr: engine });
    const text = paragraphsOf(doc).map((b) => b.inlines.map((i) => i.kind === 'text' ? i.text : '').join('')).join(' ');
    assert.ok(text.includes('Thursday'), `the page is read upright: ${JSON.stringify(text.slice(0, 60))}`);
    assert.ok(!text.includes('sideways'), 'the reading as it lies is not used');
  } finally {
    await engine.close();
  }
});

// ---------------------------------------------------------------- the lines of a scan (decision 165)

/** A line of words of a reading: each word as wide as its text, 9 points high, at the given top. */
const lineOf = (text: string, top: number): Word[] => {
  let x = 72;
  return text.split(' ').map((word) => {
    const one = { text: word, confidence: 0.96, x, y: top, width: Math.max(8, word.length * 5), height: 9 };
    x += one.width + 4;
    return one;
  });
};

test('a scanned page: a line that ends without a full stop and a next line in lower case are one paragraph', async () => {
  // The step of a scan says nothing: the reader gives the height of the ink, not the size of the
  // font, so the 20 points between these two lines look like a paragraph gap. The words say the
  // line above runs on, so it is one paragraph (decision 165).
  const words = readingOf([
    ...lineOf('The deck surface was walked from the north end to the south end and checked for', 300),
    ...lineOf('cracks.', 320),
  ]);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engineOf(words) });
  const paragraphs = paragraphsOf(doc);
  assert.equal(paragraphs.length, 1, 'the two lines are one paragraph');
  assert.equal(paragraphs[0]!.inlines.map((i) => i.kind === 'text' ? i.text : '').join(''),
    'The deck surface was walked from the north end to the south end and checked for cracks.');
});

test('a scanned page: a line that ends with a full stop and a next line in lower case are two paragraphs', async () => {
  const words = readingOf([
    ...lineOf('The deck surface was walked from the north end to the south end.', 300),
    ...lineOf('cracks were found.', 320),
  ]);
  const bytes = new Uint8Array(readFileSync(new URL('old.pdf', PAIR)));
  const doc = await readPdf(bytes, 'scan.pdf', { ocr: engineOf(words) });
  assert.equal(paragraphsOf(doc).length, 2, 'the full stop ends the paragraph');
});

test('a digital page is unchanged: the gap still decides, and the words do not (decision 165)', async () => {
  const digital = buildPdf({ pages: [{ texts: [
    { text: 'The deck surface was walked from the north end to the south end and checked for', x: 72, y: 700 },
    { text: 'cracks.', x: 72, y: 670 },
  ] }] });
  const doc = await readPdf(digital, 'digital.pdf');
  const paragraphs = paragraphsOf(doc);
  assert.equal(paragraphs.length, 2, 'the gap between the two lines is a paragraph gap, as before');
  assert.equal(paragraphs[1]!.inlines.map((i) => i.kind === 'text' ? i.text : '').join(''), 'cracks.');
});
