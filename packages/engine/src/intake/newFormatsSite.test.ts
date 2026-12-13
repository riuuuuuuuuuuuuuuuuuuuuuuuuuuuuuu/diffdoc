// Stage 13 Part F: the three new document formats through the WHOLE engine, the front desk
// included. One pair of each format is compared with `compareFiles` (the one way in), so the
// test proves what the site does: the file is accepted under its own ending, read by its own
// reader and compared with the Word labels and locations.
//
// The files are built by each reader's own fixture (they are the same bytes the readers' own
// tests use), so nothing is fetched and no library writes a container.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFiles } from '../compare.ts';
import { formatLocation } from '../model/location.ts';
import { MESSAGES } from '../model/messages.ts';
import { LIMITS } from '../model/limits.ts';
import { checkFiles, readFile, type FileSource } from './intake.ts';
import { buildOdt } from '../readers/odt/fixture.ts';
import { buildRtf } from '../readers/rtf/fixture.ts';
import { buildDoc } from '../readers/doc/docFixture.ts';
import { useDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';

useDecoder(sharpDecoder);

const result = async (oldName: string, oldBytes: Uint8Array, newName: string, newBytes: Uint8Array) => {
  const outcome = await compareFiles({ name: oldName, bytes: oldBytes }, { name: newName, bytes: newBytes }, {});
  assert.equal(outcome.kind, 'result', outcome.kind === 'refused' ? outcome.message : '');
  return outcome as Extract<typeof outcome, { kind: 'result' }>;
};
const brief = (card: { type: string; label: string; location: Parameters<typeof formatLocation>[0] }) =>
  `${card.type} ${card.label} @ ${formatLocation(card.location)}`;

test('an ODT pair is compared end to end, the front desk included', async () => {
  const body = (month: string) => `<text:h text:outline-level="1">2. Timeline</text:h>`
    + `<text:p>The first release is planned for ${month}.</text:p><text:p>A second paragraph.</text:p>`;
  const outcome = await result('old.odt', buildOdt({ body: body('March') }), 'new.odt', buildOdt({ body: body('May') }));
  assert.deepEqual(outcome.changes.map(brief), ['Modified Text changed @ Under "2. Timeline"']);
  assert.equal(outcome.fileDetails.old.format, 'odt');
  assert.equal(outcome.fileDetails.new.format, 'odt');
  assert.deepEqual(outcome.notices, []);
});

test('an RTF pair is compared end to end, the front desk included', async () => {
  const body = (month: string) => `\\pard\\plain\\s1 2. Timeline\\par\\pard\\plain The first release is planned for ${month}.\\par`
    + '\\pard\\plain A second paragraph.\\par';
  const outcome = await result('old.rtf', buildRtf({ body: body('March') }), 'new.rtf', buildRtf({ body: body('May') }));
  assert.deepEqual(outcome.changes.map(brief), ['Modified Text changed @ Under "2. Timeline"']);
  assert.equal(outcome.fileDetails.old.format, 'rtf');
  assert.equal(outcome.fileDetails.new.format, 'rtf');
});

test('a DOC pair is compared end to end, the front desk included', async () => {
  const body = (month: string) => [
    { text: '2. Timeline', outlineLevel: 0 },
    { text: `The first release is planned for ${month}.` },
    { text: 'A second paragraph.' },
  ];
  const outcome = await result('old.doc', buildDoc({ body: body('March') }), 'new.doc', buildDoc({ body: body('May') }));
  assert.deepEqual(outcome.changes.map(brief), ['Modified Text changed @ Under "2. Timeline"']);
  assert.equal(outcome.fileDetails.old.format, 'doc');
  assert.equal(outcome.fileDetails.new.format, 'doc');
});

test('the page count of each format reaches the File details panel', async () => {
  // An ODT stores its own count in meta.xml, an RTF in \info's \nofpages, a DOC in the Dop.
  const odt = buildOdt({ meta: '<meta:document-statistic meta:page-count="5"/>' });
  const rtf = buildRtf({ body: '{\\info{\\nofpages5}}\\pard\\plain Hello\\par' });
  const doc = buildDoc({ body: [{ text: 'One page' }], dopPages: 5 });
  for (const [extension, bytes] of [['odt', odt], ['rtf', rtf], ['doc', doc]] as const) {
    const outcome = await result(`old.${extension}`, bytes, `new.${extension}`, bytes);
    assert.equal(outcome.fileDetails.old.pageCount, 5, extension);
    assert.equal(outcome.fileDetails.new.pageCount, 5, extension);
    // The same bytes on both sides are the same document.
    assert.deepEqual(outcome.notices, [MESSAGES.identical], extension);
  }
});

test('a file of the three formats is refused when it is paired with another format (13.1)', async () => {
  const odt = buildOdt({});
  const rtf = buildRtf({});
  const doc = buildDoc({});
  const refusal = await compareFiles({ name: 'old.odt', bytes: odt }, { name: 'new.rtf', bytes: rtf }, {});
  assert.deepEqual(refusal, { kind: 'refused', file: 'both', message: MESSAGES.cannotPair });
  const withDoc = await compareFiles({ name: 'old.odt', bytes: odt }, { name: 'new.doc', bytes: doc }, {});
  assert.deepEqual(withDoc, { kind: 'refused', file: 'both', message: MESSAGES.cannotPair });
  // A Word file and an ODT file are two document formats of different kinds.
  const docx = await compareFiles({ name: 'old.doc', bytes: doc }, { name: 'new.odt', bytes: odt }, {});
  assert.deepEqual(docx, { kind: 'refused', file: 'both', message: MESSAGES.cannotPair });
});

test('an RTF whose deepest groups are past the first 8,192 bytes is refused as unsafe, by the same rule (13.30)', async () => {
  // The page's front desk looks at the first 8,192 bytes only, and they are within the limit, so
  // the file is read; the comparison sees the whole file and refuses it with the message a file
  // whose depth shows in the first bytes gets (the owner's answer of 2026-12-13, 13.30).
  const depth = LIMITS.rtfMaxDepth + 10;
  const deep = buildRtf({ body: `\\pard\\plain ${'a'.repeat(9_000)}\\par${'{'.repeat(depth)}${'}'.repeat(depth)}` });
  const source: FileSource = {
    name: 'old.rtf', size: deep.length,
    slice: (start = 0, end = deep.length) => ({ arrayBuffer: async () => new Uint8Array(deep.subarray(start, end)).buffer }),
    arrayBuffer: async () => new Uint8Array(deep).buffer,
  };
  assert.equal((await readFile(source, 'old')).kind, 'read');
  const outcome = await compareFiles({ name: 'old.rtf', bytes: deep }, { name: 'new.rtf', bytes: deep }, {});
  assert.deepEqual(outcome, { kind: 'refused', file: 'old', message: MESSAGES.unsafe });
});

test('an encrypted ODT is refused with its own message, and the front desk lets it through', async () => {
  const manifest = '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
    + '<manifest:file-entry manifest:full-path="content.xml"><manifest:encryption-data manifest:checksum-type="SHA1" manifest:checksum="abc"/></manifest:file-entry>'
    + '</manifest:manifest>';
  const bytes = buildOdt({ manifestXml: manifest });
  const source: FileSource = {
    name: 'old.odt', size: bytes.length,
    slice: (start = 0, end = bytes.length) => ({ arrayBuffer: async () => new Uint8Array(bytes.subarray(start, end)).buffer }),
    arrayBuffer: async () => new Uint8Array(bytes).buffer,
  };
  // The front desk accepts it (the package is an ODT under its own ending): the reader refuses it.
  assert.equal(checkFiles({ name: 'old.odt', bytes }, { name: 'new.odt', bytes }).kind, 'accepted');
  assert.equal((await readFile(source, 'old')).kind, 'read');
  const outcome = await compareFiles({ name: 'old.odt', bytes }, { name: 'new.odt', bytes }, {});
  assert.deepEqual(outcome, { kind: 'refused', file: 'old', message: MESSAGES.passwordProtectedOdt });
});
