// A page worker (Stage 6 Part C1, SPEC Stage 6 decision 144). The comparison
// worker starts 1 to 4 of these to read the pages of a PDF pair
// (readers/pdf/pagePool.ts); each opens the files it is given and reads the
// pages it is asked for. Its policy comes from its own script's HTTP header
// (decision 140), like the comparison worker's.

import { browserEnvironment } from '../readers/pdf/pages.ts';
import { servePageWorker, type FromPageWorker, type ToPageWorker } from '../readers/pdf/pagePool.ts';
import { watchLoads } from './watchLoads.ts';

// The files this worker loads are watched: pdf.js fetches the standard fonts itself, and a file
// of ours that does not arrive is told from a file of the user's that cannot be read
// (Stage 10 Part B, decision 186).
watchLoads(self as unknown as { fetch: typeof fetch });

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToPageWorker>) => void) | null;
  postMessage(message: FromPageWorker, transfer?: Transferable[]): void;
};

const serve = servePageWorker(browserEnvironment, (message, transfer) => scope.postMessage(message, transfer));
scope.onmessage = (event) => { void serve(event.data); };
