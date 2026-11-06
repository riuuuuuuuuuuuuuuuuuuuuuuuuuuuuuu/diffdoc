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

test('cancel in the middle of a Word pair\'s picture step ends the worker; the picture counts sent only go up (decision 149 (o))', async () => {
  const { default: sharp } = await import('sharp');
  const noise = async (seed: number) => new Uint8Array(await sharp({ create: { width: 900, height: 600, channels: 3 as const, background: { r: 0, g: 0, b: 0 }, noise: { type: 'gaussian' as const, mean: 100 + seed, sigma: 40 } } }).png().toBuffer());
  const pictures = 12;
  const drawing = (id: string) => '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="5486400" cy="3657600"/>'
    + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  const body = Array.from({ length: pictures }, (_, k) => `<w:p><w:r><w:t>Photo ${k}</w:t></w:r></w:p>${drawing(`r${k}`)}`).join('');
  const side = async (offset: number) => buildDocx({ body, images: await Promise.all(Array.from({ length: pictures }, async (_, k) => ({ id: `r${k}`, name: `p${k}.png`, data: await noise(k * 2 + offset) }))) });
  const [a, b] = [await side(0), await side(1)];
  const sent: FromWorker[] = [];
  let terminated = false;
  let onStarted!: () => void;
  const started = new Promise<void>((resolve) => { onStarted = resolve; });
  const client = new ComparisonWorker(() => {
    const w = threadWorker(sent, onStarted);
    const end = w.terminate.bind(w);
    w.terminate = () => { terminated = true; end(); };
    return w;
  });
  try {
    const counts: [number, number][] = [];
    let second!: () => void;
    const midStep = new Promise<void>((resolve) => { second = resolve; });
    const pending = client.compare({ name: 'a.docx', bytes: a }, { name: 'b.docx', bytes: b }, {}, () => {}, {
      onWordPictures: ({ done, pairs }) => { counts.push([done, pairs]); if (done >= 2) second(); },
    });
    await started;
    await midStep;
    client.cancel();
    assert.deepEqual(await pending, { kind: 'cancelled' });
    assert.ok(terminated, 'the worker was ended');
    assert.equal(counts[0]![1], pictures);
    for (let k = 1; k < counts.length; k++) assert.ok(counts[k]![0] > counts[k - 1]![0] && counts[k]![1] === pictures, JSON.stringify(counts));
    assert.ok(counts.at(-1)![0] < pictures, 'cancelled before the step ended');
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(!sent.some((m) => m.type === 'done' || m.type === 'failed'), 'the worker never finished the comparison');
  } finally {
    client.dispose();
  }
});
