// The page side of ocr-spike.mjs: the OCR worker (with its own worker inside it) and the files the
// user chose, as the app gets them (real disk-backed Files from an <input type=file>, set by Playwright).

import OcrWorker from './ocr.worker.ts?worker';

const scope = window as unknown as Record<string, unknown>;
scope.violations = [] as string[];
document.addEventListener('securitypolicyviolation', (e) => {
  (scope.violations as string[]).push(`${e.violatedDirective} ${e.blockedURI}`);
});

const worker = new OcrWorker();
let nextId = 0;

const chosen = (id: 'old' | 'new') => (document.getElementById(id) as HTMLInputElement).files![0]!;

/** Reads the pages of the chosen file (and, with a second file, of that one too) at a resolution. */
scope.ocr = async (options: { dpi: number; maxPages?: number; ocrAll?: boolean; both?: boolean }) => {
  const id = nextId++;
  const bytes = new Uint8Array(await chosen('old').arrayBuffer());
  const also = options.both ? { bytes: new Uint8Array(await chosen('new').arrayBuffer()), maxPages: options.maxPages } : undefined;
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent<{ id: number; ok: boolean; result: unknown }>) => {
      if (event.data.id !== id) return;
      worker.removeEventListener('message', onMessage);
      resolve(event.data.result);
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({
      id,
      bytes,
      dpi: options.dpi,
      maxPages: options.maxPages,
      assetBase: new URL('/pdfjs/', location.href).href,
      ocrAll: options.ocrAll,
      also,
    });
  });
};

scope.ready = true;
