// Reading a PDF pair with several page workers (Stage 6 Part C1, SPEC Stage 6
// decision 144). Same-run comparisons only (decision 139). In Node the
// workers are in-thread ports; the browser's real workers are checked by
// tools/browser-checks/pdf-pages.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf } from './fixture.ts';
import { LARGE_IMAGE_BYTES, PageRefusal, chooseWorkerCount, inThreadPort, readPairPages, servePageWorker, workerPort, type FromPageWorker, type PagePort, type PageProgress, type PageWorkerLike, type ToPageWorker } from './pagePool.ts';
import type { PageFingerprint, PageRead } from './pages.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { handleRequest } from '../../worker/handler.ts';
import type { FromWorker } from '../../worker/protocol.ts';
import { MESSAGES } from '../../model/messages.ts';

const env = nodeEnvironment();
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`page-fixtures/${name}.pdf`, import.meta.url)));
const OLD = fixture('shared-image');
const NEW = buildPdf({ pages: Array.from({ length: 9 }, (_, k) => ({ texts: [
  { text: 'Field notes', x: 72, y: 760 },
  { text: `Entry ${k + 1}: the river was ${k % 3 ? 'calm' : 'high'} today.`, x: 72, y: 600 },
] })) });

/** Counts the ports made and terminated, around in-thread ports. */
function counted() {
  const made: PagePort[] = [];
  let terminated = 0;
  const createPort = (): PagePort => {
    const inner = inThreadPort(env);
    const port: PagePort = { ...inner, terminate: () => { terminated++; inner.terminate(); } };
    made.push(port);
    return port;
  };
  return { createPort, made, terminated: () => terminated };
}

/** The fingerprints without the diagnostic slow-path flag, which can depend on how pages were split. */
const comparable = (pages: readonly PageFingerprint[]) => pages.map(({ slowPath: _, ...rest }) => rest);

test('the same pair gives the same fingerprints, in page order, with 1, 2 or 4 workers', async () => {
  const runs = [];
  for (const workers of [1, 2, 4]) {
    const pool = counted();
    const result = await readPairPages(OLD, NEW, { createPort: pool.createPort, workers });
    assert.equal(result.workers, workers);
    assert.equal(pool.made.length, workers);
    assert.equal(pool.terminated(), workers, 'every worker is terminated at the end');
    assert.deepEqual(result.old.map((p) => p.number), [1, 2, 3]);
    assert.deepEqual(result.new.map((p) => p.number), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    runs.push(result);
  }
  for (const run of runs.slice(1)) {
    assert.deepEqual(comparable(run.old), comparable(runs[0]!.old));
    assert.deepEqual(comparable(run.new), comparable(runs[0]!.new));
    assert.equal(run.optionsKey, runs[0]!.optionsKey);
  }
  // The header line is found across pages, so it needs every page, whichever worker read it.
  assert.ok(runs[0]!.new.every((p) => p.bands.length === 1 && p.text.startsWith('Entry ')));
});

test('progress counts each file\'s pages up to its total', async () => {
  const seen: PageProgress[] = [];
  await readPairPages(OLD, NEW, { createPort: counted().createPort, workers: 4, onProgress: (p) => seen.push(p) });
  for (const [side, pages] of [['old', 3], ['new', 9]] as const) {
    assert.deepEqual(seen.filter((p) => p.side === side).map((p) => [p.done, p.pages]), Array.from({ length: pages }, (_, k) => [k + 1, pages]));
  }
});

test('cancel stops every worker and gives no result', async () => {
  const pool = counted();
  const controller = new AbortController();
  await assert.rejects(readPairPages(OLD, NEW, {
    createPort: pool.createPort, workers: 4, signal: controller.signal,
    onProgress: (p) => { if (p.side === 'new' && p.done === 3) controller.abort(); },
  }), { name: 'AbortError' });
  assert.equal(pool.terminated(), pool.made.length);
});

test('decision 144: up to 4 workers, no more than the cores, 2 when page 1 holds a large image', () => {
  const page = (largestImageBytes: number) => ({ largestImageBytes }) as PageRead;
  assert.equal(chooseWorkerCount(8, [page(0), page(0)]), 4);
  assert.equal(chooseWorkerCount(undefined, [page(0), page(0)]), 4);
  assert.equal(chooseWorkerCount(3, [page(0), page(0)]), 3);
  assert.equal(chooseWorkerCount(1, [page(0), page(0)]), 1);
  assert.equal(chooseWorkerCount(8, [page(LARGE_IMAGE_BYTES - 1), page(0)]), 4);
  assert.equal(chooseWorkerCount(8, [page(0), page(LARGE_IMAGE_BYTES)]), 2);
  assert.equal(chooseWorkerCount(1, [page(LARGE_IMAGE_BYTES), page(0)]), 1);
});

test('without a forced count the pool follows the rule: small pages, 4 workers on 8 cores, 2 on 2', async () => {
  for (const [cores, expected] of [[8, 4], [2, 2]] as const) {
    const pool = counted();
    const result = await readPairPages(OLD, NEW, { createPort: pool.createPort, hardwareConcurrency: cores });
    assert.equal(result.workers, expected);
    assert.equal(pool.made.length, expected);
  }
});

test('files opened with different options are refused (decision 142)', async () => {
  let k = 0;
  const createPort = (): PagePort => {
    const inner = inThreadPort(env);
    const key = `options ${k++}`;
    return { ...inner, open: async (side, bytes) => ({ ...(await inner.open(side, bytes)), optionsKey: key }) };
  };
  await assert.rejects(readPairPages(OLD, NEW, { createPort, workers: 2 }), /different pdf.js options/);
});

test('a refused file says which file it was', async () => {
  const hex = (n: number, seed: number) => Array.from({ length: n }, (_, j) => ((j * 37 + seed) & 0xff).toString(16).padStart(2, '0')).join('');
  const locked = buildPdf({
    pages: [{ texts: [{ text: 'Locked.', x: 72, y: 700 }] }],
    objects: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <${hex(32, 11)}> /U <${hex(32, 29)}> >>`],
    trailerExtra: `/Encrypt 7 0 R /ID [<${hex(16, 3)}> <${hex(16, 3)}>]`,
  });
  await assert.rejects(readPairPages(OLD, locked, { createPort: counted().createPort, workers: 2 }),
    (e: unknown) => e instanceof PageRefusal && e.side === 'new' && e.refusal === MESSAGES.passwordProtected);
});

/**
 * A page worker in this thread behind the message boundary: messages are structured-cloned with their transfer
 * list, as postMessage does, so a transferred buffer is detached on the sending side. `received` keeps every
 * message as the worker got it.
 */
function fakeWorker(received: ToPageWorker[] = []): PageWorkerLike & { terminated: boolean } {
  const worker = {
    onmessage: null,
    onerror: null,
    terminated: false,
    postMessage: (message: ToPageWorker, transfer: Transferable[]) => {
      const copy = structuredClone(message, { transfer });
      received.push(copy);
      void serve(copy);
    },
    terminate: () => { worker.terminated = true; },
  } as PageWorkerLike & { terminated: boolean };
  const serve = servePageWorker(() => env, (reply: FromPageWorker) => {
    setTimeout(() => worker.onmessage?.({ data: structuredClone(reply) } as MessageEvent<FromPageWorker>), 0);
  });
  return worker;
}

test('across the worker boundary the fingerprints are the same as in this thread', async () => {
  const inThread = await readPairPages(OLD, NEW, { createPort: counted().createPort, workers: 2 });
  const across = await readPairPages(OLD, NEW, { createPort: () => workerPort(fakeWorker(), 'unused/'), workers: 2 });
  assert.deepEqual(comparable(across.old), comparable(inThread.old));
  assert.deepEqual(comparable(across.new), comparable(inThread.new));
});

test('the caller\'s bytes stay usable after the pair is read, in this thread and across the boundary', async () => {
  const oldBytes = OLD.slice();
  const newBytes = NEW.slice();
  const first = await readPairPages(oldBytes, newBytes, { createPort: counted().createPort, workers: 2 });
  const received: ToPageWorker[] = [];
  await readPairPages(oldBytes, newBytes, { createPort: () => workerPort(fakeWorker(received), 'unused/'), workers: 2 });
  assert.deepEqual(oldBytes, OLD);
  assert.deepEqual(newBytes, NEW);
  const again = await readPairPages(oldBytes, newBytes, { createPort: counted().createPort, workers: 1 });
  assert.deepEqual(comparable(again.old), comparable(first.old));
  // A page worker hands the file it was sent to pdf.js without copying it: the buffer it received is detached.
  const opens = received.filter((m) => m.type === 'open');
  assert.ok(opens.length >= 2 && opens.every((m) => m.type === 'open' && m.bytes.byteLength === 0));
});

test('a page worker error ends the run, stops every worker and names the failure', async () => {
  const workers: (PageWorkerLike & { terminated: boolean })[] = [];
  let reads = 0;
  const createPort = () => {
    const worker = fakeWorker();
    const post = worker.postMessage.bind(worker);
    worker.postMessage = (message, transfer) => {
      if (message.type === 'read' && ++reads === 4) {
        setTimeout(() => worker.onerror?.({ message: 'Out of memory', preventDefault: () => {} } as ErrorEvent), 0);
        return;
      }
      post(message, transfer);
    };
    workers.push(worker);
    return workerPort(worker, 'unused/');
  };
  await assert.rejects(readPairPages(OLD, NEW, { createPort, workers: 2 }), /A page worker stopped: Out of memory/);
  assert.equal(workers.length, 2);
  assert.ok(workers.every((w) => w.terminated), 'every worker is terminated');
});

test('the comparison worker answers a pages request with progress, then the fingerprints', async () => {
  const sent: FromWorker[] = [];
  await handleRequest(
    { type: 'pages', id: 7, old: { name: 'a.pdf', bytes: OLD.slice().buffer }, new: { name: 'b.pdf', bytes: NEW.slice().buffer }, assetBase: 'unused/', workers: 2 },
    (m) => sent.push(m), undefined, () => () => inThreadPort(env),
  );
  const last = sent.at(-1)!;
  assert.equal(last.type, 'pages');
  assert.ok(last.type === 'pages' && last.outcome.kind === 'pages' && last.outcome.old.length === 3 && last.outcome.new.length === 9 && last.outcome.workers === 2);
  const progress = sent.filter((m) => m.type === 'pages-progress');
  assert.ok(progress.some((m) => m.type === 'pages-progress' && m.file === 'new' && m.page === 9 && m.pages === 9), 'the last page of each file is always reported');
  assert.equal(MESSAGES.readingPage(120, 300, 'old'), 'Reading page 120 of 300 (old file)');
});
