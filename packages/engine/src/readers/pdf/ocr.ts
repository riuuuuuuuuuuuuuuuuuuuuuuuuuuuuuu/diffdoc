// The reading of a scanned page (Stage 7 Part C): the words of a page that has no text of its
// own, their confidences and their boxes (step C1), and the way they become the layout
// code's items (step C2a).
//
// The reading engine is passed in (the way the Node SVG drawer of Stage 6 is passed in), so
// this file never imports tesseract.js and never knows where the engine comes from. The Node
// engine is readers/pdf/ocr.node.ts; the browser's own comes later (Part E).
//
// The boxes the engine gives are in pixels, at the resolution the page was drawn at; the
// layout code of the engine works in points, so every box is turned into points here
// (x 72 / dpi). A speck of the scan is dropped here, before the layout (Part D, decision 15);
// a word the reader is not sure of is dropped after the layout, in layout.ts (decision 16).

import type { Box } from '../../model/file.ts';
import type { Item } from './read.ts';

/** The resolution a scanned page is drawn at and read in (decision 9: 300 dpi, in grey). */
export const OCR_DPI = 300;

/**
 * A speck is a mark of the scan, not a word (decision 15). Its box is under this many pixels
 * high and under this many pixels wide at 300 dpi, and it has no letter or digit. A word
 * with a letter or a digit is never dropped as a speck, and a wide mark (a dash, a minus
 * sign) is never dropped as one. Measured on the seven scanned pairs: 26 of the 30 specks
 * are caught and none of the 689 real words is dropped.
 */
export const SPECK_MAX_PX = 8;

/** One word read from a scan. */
export interface OcrWord {
  /** The word as it was read. */
  readonly text: string;
  /** How sure the engine is: 0 (not sure at all) to 1 (certain). */
  readonly confidence: number;
  /** The word's box on the page, in PDF points, from the page's top left. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** One word as the engine gives it: its text, its confidence (0 to 100) and its box in pixels. */
export interface OcrReading {
  readonly text: string;
  readonly confidence0to100: number;
  readonly bboxPx: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
}

/** A page of grey pixels: 8 bits a pixel, row by row, 0 black and 255 white. */
export interface GreyImage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

/** The reading engine: it reads a page of grey pixels and gives the words it found. */
export interface OcrEngine {
  read(grey: GreyImage): Promise<OcrReading[]>;
  /** Ends the reading and lets the engine go. */
  close(): Promise<void>;
}

/**
 * Reads a picture of a scanned page (Stage 7 Part C2b): the pool's one engine, which reads one
 * page at a time. In a page worker it is the way to ask the pool to read the picture.
 */
export type ReadScan = (grey: GreyImage) => Promise<OcrReading[]>;

/** A length in pixels at `dpi` as points (1/72 inch): x 72 / dpi. */
export function pxToPt(px: number, dpi: number): number {
  return (px * 72) / dpi;
}

/**
 * The engine's turn: the page being read waits for the page before it (decision 9: one engine
 * at a time, so two pages are never read at once). One chain per engine.
 */
const turns = new WeakMap<OcrEngine, Promise<void>>();

/**
 * The engine's reading, with the other pages waiting their turn. The reading itself is the
 * engine's; only the turn is ours.
 */
export function oneReadingAtATime(engine: OcrEngine, grey: GreyImage): Promise<OcrReading[]> {
  const before = turns.get(engine) ?? Promise.resolve();
  let release = () => {};
  const mine = new Promise<void>((resolve) => { release = resolve; });
  turns.set(engine, before.then(() => mine, () => mine));
  return before.then(() => engine.read(grey)).finally(() => release());
}

/**
 * The words of a reading, in points. Every word the engine gives comes back, with its
 * confidence turned into 0 to 1 and its box turned into points. The specks are dropped here,
 * before the layout (decision 15); a word the reader is not sure of is dropped after the
 * layout (decision 16), in layout.ts.
 */
export function wordsOfReadings(readings: readonly OcrReading[], dpi: number): OcrWord[] {
  return readings.filter((reading) => !isSpeck(reading)).map((reading) => ({
    text: reading.text,
    confidence: reading.confidence0to100 / 100,
    box: {
      x: pxToPt(reading.bboxPx.x0, dpi),
      y: pxToPt(reading.bboxPx.y0, dpi),
      width: pxToPt(reading.bboxPx.x1 - reading.bboxPx.x0, dpi),
      height: pxToPt(reading.bboxPx.y1 - reading.bboxPx.y0, dpi),
    },
  }));
}

/**
 * Whether a word the reader gave is a speck: a mark of the scan, not a word (decision 15).
 * Its box is under 8 pixels high and under 8 pixels wide at 300 dpi, and it has no letter or
 * digit. A confidence cannot tell a speck from a word (they are read with 0 to 96 %), but a
 * size can.
 */
export function isSpeck(reading: OcrReading): boolean {
  const { x0, y0, x1, y1 } = reading.bboxPx;
  if (x1 - x0 >= SPECK_MAX_PX || y1 - y0 >= SPECK_MAX_PX) return false;
  return !/[\p{L}\p{N}]/u.test(reading.text);
}

/**
 * The words of a scanned page, in points. Every word the engine gives comes back, with its
 * confidence turned into 0 to 1 and its box turned into points. The specks are dropped here,
 * before the layout (decision 15); a word the reader is not sure of is dropped after the
 * layout (decision 16), in layout.ts.
 */
export async function readScannedPage(engine: OcrEngine, grey: GreyImage, dpi: number): Promise<OcrWord[]> {
  return wordsOfReadings(await oneReadingAtATime(engine, grey), dpi);
}

/**
 * The median confidence under which a page is read again turned (decision 21): a page the
 * reader is sure of has a median of 95 or so; a page read upside down has one around 47.
 */
export const UNSURE_MEDIAN = 0.7;

/** A scanned page drawn for the reading: its grey picture and the height of that picture, in points. */
export interface ScannedDrawing {
  readonly grey: GreyImage;
  /** The height of the picture the words were read from: the layout turns them over in it. */
  readonly height: number;
}

/**
 * The words of a scanned page, read as it lies and, when the reader is unsure of it, turned
 * (decision 21): the page is read again turned 90, 180 and 270 degrees, and the reading with
 * the best median wins.
 *
 * The drawing and the reading are given, so the same rule is used wherever the reading runs:
 * in Node (the answer key) the page is drawn and read in the same thread, and in the browser
 * (Stage 7 Part C2b) the page worker draws the page and the pool reads it, one page at a time.
 *
 * The words keep the place they have in the picture they were read from: a page read turned is
 * laid out as it was read, upright, and not as the picture is stored.
 */
export async function wordsOfScannedPage(
  storedHeight: number,
  draw: (turn: number) => Promise<ScannedDrawing>,
  read: (grey: GreyImage) => Promise<OcrReading[]>,
): Promise<{ readonly words: OcrWord[]; readonly height: number }> {
  const one = async (turn: number): Promise<{ words: OcrWord[]; height: number }> => {
    const drawn = await draw(turn);
    const words = wordsOfReadings(await read(drawn.grey), OCR_DPI);
    return { words, height: drawn.height };
  };
  const first = await one(0);
  if (medianConfidence(first.words) >= UNSURE_MEDIAN) return first;
  let best = first;
  for (const turn of [90, 180, 270]) {
    const other = await one(turn);
    if (medianConfidence(other.words) > medianConfidence(best.words)) best = other;
  }
  return best;
}

/**
 * A word's box in the page's own coordinates: points, the origin at the page's bottom left
 * corner, y up, as the digital PDF text's positions are (read.ts's Item). The reading gives
 * the box from the top left of the drawn page, so it is turned over here.
 */
export function boxInPageCoordinates(box: OcrWord['box'], pageHeight: number): Box {
  return { x: box.x, y: pageHeight - box.y - box.height, width: box.width, height: box.height };
}

/**
 * The words of a page in the lines they sit on. A reading gives the ink box of every word,
 * and the words of a line do not sit on one baseline: a word with a descender ends lower than
 * one without, and a word without an ascender starts lower. The words are therefore gathered
 * by how their boxes lie on the page first, and the layout code is given words that share a
 * baseline, as the digital text of a PDF does.
 *
 * Only the vertical place is used: two columns of a page are one band of words here, and the
 * layout code splits them at the gutter, as it does for a digital page.
 */
function linesOfWords(words: readonly OcrWord[]): OcrWord[][] {
  const placed = words.map((word) => ({ word, top: word.box.y, bottom: word.box.y + word.box.height }));
  const sorted = [...placed].sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom) || a.top - b.top);
  const lines: { words: typeof placed; top: number; bottom: number }[] = [];
  for (const entry of sorted) {
    let best: (typeof lines)[number] | undefined;
    let bestOverlap = 0;
    for (const line of lines) {
      const overlap = Math.min(line.bottom, entry.bottom) - Math.max(line.top, entry.top);
      if (overlap > bestOverlap) { bestOverlap = overlap; best = line; }
    }
    const height = Math.min(entry.bottom - entry.top, best ? best.bottom - best.top : 0);
    // The word joins the line it lies on when their boxes share more than half of its height.
    if (best && bestOverlap > 0.5 * height) {
      best.words.push(entry);
      best.top = Math.min(best.top, entry.top);
      best.bottom = Math.max(best.bottom, entry.bottom);
    } else {
      lines.push({ words: [entry], top: entry.top, bottom: entry.bottom });
    }
  }
  return lines.sort((a, b) => a.top - b.top).map((line) => line.words.map((entry) => entry.word));
}

/**
 * The middle number of a list of numbers.
 */
const medianOf = (values: readonly number[]): number | undefined => {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

/**
 * The median confidence of the words the reader gave (Stage 7 Part D, decision 21): 0 to 1.
 * A page the reader is sure of has a median of 95 or so; a page read upside down has one
 * around 47.
 */
export function medianConfidence(words: readonly OcrWord[]): number {
  return medianOf(words.map((word) => word.confidence)) ?? 0;
}

/**
 * A word box much taller than the other words of its line is not that word's height: it is the
 * reader's box of a mark of the scan, or of a word it read badly (measured on `pdf-30` page 1:
 * the word "walked" is read with a box 68 pixels high on one side and 37 on the other, and
 * "checked" with a box 54 pixels high on both). Such a box is left out of the line's height.
 */
const OUTLIER = 1.4;

/**
 * The height of the tallest word of a line of a scanned page, the boxes that are outliers left
 * out. A line of text is about as tall as the font it is written in, which is what the layout's
 * thresholds are shares of.
 */
function tallestWordOf(line: readonly OcrWord[]): number {
  if (!line.length) return 0;
  const heights = line.map((word) => word.box.height).sort((a, b) => a - b);
  const middle = heights[Math.floor(heights.length / 2)]!;
  const kept = line.filter((word) => word.box.height <= middle * OUTLIER);
  return Math.max(...(kept.length ? kept : line).map((word) => word.box.height));
}

/**
 * The words of a scanned page as the layout code's items: the same convention as the digital
 * text of a PDF (points, the origin at the page's bottom left corner, y up), so the lines and
 * the paragraphs are found by the same code and with the same thresholds. Each item carries
 * the word's box and its confidence.
 *
 * Every word of a line gets the line's baseline, and every word of the page gets the page's
 * size: the size of a digital page's text is the font size, and a reading knows no font size,
 * only the height of the ink. The page's size is the **median of the heights of its lines'
 * tallest words** (decision 18's cause: one tall word box must not move the size, or the two
 * sides of a pair get different sizes and the layout's thresholds, which scale with the size,
 * split the paragraphs differently).
 */
export function itemsOfWords(words: readonly OcrWord[], pageHeight: number): Item[] {
  const lines = linesOfWords(words);
  const size = medianOf(lines.map((line) => tallestWordOf(line))) ?? 12;
  const items: Item[] = [];
  for (const line of lines) {
    // The baseline of the line: where most of its words end.
    const baseline = medianOf(line.map((word) => word.box.y + word.box.height)) ?? 0;
    for (const word of line) {
      const box = boxInPageCoordinates(word.box, pageHeight);
      items.push({
        text: word.text,
        x: box.x,
        y: pageHeight - baseline, // the baseline, in the page's own coordinates
        width: box.width,
        size,
        box,
        confidence: word.confidence,
      });
    }
  }
  return items;
}
