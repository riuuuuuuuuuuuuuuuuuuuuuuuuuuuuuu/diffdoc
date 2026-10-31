// The worker's side of the protocol, kept apart from the worker global so it
// can be tested without a browser.

import { compareFiles } from '../compare.ts';
import { buildDocumentView } from '../view/document.ts';
import { buildWordView } from '../view/word.ts';
import { pictureInfo, uprightPictures } from './pictures.ts';
import { PageRefusal, readPairPages, type PagePort } from '../readers/pdf/pagePool.ts';
import type { DocumentModel } from '../model/document.ts';
import type { ComparisonOutcome, ComparisonResult } from '../model/result.ts';
import type { FromWorker, PictureInfo, ToWorker } from './protocol.ts';

/** Progress is sent at most this often, so messages never flood the page. */
const PROGRESS_INTERVAL_MS = 100;

/** The crop buffers of the area cards, moved to the page rather than copied (plan 3.11). */
function cropBuffers(outcome: ComparisonOutcome): ArrayBuffer[] {
  if (outcome.kind !== 'result') return [];
  return outcome.changes.flatMap((c) => (c.label === 'Area added' || c.label === 'Area removed' || c.label === 'Area changed'
    ? [c.detail.crops.old.data.buffer as ArrayBuffer, c.detail.crops.new.data.buffer as ArrayBuffer] : []));
}

/** The upright copies of oriented files, moved to the page like the crops. */
function uprightBuffers(pictures: PictureInfo | undefined): ArrayBuffer[] {
  return [pictures?.upright?.old, pictures?.upright?.new].flatMap((r) => (r ? [r.data.buffer as ArrayBuffer] : []));
}

/**
 * The last image comparison, kept for the slider (plan 3.12) and nothing else: it holds both decoded
 * pictures and the difference map. Dropped when a new comparison starts, and by `releaseKept`; the page
 * ends the worker when the result closes or the comparison is cancelled (PRV-6, client.ts).
 */
let kept: ((sensitivity: number) => ComparisonResult) | undefined;

export function releaseKept(): void {
  kept = undefined;
}

/**
 * `compare` is compareFiles on the site. The tests hand in compareWithUnfinishedReaders, which also
 * reads formats still off the site.
 */
/** Makes the page workers of a `pages` request: real workers in the browser, in-thread ones in tests. */
export type PagePorts = (assetBase: string) => () => PagePort;

/** A PDF pair's page fingerprints (Stage 6 Part C1). The pool terminates its workers at the end, so nothing is kept. */
async function handlePages(
  request: Extract<ToWorker, { type: 'pages' }>, post: (message: FromWorker, transfer?: Transferable[]) => void, ports: PagePorts | undefined,
): Promise<void> {
  const { id } = request;
  const lastSent = { old: -Infinity, new: -Infinity };
  try {
    if (!ports) throw new Error('no page workers');
    const result = await readPairPages(new Uint8Array(request.old.bytes), new Uint8Array(request.new.bytes), {
      createPort: ports(request.assetBase),
      hardwareConcurrency: navigator.hardwareConcurrency,
      ...(request.workers ? { workers: request.workers } : {}),
      onProgress: ({ side, done, pages }) => {
        const now = Date.now();
        if (done < pages && now - lastSent[side] < PROGRESS_INTERVAL_MS) return;
        lastSent[side] = now;
        post({ type: 'pages-progress', id, file: side, page: done, pages });
      },
    });
    const thumbnails = [...result.old, ...result.new].map((p) => p.thumbnail.buffer as ArrayBuffer);
    post({ type: 'pages', id, outcome: { kind: 'pages', old: result.old, new: result.new, workers: result.workers } }, thumbnails);
  } catch (error) {
    if (error instanceof PageRefusal) post({ type: 'pages', id, outcome: { kind: 'refused', file: error.side, message: error.refusal } });
    else post({ type: 'failed', id, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function handleRequest(
  request: ToWorker, post: (message: FromWorker, transfer?: Transferable[]) => void, compare: typeof compareFiles = compareFiles,
  pagePorts?: PagePorts,
): Promise<void> {
  const { id } = request;
  if (request.type === 'pages') {
    releaseKept();
    await handlePages(request, post, pagePorts);
    return;
  }
  if (request.type === 'regroup') {
    try {
      if (!kept) throw new Error('nothing kept to regroup');
      const outcome = kept(request.sensitivity);
      post({ type: 'done', id, outcome }, cropBuffers(outcome));
    } catch (error) {
      post({ type: 'failed', id, error: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  releaseKept();
  let lastSent = -Infinity;
  let docs: [DocumentModel, DocumentModel] | undefined;
  let pictures: PictureInfo | undefined;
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
        onPictures: (oldPicture, newPicture, comparison) => {
          const upright = uprightPictures(oldPicture, newPicture, new Uint8Array(request.old.bytes), new Uint8Array(request.new.bytes));
          pictures = { ...pictureInfo(oldPicture, newPicture, comparison), ...(upright ? { upright } : {}) };
        },
        onRegroup: (regroup) => { kept = regroup; },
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
      post({ type: 'done', id, outcome, ...(pictures ? { pictures } : {}) }, [...cropBuffers(outcome), ...uprightBuffers(pictures)]);
    }
  } catch (error) {
    post({ type: 'failed', id, error: error instanceof Error ? error.message : String(error) });
  }
}
