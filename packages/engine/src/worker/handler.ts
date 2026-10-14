// The worker's side of the protocol, kept apart from the worker global so it
// can be tested without a browser.

import { compareFiles } from '../compare.ts';
import { buildDocumentView } from '../view/document.ts';
import { buildWordView } from '../view/word.ts';
import type { DocumentModel } from '../model/document.ts';
import type { ComparisonOutcome } from '../model/result.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

/** Progress is sent at most this often, so messages never flood the page. */
const PROGRESS_INTERVAL_MS = 100;

/** The crop buffers of the area cards, moved to the page rather than copied (plan 3.11). */
function cropBuffers(outcome: ComparisonOutcome): ArrayBuffer[] {
  if (outcome.kind !== 'result') return [];
  return outcome.changes.flatMap((c) => (c.label === 'Area added' || c.label === 'Area removed' || c.label === 'Area changed'
    ? [c.detail.crops.old.data.buffer as ArrayBuffer, c.detail.crops.new.data.buffer as ArrayBuffer] : []));
}

/**
 * `compare` is compareFiles on the site. The development-only picture worker
 * (dev-pictures.worker.ts) hands in the version that reads unfinished formats.
 */
export async function handleRequest(
  request: ToWorker, post: (message: FromWorker, transfer?: Transferable[]) => void, compare: typeof compareFiles = compareFiles,
): Promise<void> {
  const { id } = request;
  let lastSent = -Infinity;
  let docs: [DocumentModel, DocumentModel] | undefined;
  try {
    const outcome = await compare(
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
        onDocuments: (oldDoc, newDoc) => { docs = [oldDoc, newDoc]; },
      },
    );
    if (outcome.kind === 'result' && docs) {
      // Laid out here too, so the page never parses a file (PERF-1).
      const [oldDoc, newDoc] = docs;
      const view = oldDoc.format === 'docx' || oldDoc.format === 'pdf'
        ? buildWordView(oldDoc, newDoc, outcome.changes, request.options)
        : buildDocumentView(oldDoc, newDoc, outcome.changes, request.options);
      post({ type: 'done', id, outcome, view });
    } else {
      post({ type: 'done', id, outcome }, cropBuffers(outcome));
    }
  } catch (error) {
    post({ type: 'failed', id, error: error instanceof Error ? error.message : String(error) });
  }
}
