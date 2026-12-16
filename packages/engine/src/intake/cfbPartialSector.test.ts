// A chain may end in the file's last, partial sector, and nowhere else (Stage 14 Part B; the
// owner's answers of 2026-12-16 to 14.15 and 14.33).
//
// The files are built by our own byte writer (`partialSectorFixture.ts`), which puts the big
// streams last so that cutting bytes off the end of the file cuts the last sector of a stream and
// leaves the FAT whole: the shape of the real workbook the Stage 13 check refused
// (`ex45698-22488.xls`, 9,269 whole sectors and 65 bytes of a 9,270th). `cfb` never writes a file
// these tests are checked on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read as readContainer } from 'cfb';
import { inspectContainer, isCompoundFile, streamHead } from './cfb.ts';
import { checkFiles } from './intake.ts';
import { recogniseSpreadsheet } from './spreadsheets.ts';
import { LIMITS } from '../model/limits.ts';
import { MESSAGES } from '../model/messages.ts';
import { ReadRefusal } from '../readers/refusal.ts';
import { buildDoc } from '../readers/doc/docFixture.ts';
import { openContainer } from '../readers/doc/container.ts';
import { readDoc } from '../readers/doc/read.ts';
import { biffWorkbookStream, packContainer, wordStream, type PackedStream } from './partialSectorFixture.ts';

const END_OF_CHAIN = 0xfffffffe;
const FREE_SECTOR = 0xffffffff;
const WORKBOOK = biffWorkbookStream(8192);
const CUT = 65;

test('a chain that ends in the file\'s last, partial sector is read (14.15 and 14.33)', () => {
  const whole = packContainer([{ name: 'Workbook', data: WORKBOOK }]);
  assert.equal(whole.bytes.length % 512, 0, 'the whole file ends on a sector boundary');
  assert.deepEqual(inspectContainer(whole.bytes), { kind: 'other' });

  const cut = packContainer([{ name: 'Workbook', data: WORKBOOK }], { cut: CUT });
  assert.equal(cut.bytes.length, whole.bytes.length - CUT);
  assert.equal(cut.bytes.length % 512, 512 - CUT, 'the last sector holds 65 bytes');
  assert.equal(cut.lastSector, cut.sectors - 1, 'the partial sector is the file\'s last one');
  assert.deepEqual(inspectContainer(cut.bytes), { kind: 'other' }, 'the chain may end there');
  // The front desk reads the first record of the Workbook stream, and it is a BIFF BOF.
  assert.deepEqual([...streamHead(cut.bytes, ['Workbook', 'Book'], 4)!], [0x09, 0x08, 0x10, 0x00]);
  assert.equal(recogniseSpreadsheet(cut.bytes, 'book.xls'), 'xls');
});

test('the exception is narrow: a chain that does not END in the file\'s last, partial sector is refused', () => {
  const base = [{ name: 'Workbook', data: WORKBOOK }] as const;
  const whole = packContainer(base);
  const last = whole.lastSector;

  // The FAT goes on past the partial sector: the chain does not end there.
  const onPast = packContainer(base, { cut: CUT, lastSectorEntry: last - 1 });
  assert.deepEqual(inspectContainer(onPast.bytes), { kind: 'unreadable', reason: 'chain' }, 'a chain that goes on past it');

  // The FAT sends the chain to a sector the file does not hold at all.
  const offTheFile = packContainer(base, { cut: CUT, lastSectorEntry: whole.sectors });
  assert.deepEqual(inspectContainer(offTheFile.bytes), { kind: 'unreadable', reason: 'chain' }, 'a sector outside the file');

  // The FAT marks the partial sector free: the chain does not end there.
  const freed = packContainer(base, { cut: CUT, lastSectorEntry: FREE_SECTOR });
  assert.deepEqual(inspectContainer(freed.bytes), { kind: 'unreadable', reason: 'chain' }, 'a marker that is not the end of the chain');

  // The end of the chain is written where the file holds it whole: the chain ends in a whole
  // sector and the partial last sector is used by no chain at all. That is today's answer too
  // (the strict check only refuses a chain that USES a sector the file does not hold whole).
  const before = packContainer(base, { cut: CUT, patch: [{ sector: last - 1, entry: END_OF_CHAIN }] });
  assert.deepEqual(inspectContainer(before.bytes), { kind: 'other' }, 'a chain that ends in a whole sector is untouched');
});

test('the exception cannot be used to loop: a partial sector belongs to one chain, as any other', () => {
  const streams = [
    { name: 'First', data: new Uint8Array(8192).fill(0x41) },
    { name: 'Second', data: new Uint8Array(8192).fill(0x42) },
  ];
  const whole = packContainer(streams);
  const second = whole.starts.get('Second')!;
  const first = whole.starts.get('First')!;
  // Both chains end in the file's last sector: the second one walks it first, and the first one
  // meets a sector it has already seen.
  const shared = packContainer(streams, { cut: CUT, patch: [{ sector: first + 15, entry: whole.lastSector }] });
  assert.equal(second + 15, whole.lastSector, 'the second stream\'s chain ends in the file\'s last sector');
  assert.deepEqual(inspectContainer(shared.bytes), { kind: 'unreadable', reason: 'chain' }, 'two chains may not share the partial sector');
  // And a chain that comes back to it is a cycle, refused as before.
  const cycle = packContainer(streams, { cut: CUT, patch: [{ sector: whole.lastSector, entry: second }] });
  assert.deepEqual(inspectContainer(cycle.bytes), { kind: 'unreadable', reason: 'chain' }, 'a chain may not come back to the partial sector');
});

test('every other hostile shape of 13.33 stays refused exactly as today', () => {
  // The two shapes the owner's answer 13.33 names, built by the DOC fixture's own writer.
  const cycle = buildDoc({ body: [{ text: 'Hello' }], padWord: 8192, cycleAt: 1 });
  assert.deepEqual(inspectContainer(cycle), { kind: 'unreadable', reason: 'chain' });
  const many = buildDoc({ body: [{ text: 'Hello' }], filler: 1996 });
  assert.deepEqual(inspectContainer(many), { kind: 'unreadable', reason: 'entries' });
  assert.equal(LIMITS.cfbEntries, 2000);
  // A broken header is still a header this code cannot read.
  assert.deepEqual(inspectContainer(buildDoc({ body: [{ text: 'Hello' }], brokenHeader: true })), { kind: 'unreadable', reason: 'header' });
  // The same two shapes with the file's last sector cut short: the cut changes nothing.
  assert.deepEqual(inspectContainer(cycle.subarray(0, cycle.length - CUT)), { kind: 'unreadable', reason: 'chain' });
  assert.deepEqual(inspectContainer(many.subarray(0, many.length - CUT)), { kind: 'unreadable', reason: 'entries' });
});

/** The streams of a Word file built by the DOC fixture, taken out with `cfb` and packed again by our own writer. */
function repackDoc(padding: number): { readonly original: Uint8Array; readonly packed: Uint8Array } {
  const original = buildDoc({ body: [{ text: 'Hello' }, { text: 'World' }] });
  const entries = readContainer(original, { type: 'array' }).FileIndex;
  const streams: PackedStream[] = entries
    .filter((entry) => entry.type === 2)
    .map((entry) => {
      const data = new Uint8Array(entry.size);
      const content = (entry.content ?? []) as ArrayLike<number>;
      for (let at = 0; at < Math.min(entry.size, content.length); at++) data[at] = content[at]! & 0xff;
      return { name: entry.name, data };
    });
  // A fifth stream the DOC reader never takes out, whose last sector is the file's last one.
  streams.push({ name: 'Padding', data: new Uint8Array(padding).fill(0x50) });
  return { original, packed: packContainer(streams, { cut: CUT }).bytes };
}

test('a Word file whose chain ends in the file\'s last, partial sector is read like the whole one (14.33)', () => {
  const { original, packed } = repackDoc(8192);
  assert.ok(isCompoundFile(packed));
  assert.equal(packed.length % 512, 512 - CUT, 'the last sector of the Padding stream holds 65 bytes');
  assert.deepEqual(inspectContainer(packed), { kind: 'word' });
  // The reader takes out the streams it took out of the whole file, and no other: the Padding
  // stream's chain ends in the partial sector and its bytes are never read.
  const taken: string[] = [];
  const takenWhole: string[] = [];
  let opened = 0;
  const model = readDoc(packed, 'partial.doc', { onOpen: () => { opened++; }, onStream: (name) => taken.push(name) });
  const whole = readDoc(original, 'whole.doc', { onStream: (name) => takenWhole.push(name) });
  assert.equal(opened, 1, 'cfb is called once, for a container that passed our own check');
  assert.deepEqual([...taken].sort(), [...takenWhole].sort());
  assert.ok(!taken.includes('Padding'), 'the stream whose chain ends in the partial sector is never read');
  assert.ok(taken.includes('WordDocument') && taken.includes('1Table'));
  // And it reads the same document as the whole file the fixture wrote.
  assert.deepEqual(model.story, whole.story);
  assert.equal(model.story.length, 2);
});

test('cutting the last sector off a Word file never throws anything but a refusal', () => {
  const { original, packed } = repackDoc(8192);
  const read = (bytes: Uint8Array) => {
    try {
      return `read:${readDoc(bytes, 'cut.doc').story.length}`;
    } catch (error) {
      if (error instanceof ReadRefusal) return `refused:${error.refusal}`;
      throw error;
    }
  };
  const answers = new Set<string>();
  for (let cut = 0; cut <= 512; cut += 1) {
    answers.add(read(packed.subarray(0, packed.length - cut)));
    answers.add(read(original.subarray(0, original.length - cut)));
  }
  for (const answer of answers) {
    assert.ok(answer.startsWith('read:') || answer === `refused:${MESSAGES.damaged}` || answer === `refused:${MESSAGES.unsafe}`,
      `every answer is a read or a refusal of the engine's own messages: ${answer}`);
  }
  // The untruncated files are read; the front desk's own check never throws on any of them.
  assert.ok(answers.has('read:2'));
  assert.doesNotThrow(() => inspectContainer(packed));
  assert.doesNotThrow(() => openContainer(packed));
});

test('the exception is in inspectContainer and nowhere else: the front desk\'s own read of a stream stays strict', () => {
  // The mini stream's chain (the root entry's own stream) ends in the file's last, partial sector,
  // and a small stream lives in it. The container check accepts that chain, and the front desk's
  // own read of a stream's first bytes reads whole sectors only (14.33: "and nowhere else"), so
  // the file is not recognised as a workbook yet and keeps today's answer.
  const small = new Uint8Array(200).fill(0x41);
  small.set([0x09, 0x08, 0x10, 0x00], 0);
  const packed = packContainer([{ name: 'Workbook', data: small }], { cut: CUT });
  assert.equal(packed.miniStreamFirst + Math.ceil((Math.ceil(200 / 64) * 64) / 512) - 1, packed.lastSector, 'the mini stream ends in the last sector');
  assert.deepEqual(inspectContainer(packed.bytes), { kind: 'other' }, 'the chain may end in the file\'s last, partial sector');
  assert.equal(streamHead(packed.bytes, ['Workbook', 'Book'], 4), undefined, 'the front desk reads whole sectors only');
  assert.equal(recogniseSpreadsheet(packed.bytes, 'book.xls'), undefined);
  assert.deepEqual(checkFiles({ name: 'book.xls', bytes: packed.bytes }, { name: 'book.xls', bytes: packed.bytes }),
    { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('xls') }, 'today\'s answer');
});
