// Test helpers: build Word 97-2003 files (and hostile containers) by hand. Used by tests only.
//
// Every byte is written here: the Compound File header, the FAT, the directory, the mini-FAT and
// the four streams (the File Information Block, the piece table, the character and paragraph
// property pages, the section table, the header story table, the style sheet, the font table, the
// document properties, the pictures). `cfb` never writes a file this reader is tested on, which
// is the point of the owner's answer 13.17: a file written by the library that reads it would
// not be an independent check, and the hostile shapes (a FAT cycle, too many entries, no
// `WordDocument`) can only be made by a writer of our own.
//
// The structures are written as [MS-CFB] 2.2 (the header) and 2.6.1 (a directory entry), the FAT
// and the mini FAT as the same specification defines them, and [MS-DOC] as each writer says.

/** One stream of the container. */
export interface StreamSpec {
  readonly name: string;
  readonly data: Uint8Array;
}

export interface ContainerOptions {
  /** Storages (type 1) to add to the directory, after the streams. */
  readonly storages?: readonly string[];
  /** Empty streams added to reach a number of directory entries. */
  readonly filler?: number;
  /** The FAT entry of this sector is made to point back at the sector before it (a cycle). */
  readonly cycleAt?: number;
  /** The header's signature is written wrong (a container this code cannot read). */
  readonly brokenHeader?: boolean;
}

const SECTOR = 512;
const MINI_SECTOR = 64;
const MINI_CUTOFF = 4096;
const END_OF_CHAIN = 0xfffffffe;
const FAT_SECTOR = 0xfffffffd;
const FREE_SECTOR = 0xffffffff;
const NO_STREAM = 0xffffffff;
const ENTRY_SIZE = 128;
const ENTRIES_PER_SECTOR = SECTOR / ENTRY_SIZE;

const u16 = (bytes: Uint8Array, at: number, value: number) => {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >>> 8) & 0xff;
};
const u32 = (bytes: Uint8Array, at: number, value: number) => {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >>> 8) & 0xff;
  bytes[at + 2] = (value >>> 16) & 0xff;
  bytes[at + 3] = (value >>> 24) & 0xff;
};

interface DirEntry {
  readonly name: string;
  readonly type: number;
  start: number;
  size: number;
}

/**
 * One Compound File container ([MS-CFB] 2.2): a 512-byte header, then sectors of 512 bytes.
 *
 * A stream of 4096 bytes or more is kept in whole sectors; a smaller one is kept in the mini
 * stream, whose sectors are 64 bytes and whose chain is the mini FAT. The directory is a chain
 * of 128-byte entries. Every chain is written sequentially, which a real file need not do; the
 * reader never relies on it.
 */
export function buildContainer(streams: readonly StreamSpec[], options: ContainerOptions = {}): Uint8Array {
  const entries: DirEntry[] = [{ name: 'Root Entry', type: 5, start: END_OF_CHAIN, size: 0 }];
  for (const stream of streams) entries.push({ name: stream.name, type: 2, start: END_OF_CHAIN, size: stream.data.length });
  for (const storage of options.storages ?? []) entries.push({ name: storage, type: 1, start: END_OF_CHAIN, size: 0 });
  for (let k = 0; k < (options.filler ?? 0); k++) entries.push({ name: `filler${k}`, type: 2, start: END_OF_CHAIN, size: 0 });

  // The mini stream: every stream under the cut-off, each starting on a mini-sector boundary.
  const miniParts: Uint8Array[] = [];
  const miniFat: number[] = [];
  let miniSectors = 0;
  const miniStart = new Map<string, number>();
  for (const stream of streams) {
    if (stream.data.length === 0 || stream.data.length >= MINI_CUTOFF) continue;
    const first = miniSectors;
    const count = Math.ceil(stream.data.length / MINI_SECTOR);
    for (let k = 0; k < count; k++) miniFat.push(k === count - 1 ? END_OF_CHAIN : first + k + 1);
    const padded = new Uint8Array(count * MINI_SECTOR);
    padded.set(stream.data);
    miniParts.push(padded);
    miniSectors += count;
    miniStart.set(stream.name, first);
  }
  const miniStream = new Uint8Array(miniSectors * MINI_SECTOR);
  let at = 0;
  for (const part of miniParts) { miniStream.set(part, at); at += part.length; }

  // Sector allocation: the big streams, the mini stream, the directory, the mini FAT, the FAT.
  let next = 0;
  const allocate = (count: number) => { const first = next; next += count; return first; };
  const chains: { first: number; count: number }[] = [];
  const bigStart = new Map<string, number>();
  for (const stream of streams) {
    if (stream.data.length < MINI_CUTOFF) continue;
    const count = Math.ceil(stream.data.length / SECTOR);
    const first = allocate(count);
    bigStart.set(stream.name, first);
    chains.push({ first, count });
    const entry = entries.find((e) => e.name === stream.name && e.type === 2)!;
    entry.start = first;
  }
  for (const stream of streams) {
    if (stream.data.length === 0 || stream.data.length >= MINI_CUTOFF) continue;
    const entry = entries.find((e) => e.name === stream.name && e.type === 2)!;
    entry.start = miniStart.get(stream.name)!;
  }
  const miniStreamFirst = miniSectors > 0 ? allocate(Math.ceil(miniStream.length / SECTOR)) : END_OF_CHAIN;
  if (miniSectors > 0) chains.push({ first: miniStreamFirst, count: Math.ceil(miniStream.length / SECTOR) });
  entries[0]!.start = miniStreamFirst;
  entries[0]!.size = miniStream.length;

  const directorySectors = Math.ceil(entries.length / ENTRIES_PER_SECTOR);
  const directoryFirst = allocate(directorySectors);
  chains.push({ first: directoryFirst, count: directorySectors });

  const miniFatSectors = miniSectors > 0 ? Math.ceil((miniSectors * 4) / SECTOR) : 0;
  const miniFatFirst = miniFatSectors > 0 ? allocate(miniFatSectors) : END_OF_CHAIN;
  if (miniFatSectors > 0) chains.push({ first: miniFatFirst, count: miniFatSectors });

  // The FAT describes every sector, itself included, so its size is found by repeating.
  let fatSectors = 1;
  for (;;) {
    const needed = Math.ceil((next + fatSectors) / (SECTOR / 4));
    if (needed === fatSectors) break;
    fatSectors = needed;
  }
  if (fatSectors > 109) throw new Error('this writer lists at most 109 FAT sectors in the header');
  const fatFirst = allocate(fatSectors);

  const fat = new Uint32Array(fatSectors * (SECTOR / 4)).fill(FREE_SECTOR);
  for (const chain of chains) {
    for (let k = 0; k < chain.count; k++) fat[chain.first + k] = k === chain.count - 1 ? END_OF_CHAIN : chain.first + k + 1;
  }
  for (let k = 0; k < fatSectors; k++) fat[fatFirst + k] = FAT_SECTOR;
  if (options.cycleAt !== undefined && options.cycleAt > 0 && options.cycleAt < next) {
    // A two-sector cycle: the sector points back at the one before it, which points at it again.
    fat[options.cycleAt] = options.cycleAt - 1;
    fat[options.cycleAt - 1] = options.cycleAt;
  }

  const out = new Uint8Array(SECTOR + next * SECTOR);
  const header = out.subarray(0, SECTOR);
  header.set(options.brokenHeader ? [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe0] : [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  u16(header, 0x18, 0x003e);
  u16(header, 0x1a, 3);
  u16(header, 0x1c, 0xfffe);
  u16(header, 0x1e, 9);
  u16(header, 0x20, 6);
  u32(header, 0x28, 0);
  u32(header, 0x2c, fatSectors);
  u32(header, 0x30, directoryFirst);
  u32(header, 0x34, 0);
  u32(header, 0x38, MINI_CUTOFF);
  u32(header, 0x3c, miniFatFirst);
  u32(header, 0x40, miniFatSectors);
  u32(header, 0x44, END_OF_CHAIN);
  u32(header, 0x48, 0);
  for (let k = 0; k < 109; k++) u32(header, 0x4c + 4 * k, k < fatSectors ? fatFirst + k : FREE_SECTOR);

  const sectorAt = (index: number) => out.subarray(SECTOR + index * SECTOR, SECTOR + (index + 1) * SECTOR);
  for (const stream of streams) {
    if (stream.data.length < MINI_CUTOFF) continue;
    const first = bigStart.get(stream.name)!;
    const count = Math.ceil(stream.data.length / SECTOR);
    for (let k = 0; k < count; k++) {
      const part = stream.data.subarray(k * SECTOR, Math.min(stream.data.length, (k + 1) * SECTOR));
      sectorAt(first + k).set(part);
    }
  }
  if (miniSectors > 0) {
    const count = Math.ceil(miniStream.length / SECTOR);
    for (let k = 0; k < count; k++) {
      sectorAt(miniStreamFirst + k).set(miniStream.subarray(k * SECTOR, Math.min(miniStream.length, (k + 1) * SECTOR)));
    }
    const fatBytes = new Uint8Array(miniFatSectors * SECTOR);
    miniFat.forEach((value, k) => u32(fatBytes, 4 * k, value));
    for (let k = 0; k < miniFatSectors; k++) sectorAt(miniFatFirst + k).set(fatBytes.subarray(k * SECTOR, (k + 1) * SECTOR));
  }

  // The directory: every entry is 128 bytes ([MS-CFB] 2.6.1).
  const directory = new Uint8Array(directorySectors * SECTOR);
  entries.forEach((entry, index) => {
    const at2 = index * ENTRY_SIZE;
    for (let k = 0; k < entry.name.length; k++) u16(directory, at2 + 2 * k, entry.name.charCodeAt(k));
    u16(directory, at2 + 0x40, (entry.name.length + 1) * 2);
    directory[at2 + 0x42] = entry.type;
    directory[at2 + 0x43] = 1;
    u32(directory, at2 + 0x44, NO_STREAM);
    u32(directory, at2 + 0x48, index + 1 < entries.length ? index + 1 : NO_STREAM);
    // The root's child is the first entry after it; every other entry is a leaf of that chain.
    u32(directory, at2 + 0x4c, index === 0 && entries.length > 1 ? 1 : NO_STREAM);
    u32(directory, at2 + 0x74, entry.start);
    u32(directory, at2 + 0x78, entry.size);
  });
  for (let k = 0; k < directorySectors; k++) sectorAt(directoryFirst + k).set(directory.subarray(k * SECTOR, (k + 1) * SECTOR));

  const fatBytes = new Uint8Array(fatSectors * SECTOR);
  fat.forEach((value, k) => u32(fatBytes, 4 * k, value));
  for (let k = 0; k < fatSectors; k++) sectorAt(fatFirst + k).set(fatBytes.subarray(k * SECTOR, (k + 1) * SECTOR));
  return out;
}
