// The comparison of a Markdown pair, in a worker thread (SPEC Stage 10 decision 188).
//
// The CommonMark parser cannot be interrupted from inside, so the reading of a Markdown
// file is timed from the outside. On the site the page does that (worker/client.ts ends
// the comparison worker); in Node this thread does it: it says when the reading of a
// Markdown file starts and stops, and the thread is ended when the reading takes longer
// than LIMITS.mdReadSeconds.
//
// The file is run by the parent (markdownLimit.node.ts). It never returns anything else.

import { parentPort, workerData } from 'node:worker_threads';
import { compareFiles } from '../compare.ts';
import type { CompareOptions } from './options.ts';
import type { InputFile } from '../intake/intake.ts';

const { oldFile, newFile, options } = workerData as {
  readonly oldFile: InputFile;
  readonly newFile: InputFile;
  readonly options: CompareOptions;
};

try {
  const outcome = await compareFiles(oldFile, newFile, options, {
    onProgress: (fraction) => parentPort?.postMessage({ type: 'progress', fraction }),
    onMarkdownReading: (state, file) => parentPort?.postMessage({ type: 'md-reading', state, file }),
  });
  parentPort?.postMessage({ type: 'outcome', outcome });
} catch (error) {
  parentPort?.postMessage({ type: 'failed', error: error instanceof Error ? error.message : String(error) });
}
