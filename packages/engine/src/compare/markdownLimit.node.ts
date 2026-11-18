// The Markdown reading limit in Node (SPEC Stage 10 decision 188).
//
// On the site the limit is the page's: the comparison worker says when it starts and when
// it stops reading a Markdown file, and the page ends the worker after
// LIMITS.mdReadSeconds, the same way Cancel ends it (worker/client.ts). There is no page
// in Node, so the comparison of a Markdown pair runs in a worker thread here, and the
// thread is ended after the same number of seconds. The answer key scores the limit this
// way, so the pairs that wait for the limit are scored like any other pair.
//
// The limit is for the reading of a Markdown file only: no other format and no other
// stage of a comparison has a time limit.

import { Worker } from 'node:worker_threads';
import type { CompareOptions } from './options.ts';
import type { InputFile } from '../intake/intake.ts';
import { LIMITS } from '../model/limits.ts';
import { MESSAGES } from '../model/messages.ts';
import type { ComparisonOutcome } from '../model/result.ts';

export interface MarkdownLimitHooks {
  /** 0 to 1, as the comparison goes. */
  readonly onProgress?: (fraction: number) => void;
}

/**
 * Compare two Markdown files, with the reading limit of decision 188. The answer is the
 * comparison's own answer, or the refusal of the file whose reading took too long
 * (MESSAGES.mdTooComplex).
 */
export function compareWithMarkdownLimit(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, hooks: MarkdownLimitHooks = {},
): Promise<ComparisonOutcome> {
  return new Promise<ComparisonOutcome>((resolve) => {
    const worker = new Worker(new URL('./markdownWorker.node.ts', import.meta.url), {
      workerData: { oldFile, newFile, options },
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stopTimer = (): void => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
    };
    const end = (outcome: ComparisonOutcome): void => {
      stopTimer();
      void worker.terminate();
      resolve(outcome);
    };
    worker.on('message', (message: { type: string; state?: 'start' | 'end'; file?: 'old' | 'new'; fraction?: number; outcome?: ComparisonOutcome; error?: string }) => {
      if (message.type === 'md-reading') {
        stopTimer();
        // The reading of one Markdown file starts: it may not take longer than the limit.
        if (message.state === 'start' && message.file !== undefined) {
          const file = message.file;
          timer = setTimeout(() => {
            timer = undefined;
            void worker.terminate();
            resolve({ kind: 'refused', file, message: MESSAGES.mdTooComplex });
          }, LIMITS.mdReadSeconds * 1000);
        }
        return;
      }
      if (message.type === 'progress') {
        if (message.fraction !== undefined) hooks.onProgress?.(message.fraction);
        return;
      }
      if (message.type === 'outcome' && message.outcome !== undefined) {
        end(message.outcome);
        return;
      }
      if (message.type === 'failed') {
        // The engine broke: the closest section 8 message (the same as the site's).
        end({ kind: 'refused', file: 'both', message: MESSAGES.unsafe });
      }
    });
    worker.on('error', () => {
      end({ kind: 'refused', file: 'both', message: MESSAGES.unsafe });
    });
  });
}
