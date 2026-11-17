// Reading a PDF pair with several page workers (Stage 6 Part C1, SPEC Stage 6
// decision 144). Same-run comparisons only (decision 139). In Node the
// workers are in-thread ports; the browser's real workers are checked by
// tools/browser-checks/pdf-pages.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPdf } from './fixture.ts';
import { LoadFailure } from '../../model/load.ts';
import { LARGE_IMAGE_BYTES, PageRefusal, chooseWorkerCount, inThreadPort, readPairPages, samplePages, servePageWorker, workerPort, type FromPageWorker, type PagePort, type PageProgress, type PageWorkerLike, type Side, type ToPageWorker } from './pagePool.ts';
import type { PageFingerprint, PageRead } from './pages.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { handleRequest } from '../../worker/handler.ts';
import type { FromWorker } from '../../worker/protocol.ts';
import { MESSAGES } from '../../model/messages.ts';

const env = nodeEnvironment();
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`page-fixtures/${name}.pdf`, import.meta.url)));
const OLD_BYTES = fixture('shared-image');
const NEW_BYTES = buildPdf({ pages: Array.from({ length: 9 }, (_, k) => ({ texts: [
  { text: 'Field notes', x: 72, y: 760 },
  { text: `Entry ${k + 1}: the river was ${k % 3 ? 'calm' : 'high'} today.`, x: 72, y: 600 },
] })) });
const OLD = new Blob([OLD_BYTES]);
const NEW = new Blob([NEW_BYTES as Uint8Array<ArrayBuffer>]);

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

test('decision 144: up to 4 workers, no more than the cores, 2 when a sampled page holds a large image', () => {
  const page = (largestImageBytes: number) => ({ largestImageBytes }) as PageRead;
  assert.equal(chooseWorkerCount(8, [page(0), page(0)]), 4);
  assert.equal(chooseWorkerCount(undefined, [page(0), page(0)]), 4);
  assert.equal(chooseWorkerCount(3, [page(0), page(0)]), 3);
  assert.equal(chooseWorkerCount(1, [page(0), page(0)]), 1);
  assert.equal(chooseWorkerCount(8, [page(LARGE_IMAGE_BYTES - 1), page(0)]), 4);
  assert.equal(chooseWorkerCount(8, [page(0), page(LARGE_IMAGE_BYTES)]), 2);
  assert.equal(chooseWorkerCount(8, [page(0), page(0), page(0), page(0), page(0), page(LARGE_IMAGE_BYTES)]), 2);
  assert.equal(chooseWorkerCount(1, [page(LARGE_IMAGE_BYTES), page(0)]), 1);
  assert.deepEqual(samplePages(9), [1, 5, 9]);
  assert.deepEqual(samplePages(4), [1, 2, 4]);
  assert.deepEqual(samplePages(2), [1, 2]);
  assert.deepEqual(samplePages(1), [1]);
});

test('the first, middle and last pages of each file choose the worker count, and no page is read twice', async () => {
  /** Ports that read nothing: 9 pages a file, a large image only where `large` says. */
  const fakePool = (large: Partial<Record<Side, number>>) => {
    const reads: string[] = [];
    const createPort = (): PagePort => ({
      open: async () => ({ pageCount: 9, optionsKey: 'same' }),
      read: async (side, page) => {
        reads.push(`${side} ${page}`);
        return { number: page, width: 612, height: 792, rotation: 0, toDrawn: [1, 0, 0, -1, 0, 792], items: [], thumbnail: new Uint8Array(1024), images: [], slowPath: false, largestImageBytes: large[side] === page ? LARGE_IMAGE_BYTES : 0 };
      },
      close: async () => {},
      terminate: () => {},
    });
    return { createPort, reads };
  };
  for (const [large, expected] of [[{}, 4], [{ old: 1 }, 2], [{ new: 5 }, 2], [{ old: 9 }, 2], [{ new: 4 }, 4]] as const) {
    const pool = fakePool(large);
    const result = await readPairPages(OLD, NEW, { createPort: pool.createPort, hardwareConcurrency: 8 });
    assert.equal(result.workers, expected, JSON.stringify(large));
    assert.deepEqual(pool.reads.slice(0, 6).sort(), ['new 1', 'new 5', 'new 9', 'old 1', 'old 5', 'old 9']);
    assert.equal(pool.reads.length, 18, 'every page read once');
    assert.equal(new Set(pool.reads).size, 18);
  }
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
    return { ...inner, open: async (side, file) => ({ ...(await inner.open(side, file)), optionsKey: key }) };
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
  await assert.rejects(readPairPages(OLD, new Blob([locked as Uint8Array<ArrayBuffer>]), { createPort: counted().createPort, workers: 2 }),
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

test('a page worker is sent the Blob, reads its own bytes and hands them to pdf.js without a copy', async () => {
  const received: ToPageWorker[] = [];
  await readPairPages(OLD, NEW, { createPort: () => workerPort(fakeWorker(received), 'unused/'), workers: 2 });
  const opens = received.filter((m) => m.type === 'open');
  assert.ok(opens.length >= 2 && opens.every((m) => m.type === 'open' && m.file instanceof Blob), 'the message carries a Blob, not bytes');
  // The bytes the worker read from the Blob are taken by pdf.js: their buffer is detached after the open.
  const read: ArrayBuffer[] = [];
  const spied = { size: OLD.size, arrayBuffer: async () => { const b = await OLD.arrayBuffer(); read.push(b); return b; } } as unknown as Blob;
  const serve = servePageWorker(() => env, () => {});
  await serve({ id: 1, type: 'open', side: 'old', file: spied, assetBase: 'unused/', canReadScan: false });
  assert.equal(read.length, 1, 'read once');
  assert.equal(read[0]!.byteLength, 0, 'handed to pdf.js, not copied');
});

test('a worker closes a file once none of its pages are left to hand out, before it opens the other file', async () => {
  for (const workers of [1, 2, 4]) {
    const events: string[][] = [];
    const createPort = (): PagePort => {
      const inner = inThreadPort(env);
      const log: string[] = [];
      events.push(log);
      const held = new Set<string>();
      return {
        ...inner,
        open: (side, file) => { held.add(side); log.push(`open ${side} holding ${[...held].join('+')}`); return inner.open(side, file); },
        close: (side) => { held.delete(side); log.push(`close ${side}`); return inner.close(side); },
      };
    };
    await readPairPages(OLD, NEW, { createPort, workers });
    for (const log of events) {
      assert.ok(log.every((e) => !e.includes('+')), `${workers} worker(s): never both files at once: ${log.join(', ')}`);
      const opened = log.filter((e) => e.startsWith('open')).map((e) => e.split(' ')[1]);
      const closed = log.filter((e) => e.startsWith('close')).map((e) => e.split(' ')[1]);
      assert.deepEqual(closed, opened, `${workers} worker(s): every file it opened is closed, in order`);
    }
  }
});

test('a file that cannot be read any more (changed or moved on disk) ends the run, naming the file', async () => {
  const unreadable = { size: 100, arrayBuffer: () => Promise.reject(new DOMException('The requested file could not be read.', 'NotReadableError')) } as unknown as Blob;
  await assert.rejects(readPairPages(OLD, unreadable, { createPort: counted().createPort, workers: 2 }),
    (e: unknown) => e instanceof PageRefusal && e.side === 'new' && e.refusal === MESSAGES.fileUnreadable);
  const sent: FromWorker[] = [];
  await handleRequest({ type: 'pages', id: 3, old: unreadable, new: NEW, assetBase: 'unused/', workers: 2 }, (m) => sent.push(m), undefined, () => () => inThreadPort(env));
  assert.deepEqual(sent.at(-1), { type: 'pages', id: 3, outcome: { kind: 'refused', file: 'old', message: MESSAGES.fileUnreadable } });
  assert.equal(MESSAGES.fileUnreadable, "DiffDoc couldn't read a file. It may have been changed or moved. Please choose it again.");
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
    { type: 'pages', id: 7, old: OLD, new: NEW, assetBase: 'unused/', workers: 2 },
    (m) => sent.push(m), undefined, () => () => inThreadPort(env),
  );
  const last = sent.at(-1)!;
  assert.equal(last.type, 'pages');
  assert.ok(last.type === 'pages' && last.outcome.kind === 'pages' && last.outcome.old.length === 3 && last.outcome.new.length === 9 && last.outcome.workers === 2);
  const progress = sent.filter((m) => m.type === 'pages-progress');
  assert.ok(progress.some((m) => m.type === 'pages-progress' && m.file === 'new' && m.page === 9 && m.pages === 9), 'the last page of each file is always reported');
  assert.equal(MESSAGES.readingPage(120, 300, 'old'), 'Reading page 120 of 300 (old file)');
});

test('a page with no text of its own is read by the pool\'s one engine, one page at a time (decision 9)', async () => {
  const file = new Blob([fixture('textless')]);
  let running = 0, most = 0, readings = 0, closed = 0;
  const engine = {
    read: async () => {
      running++; readings++; most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running--;
      return [{ text: 'Notice', confidence0to100: 95, bboxPx: { x0: 10, y0: 20, x1: 90, y1: 50 } }];
    },
    close: async () => { closed++; },
  };
  const result = await readPairPages(file, file, { createPort: (readScan) => inThreadPort(env, readScan), workers: 2, ocr: engine });
  assert.equal(readings, 2, 'both pages are read');
  assert.equal(most, 1, 'one reading at a time');
  assert.equal(closed, 1, 'the engine is let go when the pages are read');
  for (const page of result.old) {
    assert.ok(page.scannedItems, 'the page carries the words it was read from');
    assert.equal(page.scannedItems!.length, 1);
    assert.equal(page.scannedItems![0]!.text, 'Notice');
    assert.equal(page.scannedItems![0]!.confidence, 0.95);
    assert.equal(page.text, '', 'the page\'s own text is still empty: a page read from a scan gives text cards only');
  }
});

test('the number of scanned pages is known before the first one is read (Stage 7 Part E, decision 14)', async () => {
  const file = new Blob([fixture('textless')]);
  const order: string[] = [];
  let planned = 0;
  const engine = {
    read: async () => {
      order.push('read');
      return [{ text: 'Notice', confidence0to100: 95, bboxPx: { x0: 10, y0: 20, x1: 90, y1: 50 } }];
    },
    close: async () => {},
  };
  const result = await readPairPages(file, file, {
    createPort: (readScan) => inThreadPort(env, readScan), workers: 2, ocr: engine,
    onScans: ({ pages }) => { order.push(`scans ${pages}`); planned = pages; },
    onScanProgress: ({ done, pages }) => order.push(`progress ${done} of ${pages}`),
  });
  assert.equal(planned, 2, 'both pages of the pair are scanned');
  assert.equal(order[0], 'scans 2', 'the number of scanned pages is said before the first reading');
  assert.ok(order.indexOf('scans 2') < order.indexOf('read'), 'the reading comes after the count');
  assert.ok(order.includes('progress 1 of 2') && order.includes('progress 2 of 2'), 'the pages are counted');
  assert.ok(result.old[0]!.scannedItems, 'the words are on the page');
});

test('the count is found by a quick pass, before any page is read (Stage 7 Part E follow-up)', async () => {
  const events: string[] = [];
  const createPort = (): PagePort => ({
    open: async () => ({ pageCount: 2, optionsKey: 'same' }),
    read: async (side, page) => {
      events.push(`read ${side} ${page}`);
      return { number: page, width: 612, height: 792, rotation: 0, toDrawn: [1, 0, 0, -1, 0, 792], items: [], thumbnail: new Uint8Array(1024), images: [], slowPath: false, largestImageBytes: 0 };
    },
    // The quick pass: the pages that have no text of their own, and nothing else.
    textlessPages: async (side) => { events.push(`textless ${side}`); return side === 'old' ? [1] : []; },
    close: async () => {},
    terminate: () => {},
  });
  const planned: number[] = [];
  await readPairPages(OLD, NEW, { createPort, workers: 1, onScans: ({ pages }) => planned.push(pages) });
  assert.deepEqual(planned, [1], 'the count of the scanned pages is one');
  assert.equal(events[0], 'textless old', 'the quick pass comes before the reading of any page');
  assert.ok(events.indexOf('textless old') < events.indexOf('read old 1'), 'the quick pass comes first');
});

test('without an engine a page with no text of its own is left alone, as it always was', async () => {
  const file = new Blob([fixture('textless')]);
  const result = await readPairPages(file, file, { createPort: (readScan) => inThreadPort(env, readScan), workers: 1 });
  assert.equal(result.old[0]!.scannedItems, undefined);
  assert.equal(result.old[0]!.text, '');
});

test('across the worker boundary the page worker asks the pool to read the picture, and gets the words', async () => {
  const file = new Blob([fixture('textless')]);
  const asked: number[] = [];
  const engine = {
    read: async () => { asked.push(1); return [{ text: 'Notice', confidence0to100: 95, bboxPx: { x0: 10, y0: 20, x1: 90, y1: 50 } }]; },
    close: async () => {},
  };
  const result = await readPairPages(file, file, { createPort: (readScan) => workerPort(fakeWorker(), 'unused/', readScan), workers: 1, ocr: engine });
  assert.equal(asked.length, 2, 'both pages are read');
  assert.equal(result.old[0]!.scannedItems?.[0]?.text, 'Notice');
});

// Stage 10 Part B (SPEC decision 186): a page worker that fails before it says that it is ready
// could not load (its script did not arrive), so the network is the problem and not the user's
// file. One that fails after it is ready is the old case: the engine broke.
test('a page worker that fails before it is ready is a load failure', async () => {
  const worker = { onmessage: null, onerror: null, postMessage() {}, terminate() {} } as unknown as PageWorkerLike;
  const port = workerPort(worker, 'unused/');
  const opened = port.open('old', OLD);
  worker.onerror?.({ message: 'Failed to load module script' } as ErrorEvent);
  await assert.rejects(opened, (error: unknown) => error instanceof LoadFailure);
});

test('a page worker that is ready and then breaks is not a load failure', async () => {
  const worker = { onmessage: null, onerror: null, postMessage() {}, terminate() {} } as unknown as PageWorkerLike;
  const port = workerPort(worker, 'unused/');
  const opened = port.open('old', OLD);
  worker.onmessage?.({ data: { type: 'ready' } } as MessageEvent<FromPageWorker>);
  worker.onerror?.({ message: 'the engine broke' } as ErrorEvent);
  await assert.rejects(opened, (error: unknown) => !(error instanceof LoadFailure));
});
