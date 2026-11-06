// Stage 6 Part F (SPEC decision 148): what the page views get from the worker. A PDF result carries its page list and
// the box of each image card beside the cards (never in them); a `draw` request draws one page of each File at
// 150 dpi and keeps nothing; a File that cannot be read any more is refused by name.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest, type PagePorts } from './handler.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import { inThreadPort } from '../readers/pdf/pagePool.ts';
import { nodeEnvironment } from '../readers/pdf/pdfjs-assets.node.ts';
import { compareWithUnfinishedReaders } from '../compare.ts';
import { pageRows } from '../compare/pages.ts';

const env = nodeEnvironment();
const ports: PagePorts = () => () => inThreadPort(env);
const PDF_OPTIONS = { assetBase: 'unused/' };
const pair = (name: string) => new URL(`../../../../answer-key/pairs/${name}/`, import.meta.url);
const answerFile = (name: string, side: 'old' | 'new') => ({ name: `${side}.pdf`, blob: new Blob([readFileSync(new URL(`${side}.pdf`, pair(name)))]) });

/** A stand-in Worker that runs the real handler, in this thread, with Node's pdf.js files. */
function worker(): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      setTimeout(() => void handleRequest(message, (reply: FromWorker) => w.onmessage?.({ data: reply } as MessageEvent<FromWorker>), compareWithUnfinishedReaders, ports, () => env));
    },
    terminate() {},
  };
  return w;
}

test('pageRows: new pages in order, an old page with no partner where it was, a moved page marked', () => {
  // Old 1 2 3 4, new 1 3 X 2: old 2 moved to new 4, old 4 removed, new 3 added.
  const rows = pageRows({ pairs: [{ old: 1, new: 1, moved: false }, { old: 3, new: 2, moved: false }, { old: 2, new: 4, moved: true }], added: [3], removed: [4] }, 4, 4);
  assert.deepEqual(rows, [{ old: 1, new: 1 }, { old: 3, new: 2 }, { old: 4 }, { new: 3 }, { old: 2, new: 4, moved: true }]);
  // Two removed pages at the start keep their order.
  assert.deepEqual(pageRows({ pairs: [{ old: 3, new: 1, moved: false }], added: [], removed: [1, 2] }, 3, 1), [{ old: 1 }, { old: 2 }, { old: 3, new: 1 }]);
  // No pairing (identical files): in order, the longer file's extra pages on one side.
  assert.deepEqual(pageRows(undefined, 2, 2), [{ old: 1, new: 1 }, { old: 2, new: 2 }]);
});

test('pdf-06: the result has its page list and the Image changed card has its box, on page 2 of the new file', async () => {
  const client = new ComparisonWorker(worker);
  const outcome = await client.compare(answerFile('pdf-06-image-swapped', 'old'), answerFile('pdf-06-image-swapped', 'new'), {}, () => {}, PDF_OPTIONS);
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  const index = outcome.changes.findIndex((c) => c.label === 'Image changed');
  assert.ok(index >= 0);
  assert.deepEqual(outcome.pdfPages?.rows, [{ old: 1, new: 1 }, { old: 2, new: 2 }]);
  const boxes = outcome.pdfPages?.boxes ?? [];
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0]!.card, index);
  assert.equal(boxes[0]!.side, 'new');
  assert.equal(boxes[0]!.page, 2);
  // In pixels of the page at 150 dpi: inside the page, and as large as the chart (300 x 187.5 pt).
  assert.ok(Math.abs(boxes[0]!.box.width - 300 * 150 / 72) < 5, `width ${boxes[0]!.box.width}`);
  // The card itself is unchanged: no box in it.
  assert.equal('box' in outcome.changes[index]!, false);
});

test('draw: one page of each File at 150 dpi, pixels transferred; one side only; a later call drops an earlier one', async () => {
  const client = new ComparisonWorker(worker);
  const old = answerFile('pdf-06-image-swapped', 'old').blob, next = answerFile('pdf-06-image-swapped', 'new').blob;
  const first = client.drawPages({ old: { blob: old, page: 1 }, new: { blob: next, page: 1 } }, 'unused/');
  const both = client.drawPages({ old: { blob: old, page: 2 }, new: { blob: next, page: 2 } }, 'unused/');
  assert.deepEqual(await first, { kind: 'dropped' });
  const drawn = await both;
  assert.equal(drawn.kind, 'drawn');
  if (drawn.kind !== 'drawn') return;
  assert.ok(drawn.old && drawn.new);
  assert.ok(drawn.new.width > 1200 && drawn.new.height > 1600, `${drawn.new.width} x ${drawn.new.height}`);
  assert.equal(drawn.new.data.length, drawn.new.width * drawn.new.height * 4);
  const one = await client.drawPages({ new: { blob: next, page: 1 } }, 'unused/');
  assert.equal(one.kind, 'drawn');
  assert.equal(one.kind === 'drawn' ? one.old : 'x', undefined);
});

test('draw: a File that is not a PDF any more is refused by name, nothing breaks', async () => {
  const client = new ComparisonWorker(worker);
  const broken = new Blob([new Uint8Array([1, 2, 3, 4])]);
  const old = answerFile('pdf-06-image-swapped', 'old').blob;
  const drawn = await client.drawPages({ old: { blob: old, page: 1 }, new: { blob: broken, page: 1 } }, 'unused/');
  assert.equal(drawn.kind, 'refused');
  assert.equal(drawn.kind === 'refused' ? drawn.file : '', 'new');
});

test('a text-only result has no page list', async () => {
  const client = new ComparisonWorker(worker);
  const outcome = await client.compare({ name: 'a.txt', bytes: new TextEncoder().encode('one\n') }, { name: 'b.txt', bytes: new TextEncoder().encode('two\n') });
  assert.equal(outcome.kind === 'result' ? outcome.pdfPages : 'x', undefined);
});

for (const [name, label] of [['pdf-17-image-moved', 'Image moved'], ['pdf-18-image-resized', 'Image resized']] as const) {
  test(`${name}: the ${label} card has its old box on the old page and its new box on the new page`, async () => {
    const client = new ComparisonWorker(worker);
    const outcome = await client.compare(answerFile(name, 'old'), answerFile(name, 'new'), {}, () => {}, PDF_OPTIONS);
    assert.equal(outcome.kind, 'result');
    if (outcome.kind !== 'result') return;
    const index = outcome.changes.findIndex((c) => c.label === label);
    assert.ok(index >= 0, `no ${label} card`);
    const boxes = (outcome.pdfPages?.boxes ?? []).filter((b) => b.card === index);
    assert.deepEqual(boxes.map((b) => [b.side, b.page]), [['old', 1], ['new', 1]]);
    const [o, n] = [boxes[0]!.box, boxes[1]!.box];
    assert.notDeepEqual(o, n);
    if (label === 'Image moved') assert.ok(Math.abs(n.y - o.y - 100 * 150 / 72) < 3, `moved ${n.y - o.y} px`);
    else assert.ok(Math.abs(n.width - o.width) > 10, `resized ${o.width} -> ${n.width}`);
  });
}
