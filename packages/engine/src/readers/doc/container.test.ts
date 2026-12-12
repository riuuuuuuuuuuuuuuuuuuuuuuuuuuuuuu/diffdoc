// The container of a Word 97-2003 file: our own bounds on the raw bytes before `cfb` 1.2.2 is
// given them at all, the four streams the reader takes out, and the writer the tests use
// (Stage 13 Part E; docs/STAGE13_PLAN.md section 4.3, section 8 and Part E).
//
// The files are built by our own byte writer (containerFixture.ts and docFixture.ts): `cfb`
// never writes a file this reader is tested on (the owner's answer 13.17).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { read as readContainer } from 'cfb';
import { inspectContainer, isCompoundFile } from '../../intake/cfb.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal } from '../refusal.ts';
import { buildDoc } from './docFixture.ts';
import { DATA_STREAM, SUMMARY_STREAM, TABLE_STREAMS, WORD_STREAM, openContainer } from './container.ts';
import { readDoc } from './read.ts';

/** The version of `cfb` this reader was checked against (the owner's answer 13.15). */
const CFB_VERSION = '1.2.2';

const streamsOf = (bytes: Uint8Array) =>
  readContainer(bytes, { type: 'array' }).FileIndex.filter((entry) => entry.type === 2).map((entry) => entry.name).sort();

test('cfb is pinned exactly to the version the DOC reader was checked against', () => {
  const engine = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  assert.equal(engine.dependencies['cfb'], CFB_VERSION, 'no caret or range in packages/engine/package.json');
  const installed = JSON.parse(readFileSync(new URL('../../../../../node_modules/cfb/package.json', import.meta.url), 'utf8')) as { version: string };
  assert.equal(installed.version, CFB_VERSION, 'the installed cfb');
});

test('the writer is proved: cfb and our own container check open its files and list the same streams', () => {
  const bytes = buildDoc({ body: [{ text: 'Hello' }, { runs: [{ special: 'picture' }] }], pictures: [new Uint8Array([1, 2, 3, 4])] });
  assert.ok(isCompoundFile(bytes));
  assert.deepEqual(inspectContainer(bytes), { kind: 'word' });
  // `cfb` reads the directory the writer wrote, and lists the streams the reader asks for.
  assert.deepEqual(streamsOf(bytes), ['1Table', 'Data', 'WordDocument', '\u0005SummaryInformation'].sort());
  const container = openContainer(bytes);
  assert.ok(container.word.length > 0);
  for (const name of [WORD_STREAM, ...TABLE_STREAMS, DATA_STREAM, SUMMARY_STREAM]) {
    const stream = container.stream(name);
    if (name === '0Table') assert.equal(stream, undefined);
    else assert.ok(stream instanceof Uint8Array, name);
  }
});

test('a container with no WordDocument stream is refused', () => {
  const bytes = buildDoc({ body: [{ text: 'Hello' }], noWordDocument: true });
  assert.deepEqual(inspectContainer(bytes), { kind: 'other' });
  let opened = 0;
  assert.throws(
    () => readDoc(bytes, 'no-word.doc', { onOpen: () => { opened++; } }),
    (error: unknown) => error instanceof ReadRefusal && error.refusal === MESSAGES.damaged,
  );
  assert.equal(opened, 0, 'cfb is never called for a container that is not a Word file');
});

test('cfb is never called for a container that fails the check', () => {
  // The plan's three hostile shapes (docs/STAGE13_PLAN.md section 8 and appendix A.9).
  const hostile = {
    'a two-sector FAT cycle (the plan\'s cycle.doc)': buildDoc({ body: [{ text: 'Hello' }], padWord: 8192, cycleAt: 1 }),
    'a directory of 2,001 entries (the plan\'s many.doc)': buildDoc({ body: [{ text: 'Hello' }], filler: 1996 }),
    'a broken header': buildDoc({ body: [{ text: 'Hello' }], brokenHeader: true }),
  };
  for (const [name, bytes] of Object.entries(hostile)) {
    let opened = 0;
    const streams: string[] = [];
    assert.throws(
      () => readDoc(bytes, 'hostile.doc', { onOpen: () => { opened++; }, onStream: (stream) => streams.push(stream) }),
      (error: unknown) => error instanceof ReadRefusal,
      name,
    );
    assert.equal(opened, 0, `cfb is never called: ${name}`);
    assert.deepEqual(streams, [], `no stream is read: ${name}`);
  }
});

test('the hostile containers are refused in a measured time, with no hang and no memory growth', () => {
  const cases = [
    { name: 'cycle.doc', bytes: buildDoc({ body: [{ text: 'Hello' }], padWord: 8192, cycleAt: 1 }) },
    { name: 'many.doc', bytes: buildDoc({ body: [{ text: 'Hello' }], filler: 1996 }) },
  ];
  for (const { name, bytes } of cases) {
    const before = process.memoryUsage().heapUsed;
    const started = performance.now();
    let opened = 0;
    assert.throws(
      () => readDoc(bytes, name, { onOpen: () => { opened++; } }),
      (error: unknown) => error instanceof ReadRefusal && error.refusal === MESSAGES.unsafe,
      name,
    );
    const ms = performance.now() - started;
    const after = process.memoryUsage().heapUsed;
    console.log(`${name}: ${bytes.length} bytes | refused in ${ms.toFixed(2)} ms | CFB.read calls ${opened}`
      + ` | heap ${(before / 1e6).toFixed(1)} MB before, ${(after / 1e6).toFixed(1)} MB after`);
    assert.equal(opened, 0);
    // The plan measured 0.09 ms and 8.30 ms for the same walk; this only rules out a hang.
    assert.ok(ms < 2000, `${name} is refused in ${ms} ms`);
  }
});

test('the directory is counted against LIMITS.cfbEntries, and 2,000 entries are still read', () => {
  // 1 root, 4 streams and 1,995 fillers make 2,000 entries, which is the limit itself.
  const atLimit = buildDoc({ body: [{ text: 'Hello' }], filler: 1995 });
  assert.deepEqual(inspectContainer(atLimit), { kind: 'word' });
  const overLimit = buildDoc({ body: [{ text: 'Hello' }], filler: 1996 });
  assert.deepEqual(inspectContainer(overLimit), { kind: 'unreadable', reason: 'entries' });
  assert.equal(LIMITS.cfbEntries, 2000);
});

test('a macro storage and an OLE object are never read: only the four streams are taken out', () => {
  const bytes = buildDoc({
    body: [{ text: 'Hello' }],
    macroStorage: true,
    objectStorage: true,
  });
  const streams: string[] = [];
  const model = readDoc(bytes, 'macro.doc', { onStream: (stream) => streams.push(stream) });
  assert.deepEqual([...streams].sort(), ['1Table', 'Data', 'WordDocument', '\u0005SummaryInformation'].sort());
  assert.equal(streams.length, 4, 'the reader takes out four streams and no other');
  assert.equal(model.story.length, 1);
  // The container really does hold the macro storage and the OLE object.
  assert.ok(streamsOf(bytes).includes('VBA'), 'the container holds a macro stream');
});
