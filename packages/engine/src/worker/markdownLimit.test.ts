// The Markdown reading limit on the page (SPEC Stage 10 decision 188).
//
// The CommonMark parser cannot be interrupted from inside, so the reading of a Markdown
// file is timed from the outside: the comparison worker says when the reading starts and
// when it stops, and the page ends the worker when the reading takes longer than
// LIMITS.mdReadSeconds, the same way Cancel ends it. The user is told why.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { MESSAGES } from '../model/messages.ts';
import { LIMITS } from '../model/limits.ts';

const file = (name: string, text: string) => ({ name, bytes: new TextEncoder().encode(text) });

/**
 * A worker that says the reading of a Markdown file starts and never answers, the way a
 * worker stuck in the parser does.
 */
function readingWorker(log: string[]): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      log.push('post');
      w.onmessage?.({ data: { type: 'md-reading', id: message.id, state: 'start', file: 'new' } } as MessageEvent<FromWorker>);
    },
    terminate() { log.push('terminate'); },
  };
  return w;
}

/** A worker that runs the real handler, so a comparison really works. */
function workingWorker(log: string[]): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      log.push('post');
      setTimeout(() => {
        void handleRequest(message, (reply: FromWorker) => w.onmessage?.({ data: reply } as MessageEvent<FromWorker>));
      });
    },
    terminate() { log.push('terminate'); },
  };
  return w;
}

test('a Markdown reading that takes too long is stopped, and the message is shown', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log: string[] = [];
  const client = new ComparisonWorker(() => readingWorker(log));
  const pending = client.compare(file('old.md', '# Notes'), file('new.md', '# Notes'));
  let settled = false;
  void pending.then(() => { settled = true; });

  // 59 seconds of reading: not yet.
  t.mock.timers.tick(59_000);
  await Promise.resolve();
  assert.equal(settled, false, 'the reading is not stopped before the limit');

  // The 60th second: the worker is ended and the message is shown.
  t.mock.timers.tick(1_000);
  const outcome = await pending;
  assert.deepEqual(outcome, { kind: 'refused', file: 'new', message: MESSAGES.mdTooComplex });
  assert.ok(log.includes('terminate'), 'the worker is ended, the same way Cancel ends it');
});

test('the next comparison works after the message', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log: string[] = [];
  const workers = [readingWorker(log), workingWorker(log)];
  let made = 0;
  const client = new ComparisonWorker(() => workers[made++]!);
  const pending = client.compare(file('old.md', '# Notes'), file('new.md', '# Notes'));
  t.mock.timers.tick(LIMITS.mdReadSeconds * 1000);
  assert.equal((await pending).kind, 'refused');
  // The real clock again, so the working worker's own timer runs.
  t.mock.timers.reset();

  // The next comparison: a fresh worker is made, and the comparison works.
  const next = await client.compare(file('old.txt', 'Hello world'), file('new.txt', 'Hello everyone'));
  assert.equal(next.kind, 'result');
  assert.equal(made, 2, 'a fresh worker is made for the next comparison');
});
