// The parts of a Word file, unpacked safely (SPEC Stage 4 decisions 40, 48, 49).
//
// A Word file is a zip of XML parts. A zip can lie about its sizes and can
// unpack to far more than it holds (a zip bomb), so:
// - The file list at the end of the zip is read first. More than
//   LIMITS.zipEntries files, a declared total over LIMITS.zipUnpackedBytes, or
//   a file declared to unpack to more than LIMITS.zipCompressionRatio times its
//   packed size once past LIMITS.zipRatioAfterBytes, is refused as unsafe
//   before anything is unpacked.
// - Only the parts the reader asks for are unpacked, with fflate's
//   synchronous streaming Inflate, CHUNK bytes of packed data at a time. Every
//   unpacked byte is counted, and the same three limits are checked again on
//   the real bytes, plus "never more than the file declared". The first chunk
//   over any limit stops the unpacking. One chunk can unpack to about 1,032
//   times its size at most, so a refusal comes after a bounded amount of work.
// - fflate's async functions are never used: they start workers from blob URLs.
// - Two entries with the same name, among the parts the reader asks for, are
//   refused as unsafe: which one a program reads is a guess.
// Names are matched without regard to case, as Open Packaging names are.

import { Inflate } from 'fflate';
import { LIMITS } from '../../model/limits.ts';
import { ZIP_TAIL_BYTES, findCentralDirectory, readEntries, type ZipEntry } from '../../intake/zip.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';

/** Packed bytes handed to Inflate at a time. */
export const CHUNK = 4096;

const LOCAL_SIGNATURE = 0x04034b50;
const ENCRYPTED = 0x1;

export interface Package {
  /** Whether a part exists, by its name inside the zip (no leading slash). */
  has(name: string): boolean;
  /** Unpack one part, handing its bytes to `sink` as they come. */
  read(name: string, sink: (chunk: Uint8Array) => void): void;
  /** Bytes unpacked so far, across every part read. */
  readonly unpacked: number;
}

const tooWellCompressed = (unpacked: number, packed: number) =>
  unpacked > LIMITS.zipRatioAfterBytes && unpacked > LIMITS.zipCompressionRatio * packed;

export function openPackage(zip: Uint8Array): Package {
  const directory = findCentralDirectory(zip.subarray(Math.max(0, zip.length - ZIP_TAIL_BYTES)), zip.length);
  const entries = directory && readEntries(zip.subarray(directory.offset, directory.offset + directory.size));
  if (!entries) throw damaged();

  // The declared numbers, before anything is unpacked.
  if (entries.length > LIMITS.zipEntries) throw unsafe();
  let declared = 0;
  for (const e of entries) {
    declared += e.uncompressedSize;
    if (tooWellCompressed(e.uncompressedSize, e.compressedSize)) throw unsafe();
  }
  if (declared > LIMITS.zipUnpackedBytes) throw unsafe();

  const byName = new Map<string, ZipEntry[]>();
  for (const e of entries) {
    const key = e.name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), e]);
  }
  const entry = (name: string) => {
    const found = byName.get(name.toLowerCase()) ?? [];
    if (found.length > 1) throw unsafe();
    return found[0];
  };

  let unpacked = 0;
  return {
    has: (name) => entry(name) !== undefined,
    get unpacked() { return unpacked; },
    read(name, sink) {
      const e = entry(name);
      if (!e) throw damaged();
      if (e.flags & ENCRYPTED) throw damaged();
      const data = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
      const local = e.localHeaderOffset;
      if (local + 30 > zip.length || data.getUint32(local, true) !== LOCAL_SIGNATURE) throw damaged();
      const start = local + 30 + data.getUint16(local + 26, true) + data.getUint16(local + 28, true);
      const packed = zip.subarray(start, start + e.compressedSize);
      if (packed.length !== e.compressedSize) throw damaged();

      let real = 0;
      const take = (chunk: Uint8Array) => {
        real += chunk.length;
        unpacked += chunk.length;
        // The real bytes against the limits. The ratio uses the whole packed
        // size, so a part whose start packs unusually well is not refused for
        // that alone; with "never more than declared" it backs up the declared check.
        if (real > e.uncompressedSize || unpacked > LIMITS.zipUnpackedBytes || tooWellCompressed(real, packed.length)) {
          throw unsafe();
        }
        sink(chunk);
      };
      if (e.method === 0) {
        for (let at = 0; at < packed.length; at += CHUNK) take(packed.subarray(at, at + CHUNK));
      } else if (e.method === 8) {
        const inflate = new Inflate((chunk) => take(chunk));
        try {
          let at = 0;
          do {
            const end = Math.min(packed.length, at + CHUNK);
            inflate.push(packed.subarray(at, end), end === packed.length);
            at = end;
          } while (at < packed.length);
        } catch (error) {
          if (error instanceof ReadRefusal) throw error;
          throw damaged();
        }
      } else {
        throw damaged();
      }
      // Fewer bytes than declared: the part is cut short.
      if (real !== e.uncompressedSize) throw damaged();
    },
  };
}
