import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { MESSAGES } from '../model/messages.ts';

const file = (name: string, text: string) => ({ name, bytes: new TextEncoder().encode(text) });

/** A stand-in Worker that runs the real handler on the next tick. */
function fakeWorker(log: string[], { hang = false } = {}): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      log.push('post');
      if (hang) return;
      setTimeout(() => {
        void handleRequest(message, (reply: FromWorker) => w.onmessage?.({ data: reply } as MessageEvent<FromWorker>));
      });
    },
    terminate() { log.push('terminate'); },
  };
  return w;
}

test('runs a comparison through the worker protocol and reports progress', async () => {
  const log: string[] = [];
  const progress: number[] = [];
  const client = new ComparisonWorker(() => fakeWorker(log));
  const outcome = await client.compare(file('a.txt', 'Hello world'), file('b.txt', 'Hello everyone'), {}, (f) => progress.push(f));
  assert.equal(outcome.kind, 'result');
  if (outcome.kind === 'result') {
    assert.equal(outcome.changes[0]?.label, 'Text changed');
    assert.equal(outcome.view?.rows[0]?.kind, 'pair');
    assert.equal(outcome.view?.rows[0]?.kind === 'pair' && outcome.view.rows[0].new.mark, 'changed');
  }
  assert.ok(progress.length > 0 && progress.at(-1) === 1, `progress ${progress}`);
});

test('cancel stops the worker and resolves as cancelled', async () => {
  const log: string[] = [];
  const client = new ComparisonWorker(() => fakeWorker(log, { hang: true }));
  const pending = client.compare(file('a.txt', 'a'), file('b.txt', 'b'));
  client.cancel();
  assert.deepEqual(await pending, { kind: 'cancelled' });
  assert.deepEqual(log, ['post', 'terminate']);
});

test('engine errors come back as failed, not as a user message', async () => {
  const detached = new ArrayBuffer(1);
  structuredClone(detached, { transfer: [detached] });
  const replies: FromWorker[] = [];
  const request: ToWorker = {
    type: 'compare', id: 1, options: {},
    old: { name: 'a.txt', bytes: detached }, new: { name: 'b.txt', bytes: new ArrayBuffer(1) },
  };
  await handleRequest(request, (reply) => replies.push(reply));
  assert.equal(replies.at(-1)?.type, 'failed');
});

// TEMPORARY: delete with NOT_BUILT_YET in compare.ts.
test('formats not built yet get the temporary message', async () => {
  const client = new ComparisonWorker(() => fakeWorker([]));
  const svg = { name: 'a.svg', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>') };
  assert.deepEqual(await client.compare(svg, svg), { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet });
});

test('the caller keeps its bytes after transfer', async () => {
  const client = new ComparisonWorker(() => fakeWorker([]));
  const a = file('a.txt', 'x');
  await client.compare(a, file('b.txt', 'y'));
  assert.equal(a.bytes.length, 1);
});
