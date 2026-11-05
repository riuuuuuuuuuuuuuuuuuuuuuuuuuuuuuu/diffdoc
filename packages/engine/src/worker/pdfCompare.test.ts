// A PDF pair compared as Files (Stage 6 Part C2 round 3, R6): a page worker failing with an error that is not a
// refusal ends the whole comparison as `failed` (the page shows MESSAGES.unsafe, Home.tsx); a refusal names the file.
// And ComparisonWorker.compare takes Files only with the PDF options.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest, type PagePorts } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { inThreadPort, type PagePort } from '../readers/pdf/pagePool.ts';
import { nodeEnvironment } from '../readers/pdf/pdfjs-assets.node.ts';
import { buildPdf } from '../readers/pdf/fixture.ts';
import { compareWithUnfinishedReaders } from '../compare.ts';

const env = nodeEnvironment();
const pdf = (words: string) => buildPdf({ pages: Array.from({ length: 4 }, (_, k) => ({ texts: [{ text: `${words} on page ${k + 1}.`, x: 72, y: 700 }] })) });
const file = (name: string, words: string) => ({ name, blob: new Blob([pdf(words) as Uint8Array<ArrayBuffer>]) });
const PDF_OPTIONS = { assetBase: 'unused/' };

/** In-thread page workers; `fail` makes every read of that page throw a plain error, as a crashed renderer would. */
const ports = (fail?: number): PagePorts => () => (): PagePort => {
  const inner = inThreadPort(env);
  return { ...inner, read: (side, page) => (page === fail ? Promise.reject(new Error('Out of memory while drawing')) : inner.read(side, page)) };
};

/** A stand-in Worker that runs the real handler, with these page workers. */
function worker(pagePorts: PagePorts): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      setTimeout(() => void handleRequest(message, (reply: FromWorker) => w.onmessage?.({ data: reply } as MessageEvent<FromWorker>), compareWithUnfinishedReaders, pagePorts));
    },
    terminate() {},
  };
  return w;
}

test('a page worker error that is not a refusal ends the comparison as failed, never as a result', async () => {
  const client = new ComparisonWorker(() => worker(ports(3)));
  const outcome = await client.compare(file('old.pdf', 'Old words'), file('new.pdf', 'New words'), {}, () => {}, PDF_OPTIONS);
  assert.equal(outcome.kind, 'failed');
  assert.match(outcome.kind === 'failed' ? outcome.error : '', /Out of memory while drawing/);
});

test('without the error the same pair compares, with the page cards', async () => {
  const client = new ComparisonWorker(() => worker(ports()));
  const outcome = await client.compare(file('old.pdf', 'Old words'), file('new.pdf', 'New words'), {}, () => {}, PDF_OPTIONS);
  assert.equal(outcome.kind, 'result');
});

test('Files without the PDF options, or a File with bytes, do not type-check', () => {
  const client = new ComparisonWorker(() => worker(ports()));
  const bytes = { name: 'a.pdf', bytes: new Uint8Array(1) };
  const blob = file('b.pdf', 'Words');
  // Never called: these lines are here for the type checker (npm run typecheck).
  const never = () => {
    // @ts-expect-error Files need the PDF options: without them the worker has no page workers to read them.
    void client.compare(blob, blob);
    // @ts-expect-error Files need the PDF options.
    void client.compare(blob, blob, {}, () => {});
    // @ts-expect-error A File and bytes together: the worker takes Files only as a pair.
    void client.compare(blob, bytes, {}, () => {}, PDF_OPTIONS);
    void client.compare(bytes, bytes);
    void client.compare(blob, blob, {}, () => {}, PDF_OPTIONS);
  };
  assert.equal(typeof never, 'function');
});
