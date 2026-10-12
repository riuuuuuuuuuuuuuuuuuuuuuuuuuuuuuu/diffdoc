// Cancel stops a comparison in the middle of reading a large Word file (IN-9).
// The client cancels by terminating its worker; here a real worker thread runs
// the real handler on a large file and is terminated while it reads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { buildDocx } from '../readers/docx/fixture.ts';
import type { FromWorker, ToWorker } from './protocol.ts';

const HANDLER = new URL('./handler.ts', import.meta.url).href;

/** A browser-like Worker around a Node worker thread running handleRequest. Records what it sends back. */
function threadWorker(sent: FromWorker[], started: () => void): WorkerLike {
  const thread = new Worker(`
    const { parentPort } = require('node:worker_threads');
    parentPort.on('message', async (request) => {
      const { handleRequest } = await import(${JSON.stringify(HANDLER)});
      parentPort.postMessage({ type: 'started' });
      await handleRequest(request, (m) => parentPort.postMessage(m));
    });`, { eval: true });
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) { thread.postMessage(message); },
    terminate() { void thread.terminate(); },
  };
  thread.on('message', (m: FromWorker | { type: 'started' }) => {
    if (m.type === 'started') { started(); return; }
    sent.push(m);
    w.onmessage?.({ data: m } as MessageEvent<FromWorker>);
  });
  return w;
}

test('cancel during the read of a large Word file stops the work at once', async () => {
  // Varied words: a file of one phrase repeated packs too well and is refused as a zip bomb (decision 40).
  let seed = 1;
  const letter = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return String.fromCharCode(97 + (seed % 26)); };
  const word = () => Array.from({ length: 6 }, letter).join('');
  const paragraph = (k: number) => `<w:p><w:r><w:t xml:space="preserve">Paragraph ${k} ${Array.from({ length: 40 }, word).join(' ')}</w:t></w:r></w:p>`;
  const big = buildDocx({ body: Array.from({ length: 20_000 }, (_, k) => paragraph(k)).join('') });
  const sent: FromWorker[] = [];
  let onStarted!: () => void;
  const started = new Promise<void>((resolve) => { onStarted = resolve; });
  const client = new ComparisonWorker(() => threadWorker(sent, onStarted));
  try {
    const pending = client.compare({ name: 'a.docx', bytes: big }, { name: 'b.docx', bytes: big.slice() }, {}, () => {});
    await started;
    await new Promise((r) => setTimeout(r, 50)); // well inside the read
    assert.ok(!sent.some((m) => m.type !== 'progress'), 'still working when cancelled');
    const at = performance.now();
    client.cancel();
    assert.deepEqual(await pending, { kind: 'cancelled' });
    assert.ok(performance.now() - at < 100, 'cancel returns at once');
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(!sent.some((m) => m.type === 'done' || m.type === 'failed'), 'the worker never finished the comparison');
  } finally {
    client.dispose();
  }
});
