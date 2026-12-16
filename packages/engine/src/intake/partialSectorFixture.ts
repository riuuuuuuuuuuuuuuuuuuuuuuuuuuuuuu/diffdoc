// Test helper: a Compound File container whose LAST sector can be partial (Stage 14 Part B, the
// owner's answers of 2026-12-16 to 14.15 and 14.33). Used by tests only.
//
// `cfb` never writes a file these tests are checked on: every byte is written here, as
// `readers/doc/containerFixture.ts` does for the DOC reader. The difference is the order of the
// sectors: this writer puts the FAT, the mini FAT and the directory FIRST and the big streams
// LAST, so that cutting bytes off the end of the file cuts the last sector of a stream and leaves
// the FAT whole. That is the shape of the real workbook the Stage 13 check refused
// (`ex45698-22488.xls`: 9,269 whole sectors and 65 bytes of a 9,270th, the FAT ending the
// `Workbook` stream's chain in that sector).
//
// The directory is written with the same links `containerFixture.ts` writes, so `cfb` reads it.

const SECTOR = 512;
const MINI_SECTOR = 64;
const MINI_CUTOFF = 4096;
const END_OF_CHAIN = 0xfffffffe;
const FAT_SECTOR = 0xfffffffd;
const FREE_SECTOR = 0xffffffff;
const NO_STREAM = 0xffffffff;
const ENTRY_SIZE = 128;
const ENTRIES_PER_SECTOR = SECTOR / ENTRY_SIZE;

export interface PackedStream {
  readonly name: string;
  readonly data: Uint8Array;
}

export interface PackOptions {
  /**
   * How many bytes are cut off the end of the file. `0 < cut < 512` makes the file's last sector
   * partial; the FAT still says the chain ends there.
   */
  readonly cut?: number;
  /** The FAT entry written for the file's last sector, instead of the end of the chain. */
  readonly lastSectorEntry?: number;
  /** FAT entries written after the chains are laid out: a sector number and the entry it gets. */
  readonly patch?: readonly { readonly sector: number; readonly entry: number }[];
}

/** What `packContainer` wrote, so a test can name the sectors it patches. */
export interface Packed {
  readonly bytes: Uint8Array;
  /** How many sectors the file holds, the last one included (partial when `cut` > 0). */
  readonly sectors: number;
  /** The index of the file's last sector. */
  readonly lastSector: number;
  /** Where the first sector of each big stream sits. */
  readonly starts: ReadonlyMap<string, number>;
  /** The first sector of the directory, of the mini FAT and of the mini stream. */
  readonly directoryFirst: number;
  readonly miniFatFirst: number;
  readonly miniStreamFirst: number;
  /** The first sector of the FAT. */
  readonly fatFirst: number;
}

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

/**
 * One Compound File container ([MS-CFB] 2.2): a 512-byte header, then sectors of 512 bytes, laid
 * out as the FAT, the mini FAT, the directory, the mini stream and the big streams.
 */
export function packContainer(streams: readonly PackedStream[], options: PackOptions = {}): Packed {
  interface Entry { readonly name: string; readonly type: number; start: number; size: number }
  const entries: Entry[] = [{ name: 'Root Entry', type: 5, start: END_OF_CHAIN, size: 0 }];
  for (const stream of streams) entries.push({ name: stream.name, type: 2, start: END_OF_CHAIN, size: stream.data.length });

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

  // Sector allocation: the FAT first, then the mini FAT, the directory, the mini stream and last
  // the big streams, so that the end of the file is the end of a stream.
  const directorySectors = Math.ceil(entries.length / ENTRIES_PER_SECTOR);
  const miniFatSectors = miniSectors > 0 ? Math.ceil((miniSectors * 4) / SECTOR) : 0;
  const miniStreamSectors = miniSectors > 0 ? Math.ceil(miniStream.length / SECTOR) : 0;
  const bigSectors = streams
    .filter((stream) => stream.data.length >= MINI_CUTOFF)
    .reduce((sum, stream) => sum + Math.ceil(stream.data.length / SECTOR), 0);
  const body = miniFatSectors + directorySectors + miniStreamSectors + bigSectors;
  let fatSectors = 1;
  for (;;) {
    const needed = Math.ceil((fatSectors + body) / (SECTOR / 4));
    if (needed <= fatSectors) break;
    fatSectors = needed;
  }
  if (fatSectors > 109) throw new Error('this writer lists at most 109 FAT sectors in the header');
  const total = fatSectors + body;

  const fatFirst = 0;
  const miniFatFirst = fatFirst + fatSectors;
  const directoryFirst = miniFatFirst + miniFatSectors;
  const miniStreamFirst = directoryFirst + directorySectors;
  const starts = new Map<string, number>();
  const chains: { first: number; count: number }[] = [];
  let next = miniStreamFirst + miniStreamSectors;
  for (const stream of streams) {
    if (stream.data.length < MINI_CUTOFF) continue;
    const count = Math.ceil(stream.data.length / SECTOR);
    starts.set(stream.name, next);
    chains.push({ first: next, count });
    const entry = entries.find((e) => e.name === stream.name && e.type === 2)!;
    entry.start = next;
    next += count;
  }
  for (const stream of streams) {
    if (stream.data.length === 0 || stream.data.length >= MINI_CUTOFF) continue;
    const entry = entries.find((e) => e.name === stream.name && e.type === 2)!;
    entry.start = miniStart.get(stream.name)!;
  }
  if (miniSectors > 0) chains.push({ first: miniStreamFirst, count: miniStreamSectors });
  entries[0]!.start = miniSectors > 0 ? miniStreamFirst : END_OF_CHAIN;
  entries[0]!.size = miniStream.length;
  chains.push({ first: directoryFirst, count: directorySectors });
  if (miniFatSectors > 0) chains.push({ first: miniFatFirst, count: miniFatSectors });

  const fat = new Uint32Array(total).fill(FREE_SECTOR);
  for (const chain of chains) {
    for (let k = 0; k < chain.count; k++) fat[chain.first + k] = k === chain.count - 1 ? END_OF_CHAIN : chain.first + k + 1;
  }
  for (let k = 0; k < fatSectors; k++) fat[fatFirst + k] = FAT_SECTOR;
  const lastSector = total - 1;
  if (options.lastSectorEntry !== undefined) fat[lastSector] = options.lastSectorEntry;
  for (const { sector, entry } of options.patch ?? []) fat[sector] = entry;

  const out = new Uint8Array(SECTOR + total * SECTOR);
  const header = out.subarray(0, SECTOR);
  header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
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
  u32(header, 0x3c, miniFatSectors > 0 ? miniFatFirst : END_OF_CHAIN);
  u32(header, 0x40, miniFatSectors);
  u32(header, 0x44, END_OF_CHAIN);
  u32(header, 0x48, 0);
  for (let k = 0; k < 109; k++) u32(header, 0x4c + 4 * k, k < fatSectors ? fatFirst + k : FREE_SECTOR);

  const sectorAt = (index: number) => out.subarray(SECTOR + index * SECTOR, SECTOR + (index + 1) * SECTOR);
  for (const stream of streams) {
    if (stream.data.length < MINI_CUTOFF) continue;
    const first = starts.get(stream.name)!;
    const count = Math.ceil(stream.data.length / SECTOR);
    for (let k = 0; k < count; k++) {
      sectorAt(first + k).set(stream.data.subarray(k * SECTOR, Math.min(stream.data.length, (k + 1) * SECTOR)));
    }
  }
  if (miniSectors > 0) {
    for (let k = 0; k < miniStreamSectors; k++) {
      sectorAt(miniStreamFirst + k).set(miniStream.subarray(k * SECTOR, Math.min(miniStream.length, (k + 1) * SECTOR)));
    }
    const fatBytes = new Uint8Array(miniFatSectors * SECTOR);
    miniFat.forEach((value, k) => u32(fatBytes, 4 * k, value));
    for (let k = 0; k < miniFatSectors; k++) sectorAt(miniFatFirst + k).set(fatBytes.subarray(k * SECTOR, (k + 1) * SECTOR));
  }

  // The directory: every entry is 128 bytes ([MS-CFB] 2.6.1), with the links `cfb` walks.
  const directory = new Uint8Array(directorySectors * SECTOR);
  entries.forEach((entry, index) => {
    const at2 = index * ENTRY_SIZE;
    for (let k = 0; k < entry.name.length; k++) u16(directory, at2 + 2 * k, entry.name.charCodeAt(k));
    u16(directory, at2 + 0x40, (entry.name.length + 1) * 2);
    directory[at2 + 0x42] = entry.type;
    directory[at2 + 0x43] = 1;
    u32(directory, at2 + 0x44, NO_STREAM);
    u32(directory, at2 + 0x48, index + 1 < entries.length ? index + 1 : NO_STREAM);
    u32(directory, at2 + 0x4c, index === 0 && entries.length > 1 ? 1 : NO_STREAM);
    u32(directory, at2 + 0x74, entry.start);
    u32(directory, at2 + 0x78, entry.size);
  });
  for (let k = 0; k < directorySectors; k++) sectorAt(directoryFirst + k).set(directory.subarray(k * SECTOR, (k + 1) * SECTOR));

  const fatBytes = new Uint8Array(fatSectors * SECTOR);
  fat.forEach((value, k) => u32(fatBytes, 4 * k, value));
  for (let k = 0; k < fatSectors; k++) sectorAt(fatFirst + k).set(fatBytes.subarray(k * SECTOR, (k + 1) * SECTOR));

  const cut = options.cut ?? 0;
  return {
    bytes: cut > 0 ? out.slice(0, out.length - cut) : out,
    sectors: total,
    lastSector,
    starts,
    directoryFirst,
    miniFatFirst,
    miniStreamFirst,
    fatFirst,
  };
}

/** The bytes of a BIFF workbook stream whose first record is a BOF (BIFF5 and BIFF8, 0x0809). */
export function biffWorkbookStream(length = 8192): Uint8Array {
  const out = new Uint8Array(length).fill(0x41);
  out.set([0x09, 0x08, 0x10, 0x00], 0);
  return out;
}

/** The bytes of a stream that starts with the Word 97-2003 magic (FibBase.wIdent, 0xA5EC). */
export function wordStream(length = 8192): Uint8Array {
  const out = new Uint8Array(length).fill(0x41);
  out.set([0xec, 0xa5], 0);
  return out;
}
