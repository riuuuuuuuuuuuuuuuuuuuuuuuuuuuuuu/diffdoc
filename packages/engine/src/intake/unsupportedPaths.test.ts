// The search of 2026-12-13 (Stage 13 Parts F and G, round 3). The owner asked for every path in
// the front desk where a file whose ending is one DiffDoc compares (any ending named in the
// COMPARES sentence, or any name of the Text & Code family) can still be answered "DiffDoc doesn't
// support .X files. It compares ...".
//
// What the search looks at: every such name (13 endings and 156 family names), against 28 kinds of
// bytes, through both ways into the front desk (`checkFiles` with the whole file, and `readFile`
// with a file the page holds, which looks at the first 8,192 bytes first). The only place the
// unsupported message is made is `unsupported` in intake.ts. It is reached when `detectFormat`
// says the bytes are of no known type (the one other way there, a name that claims one of the three
// new endings on bytes that are another of the three, can only be a name with one of those three
// endings, and they are readable endings). For a name of the family `detectFormat` says "no known
// type" only for a zip that is not a Word file or for bytes with a NUL byte in the first 8,192, so
// the kinds of bytes below cover every case: a zip that is not a Word file (with and without a NUL
// byte in the head), bytes with and without a NUL byte, and the formats that are told apart by
// their first bytes.
//
// What it found in round 3: ONE path. A Text & Code file whose bytes start with the zip signature
// `PK\x03\x04` and whose first 8,192 bytes hold no NUL byte was answered "DiffDoc doesn't support
// .X files" (or "DiffDoc doesn't support this kind of file." when the name has no ending), because
// it is not "binary" (the Stage 12 Part D rule that makes a binary .py file damaged needs a NUL
// byte) and its ending is not one of the readable endings.
//
// The owner's answer of 2026-12-13, 13.31: that path is answered with `MESSAGES.damaged`, what a
// binary file named .py already gets (the answer key's unsafe-41). The search must now find ZERO
// paths where a compared ending or a Text & Code name gets the unsupported message.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, readFile, type FileSource } from './intake.ts';
import { extensionOf } from './detect.ts';
import { CODE_FORMATS } from './codeFormats.ts';
import { MESSAGES } from '../model/messages.ts';
import { LIMITS } from '../model/limits.ts';
import { buildOdt } from '../readers/odt/fixture.ts';
import { buildRtf, binRtf, deepRtf } from '../readers/rtf/fixture.ts';
import { buildDoc } from '../readers/doc/docFixture.ts';

const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s);
const ZIP = [0x50, 0x4b, 0x03, 0x04];

/** A zip of stored entries, in order (CRCs are left at 0: nothing here reads them). */
function zip(entries: readonly (readonly [string, Uint8Array | string])[]): Uint8Array {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = typeof content === 'string' ? bytes(content) : content;
    const n = encoder.encode(name);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, n.length, true);
    local.push(new Uint8Array(header.buffer), n, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, n.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...local, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}

const ODT_TYPE = 'application/vnd.oasis.opendocument.text';
const WORD_MAIN = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>';
/** The same zip with every NUL byte of its first 8,192 bytes turned into a 1. */
const withoutNulInHead = (z: Uint8Array) => {
  const copy = new Uint8Array(z);
  for (let i = 0; i < Math.min(copy.length, 8192); i++) if (copy[i] === 0) copy[i] = 1;
  return copy;
};
const longZip = zip([['notes.txt', 'a'.repeat(9_000)]]);
const depthPastHead = LIMITS.rtfMaxDepth + 10;

/** The labels of the kinds of bytes that begin with the zip signature and hold no NUL byte. */
const ZIP_WITHOUT_NUL = [
  'the zip signature, then text (no NUL byte)',
  'the zip signature, then long text (no NUL byte in the first 8,192 bytes)',
  'a real zip that is neither a Word file nor an ODT, its first 8,192 bytes without a NUL byte',
  'an OpenDocument Text package, its first 8,192 bytes without a NUL byte',
] as const;

const PAYLOADS: readonly (readonly [string, Uint8Array])[] = [
  ['text', bytes('print("hello")\n')],
  ['text with a NUL byte', bytes('a\u0000b')],
  [ZIP_WITHOUT_NUL[0], new Uint8Array([...ZIP, ...bytes('print("hello")\n')])],
  ['the zip signature, then a NUL byte', new Uint8Array([...ZIP, 0, 0, ...bytes('print("hello")\n')])],
  [ZIP_WITHOUT_NUL[1], new Uint8Array([...ZIP, ...bytes('a'.repeat(9_000))])],
  ['the zip signature, then long text with a NUL byte in the first 8,192 bytes', new Uint8Array([...ZIP, ...bytes('a'.repeat(100)), 0, ...bytes('a'.repeat(9_000))])],
  [ZIP_WITHOUT_NUL[2], withoutNulInHead(longZip)],
  [ZIP_WITHOUT_NUL[3], withoutNulInHead(buildOdt({ stored: true, body: `<text:p>${'a'.repeat(9_000)}</text:p>` }))],
  ['a real zip that is neither a Word file nor an ODT, as written', zip([['notes.txt', 'hello']])],
  ['a Word file (a zip with word/document.xml)', zip([['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'], ['word/document.xml', WORD_MAIN]])],
  ['an OpenDocument Text package', buildOdt({})],
  ['a zip that is both (the hybrid)', zip([['mimetype', ODT_TYPE], ['word/document.xml', WORD_MAIN]])],
  ['a Word 97-2003 container', buildDoc({})],
  ['the first bytes of a Compound File container, with no directory', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Uint8Array(24)])],
  ['an RTF', buildRtf({})],
  ['an RTF with a picture (NUL bytes)', binRtf(new Uint8Array(22))],
  ['a 10,000-deep RTF', deepRtf(10_000)],
  ['an RTF whose depth passes the limit only after the first 8,192 bytes', buildRtf({ body: `\\pard\\plain ${'a'.repeat(9_000)}\\par${'{'.repeat(depthPastHead)}${'}'.repeat(depthPastHead)}` })],
  ['the first bytes of a PDF', bytes('%PDF-1.7\n1 0 obj\n')],
  ['the first bytes of a PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])],
  ['the first bytes of a JPEG', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])],
  ['the first bytes of a WebP', bytes('RIFF\u0001\u0002\u0003\u0004WEBP')],
  ['an SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')],
  ['an empty file', new Uint8Array(0)],
  ['the bytes 0 to 255', new Uint8Array(256)],
  ['the bytes 1 to 255 (no NUL byte)', new Uint8Array(256).map((_, i) => i + 1)],
  ['long text (no NUL byte)', bytes('a'.repeat(9_000))],
  ['long text with a NUL byte after the first 8,192 bytes', new Uint8Array([...bytes('a'.repeat(9_000)), 0])],
];

/** The endings of the formats that have a reader (intake.ts's READABLE_ENDINGS, written out). */
const READABLE_ENDINGS = ['pdf', 'docx', 'txt', 'md', 'markdown', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'odt', 'rtf', 'doc'];

/** Every name whose ending is one DiffDoc compares: the 13 endings, and the 156 family names. */
const COMPARED_NAMES: readonly string[] = [
  ...READABLE_ENDINGS.map((ending) => `probe.${ending}`),
  ...CODE_FORMATS.map((entry) => (entry.key === 'ending' ? `probe.${entry.ending}` : entry.key === 'name' ? entry.name : `probe${entry.suffix}`)),
];

const source = (name: string, content: Uint8Array): FileSource => ({
  name, size: content.length,
  slice: (start = 0, end = content.length) => ({ arrayBuffer: async () => new Uint8Array(content.subarray(start, end)).buffer }),
  arrayBuffer: async () => new Uint8Array(content).buffer,
});

const isUnsupported = (name: string, message: string) =>
  message === MESSAGES.unsupportedFormat(extensionOf(name)) || message === MESSAGES.unsupportedKind;

test('the search of 2026-12-13: no name whose ending is one DiffDoc compares is answered "DiffDoc doesn\'t support .X files" (13.31: the one path it found is answered damaged)', async () => {
  const hits: { name: string; label: string; way: string; message: string }[] = [];
  let answers = 0;
  let onThePath = 0;
  for (const name of COMPARED_NAMES) {
    for (const [label, payload] of PAYLOADS) {
      const check = checkFiles({ name, bytes: payload }, { name, bytes: payload });
      const read = await readFile(source(name, payload), 'old');
      for (const [way, answer] of [['checkFiles', check], ['readFile', read]] as const) {
        answers++;
        if (answer.kind !== 'refused') continue;
        if (isUnsupported(name, answer.message)) hits.push({ name, label, way, message: answer.message });
        // The path of round 3: a Text & Code name whose ending is not a readable ending, on bytes
        // that start with the zip signature and hold no NUL byte in the first 8,192 bytes.
        if ((ZIP_WITHOUT_NUL as readonly string[]).includes(label) && !READABLE_ENDINGS.includes(extensionOf(name))) {
          assert.equal(answer.message, MESSAGES.damaged, `${name} | ${label} | ${way}`);
          onThePath++;
        }
      }
    }
  }
  console.log(`  the search: ${COMPARED_NAMES.length} names x ${PAYLOADS.length} kinds of bytes x 2 ways in = ${answers} answers; unsupported paths found: ${hits.length}`);
  for (const hit of hits) console.log(`  ${hit.name} | ${hit.label} | ${hit.way} | ${hit.message}`);
  console.log(`  the ${onThePath} answers on the path of round 3 are all "${MESSAGES.damaged}"`);
  // ZERO paths: no ending named in the COMPARES sentence and no name of the Text & Code family is
  // answered the unsupported message, for any kind of bytes.
  assert.deepEqual(hits, []);
  // The path of round 3 is still there, and every one of its answers is the damaged message.
  const namesOnThePath = COMPARED_NAMES.filter((name) => !READABLE_ENDINGS.includes(extensionOf(name)));
  assert.equal(onThePath, namesOnThePath.length * ZIP_WITHOUT_NUL.length * 2);
});

// Stage 13 Part H round 2 (the owner's answer 13.26 read as it is written): under the endings
// .odt, .rtf and .doc, a file whose bytes are not that format is refused with MESSAGES.damaged.
// The search above never saw the hole, because a file that is ACCEPTED is not answered the
// unsupported message: a Word file named .odt, a PDF named .rtf or a picture named .doc were read
// as what their bytes are. This table states the answer of the front desk for each of the three
// endings and each of the 28 kinds of bytes above, and fails when a kind that is not the ending's
// own format is ever accepted.

/** The kinds of bytes above that ARE the format of the ending (its own format). */
const OWN_FORMAT: Readonly<Record<string, readonly string[]>> = {
  odt: ['an OpenDocument Text package', ZIP_WITHOUT_NUL[3]],
  rtf: ['an RTF', 'an RTF with a picture (NUL bytes)', 'a 10,000-deep RTF',
    'an RTF whose depth passes the limit only after the first 8,192 bytes'],
  doc: ['a Word 97-2003 container'],
};

const answerOf = (answer: ReturnType<typeof checkFiles> | Awaited<ReturnType<typeof readFile>>): string =>
  answer.kind === 'accepted' ? `accepted as ${answer.old}` : answer.kind === 'read' ? 'read' : `refused: ${answer.message}`;

test('under .odt, .rtf and .doc, a kind of bytes that is not that format is never accepted (13.26; Stage 13 Part H round 2)', async () => {
  const rows: string[] = [];
  for (const ending of ['odt', 'rtf', 'doc'] as const) {
    const name = `probe.${ending}`;
    for (const [label, payload] of PAYLOADS) {
      const check = checkFiles({ name, bytes: payload }, { name, bytes: payload });
      const read = await readFile(source(name, payload), 'old');
      const own = OWN_FORMAT[ending]!.includes(label);
      rows.push(`  ${name.padEnd(9)} | ${own ? 'own format ' : 'something else'} | ${label.padEnd(72)} | checkFiles ${answerOf(check)} | readFile ${answerOf(read)}`);
      if (!own) {
        // The rule: bytes that are not the format of the ending are never accepted.
        assert.equal(check.kind, 'refused', `${name} | ${label} | checkFiles`);
        assert.equal(read.kind, 'refused', `${name} | ${label} | readFile`);
      }
      // The two refusals the owner gave stay as they are.
      if (label === 'a zip that is both (the hybrid)') {
        assert.equal(check.kind === 'refused' ? check.message : '', MESSAGES.unsafe, `${name} | the hybrid | checkFiles`);
        assert.equal(read.kind === 'refused' ? read.message : '', MESSAGES.unsafe, `${name} | the hybrid | readFile`);
      }
      if (label === 'a 10,000-deep RTF') {
        const want = ending === 'rtf' ? MESSAGES.unsafe : MESSAGES.damaged;
        assert.equal(check.kind === 'refused' ? check.message : '', want, `${name} | a 10,000-deep RTF | checkFiles`);
        assert.equal(read.kind === 'refused' ? read.message : '', want, `${name} | a 10,000-deep RTF | readFile`);
      }
    }
  }
  console.log(`  the three endings x the ${PAYLOADS.length} kinds of bytes (checkFiles with the whole file, readFile with the first 8,192 bytes first):`);
  for (const row of rows) console.log(row);
  assert.equal(rows.length, 3 * PAYLOADS.length);
});

test('the path the search found (13.31): a Text & Code file that starts with the zip signature and holds no NUL byte in its first 8,192 bytes is answered "This file is damaged and couldn\'t be opened."', async () => {
  const short = new Uint8Array([...ZIP, ...bytes('print("hello")\n')]);
  const long = new Uint8Array([...ZIP, ...bytes('a'.repeat(9_000))]);
  const show = (name: string, content: Uint8Array) => console.log(`  ${name} (${content.length} bytes): ${MESSAGES.damaged}`);

  // A code file, a data file, a whole name with an ending that is not in the family table, and
  // two whole names with no ending at all. Before 13.31 the first three were answered "DiffDoc
  // doesn't support .py / .json / .sum files" and the last two "DiffDoc doesn't support this kind
  // of file."
  for (const name of ['probe.py', 'probe.json', 'go.sum', 'Makefile', '.cursorrules']) {
    assert.deepEqual(checkFiles({ name, bytes: short }, { name, bytes: short }), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, name);
    assert.deepEqual(await readFile(source(name, short), 'old'), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, name);
    show(name, short);
  }
  // The same for a file longer than the first 8,192 bytes, and for a real zip whose first 8,192
  // bytes hold no NUL byte: `readFile` looks at the head first and decides on the file list.
  for (const [label, content] of [['long', long], ['a real zip', withoutNulInHead(longZip)]] as const) {
    assert.deepEqual(checkFiles({ name: 'probe.py', bytes: content }, { name: 'probe.py', bytes: content }), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, label);
    assert.deepEqual(await readFile(source('probe.py', content), 'old'), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, label);
    show(`probe.py, ${label}`, content);
  }
  // It is what a binary file named .py already gets (the answer key's unsafe-41): the same
  // message, with a NUL byte in the first 8,192 bytes instead of the zip signature.
  const binary = new Uint8Array([...bytes('a'), 0, ...bytes('b')]);
  assert.deepEqual(checkFiles({ name: 'probe.py', bytes: binary }, { name: 'probe.py', bytes: binary }), { kind: 'refused', file: 'old', message: MESSAGES.damaged });
  // The same bytes with a NUL byte in the first 8,192 bytes, and under the readable endings, were
  // damaged before 13.31 and are damaged still.
  const withNul = new Uint8Array([...ZIP, 0, 0, ...bytes('print("hello")\n')]);
  for (const name of ['probe.py', 'probe.txt', 'probe.md']) {
    assert.deepEqual(checkFiles({ name, bytes: withNul }, { name, bytes: withNul }), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, name);
  }
  for (const name of ['probe.txt', 'probe.md', 'probe.markdown', 'CMakeLists.txt']) {
    assert.deepEqual(checkFiles({ name, bytes: short }, { name, bytes: short }), { kind: 'refused', file: 'old', message: MESSAGES.damaged }, name);
  }
});
