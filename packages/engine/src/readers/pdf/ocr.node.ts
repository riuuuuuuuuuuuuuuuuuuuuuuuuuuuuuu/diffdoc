// Node only: the reading engine from tesseract.js (Stage 7 Part C, step C1). The answer key
// runs in Node, where there is no <img> and no worker of the site, so the reading is done here.
//
// The English model is read from the cache folder of the answer key
// (answer-key/.cache/ocr/, fetched by scripts/fetch-ocr-model.mjs), never from a CDN, and the
// licence that comes with the model sits next to it.
//
// One worker at a time (decision 9): the module keeps one tesseract worker and hands it to
// every caller, so a reading never starts a second one while the first is alive. close() ends
// that worker; the next reading makes a new one.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encode } from 'fast-png';
import { createWorker } from 'tesseract.js';
import type { GreyImage, OcrEngine, OcrReading } from './ocr.ts';

/** Where the model is: the cache folder of the answer key (the repo's root, five levels up). */
const MODEL_DIR = fileURLToPath(new URL('../../../../../answer-key/.cache/ocr/', import.meta.url));
const MODEL_FILE = `${MODEL_DIR}eng.traineddata.gz`;

type TesseractWorker = Awaited<ReturnType<typeof createWorker>>;

/** The one worker of this process, made when it is first needed. */
let worker: Promise<TesseractWorker> | undefined;

async function theWorker(): Promise<TesseractWorker> {
  if (!existsSync(MODEL_FILE)) {
    throw new Error(`The English OCR model is missing (${MODEL_FILE}): run "node scripts/fetch-ocr-model.mjs" first.`);
  }
  worker ??= createWorker('eng', 1, {
    langPath: MODEL_DIR,
    cacheMethod: 'none', // the model is read from the cache folder, nothing is written anywhere
    logger: () => {},
  });
  return worker;
}

/**
 * The reading engine of Node: tesseract.js reads the grey page as a PNG and gives every word
 * with its confidence (0 to 100) and its box in pixels.
 */
export function createNodeOcrEngine(): OcrEngine {
  return {
    read: async (grey: GreyImage): Promise<OcrReading[]> => {
      const png = encode({ width: grey.width, height: grey.height, data: grey.pixels, channels: 1, depth: 8 }, { zlib: { level: 1 } });
      const { data } = await (await theWorker()).recognize(Buffer.from(png.buffer, png.byteOffset, png.byteLength), {}, { blocks: true, text: true });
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
