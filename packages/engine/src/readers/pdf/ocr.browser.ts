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
import { LoadFailure, noteLoadFailure } from '../../model/load.ts';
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
    worker ??= makeWorker(base);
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

/**
 * The engine of the browser, made once.
 *
 * The file the worker starts with is fetched first: if it does not arrive, the failure is ours to
 * say - the network is the problem and not the user's file - and no worker of ours starts and dies
 * of it (Stage 10 Part B, decision 186). The engine's own errors (its core, its model) are caught
 * the same way, so the comparison ends in the clear message and the worker does not die of it.
 */
async function makeWorker(base: string): Promise<TesseractWorker> {
  await checkEngineFile(`${base}worker.min.js`);
  let ready = false;
  return new Promise<TesseractWorker>((resolve, reject) => {
    createWorker('eng', 1, {
      // Our own files, never a CDN (decision 1).
      workerPath: `${base}worker.min.js`,
      corePath: base,
      langPath: base,
      logger: () => {},
      // A file of ours could not be loaded: the network is the problem, and the promise says so.
      // A failure after the engine is ready is not a load failure: it is the reading that failed.
      errorHandler: (error: unknown) => {
        if (ready) return;
        noteLoadFailure();
        reject(new LoadFailure(`The reading engine could not be loaded: ${error instanceof Error ? error.message : String(error)}`));
      },
    }).then((made) => { ready = true; resolve(made); }, (error: unknown) => {
      noteLoadFailure();
      reject(new LoadFailure(`The reading engine could not be loaded: ${error instanceof Error ? error.message : String(error)}`));
    });
  });
}

/**
 * Fetches one file of ours to see that it arrives: the network, and not the user's file. The
 * request asks for the first byte only, so a big file is not downloaded twice.
 */
async function checkEngineFile(url: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Range: 'bytes=0-0' } });
  } catch (error) {
    noteLoadFailure();
    throw new LoadFailure(`The reading engine's file could not be fetched: ${url}`);
  }
  if (!response.ok) {
    noteLoadFailure();
    throw new LoadFailure(`The reading engine's file: ${url} gave HTTP ${response.status}`);
  }
}
