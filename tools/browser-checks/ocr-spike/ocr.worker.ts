// The OCR spike worker (Stage 7 Part B): the reading engine inside a worker of the page, under the
// site's own Content-Security-Policy (the header of this script's response), with the OCR engine's
// files served from our own origin. Nothing here is engine code: the spike only measures what the
// reading costs and whether it runs at all.
//
// One engine at a time (decision 9): the worker keeps one tesseract.js worker for the whole run and
// reads the pages one after the other, so only one core and one model are in memory.

import { encode } from 'fast-png';
import { createWorker } from 'tesseract.js';
import { browserEnvironment, openPageReader } from '../../../packages/engine/src/readers/pdf/pages.ts';

export interface OcrRequest {
  readonly id: number;
  /** The PDF's bytes. */
  readonly bytes: Uint8Array;
  /** The resolution the pages are drawn at. */
  readonly dpi: number;
  /** How many pages to read at most. */
  readonly maxPages?: number;
  /** Where pdf.js finds its fonts and fallbacks. */
  readonly assetBase: string;
  /** Read every page, not only the ones without text. */
  readonly ocrAll?: boolean;
  /** Read the pages of a second file after the first, the way a pair is compared. */
  readonly also?: { readonly bytes: Uint8Array; readonly maxPages?: number };
}

export interface OcrPageResult {
  readonly page: number;
  readonly skipped?: 'text';
  readonly drawMs: number;
  readonly ocrMs: number;
  readonly words: number;
  readonly meanWordConfidence: number;
  readonly chars: number;
  readonly text: string;
}

export interface OcrResult {
  readonly engineMs: number;
  readonly pages: readonly OcrPageResult[];
  readonly totalMs: number;
  /** What the policy allows in this worker. */
  readonly probe?: Record<string, string>;
  readonly error?: string;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<OcrRequest>) => void) | null;
  postMessage(message: unknown): void;
};

/** The OCR engine, made once and kept for the whole run (decision 9). */
let engine: Awaited<ReturnType<typeof createWorker>> | undefined;

/** Where the engine's files are: our own origin (PRV-2). */
const options = () => ({
  workerPath: new URL('/tesseract/worker.min.js', self.location.href).href,
  corePath: new URL('/tesseract/', self.location.href).href,
  langPath: new URL('/tesseract/', self.location.href).href,
  logger: () => {},
  errorHandler: (error: unknown) => { throw error; },
});

async function makeEngine(): Promise<Awaited<ReturnType<typeof createWorker>>> {
  const worker = await createWorker('eng', 1, options());
  return worker;
}

/** The page drawn in grey, as a PNG the engine can read. */
function greyPng(raster: { width: number; height: number; data: Uint8ClampedArray }): Uint8Array {
  const grey = new Uint8Array(raster.width * raster.height);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4) {
    grey[i] = (raster.data[p]! * 77 + raster.data[p + 1]! * 150 + raster.data[p + 2]! * 29) >> 8;
  }
  return encode({ width: raster.width, height: raster.height, data: grey, channels: 1, depth: 8 }, { zlib: { level: 1 } });
}

/** The words of a reading, with their confidences. */
function wordsOf(data: { blocks?: unknown }): { words: number; confidence: number } {
  const blocks = (data.blocks ?? []) as { paragraphs?: { lines?: { words?: { confidence?: number }[] }[] }[] }[];
  let words = 0;
  let sum = 0;
  for (const block of blocks) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          words += 1;
          sum += word.confidence ?? 0;
        }
      }
    }
  }
  return { words, confidence: words ? sum / words : 0 };
}

async function readFile(bytes: Uint8Array, dpi: number, maxPages: number, ocrAll: boolean, assetBase: string): Promise<OcrPageResult[]> {
  const reader = await openPageReader(bytes, browserEnvironment(assetBase));
  const pages: OcrPageResult[] = [];
  try {
    const last = Math.min(reader.pageCount, maxPages);
    for (let number = 1; number <= last; number++) {
      const read = await reader.read(number);
      if (!ocrAll && read.items.length > 0) {
        pages.push({ page: number, skipped: 'text', drawMs: 0, ocrMs: 0, words: 0, meanWordConfidence: 0, chars: 0, text: '' });
        continue;
      }
      const drawStart = performance.now();
      const raster = await reader.draw(number, dpi / 72);
      const png = greyPng(raster);
      const drawMs = performance.now() - drawStart;
      const ocrStart = performance.now();
      const { data } = await engine!.recognize(png, {}, { text: true, blocks: true });
      const ocrMs = performance.now() - ocrStart;
      const { words, confidence } = wordsOf(data as { blocks?: unknown });
      pages.push({ page: number, drawMs, ocrMs, words, meanWordConfidence: confidence, chars: (data.text ?? '').length, text: (data.text ?? '').slice(0, 400) });
    }
  } finally {
    await reader.close();
  }
  return pages;
}

/** What the policy allows in this worker: WebAssembly yes, eval no. */
async function probe(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try { (0, eval)('1'); out.eval = 'allowed'; } catch (error) { out.eval = error instanceof Error ? error.name : String(error); }
  try { new Function('return 1'); out.function = 'allowed'; } catch (error) { out.function = error instanceof Error ? error.name : String(error); }
  try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = 'compiled'; } catch (error) { out.wasm = error instanceof Error ? error.name : String(error); }
  return out;
}

scope.onmessage = async (event: MessageEvent<OcrRequest>) => {
  const request = event.data;
  const started = performance.now();
  try {
    const engineStart = performance.now();
    engine = engine ?? await makeEngine();
    const engineMs = performance.now() - engineStart;
    const pages = await readFile(request.bytes, request.dpi, request.maxPages ?? 1000, request.ocrAll ?? false, request.assetBase);
    if (request.also) {
      pages.push(...await readFile(request.also.bytes, request.dpi, request.also.maxPages ?? 1000, request.ocrAll ?? false, request.assetBase));
    }
    const result: OcrResult = { engineMs, pages, totalMs: performance.now() - started, probe: await probe() };
    scope.postMessage({ id: request.id, ok: true, result });
  } catch (error) {
    const result: OcrResult = {
      engineMs: 0,
      pages: [],
      totalMs: performance.now() - started,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    };
    scope.postMessage({ id: request.id, ok: true, result });
  }
};
