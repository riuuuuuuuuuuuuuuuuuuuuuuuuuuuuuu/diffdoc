// The comparison again from the kept files, through the worker (Stage 8 Part C3, SPEC decision
// 170): the `recompare` request and its answer, only the latest answer used, and the kept files
// released on the next comparison, on Cancel and on New Comparison (PRV-6).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ComparisonWorker, type WorkerLike } from './client.ts';
import { handleRequest, holdsFiles, releaseKept } from './handler.ts';
import { compareFiles } from '../compare.ts';
import type { FromWorker, ToWorker } from './protocol.ts';
import type { CompareOptions } from '../compare/options.ts';
import type { InputFile } from '../intake/intake.ts';

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);
const pairFile = (id: string, side: 'old' | 'new', ext: string): InputFile =>
  ({ name: `${side}.${ext}`, bytes: new Uint8Array(readFileSync(new URL(`${id}/${side}.${ext}`, KEY))) });
const TEXT_10 = 'text-10-spacing-and-real-edit';
const ON: CompareOptions = { ignoreSpacing: true };

/** A file sent to the worker as bytes (transferred, so each send gets its own copy). */
const sent = (file: InputFile) => ({ name: file.name, bytes: file.bytes.slice().buffer });

/** The handler's answers to one request, in order. */
async function ask(request: ToWorker): Promise<FromWorker[]> {
  const replies: FromWorker[] = [];
  await handleRequest(request, (m) => replies.push(m), compareFiles);
  return replies;
}

test('the worker answers a recompare with exactly what a fresh comparison with those options gives, views and hidden counts too', async () => {
  releaseKept();
  for (const [id, ext, options] of [
    [TEXT_10, 'txt', ON],
    ['md-04-formatting-only', 'md', { ignoreFormatting: true }],
    ['docx-21-formatting-only', 'docx', { ignoreFormatting: true }],
  ] as const) {
    const [o, n] = [pairFile(id, 'old', ext), pairFile(id, 'new', ext)];
    const first = (await ask({ type: 'compare', id: 1, options: {}, old: sent(o), new: sent(n) })).at(-1);
    assert.ok(first?.type === 'done' && first.keeps === true, `${id}: the worker keeps the files`);
    const again = (await ask({ type: 'recompare', id: 2, options })).at(-1);
    assert.ok(again?.type === 'recompared', `${id}: answered`);
    // A fresh comparison with the options, in a worker of its own state.
    const fresh = (await ask({ type: 'compare', id: 3, options, old: sent(o), new: sent(n) })).at(-1);
    assert.ok(fresh?.type === 'done');
    assert.deepStrictEqual(again.outcome, fresh.outcome, `${id}: result`);
    assert.deepStrictEqual(again.view, fresh.view, `${id}: view`);
    assert.ok(again.outcome.kind === 'result');
    const without = (await ask({ type: 'compare', id: 4, options: {}, old: sent(o), new: sent(n) })).at(-1);
    assert.ok(without?.type === 'done' && without.outcome.kind === 'result');
    const name = Object.keys(options)[0]!;
    assert.deepStrictEqual(again.hidden, { [name]: without.outcome.changes.length - again.outcome.changes.length });
  }
  releaseKept();
  const nothing = (await ask({ type: 'recompare', id: 5, options: ON })).at(-1);
  assert.ok(nothing?.type === 'failed', 'nothing kept: failed');
});

/**
 * A stand-in Worker running the real handler. The answers to `recompare` requests are held, by id, until `deliver`
 * sends them, so they can arrive in any order. `terminate` ends the worker's state, as a real end does: what it
 * kept is let go, and a request that had not started yet never runs.
 */
function heldWorker(log: string[]) {
  const held = new Map<number, FromWorker[]>();
  let life = 0;
  const w: WorkerLike & { deliver: (id: number) => void; settled: (id: number) => Promise<void> } = {
    onmessage: null,
    onerror: null,
    postMessage(message: ToWorker) {
      log.push(message.type);
      const send = (reply: FromWorker) => {
        if (message.type === 'recompare') held.set(message.id, [...(held.get(message.id) ?? []), reply]);
        else w.onmessage?.({ data: reply } as MessageEvent<FromWorker>);
      };
      const born = life;
      const done = new Promise<void>((resolve) => {
        setTimeout(() => { if (born !== life) resolve(); else void handleRequest(message, send, compareFiles).then(resolve); });
      });
      running.set(message.id, done);
    },
    terminate() { log.push('terminate'); life++; releaseKept(); },
    deliver(id: number) { for (const reply of held.get(id) ?? []) w.onmessage?.({ data: reply } as MessageEvent<FromWorker>); },
    settled: (id: number) => running.get(id) ?? Promise.resolve(),
  };
  const running = new Map<number, Promise<void>>();
  return w;
}

/** text-10 compared through the client. */
async function compareTen(client: ComparisonWorker, options: CompareOptions = {}) {
  const out = await client.compare(pairFile(TEXT_10, 'old', 'txt'), pairFile(TEXT_10, 'new', 'txt'), options);
  assert.ok(out.kind === 'result');
  return out;
}

test('only the latest recompare answer is used: an older answer, early or late, is dropped', async () => {
  releaseKept();
  for (const order of ['older first', 'older last'] as const) {
    const log: string[] = [];
    const w = heldWorker(log);
    const client = new ComparisonWorker(() => w);
    const off = await compareTen(client);
    const on = await compareTen(new ComparisonWorker(() => heldWorker([])), ON);
    await compareTen(client); // the kept files are text-10's, compared with nothing on
    const older = client.recompare(ON);
    const newer = client.recompare({});
    assert.deepEqual(await older, { kind: 'dropped' }, 'the older call is replaced');
    const [olderId, newerId] = [3, 4]; // compare 1, compare 2, then the two recompares
    await Promise.all([w.settled(olderId), w.settled(newerId)]);
    // Both answers exist in the worker; the older one carries the switch, the newer one not.
    if (order === 'older first') { w.deliver(olderId); w.deliver(newerId); } else { w.deliver(newerId); w.deliver(olderId); }
    const answer = await newer;
    assert.ok(answer.kind === 'recompared' && answer.outcome.kind === 'result', order);
    // The newer call asked for nothing on: the older answer (the switch on) is never used.
    assert.deepStrictEqual(answer.outcome.changes, off.changes, `${order}: the latest answer`);
    assert.notDeepStrictEqual(answer.outcome.changes, on.changes, `${order}: not the older answer`);
    assert.deepStrictEqual(answer.hidden, {});
    assert.deepEqual(log.filter((t) => t === 'recompare').length, 2);
  }
  releaseKept();
});

test('the kept files are released on the next comparison', async () => {
  releaseKept();
  const log: string[] = [];
  const w = heldWorker(log);
  const client = new ComparisonWorker(() => w);
  await compareTen(client);
  assert.ok(holdsFiles(), 'kept after a document comparison');
  // The next comparison: a pair refused at the front desk keeps nothing, and the earlier files are let go.
  const refused = await client.compare({ name: 'a.txt', bytes: new TextEncoder().encode('a') }, { name: 'b.png', bytes: new Uint8Array([1]) });
  assert.equal(refused.kind, 'refused');
  assert.equal(holdsFiles(), false, 'released by the next comparison');
  assert.deepEqual(await client.recompare(ON), { kind: 'dropped' }, 'nothing kept');
  assert.ok(!log.includes('recompare'), 'not even asked');
  // The worker side on its own: a recompare after the next comparison finds nothing.
  assert.equal((await ask({ type: 'recompare', id: 99, options: ON })).at(-1)?.type, 'failed');
  // A next comparison of another document keeps that one's files, not the earlier ones.
  await compareTen(client);
  const md = await client.compare(pairFile('md-04-formatting-only', 'old', 'md'), pairFile('md-04-formatting-only', 'new', 'md'));
  assert.ok(md.kind === 'result');
  const pending = client.recompare({ ignoreFormatting: true });
  await w.settled(5); // compares 1 to 4 (the refused recompare sent nothing); this recompare is 5
  w.deliver(5);
  const again = await pending;
  assert.ok(again.kind === 'recompared' && again.outcome.kind === 'result');
  assert.equal(again.outcome.fileDetails.old.format, 'md');
  releaseKept();
});

test('Cancel of a re-compare stops waiting for it and keeps the files: the switches still work', async () => {
  releaseKept();
  const log: string[] = [];
  const w = heldWorker(log);
  const client = new ComparisonWorker(() => w);
  const shown = await compareTen(client); // id 1
  const pending = client.recompare(ON); // id 2
  client.cancel();
  assert.deepEqual(await pending, { kind: 'dropped' }, 'no longer waited for');
  assert.ok(!log.includes('terminate'), 'the worker is not ended');
  assert.ok(holdsFiles(), 'the kept files stay');
  await w.settled(2);
  w.deliver(2); // the cancelled answer arrives late: nothing takes it
  // The previous result is left as it was: nothing changed it, and the switches still work.
  assert.equal(shown.changes.length, 10);
  const next = client.recompare(ON); // id 3
  await w.settled(3);
  w.deliver(3);
  const again = await next;
  assert.ok(again.kind === 'recompared' && again.outcome.kind === 'result');
  assert.equal(again.outcome.changes.length, 1);
  assert.deepStrictEqual(again.hidden, { ignoreSpacing: 9 });
  // The Cancel told the worker to stop the work it was doing (decision 170 (e), Stage 10 Part D), and
  // the worker was not ended, so the files it kept stay.
  assert.deepEqual(log, ['compare', 'recompare', 'stop', 'recompare']);
  releaseKept();
});

test('Cancel of the first comparison releases the kept files', async () => {
  releaseKept();
  const log: string[] = [];
  const w = heldWorker(log);
  const client = new ComparisonWorker(() => w);
  await compareTen(client);
  assert.ok(holdsFiles(), 'the files of the comparison before are kept');
  // The next first comparison is cancelled before it answers.
  const running = client.compare(pairFile('md-04-formatting-only', 'old', 'md'), pairFile('md-04-formatting-only', 'new', 'md'));
  client.cancel();
  assert.deepEqual(await running, { kind: 'cancelled' });
  assert.equal(log.at(-1), 'terminate', 'the worker is ended');
  assert.equal(holdsFiles(), false, 'nothing is kept');
  assert.deepEqual(await client.recompare(ON), { kind: 'dropped' }, 'nothing to compare again');
  assert.equal(log.filter((t) => t === 'recompare').length, 0, 'not even asked');
});

test('the kept files are released on New Comparison (the result closes)', async () => {
  releaseKept();
  const log: string[] = [];
  const w = heldWorker(log);
  const client = new ComparisonWorker(() => w);
  await compareTen(client);
  assert.ok(holdsFiles());
  const pending = client.recompare(ON);
  client.release();
  assert.deepEqual(await pending, { kind: 'dropped' });
  assert.equal(log.at(-1), 'terminate', 'the worker that held the files is ended');
  assert.equal(holdsFiles(), false);
  assert.deepEqual(await client.recompare(ON), { kind: 'dropped' }, 'released');
});

/**
 * A pair big enough for its comparison again to take long enough to be stopped in the middle: 3,000
 * paragraphs, every tenth one with a spacing change. The first comparison finds 300 changes; with
 * Ignore spacing on, one.
 */
function slowPair(): [InputFile, InputFile] {
  const lines: string[] = [];
  for (let k = 0; k < 3000; k++) lines.push(`Line ${k} of the document says something about the weather and the time.`);
  const oldText = lines.join('\n\n') + '\n';
  const newText = lines.map((line, k) => (k === 1500 ? ` ${line.replace('weather', 'climate')}` : (k % 10 === 0 ? ` ${line}` : line))).join('\n\n') + '\n';
  return [
    { name: 'old.txt', bytes: new TextEncoder().encode(oldText) },
    { name: 'new.txt', bytes: new TextEncoder().encode(newText) },
  ];
}

test('a Cancel stops the work of the comparison again, not only the waiting (decision 170 (e), Stage 10 Part D)', async () => {
  releaseKept();
  const replies: FromWorker[] = [];
  const [old, neu] = slowPair();
  await handleRequest({ type: 'compare', id: 1, options: {}, old: sent(old), new: sent(neu) }, (m) => replies.push(m), compareFiles);
  assert.ok(holdsFiles(), 'the files are kept');
  // The comparison again with three switches: four comparisons (the one asked for and one for each
  // switch's hidden count). A stop in the middle of it ends the work: the answer is a failure, and
  // the worker still holds the files, so the switches still work.
  const running = handleRequest(
    { type: 'recompare', id: 2, options: { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true } },
    (m) => replies.push(m), compareFiles,
  );
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  await handleRequest({ type: 'stop', id: 2 }, (m) => replies.push(m), compareFiles);
  await running;
  const answer = replies.filter((m) => 'id' in m && m.id === 2).at(-1);
  assert.ok(answer?.type === 'failed', `the comparison again was stopped, not answered: ${JSON.stringify(answer?.type)}`);
  assert.ok(holdsFiles(), 'the files the worker kept stay: the switches still work');
  // A comparison again after the stop still works.
  const after: FromWorker[] = [];
  await handleRequest({ type: 'recompare', id: 3, options: ON }, (m) => after.push(m), compareFiles);
  const again = after.at(-1);
  assert.ok(again?.type === 'recompared' && again.outcome.kind === 'result', 'the switches work again');
  releaseKept();
});

test('a newer comparison again stops the older work (decision 170 (e), Stage 10 Part D)', async () => {
  releaseKept();
  const replies: FromWorker[] = [];
  const [old, neu] = slowPair();
  await handleRequest({ type: 'compare', id: 1, options: {}, old: sent(old), new: sent(neu) }, (m) => replies.push(m), compareFiles);
  const older = handleRequest(
    { type: 'recompare', id: 2, options: { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true } },
    (m) => replies.push(m), compareFiles,
  );
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  // The newer request replaces the older one: the older work stops (the newer one is answered).
  const newer = handleRequest({ type: 'recompare', id: 3, options: ON }, (m) => replies.push(m), compareFiles);
  await Promise.all([older, newer]);
  const olderAnswer = replies.filter((m) => 'id' in m && m.id === 2).at(-1);
  const newerAnswer = replies.filter((m) => 'id' in m && m.id === 3).at(-1);
  assert.ok(newerAnswer?.type === 'recompared', 'the newer answer is given');
  assert.ok(olderAnswer?.type === 'failed', `the older work stopped: ${JSON.stringify(olderAnswer?.type)}`);
  releaseKept();
});
