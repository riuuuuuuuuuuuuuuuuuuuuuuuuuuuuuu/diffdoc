// Password-protected Word files (SPEC Stage 4 decision 47), and the check that tells a Word
// 97-2003 file from any other Compound File container (Stage 13 Part B).
//
// An encrypted .docx is not a zip. Word stores it in the old Microsoft
// Compound File container (the one .doc files use), which holds the encrypted
// zip in a stream named EncryptedPackage (MS-OFFCRYPTO). This file reads the
// container's directory, and nothing else, to see whether that stream is
// there. It never tries a password and never reads the encrypted bytes.
//
// The container is a small file system: a 512-byte header, then sectors of
// 512 or 4096 bytes. The header lists the sectors of the allocation table
// (FAT), the FAT chains sectors together, and the directory is one such chain
// of 128-byte entries, each naming a stream.

import { LIMITS } from '../model/limits.ts';

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** Sector numbers at or above this are markers (end of chain, free, FAT or DIFAT sector), not sectors. */
const MAX_SECTOR = 0xfffffffa;
const END_OF_CHAIN = 0xfffffffe;
const STORAGE = 1;
const STREAM = 2;
const ROOT = 5;
/** A directory entry's size, in bytes. */
const ENTRY_SIZE = 128;
/** The size of a mini sector inside the mini stream (MS-CFB 2.1). */
const MINI_SECTOR = 64;
/** The first two bytes of a Word 97-2003 `WordDocument` stream: FibBase.wIdent. */
const WORD_MAGIC = 0xa5ec;

export const isCompoundFile = (bytes: Uint8Array) => SIGNATURE.every((b, i) => bytes[i] === b);

/**
 * True when the container's directory has a stream named EncryptedPackage,
 * false when it has none, undefined when the container cannot be read.
 * `bytes` must be the whole file. Every sector number is checked against the
 * file's length and every chain is cut off after as many steps as the file
 * has sectors, so a damaged or hostile container cannot loop.
 */
export function hasEncryptedPackage(bytes: Uint8Array): boolean | undefined {
  if (bytes.length < 512 || !isCompoundFile(bytes)) return undefined;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shift = data.getUint16(0x1e, true);
  if (shift !== 9 && shift !== 12) return undefined;
  const size = 1 << shift;
  const sectors = Math.floor((bytes.length - 512) / size) + 1;
  const offset = (n: number) => (n < MAX_SECTOR && (n + 1) * size + size <= bytes.length ? (n + 1) * size : undefined);

  // The FAT's own sectors: 109 listed in the header, the rest in a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  const fatCount = data.getUint32(0x2c, true);
  for (let k = 0; k < 109 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(0x4c + 4 * k, true));
  let difat = data.getUint32(0x44, true);
  for (let steps = 0; fatSectors.length < fatCount && difat < MAX_SECTOR; steps++) {
    const at = offset(difat);
    if (at === undefined || steps > sectors) return undefined;
    for (let k = 0; k < size / 4 - 1 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(at + 4 * k, true));
    difat = data.getUint32(at + size - 4, true);
  }
  if (fatSectors.length < fatCount) return undefined;
  const next = (n: number): number | undefined => {
    const fat = fatSectors[Math.floor(n / (size / 4))];
    const at = fat === undefined ? undefined : offset(fat);
    return at === undefined ? undefined : data.getUint32(at + 4 * (n % (size / 4)), true);
  };

  const names = new TextDecoder('utf-16le');
  let sector = data.getUint32(0x30, true);
  for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
    const at = offset(sector);
    if (at === undefined || steps > sectors) return undefined;
    for (let entry = at; entry < at + size; entry += 128) {
      const length = data.getUint16(entry + 0x40, true);
      if (length < 2 || length > 64) continue;
      const name = names.decode(bytes.subarray(entry, entry + length - 2));
      if (name === 'EncryptedPackage' && bytes[entry + 0x42] === STREAM) return true;
    }
    const following = next(sector);
    if (following === undefined) return undefined;
    sector = following;
  }
  return false;
}

/** What a Compound File container is, as far as the front desk needs to know (Stage 13 Part B). */
export type ContainerVerdict =
  /** A Word 97-2003 file: a `WordDocument` stream whose first two bytes are 0xA5EC. */
  | { readonly kind: 'word' }
  /** A readable container that is not a Word file (an .xls, a .ppt, an OLE embedding). */
  | { readonly kind: 'other' }
  /**
   * A container that cannot be vouched for: its header is not one this code reads, its directory
   * holds more than `LIMITS.cfbEntries` entries, one of its chains cycles or runs off the file, or
   * the `WordDocument` stream cannot be read.
   */
  | { readonly kind: 'unreadable'; readonly reason: 'header' | 'entries' | 'chain' | 'stream' };

/**
 * Whether a Compound File container is a Word 97-2003 file, decided on the raw bytes by our own
 * code (Stage 13 Part B; the Stage 13 plan's section 3.3).
 *
 * Three things are checked, in this order: the container signature, a stream named
 * `WordDocument`, and the first two bytes of that stream (FibBase.wIdent, 0xA5EC). The two
 * bounds of the owner's answer 13.5 are applied on the way: the directory's entries are counted
 * against `LIMITS.cfbEntries` as they are read, and every sector chain is walked with the step
 * cut-off `hasEncryptedPackage` already uses (a chain stops after as many steps as the file has
 * sectors), so a container whose FAT cycles cannot loop. Nothing is unpacked and no library
 * opens the container.
 */
export function inspectContainer(bytes: Uint8Array): ContainerVerdict {
  if (bytes.length < 512 || !isCompoundFile(bytes)) return { kind: 'unreadable', reason: 'header' };
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shift = data.getUint16(0x1e, true);
  if (shift !== 9 && shift !== 12) return { kind: 'unreadable', reason: 'header' };
  const size = 1 << shift;
  const sectors = Math.floor((bytes.length - 512) / size) + 1;
  const offset = (n: number) => (n < MAX_SECTOR && (n + 1) * size + size <= bytes.length ? (n + 1) * size : undefined);

  // The FAT's own sectors: 109 listed in the header, the rest in a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  const fatCount = data.getUint32(0x2c, true);
  for (let k = 0; k < 109 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(0x4c + 4 * k, true));
  let difat = data.getUint32(0x44, true);
  for (let steps = 0; fatSectors.length < fatCount && difat < MAX_SECTOR; steps++) {
    const at = offset(difat);
    if (at === undefined || steps > sectors) return { kind: 'unreadable', reason: 'chain' };
    for (let k = 0; k < size / 4 - 1 && fatSectors.length < fatCount; k++) fatSectors.push(data.getUint32(at + 4 * k, true));
    difat = data.getUint32(at + size - 4, true);
  }
  if (fatSectors.length < fatCount) return { kind: 'unreadable', reason: 'header' };
  const next = (n: number): number | undefined => {
    const fat = fatSectors[Math.floor(n / (size / 4))];
    const at = fat === undefined ? undefined : offset(fat);
    return at === undefined ? undefined : data.getUint32(at + 4 * (n % (size / 4)), true);
  };

  // Every chain is walked once. A sector belongs to one chain, so a sector met a second time
  // means a chain cycles or two chains share it; and each chain stops after as many steps as the
  // file has sectors.
  const seen = new Set<number>();
  const walk = (start: number): boolean => {
    let sector = start;
    for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
      if (steps > sectors || seen.has(sector) || offset(sector) === undefined) return false;
      seen.add(sector);
      const following = next(sector);
      if (following === undefined) return false;
      sector = following;
    }
    return true;
  };

  // The directory: its entries are counted against LIMITS.cfbEntries as they are read.
  const names = new TextDecoder('utf-16le');
  const streams: { secId: number; size: number }[] = [];
  let root: { secId: number; size: number } | undefined;
  let word: { secId: number; size: number } | undefined;
  let entries = 0;
  let sector = data.getUint32(0x30, true);
  for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
    const at = offset(sector);
    if (at === undefined || steps > sectors || seen.has(sector)) return { kind: 'unreadable', reason: 'chain' };
    seen.add(sector);
    for (let entry = at; entry + ENTRY_SIZE <= at + size; entry += ENTRY_SIZE) {
      const type = bytes[entry + 0x42];
      if (type !== STREAM && type !== STORAGE && type !== ROOT) continue;
      if (++entries > LIMITS.cfbEntries) return { kind: 'unreadable', reason: 'entries' };
      const length = data.getUint16(entry + 0x40, true);
      if (length < 2 || length > 64) continue;
      const found = { secId: data.getUint32(entry + 0x74, true), size: data.getUint32(entry + 0x78, true) };
      if (type === ROOT) root = found;
      else if (type === STREAM) {
        streams.push(found);
        if (names.decode(bytes.subarray(entry, entry + length - 2)) === 'WordDocument') word = found;
      }
    }
    const following = next(sector);
    if (following === undefined) return { kind: 'unreadable', reason: 'chain' };
    sector = following;
  }

  // A stream smaller than the mini stream cut-off lives in the mini stream (the root entry's own
  // stream), and its chain is in the mini-FAT.
  const miniCutoff = data.getUint32(0x38, true) || 4096;
  const miniFat: number[] = [];
  let miniAt = data.getUint32(0x3c, true);
  for (let steps = 0; miniAt !== END_OF_CHAIN; steps++) {
    const at = offset(miniAt);
    const following = at === undefined ? undefined : next(miniAt);
    if (at === undefined || following === undefined || steps > sectors || seen.has(miniAt)) {
      return { kind: 'unreadable', reason: 'chain' };
    }
    seen.add(miniAt);
    miniFat.push(miniAt);
    miniAt = following;
  }
  const nextMini = (n: number): number | undefined => {
    const table = miniFat[Math.floor(n / (size / 4))];
    const at = table === undefined ? undefined : offset(table);
    return at === undefined ? undefined : data.getUint32(at + 4 * (n % (size / 4)), true);
  };
  const miniSteps = Math.ceil((root?.size ?? 0) / MINI_SECTOR) + 1;

  /** The first two bytes of a stream, wherever the container keeps it. */
  const firstTwoBytes = (stream: { secId: number; size: number }): number | undefined => {
    if (stream.size < 2) return undefined;
    if (stream.size >= miniCutoff) {
      const at = offset(stream.secId);
      return at === undefined ? undefined : data.getUint16(at, true);
    }
    if (!root) return undefined;
    const miniOffset = stream.secId * MINI_SECTOR;
    if (miniOffset + 2 > root.size) return undefined;
    let at = root.secId;
    for (let k = 0, want = Math.floor(miniOffset / size); k < want; k++) {
      const following = next(at);
      if (following === undefined) return undefined;
      at = following;
    }
    const start = offset(at);
    return start === undefined ? undefined : data.getUint16(start + (miniOffset % size), true);
  };

  for (const stream of streams) {
    if (stream.size >= miniCutoff) {
      if (!walk(stream.secId)) return { kind: 'unreadable', reason: 'chain' };
    } else if (stream.size > 0) {
      const visited = new Set<number>();
      let at = stream.secId;
      for (let steps = 0; at !== END_OF_CHAIN; steps++) {
        const following = nextMini(at);
        if (following === undefined || steps > miniSteps || visited.has(at)) return { kind: 'unreadable', reason: 'chain' };
        visited.add(at);
        at = following;
      }
    }
  }
  if (root && !walk(root.secId)) return { kind: 'unreadable', reason: 'chain' };

  if (!word) return { kind: 'other' };
  const magic = firstTwoBytes(word);
  if (magic === undefined) return { kind: 'unreadable', reason: 'stream' };
  return magic === WORD_MAGIC ? { kind: 'word' } : { kind: 'other' };
}
