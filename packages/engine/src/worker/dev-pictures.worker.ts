// DEVELOPMENT ONLY. A worker entry like compare.worker.ts, but reading the
// picture formats that are still off the site (PNG, JPG and WEBP, Stage 5), so
// the dev server can show them behind a URL flag. The web app loads it only
// under `import.meta.env.DEV`; the production build has no path to it.

import { compareWithUnfinishedReaders } from '../compare.ts';
import { handleRequest } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  void handleRequest(event.data, (message, transfer) => scope.postMessage(message, transfer ?? []), compareWithUnfinishedReaders);
};
