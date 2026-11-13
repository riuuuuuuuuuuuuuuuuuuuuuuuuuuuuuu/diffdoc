// The reading engine of the browser (Stage 7 Part C2b): tesseract.js, with the
// engine's files served from our own site under /tesseract/ (PRV-2, decision 1).
// Nothing is fetched from a CDN: tesseract.js's own defaults point at jsDelivr,
// so the three paths are ours.
//
// The engine is made when the first scanned page is found, not before: a user who
// compares two digital PDFs never downloads the core (3.9 MB) or the English model
// (10.9 MB). The files stay in the browser's own cache, so the next comparison
// starts the engine faster.
//
// One engine at a time (decision 9): the pool asks for one reading at a time, and
// this engine reads one page at a time. close() ends the worker and lets it go.

import { encode } from 'fast-png';
import { createWorker } from 'tesseract.js';
import type { GreyImage, OcrEngine, OcrReading } from './ocr.ts';

type TesseractWorker = Awaited<ReturnType<typeof createWorker>>;

/** Where our own site serves the OCR files: the site's /tesseract/ folder. */
export function tesseractBase(): string {
  return new URL('/tesseract/', self.location.href).href;
}

/** The grey page as a PNG, which is what tesseract.js reads. */
function greyPng(grey: GreyImage): Uint8Array {
  return encode({ width: grey.width, height: grey.height, data: grey.pixels, channels: 1, depth: 8 }, { zlib: { level: 1 } });
}

/**
 * The reading engine of the browser. The tesseract worker is made when the first
 * page is read, so the files are fetched only when a scanned page is found.
 */
export function createBrowserOcrEngine(base: string = tesseractBase()): OcrEngine {
  let worker: Promise<TesseractWorker> | undefined;
  const theWorker = (): Promise<TesseractWorker> => {
    worker ??= createWorker('eng', 1, {
      // Our own files, never a CDN (decision 1).
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: base,
      logger: () => {},
      errorHandler: (error: unknown) => { throw error; },
    });
    return worker;
  };
  return {
    read: async (grey: GreyImage): Promise<OcrReading[]> => {
      // The bytes of the PNG, as tesseract.js's browser worker reads them (no Buffer: this runs in a browser).
      const png = greyPng(grey);
      const { data } = await (await theWorker()).recognize(png, {}, { blocks: true, text: true });
      const readings: OcrReading[] = [];
      for (const block of data.blocks ?? []) {
        for (const paragraph of block.paragraphs) {
          for (const line of paragraph.lines) {
            for (const word of line.words) {
              readings.push({
                text: word.text,
                confidence0to100: word.confidence,
                bboxPx: { x0: word.bbox.x0, y0: word.bbox.y0, x1: word.bbox.x1, y1: word.bbox.y1 },
              });
            }
          }
        }
      }
      return readings;
    },
    close: async () => {
      const made = worker;
      worker = undefined;
      if (made) await (await made).terminate();
    },
  };
}
