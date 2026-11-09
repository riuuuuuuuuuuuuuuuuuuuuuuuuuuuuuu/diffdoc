import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest } from './handler.ts';
import { compareWithUnfinishedReaders } from '../compare.ts';
import type { Raster } from '../model/file.ts';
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

test('the drawn SVGs without a comparison behind them are refused', async () => {
  const replies: FromWorker[] = [];
  const raster: Raster = { width: 2, height: 2, data: new Uint8ClampedArray(16) };
  await handleRequest({ type: 'svg-pictures', id: 3, old: raster, new: raster }, (reply) => replies.push(reply));
  assert.equal(replies.at(-1)?.type, 'failed');
});

// Stage 6 Part K (decision 153): the two drawn SVGs are compared as pictures.
test('the drawn SVGs are compared as pictures, and the areas come back', async () => {
  const replies: FromWorker[] = [];
  const svg = (fill: string) => ({
    name: 'a.svg',
    bytes: new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">`
      + `<rect id="r" x="40" y="40" width="120" height="80" fill="${fill}"/></svg>`).buffer as ArrayBuffer,
  });
  // The site refuses SVG until Part K2, so the unfinished readers are used here.
  await handleRequest(
    { type: 'compare', id: 1, options: {}, old: svg('#1e6fd9'), new: svg('#d93a1e') },
    (reply) => replies.push(reply),
    compareWithUnfinishedReaders,
  );
  const done = replies.find((reply) => reply.type === 'done');
  assert.equal(done?.type, 'done');
  const outcome = done?.type === 'done' ? done.outcome : undefined;
  assert.equal(outcome?.kind, 'result');
  const draw = outcome?.kind === 'result' ? outcome.pictureDraw : undefined;
  assert.ok(draw, 'the result carries the drawing the page has to make');
  assert.deepEqual(draw?.size, { width: 512, height: 384 });

  // The page draws the two texts and sends the pixels back.
  const raster = (fill: number): Raster => {
    const data = new Uint8ClampedArray(64 * 48 * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = fill; data[i + 1] = fill; data[i + 2] = fill; data[i + 3] = 255; }
    return { width: 64, height: 48, data };
  };
  const answers: FromWorker[] = [];
  await handleRequest(
    { type: 'svg-pictures', id: 2, old: raster(0x1e), new: raster(0xd9) },
    (reply) => answers.push(reply),
    compareWithUnfinishedReaders,
  );
  const areas = answers.at(-1);
  assert.equal(areas?.type, 'svg-areas');
  if (areas?.type !== 'svg-areas') return;
  assert.equal(areas.outcome.kind, 'areas');
  assert.equal(areas.outcome.areas.length, 1);
  assert.equal(areas.outcome.areas[0]?.label, 'Area changed');
  assert.equal(areas.outcome.note, MESSAGES.svgAreasDiffer(1));
});
