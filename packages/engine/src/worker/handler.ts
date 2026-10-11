// The worker's side of the protocol, kept apart from the worker global so it
// can be tested without a browser.

import { compareFiles } from '../compare.ts';
import { readTxt } from '../readers/txt/read.ts';
import { buildDocumentView } from '../view/document.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** Progress is sent at most this often, so messages never flood the page. */
const PROGRESS_INTERVAL_MS = 100;

export async function handleRequest(request: ToWorker, post: (message: FromWorker) => void): Promise<void> {
  const { id } = request;
  let lastSent = -Infinity;
  try {
    const outcome = await compareFiles(
      { name: request.old.name, bytes: new Uint8Array(request.old.bytes) },
      { name: request.new.name, bytes: new Uint8Array(request.new.bytes) },
      request.options,
      {
        onProgress: (fraction) => {
          const now = Date.now();
          if (fraction < 1 && now - lastSent < PROGRESS_INTERVAL_MS) return;
          lastSent = now;
          post({ type: 'progress', id, fraction });
        },
      },
    );
    if (outcome.kind === 'result' && outcome.fileDetails.old.format === 'txt') {
      // Laid out here too, so the page never parses a file (PERF-1).
      const view = buildDocumentView(
        readTxt(new Uint8Array(request.old.bytes), request.old.name),
        readTxt(new Uint8Array(request.new.bytes), request.new.name),
        outcome.changes, request.options,
      );
      post({ type: 'done', id, outcome, view });
    } else {
      post({ type: 'done', id, outcome });
    }
  } catch (error) {
    post({ type: 'failed', id, error: error instanceof Error ? error.message : String(error) });
  }
}
