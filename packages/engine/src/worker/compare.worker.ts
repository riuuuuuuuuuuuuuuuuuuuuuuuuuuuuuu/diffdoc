// Worker entry point. In the web app (Vite), create it with
//   import EngineWorker from '@diffdoc/engine/worker?worker';
//   const client = new ComparisonWorker(() => new EngineWorker());
// and talk to it only through ComparisonWorker (client.ts).

import { handleRequest, type PagePorts } from './handler.ts';
import { browserEnvironment } from '../readers/pdf/pages.ts';
import { inThreadPort, workerPort, type PageWorkerLike, type ReadScan } from '../readers/pdf/pagePool.ts';
import { createBrowserOcrEngine } from '../readers/pdf/ocr.browser.ts';
import { watchLoads } from './watchLoads.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

// The files this worker loads are watched, so a file of ours that does not arrive is told from a
// file of the user's that cannot be read (Stage 10 Part B, decision 186).
watchLoads(self as unknown as { fetch: typeof fetch });

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
};

// The worker is alive and its module has run: a failure after this is the engine breaking, and a
// failure before it is a file of ours that did not arrive (Stage 10 Part B, decision 186).
scope.postMessage({ type: 'ready' });

// PDF pages are read by page workers started from this worker (decision 144). They end with it, so
// terminating this worker (Cancel, client.ts) stops them too. A browser that cannot start a worker
// from a worker reads the pages here instead.
const pagePorts: PagePorts = (assetBase) => (readScan?: ReadScan) => (typeof Worker === 'function'
  ? workerPort(new Worker(new URL('./pages.worker.ts', import.meta.url), { type: 'module' }) as unknown as PageWorkerLike, assetBase, readScan)
  : inThreadPort(browserEnvironment(assetBase), readScan));

scope.onmessage = (event) => {
  // The reading engine of scanned pages (Stage 7 Part C2b): one engine for the whole pool, and its
  // files are fetched only when the first scanned page is found. The pool lets it go when the pages
  // are read, and when the run is cancelled.
  const ocr = createBrowserOcrEngine();
  void handleRequest(event.data, (message, transfer) => scope.postMessage(message, transfer ?? []), undefined, pagePorts, browserEnvironment, ocr);
};
