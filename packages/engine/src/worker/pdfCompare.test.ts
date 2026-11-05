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

// ---------------------------------------------------------------- early page cards (Stage 6 Part E, decision 145)

/** Three pages; `shift` moves page 1's line sideways, `extra` adds a page at the end. */
const layoutPdf = (shift: number, extra: boolean) => buildPdf({ pages: [
  ...['Deck', 'Steelwork', 'Joints'].map((title, k) => ({ texts: [
    { text: title, x: 72, y: 740, size: 16 },
    { text: `The ${title.toLowerCase()} was inspected over three days in early spring.`, x: 72 + (k === 0 ? shift : 0), y: 700 },
  ] })),
  ...(extra ? [{ texts: [{ text: 'Appendix', x: 72, y: 740, size: 16 }, { text: 'Temperatures stayed between eight and fourteen degrees.', x: 72, y: 700 }] }] : []),
] });

test('the page cards come first, before the pages are drawn; the whole result adds the Page layout changed card', async () => {
  const events: string[] = [];
  const outcome = await compareWithUnfinishedReaders({ name: 'old.pdf', bytes: layoutPdf(0, false) }, { name: 'new.pdf', bytes: layoutPdf(36, true) }, {}, {
    pageEnvironment: env,
    onEarlyResult: (early, pairs) => events.push(`early ${pairs}: ${early.changes.map((c) => c.label).join(', ')} | ${early.notices.join(', ')}`),
    onPagePictures: (done, pairs) => events.push(`drawn ${done} of ${pairs}`),
  });
  assert.deepEqual(events, ['early 1: Page added | ', 'drawn 1 of 1']);
  assert.deepEqual(outcome.kind === 'result' && outcome.changes.map((c) => c.label), ['Page added', 'Page layout changed']);
});

test('no early result when no page is drawn, and none says "No differences found" before it is checked', async () => {
  const events: string[] = [];
  const same = await compareWithUnfinishedReaders({ name: 'old.pdf', bytes: layoutPdf(0, false) }, { name: 'new.pdf', bytes: layoutPdf(0, true) }, {}, {
    pageEnvironment: env, onEarlyResult: () => events.push('early'),
  });
  assert.equal(events.length, 0);
  assert.deepEqual(same.kind === 'result' && same.changes.map((c) => c.label), ['Page added']);
  const shifted = await compareWithUnfinishedReaders({ name: 'old.pdf', bytes: layoutPdf(0, false) }, { name: 'new.pdf', bytes: layoutPdf(36, false) }, {}, {
    pageEnvironment: env, onEarlyResult: (early) => events.push(`early: ${early.changes.length} changes, ${early.notices.length} notices`),
  });
  assert.deepEqual(events, ['early: 0 changes, 0 notices']);
  assert.deepEqual(shifted.kind === 'result' && shifted.changes.map((c) => c.label), ['Page layout changed']);
});

test('the client hands the early result and the picture progress on, then resolves with the whole result', async () => {
  const result = (labels: string[]) => ({ kind: 'result' as const, changes: labels.map((label) => ({ type: 'Added', label, contentType: 'Page', significance: 'Major', location: { kind: 'page', page: 2 } })) as never, fileDetails: { old: { name: 'a.pdf', sizeBytes: 1, format: 'pdf' as const }, new: { name: 'b.pdf', sizeBytes: 1, format: 'pdf' as const } }, notices: [] });
  const scripted: WorkerLike = {
    onmessage: null, onerror: null, terminate() {},
    postMessage(message: ToWorker) {
      const send = (reply: FromWorker) => setTimeout(() => scripted.onmessage?.({ data: reply } as MessageEvent<FromWorker>));
      send({ type: 'early', id: message.id, outcome: result(['Page added']), pairs: 2 });
      send({ type: 'pictures-progress', id: message.id, done: 1, pairs: 2 });
      send({ type: 'pictures-progress', id: message.id, done: 2, pairs: 2 });
      send({ type: 'done', id: message.id, outcome: result(['Page added', 'Page layout changed']) });
    },
  };
  const seen: string[] = [];
  const client = new ComparisonWorker(() => scripted);
  const outcome = await client.compare(file('old.pdf', 'Old words'), file('new.pdf', 'New words'), {}, () => {}, {
    ...PDF_OPTIONS,
    onEarly: (early, progress) => seen.push(`early ${early.changes.length} ${progress.done}/${progress.pairs}`),
    onPictures: (progress) => seen.push(`${progress.done}/${progress.pairs}`),
  });
  assert.deepEqual(seen, ['early 1 0/2', '1/2', '2/2']);
  assert.deepEqual(outcome.kind === 'result' && outcome.changes.map((c) => c.label), ['Page added', 'Page layout changed']);
});
