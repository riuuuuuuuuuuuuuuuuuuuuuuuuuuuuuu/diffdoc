import type { FileSource } from './intake.ts';

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text);

function zip(entries: readonly (readonly [string, Uint8Array | string])[]): Uint8Array {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const data = typeof content === 'string' ? bytes(content) : content;
    const encodedName = encoder.encode(name);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, encodedName.length, true);
    local.push(new Uint8Array(header.buffer), encodedName, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, encodedName.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), encodedName);
    offset += 30 + encodedName.length + data.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const parts = [...local, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const SECTOR = 512;
const MINI_SECTOR = 64;
const MINI_CUTOFF = 4096;
const END_OF_CHAIN = 0xfffffffe;
const FREE = 0xffffffff;
const FAT_SECTOR = 0xfffffffd;

interface Stream { readonly name: string; readonly data: Uint8Array }

function container(streams: readonly Stream[]): Uint8Array {
  const big = streams.filter((stream) => stream.data.length >= MINI_CUTOFF);
  const small = streams.filter((stream) => stream.data.length > 0 && stream.data.length < MINI_CUTOFF);
  const miniLength = small.reduce(
    (sum, stream) => sum + Math.ceil(stream.data.length / MINI_SECTOR) * MINI_SECTOR,
    0,
  );
  const miniBytes = new Uint8Array(miniLength);
  const miniFirst = new Map<string, number>();
  let miniAt = 0;
  for (const stream of small) {
    miniFirst.set(stream.name, miniAt / MINI_SECTOR);
    miniBytes.set(stream.data, miniAt);
    miniAt += Math.ceil(stream.data.length / MINI_SECTOR) * MINI_SECTOR;
  }
  const sectorsOf = (length: number) => Math.max(1, Math.ceil(length / SECTOR));
  const miniFatEntries = miniLength / MINI_SECTOR;
  const miniFatSectors = miniFatEntries > 0 ? Math.ceil(miniFatEntries / (SECTOR / 4)) : 0;
  const directorySectors = Math.ceil((1 + streams.length) / (SECTOR / 128));
  const miniStreamSectors = Math.ceil(miniLength / SECTOR);
  const bigSectors = big.reduce((sum, stream) => sum + sectorsOf(stream.data.length), 0);
  let fatSectors = 1;
  for (;;) {
    const total = fatSectors + miniFatSectors + directorySectors + miniStreamSectors + bigSectors;
    if (Math.ceil(total / (SECTOR / 4)) <= fatSectors) break;
    fatSectors = Math.ceil(total / (SECTOR / 4));
  }
  const total = fatSectors + miniFatSectors + directorySectors + miniStreamSectors + bigSectors;
  const out = new Uint8Array(512 + total * SECTOR);
  const view = new DataView(out.buffer);
  const u16 = (at: number, value: number) => view.setUint16(at, value, true);
  const u32 = (at: number, value: number) => view.setUint32(at, value >>> 0, true);
  const sectorAt = (sector: number) => 512 + sector * SECTOR;

  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  u16(0x18, 0x003e);
  u16(0x1a, 0x0003);
  u16(0x1c, 0xfffe);
  u16(0x1e, 9);
  u16(0x20, 6);
  u32(0x2c, fatSectors);
  const miniFatStart = fatSectors;
  const directoryStart = miniFatStart + miniFatSectors;
  const miniStreamStart = directoryStart + directorySectors;
  const bigStart = miniStreamStart + miniStreamSectors;
  u32(0x30, directoryStart);
  u32(0x38, MINI_CUTOFF);
  u32(0x3c, miniFatSectors > 0 ? miniFatStart : END_OF_CHAIN);
  u32(0x40, miniFatSectors);
  u32(0x44, END_OF_CHAIN);
  u32(0x48, 0);
  for (let index = 0; index < 109; index++) u32(0x4c + 4 * index, index < fatSectors ? index : FREE);

  const fat = new Uint32Array(total).fill(FREE);
  for (let index = 0; index < fatSectors; index++) fat[index] = FAT_SECTOR;
  const chain = (start: number, count: number) => {
    for (let index = 0; index < count; index++) {
      fat[start + index] = index === count - 1 ? END_OF_CHAIN : start + index + 1;
    }
  };
  chain(miniFatStart, miniFatSectors);
  chain(directoryStart, directorySectors);
  chain(miniStreamStart, miniStreamSectors);
  const first = new Map<string, number>();
  let at = bigStart;
  for (const stream of big) {
    const count = sectorsOf(stream.data.length);
    first.set(stream.name, at);
    chain(at, count);
    at += count;
  }
  for (let index = 0; index < total; index++) {
    const fatSector = Math.floor(index / (SECTOR / 4));
    u32(sectorAt(fatSector) + 4 * (index % (SECTOR / 4)), fat[index]!);
  }

  let miniIndex = 0;
  for (const stream of small) {
    const count = Math.ceil(stream.data.length / MINI_SECTOR);
    for (let index = 0; index < count; index++) {
      const entry = miniIndex + index;
      u32(
        sectorAt(miniFatStart + Math.floor(entry / (SECTOR / 4))) + 4 * (entry % (SECTOR / 4)),
        index === count - 1 ? END_OF_CHAIN : entry + 1,
      );
    }
    miniIndex += count;
  }

  const entry = (index: number, name: string, type: number, sectorId: number, size: number) => {
    const start = sectorAt(directoryStart + Math.floor(index / 4)) + 128 * (index % 4);
    for (let character = 0; character < name.length && character < 31; character++) {
      u16(start + 2 * character, name.charCodeAt(character));
    }
    u16(start + 0x40, (Math.min(name.length, 31) + 1) * 2);
    out[start + 0x42] = type;
    out[start + 0x43] = 1;
    u32(start + 0x44, FREE);
    u32(start + 0x48, FREE);
    u32(start + 0x4c, FREE);
    u32(start + 0x74, sectorId);
    u32(start + 0x78, size);
    u32(start + 0x7c, 0);
  };
  entry(0, 'Root Entry', 5, miniStreamSectors > 0 ? miniStreamStart : END_OF_CHAIN, miniLength);
  streams.forEach((stream, index) => {
    const isBig = stream.data.length >= MINI_CUTOFF;
    entry(
      index + 1,
      stream.name,
      2,
      stream.data.length === 0 ? END_OF_CHAIN : isBig ? first.get(stream.name)! : miniFirst.get(stream.name)!,
      stream.data.length,
    );
  });

  for (const stream of big) out.set(stream.data, sectorAt(first.get(stream.name)!));
  if (miniLength > 0) out.set(miniBytes, sectorAt(miniStreamStart));
  return out;
}

function wordDocument(length = 8192): Uint8Array {
  const out = new Uint8Array(length).fill(0x41);
  out.set([0xec, 0xa5], 0);
  return out;
}

const ODT_TYPE = 'application/vnd.oasis.opendocument.text';
const CONTENT = '<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0">'
  + '<office:body><office:text><text:p xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">Hello</text:p></office:text></office:body></office:document-content>';
const WORD_DOCUMENT = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>';

const RTF = bytes('{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard Hello\\par}');
const RTF_WITH_BIN = new Uint8Array([
  ...bytes('{\\rtf1\\ansi{\\pict\\bin22 '),
  ...new Uint8Array(22),
  ...bytes('}}'),
]);
const ODT = zip([
  ['mimetype', ODT_TYPE],
  ['META-INF/manifest.xml', '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>'],
  ['content.xml', CONTENT],
]);
const DOC = container([
  { name: 'WordDocument', data: wordDocument() },
  { name: '1Table', data: new Uint8Array(8192).fill(0x42) },
]);
const HYBRID = zip([
  ['mimetype', ODT_TYPE],
  ['word/document.xml', WORD_DOCUMENT],
]);
const NO_WORD_DOCUMENT = container([
  { name: 'Workbook', data: new Uint8Array(8192).fill(0x43) },
]);

export interface MatrixFile { readonly name: string; readonly content: Uint8Array }

export const matrixFiles: readonly MatrixFile[] = (() => {
  const files: MatrixFile[] = [];
  const add = (name: string, content: Uint8Array) => files.push({ name, content });
  for (const [kind, content] of [['rtf-no-nul', RTF], ['rtf-bin', RTF_WITH_BIN]] as const) {
    for (const name of [`${kind}.rtf`, `${kind}.txt`, `${kind}.md`, `${kind}.py`, `${kind}.json`, `${kind}.docx`, `${kind}.doc`, kind]) {
      add(name, content);
    }
  }
  for (const name of ['odt.odt', 'odt.docx', 'odt.zip', 'odt.txt']) add(name, ODT);
  for (const name of ['doc.doc', 'doc.docx', 'doc.xls', 'doc.txt', 'doc']) add(name, DOC);
  for (const name of ['hybrid.docx', 'hybrid.odt']) add(name, HYBRID);
  for (const name of ['no-word-document.doc', 'no-word-document.docx']) add(name, NO_WORD_DOCUMENT);
  return files;
})();

export const matrixSource = ({ name, content }: MatrixFile): FileSource => ({
  name,
  size: content.length,
  slice: (start = 0, end = content.length) => ({
    arrayBuffer: async () => new Uint8Array(content.subarray(start, end)).buffer,
  }),
  arrayBuffer: async () => new Uint8Array(content).buffer,
});
