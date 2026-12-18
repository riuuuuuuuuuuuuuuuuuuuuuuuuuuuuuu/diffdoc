// The strings an XLS file stores across CONTINUE records (Stage 14 Part E; [MS-XLS] 2.5.114
// XLUnicodeRichExtendedString, 2.5.293 XLUnicodeString, 2.4.58 Continue, 2.4.265 SST, 2.4.268 String).
//
// A record's data is at most 8,224 bytes, so a long table of strings is cut into CONTINUE records.
// The cuts follow three rules, and the reader here follows them exactly:
//
// - a string's own fields (its length, its flags, the number of its rich-text runs and the size of
//   its phonetic data) are never cut in two: each is held whole by one record, or starts the next;
// - a string's characters may be cut between two characters, never inside one; the CONTINUE record
//   that holds the rest starts with one byte, the flag of the characters that follow (0: one byte
//   each, 1: two bytes each), which may differ from the flag the string started with;
// - what follows the characters (the formatting runs and the phonetic data) is cut anywhere, with
//   no flag byte, because it is not text.
//
// Nothing is decoded when the caller only counts: the walk then skips the bytes of every string
// and builds no text at all.

import { LIMITS } from '../../model/limits.ts';
import { damaged, unsafe } from '../refusal.ts';
import type { Stream } from './records.ts';

/** One record's data: where it starts in the stream and how many bytes it holds. */
export interface Segment {
  readonly at: number;
  readonly length: number;
}

/** How many characters are turned into text in one call: `String.fromCharCode` takes them as arguments. */
const CHUNK = 4096;

/**
 * The text of `count` characters that start at `at`: one byte each (Latin-1, the file's
 * "compressed" form) or two bytes each (UTF-16LE, little end first).
 */
export function decode(stream: Stream, at: number, count: number, wide: boolean): string {
  let text = '';
  for (let from = 0; from < count; from += CHUNK) {
    const to = Math.min(count, from + CHUNK);
    if (wide) {
      const units = new Array<number>(to - from);
      for (let k = from; k < to; k++) units[k - from] = stream.u16(at + 2 * k);
      text += String.fromCharCode(...units);
    } else {
      text += String.fromCharCode(...stream.bytes.subarray(at + from, at + to));
    }
  }
  return text;
}

/** Reads the strings of one record and of the CONTINUE records that follow it. */
class StringReader {
  private readonly stream: Stream;
  private readonly segments: readonly Segment[];
  private readonly keep: boolean;
  private index = 0;
  private at = 0;

  constructor(stream: Stream, segments: readonly Segment[], keep: boolean) {
    this.stream = stream;
    this.segments = segments;
    this.keep = keep;
  }

  /** How many bytes the record being read still holds. */
  private get left(): number {
    return this.segments[this.index]!.length - this.at;
  }

  /** Moves to the next record; false when there is none. */
  private next(): boolean {
    this.index++;
    this.at = 0;
    return this.index < this.segments.length;
  }

  /** Whether a field of `count` bytes is held whole by this record, or by the next when this one is used up. */
  private fits(count: number): boolean {
    for (;;) {
      const left = this.left;
      if (left >= count) return true;
      // A field cut in two by the record's end is not a field this format writes.
      if (left !== 0) return false;
      if (!this.next()) return false;
    }
  }

  private byte(): number {
    return this.stream.u8(this.segments[this.index]!.at + this.at++);
  }

  private field8(): number {
    if (!this.fits(1)) throw damaged();
    return this.byte();
  }

  private field16(): number {
    if (!this.fits(2)) throw damaged();
    const value = this.stream.u16(this.segments[this.index]!.at + this.at);
    this.at += 2;
    return value;
  }

  private field32(): number {
    if (!this.fits(4)) throw damaged();
    const value = this.stream.u32(this.segments[this.index]!.at + this.at);
    this.at += 4;
    return value;
  }

  /**
   * The shared-string table ([MS-XLS] 2.4.265): the two counts the SST record starts with, then
   * that many strings. The first count (how many times the cells name a string) is not needed.
   */
  sharedStrings(): { readonly count: number; readonly strings: string[] } {
    this.field32();
    const unique = this.field32();
    if (unique > LIMITS.sharedStringEntries) throw unsafe();
    const strings: string[] = [];
    for (let index = 0; index < unique; index++) {
      const text = this.string(true);
      if (this.keep) strings.push(text!);
    }
    return { count: unique, strings };
  }

  /** The string's characters; `into` is null when the walk only counts. */
  private characters(count: number, wide: boolean, into: string[] | null): void {
    let remaining = count;
    while (remaining > 0) {
      const segment = this.segments[this.index]!;
      const width = wide ? 2 : 1;
      const take = Math.min(remaining, Math.floor((segment.length - this.at) / width));
      if (into !== null && take > 0) into.push(decode(this.stream, segment.at + this.at, take, wide));
      this.at += take * width;
      remaining -= take;
      if (remaining === 0) return;
      // The rest of the string is in the next record, which starts with the flag of what follows.
      if (this.left !== 0) throw damaged();
      do {
        if (!this.next()) throw damaged();
      } while (this.left === 0);
      const flag = this.byte();
      if (flag !== 0 && flag !== 1) throw damaged();
      wide = flag === 1;
    }
  }

  /** What follows the characters: cut anywhere, with no flag byte. */
  private skip(count: number): void {
    while (count > 0) {
      const take = Math.min(count, this.left);
      this.at += take;
      count -= take;
      if (count > 0 && !this.next()) throw damaged();
    }
  }

  /**
   * One string, from its length to the end of what follows its characters. `rich` is true for the
   * shared-string table, whose entries may carry formatting runs and phonetic data; the result of
   * a formula is a plain string, whose flags say nothing else.
   */
  string(rich: boolean): string | undefined {
    const count = this.field16();
    const flags = this.field8();
    const runs = rich && (flags & 0x08) !== 0 ? this.field16() : 0;
    const extended = rich && (flags & 0x04) !== 0 ? this.field32() : 0;
    const wide = (flags & 0x01) !== 0;
    if (this.keep) {
      const parts: string[] = [];
      this.characters(count, wide, parts);
      this.skip(runs * 4 + extended);
      return parts.join('');
    }
    this.characters(count, wide, null);
    this.skip(runs * 4 + extended);
    return undefined;
  }
}

/**
 * The shared-string table: the SST record and its CONTINUE records. Returns how many entries the
 * table holds and, when `keep` is set, their text in order.
 *
 * 14.41: a table with more entries than `LIMITS.sharedStringEntries` is refused as unsafe, on the
 * count the file itself gives, before a single entry is walked.
 */
export function readSharedStrings(
  stream: Stream, segments: readonly Segment[], keep: boolean,
): { readonly count: number; readonly strings: string[] } {
  return new StringReader(stream, segments, keep).sharedStrings();
}

/** The result of a formula: the STRING record and its CONTINUE records. */
export function readStringRecord(
  stream: Stream, segments: readonly Segment[], keep: boolean,
): string | undefined {
  return new StringReader(stream, segments, keep).string(false);
}

/**
 * The number format of a FORMAT record, from its start: the index (2 bytes), the length (2 bytes),
 * the flag (1 byte) and the characters. An older Excel 97 file may give a length the record does
 * not hold; what the record holds is then read, and a single byte left over after a two-byte
 * string is read as one more character (the TIKA-2154 file). A record shorter than its five
 * bytes of fields is damaged.
 */
export function readFormatCode(stream: Stream, at: number, length: number): string {
  if (length < 5) throw damaged();
  const count = stream.u16(at + 2);
  const wide = (stream.u8(at + 4) & 0x01) !== 0;
  const available = length - 5;
  const characters = Math.min(count, Math.floor(available / (wide ? 2 : 1)));
  const text = decode(stream, at + 5, characters, wide);
  if (wide && available - characters * 2 === 1) return text + String.fromCharCode(stream.u8(at + 5 + characters * 2));
  return text;
}
