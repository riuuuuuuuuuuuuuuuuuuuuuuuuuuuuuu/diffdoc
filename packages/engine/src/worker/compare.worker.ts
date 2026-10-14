// Worker entry point. In the web app (Vite), create it with
//   import EngineWorker from '@diffdoc/engine/worker?worker';
//   const client = new ComparisonWorker(() => new EngineWorker());
// and talk to it only through ComparisonWorker (client.ts).

import { handleRequest } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  void handleRequest(event.data, (message, transfer) => scope.postMessage(message, transfer ?? []));
};
