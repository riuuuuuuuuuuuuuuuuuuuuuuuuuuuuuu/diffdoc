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

/**
 * The first `count` bytes of the first stream of `names` a container holds (Stage 14 Part B: the
 * front desk reads the first record of a `Workbook` or `Book` stream to tell an XLS file from any
 * other container). Undefined when the container cannot be vouched for, holds no such stream, or
 * does not hold that many bytes of it. `bytes` must be the whole file.
 *
 * `inspectContainer` runs first, so this never walks a container whose bounds fail. The scan that
 * follows reads whole sectors only, counts the directory's entries against `LIMITS.cfbEntries` and
 * stops after as many steps as the file has sectors, so it cannot loop. Nothing is unpacked and no
 * library opens the container.
 */
export function streamHead(bytes: Uint8Array, names: readonly string[], count: number): Uint8Array | undefined {
  if (inspectContainer(bytes).kind === 'unreadable') return undefined;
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

  // The directory, read sector by sector, looking for the first stream of `names` and for the root.
  const decoder = new TextDecoder('utf-16le');
  let found: { secId: number; size: number } | undefined;
  let root: { secId: number; size: number } | undefined;
  let entries = 0;
  let sector = data.getUint32(0x30, true);
  for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
    const at = offset(sector);
    if (at === undefined || steps > sectors) return undefined;
    for (let entry = at; entry + ENTRY_SIZE <= at + size; entry += ENTRY_SIZE) {
      const type = bytes[entry + 0x42];
      if (type !== STREAM && type !== STORAGE && type !== ROOT) continue;
      if (++entries > LIMITS.cfbEntries) return undefined;
      const length = data.getUint16(entry + 0x40, true);
      if (length < 2 || length > 64) continue;
      const stream = { secId: data.getUint32(entry + 0x74, true), size: data.getUint32(entry + 0x78, true) };
      if (type === ROOT) root = stream;
      else if (type === STREAM && !found && names.includes(decoder.decode(bytes.subarray(entry, entry + length - 2)))) found = stream;
    }
    const following = next(sector);
    if (following === undefined) return undefined;
    sector = following;
  }
  if (!found || found.size < count) return undefined;

  // A stream smaller than the mini stream cut-off lives in the mini stream (the root entry's own
  // stream), whose chain `inspectContainer` has already walked.
  const miniCutoff = data.getUint32(0x38, true) || 4096;
  if (found.size >= miniCutoff) {
    const at = offset(found.secId);
    return at === undefined || at + count > bytes.length ? undefined : bytes.subarray(at, at + count);
  }
  if (!root) return undefined;
  const miniOffset = found.secId * MINI_SECTOR;
  if (miniOffset + count > root.size) return undefined;
  let at = root.secId;
  const want = Math.floor(miniOffset / size);
  if (want > sectors) return undefined;
  for (let k = 0; k < want; k++) {
    const following = next(at);
    if (following === undefined) return undefined;
    at = following;
  }
  const start = offset(at);
  if (start === undefined) return undefined;
  const from = start + (miniOffset % size);
  return from + count > bytes.length ? undefined : bytes.subarray(from, from + count);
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
  /**
   * The offset of the file's LAST sector when that sector is partial: the sector starts inside the
   * file and the file ends before the sector does. Undefined for every other sector.
   *
   * **14.15 and 14.33 (the owner's answers of 2026-12-16): a chain may end in the file's last,
   * partial sector and nowhere else.** A real workbook (`ex45698-22488.xls`, 4.7 MB) is 9,269 whole
   * sectors and 65 bytes of a 9,270th, and its FAT ends the `Workbook` stream's chain in that
   * sector, so the strict `offset` above refused a file `cfb` and SheetJS both read. The exception
   * is this narrow: the sector must be the file's last one, it must be partial, and the FAT must
   * END the chain there (`endsChain`), so a chain can never go on past it or come back to it. A
   * chain that ends in a partial sector that is NOT the file's last one, and every other hostile
   * shape of 13.33 (a FAT that cycles, a directory over `LIMITS.cfbEntries`), stays refused exactly
   * as before. The FAT's own sectors and the DIFAT sectors are not chains of data: they are read as
   * tables, and a DIFAT sector's next pointer sits in its last four bytes, so both must still be
   * whole.
   */
  const partialLast = (n: number) =>
    (n < MAX_SECTOR && (n + 1) * size < bytes.length && (n + 2) * size > bytes.length ? (n + 1) * size : undefined);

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

  /**
   * Whether sector `n` may be the LAST sector of a chain under 14.15 and 14.33: it is the file's
   * last, partial sector, and the FAT ends the chain there. Every other sector outside the file,
   * and every partial sector a chain does not end in, is refused as before.
   */
  const endsChain = (n: number): boolean => partialLast(n) !== undefined && next(n) === END_OF_CHAIN;

  /**
   * Where a sector starts: its whole sector, or, under 14.15 and 14.33, the file's last, partial
   * sector when a chain ends there. What is read from it is still bounded by the file's own end.
   */
  const startOf = (n: number): number | undefined => offset(n) ?? (endsChain(n) ? partialLast(n) : undefined);

  // Every chain is walked once. A sector belongs to one chain, so a sector met a second time
  // means a chain cycles or two chains share it; and each chain stops after as many steps as the
  // file has sectors.
  const seen = new Set<number>();
  const walk = (start: number): boolean => {
    let sector = start;
    for (let steps = 0; sector !== END_OF_CHAIN; steps++) {
      if (steps > sectors || seen.has(sector)) return false;
      if (offset(sector) === undefined) {
        // 14.15 and 14.33: the chain may END in the file's last, partial sector, and nowhere else.
        if (!endsChain(sector)) return false;
        seen.add(sector);
        return true;
      }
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
    if (steps > sectors || seen.has(sector)) return { kind: 'unreadable', reason: 'chain' };
    const whole = offset(sector);
    const at = whole ?? partialLast(sector);
    // 14.15 and 14.33: a directory chain may end in the file's last, partial sector; its entries
    // are then read only where the file holds them whole.
    if (at === undefined || (whole === undefined && !endsChain(sector))) return { kind: 'unreadable', reason: 'chain' };
    seen.add(sector);
    const end = Math.min(at + size, bytes.length);
    for (let entry = at; entry + ENTRY_SIZE <= end; entry += ENTRY_SIZE) {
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
    if (steps > sectors || seen.has(miniAt)) return { kind: 'unreadable', reason: 'chain' };
    // 14.15 and 14.33: the mini-FAT chain may end in the file's last, partial sector; its entries
    // are then read only where the file holds them (`nextMini`).
    if (offset(miniAt) === undefined && !endsChain(miniAt)) return { kind: 'unreadable', reason: 'chain' };
    const following = next(miniAt);
    if (following === undefined) return { kind: 'unreadable', reason: 'chain' };
    seen.add(miniAt);
    miniFat.push(miniAt);
    miniAt = following;
  }
  const nextMini = (n: number): number | undefined => {
    const table = miniFat[Math.floor(n / (size / 4))];
    const at = table === undefined ? undefined : startOf(table);
    if (at === undefined) return undefined;
    const entry = at + 4 * (n % (size / 4));
    return entry + 4 <= bytes.length ? data.getUint32(entry, true) : undefined;
  };
  const miniSteps = Math.ceil((root?.size ?? 0) / MINI_SECTOR) + 1;

  /** The first two bytes of a stream, wherever the container keeps it. */
  const firstTwoBytes = (stream: { secId: number; size: number }): number | undefined => {
    if (stream.size < 2) return undefined;
    if (stream.size >= miniCutoff) {
      const at = startOf(stream.secId);
      return at === undefined || at + 2 > bytes.length ? undefined : data.getUint16(at, true);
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
    const start = startOf(at);
    if (start === undefined || start + (miniOffset % size) + 2 > bytes.length) return undefined;
    return data.getUint16(start + (miniOffset % size), true);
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
