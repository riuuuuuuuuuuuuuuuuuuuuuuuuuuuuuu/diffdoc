// The list of files inside a zip, read from the zip's end (SPEC "Stage 3
// decisions" 25). A zip keeps its table of contents, the central directory,
// at the end of the file, and the very last record (the end of central
// directory record) says where that table starts and how long it is. So a
// zip can be told apart (Word or not) by reading only its end, without
// unpacking or even loading the rest.

/** The end of central directory record is 22 bytes plus a comment of up to 65,535 bytes. */
const EOCD_SIZE = 22;
const MAX_COMMENT = 0xffff;
/** How many bytes from the end of a zip always hold its end of central directory record. */
export const ZIP_TAIL_BYTES = EOCD_SIZE + MAX_COMMENT;

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const ENTRY_SIGNATURE = 0x02014b50;

/** Where the central directory sits, in bytes from the start of the zip. */
export interface CentralDirectory {
  readonly offset: number;
  readonly size: number;
  readonly entries: number;
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/**
 * Finds the central directory from the last bytes of a zip. `tail` is the
 * last bytes of a zip of `zipSize` bytes; ZIP_TAIL_BYTES of them are always
 * enough. Undefined when the bytes are not the end of a readable zip.
 */
export function findCentralDirectory(tail: Uint8Array, zipSize: number): CentralDirectory | undefined {
  const data = view(tail);
  const tailStart = zipSize - tail.length;
  // The record is the last thing in the file; its comment, if any, follows it.
  for (let at = tail.length - EOCD_SIZE; at >= 0 && at >= tail.length - ZIP_TAIL_BYTES; at--) {
    if (data.getUint32(at, true) !== EOCD_SIGNATURE) continue;
    if (at + EOCD_SIZE + data.getUint16(at + 20, true) !== tail.length) continue;
    let entries = data.getUint16(at + 10, true);
    let size = data.getUint32(at + 12, true);
    let offset = data.getUint32(at + 16, true);
    if (entries === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
      // ZIP64: a locator just before the record points at a larger record.
      const locator = at - 20;
      if (locator < 0 || data.getUint32(locator, true) !== ZIP64_LOCATOR_SIGNATURE) return undefined;
      const record = Number(data.getBigUint64(locator + 8, true)) - tailStart;
      if (record < 0 || record + 56 > tail.length || data.getUint32(record, true) !== ZIP64_EOCD_SIGNATURE) return undefined;
      entries = Number(data.getBigUint64(record + 32, true));
      size = Number(data.getBigUint64(record + 40, true));
      offset = Number(data.getBigUint64(record + 48, true));
    }
    if (offset + size > zipSize) return undefined;
    return { offset, size, entries };
  }
  return undefined;
}

/** One file in a zip, as its central directory describes it. Sizes are the zip's own claims. */
export interface ZipEntry {
  readonly name: string;
  readonly flags: number;
  /** 0 stored, 8 deflate. */
  readonly method: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

/**
 * Every entry a central directory lists, in order, with ZIP64 sizes and
 * offsets resolved. Undefined when it is not readable.
 */
export function readEntries(directory: Uint8Array): ZipEntry[] | undefined {
  const data = view(directory);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];
  let at = 0;
  while (at + 46 <= directory.length) {
    if (data.getUint32(at, true) !== ENTRY_SIGNATURE) return undefined;
    const nameLength = data.getUint16(at + 28, true);
    const extraLength = data.getUint16(at + 30, true);
    const commentLength = data.getUint16(at + 32, true);
    if (at + 46 + nameLength + extraLength > directory.length) return undefined;
    let compressedSize = data.getUint32(at + 20, true);
    let uncompressedSize = data.getUint32(at + 24, true);
    let localHeaderOffset = data.getUint32(at + 42, true);
    // ZIP64: the values that do not fit are in extra field 0x0001, in this order.
    const extra = at + 46 + nameLength;
    for (let e = extra; e + 4 <= extra + extraLength;) {
      const id = data.getUint16(e, true);
      const size = data.getUint16(e + 2, true);
      if (id === 0x0001) {
        let f = e + 4;
        const next = () => {
          if (f + 8 > e + 4 + size) return undefined;
          const value = Number(data.getBigUint64(f, true));
          f += 8;
          return value;
        };
        if (uncompressedSize === 0xffffffff) uncompressedSize = next() ?? -1;
        if (compressedSize === 0xffffffff) compressedSize = next() ?? -1;
        if (localHeaderOffset === 0xffffffff) localHeaderOffset = next() ?? -1;
        if (uncompressedSize < 0 || compressedSize < 0 || localHeaderOffset < 0) return undefined;
      }
      e += 4 + size;
    }
    entries.push({
      name: decoder.decode(directory.subarray(at + 46, at + 46 + nameLength)),
      flags: data.getUint16(at + 8, true),
      method: data.getUint16(at + 10, true),
      compressedSize, uncompressedSize, localHeaderOffset,
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return at === directory.length ? entries : undefined;
}

/** The names of the files a central directory lists, in order. Undefined when it is not readable. */
export const entryNames = (directory: Uint8Array): string[] | undefined => readEntries(directory)?.map((e) => e.name);

/** A Word file is a zip that holds word/document.xml. Other zips (pptx, xlsx, plain archives) are not supported. */
export const isWordListing = (names: readonly string[]) => names.includes('word/document.xml');

const LOCAL_SIGNATURE = 0x04034b50;
/** The media type an OpenDocument Text package's `mimetype` part holds (ODF 1.2 part 3, 3.3). */
export const ODT_MEDIA_TYPE = 'application/vnd.oasis.opendocument.text';
/** How many bytes of a `mimetype` part are read to tell an ODF package apart. */
const MAX_MIMETYPE_BYTES = 1_024;

/**
 * The text of a zip's first entry, when that entry is `mimetype`, stored uncompressed and small.
 *
 * An ODF package must hold its `mimetype` part first and stored (ODF 1.2 part 3, 3.3), so it can
 * be read from the start of the zip without unpacking anything and without reading the rest of
 * the file. Undefined when the first entry is something else, is compressed, or does not fit in
 * `head`.
 */
export function leadingMimetype(head: Uint8Array): string | undefined {
  if (head.length < 30) return undefined;
  const data = view(head);
  if (data.getUint32(0, true) !== LOCAL_SIGNATURE) return undefined;
  const method = data.getUint16(8, true);
  const packed = data.getUint32(18, true);
  const unpacked = data.getUint32(22, true);
  const nameLength = data.getUint16(26, true);
  const extraLength = data.getUint16(28, true);
  if (method !== 0 || packed !== unpacked || unpacked > MAX_MIMETYPE_BYTES) return undefined;
  const start = 30 + nameLength + extraLength;
  if (start + unpacked > head.length) return undefined;
  const decoder = new TextDecoder('utf-8');
  if (decoder.decode(head.subarray(30, 30 + nameLength)) !== 'mimetype') return undefined;
  return decoder.decode(head.subarray(start, start + unpacked)).trim();
}

/**
 * Which package a zip is, from its file list and its first entry: a Word file, an OpenDocument
 * Text file, or neither. The Word file listing comes first, so a zip that holds both
 * `word/document.xml` and an ODT `mimetype` is still Word; the front desk refuses that hybrid
 * under every name (Stage 13 Part F, the owner's answer of 2026-12-12, 13.25) with
 * `isHybridPackage` below, before it asks this function.
 */
export function zipKind(head: Uint8Array, names: readonly string[]): 'docx' | 'odt' | undefined {
  if (isWordListing(names)) return 'docx';
  return names.includes('mimetype') && leadingMimetype(head) === ODT_MEDIA_TYPE ? 'odt' : undefined;
}

/**
 * A zip that is BOTH a Word file and an OpenDocument Text package (Stage 13 Part F, the owner's
 * answer of 2026-12-12, 13.25): its file list holds `word/document.xml` and its first entry is a
 * stored `mimetype` holding the ODT media type. Such a file has two real formats at once, so the
 * front desk refuses it as unsafe under every name and ending.
 *
 * `head` must hold the start of the zip (the `mimetype` entry is its first entry). A zip whose
 * `mimetype` is not first, not stored, or not the ODT media type is not this hybrid, and keeps
 * the answer it has always had.
 */
export function isHybridPackage(head: Uint8Array, names: readonly string[]): boolean {
  return isWordListing(names) && names.includes('mimetype') && leadingMimetype(head) === ODT_MEDIA_TYPE;
}

/** The file list of a zip held whole in memory. */
export function zipNames(zip: Uint8Array): string[] | undefined {
  const directory = findCentralDirectory(zip.subarray(Math.max(0, zip.length - ZIP_TAIL_BYTES)), zip.length);
  return directory && entryNames(zip.subarray(directory.offset, directory.offset + directory.size));
}
