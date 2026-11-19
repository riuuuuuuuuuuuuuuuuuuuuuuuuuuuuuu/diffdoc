// PNG reader: bytes in, an upright sRGB picture out (SPEC Stage 5 decisions
// 89, 91, 94, 97 to 99).
//
// - The size comes from IHDR first, and a picture above the ceiling is
//   refused before anything is unpacked.
// - The chunks are walked here, not by the decoder: IHDR, PLTE and tRNS for
//   the pixels, iCCP for the colour profile, eXIf for the orientation, and
//   acTL, fcTL and fdAT for an animated PNG (APNG).
// - The image data is unpacked here, 64 KB of packed data at a time, into a
//   buffer exactly the size the picture needs: PNG data can unpack to far more
//   than it holds, and unpacking stops once the picture is complete. Data
//   that ends early is a damaged file.
// - `fast-png` then decodes a clean PNG made of IHDR, PLTE, tRNS and that
//   image data, stored without compression, so it never unpacks anything
//   without a limit (it would, for IDAT and iCCP).
// - An animated PNG gives its first frame. When the file's own image is not
//   part of the animation (no fcTL before IDAT), the first frame is the first
//   fcTL and its fdAT chunks, drawn on a transparent canvas.
// - `fast-png` 8.0.0 cannot read interlaced pictures of 1, 2 or 4 bits per
//   sample, so those are split into their seven passes here, each pass
//   decoded as a small picture of its own, and the passes put back together.

import { decode as decodePng, type DecodedPng } from 'fast-png';
import { Unzlib } from 'fflate';
import type { Raster } from '../../model/file.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { samplesToRgba, type BitDepth, type Samples } from '../raster/convert.ts';
import { exifOrientation } from '../raster/orientation.ts';
import { finishPicture, type OpenedPicture } from '../raster/picture.ts';
import { checkedSize } from '../raster/size.ts';

/** Packed bytes handed to the inflater at a time. */
const CHUNK = 65_536; // unpacks to about 68 MB at most
/** A colour profile larger than this unpacked is ignored, as if the file had none. */
const MAX_PROFILE_BYTES = 16_000_000;

/** Samples per pixel for each PNG colour type. */
const CHANNELS: Record<number, 1 | 2 | 3 | 4> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Adam7 passes: first column, first row, column step, row step. */
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] as const;

interface Chunk { readonly type: string; readonly data: Uint8Array }

interface Header {
  readonly width: number;
  readonly height: number;
  readonly depth: BitDepth;
  readonly colourType: number;
  readonly interlaced: boolean;
}

export function readPng(bytes: Uint8Array): OpenedPicture {
  const canvas = checkedSize(bytes, 'png');
  const chunks = walkChunks(bytes);
  const ihdr = chunks.find((c) => c.type === 'IHDR')?.data;
  if (!ihdr || ihdr.length < 13) throw damaged();
  const header: Header = { ...canvas, depth: ihdr[8] as BitDepth, colourType: ihdr[9]!, interlaced: ihdr[12] === 1 };
  if (!CHANNELS[header.colourType] || ![1, 2, 4, 8, 16].includes(header.depth)) throw damaged();
  // PLTE only matters for a palette picture, and tRNS is not allowed with an alpha channel; both are ignored otherwise.
  const plte = header.colourType === 3 ? chunks.find((c) => c.type === 'PLTE') : undefined;
  const trns = header.colourType < 4 ? chunks.find((c) => c.type === 'tRNS') : undefined;

  const actl = chunks.find((c) => c.type === 'acTL')?.data;
  const animated = actl !== undefined && actl.length >= 4 && u32(actl, 0) > 1;
  const firstData = chunks.findIndex((c) => c.type === 'IDAT');
  if (firstData < 0) throw damaged();
  const defaultIsFrame = chunks.slice(0, firstData).some((c) => c.type === 'fcTL');

  let raster: Raster;
  if (actl && !defaultIsFrame && chunks.some((c, i) => i > firstData && c.type === 'fcTL')) {
    // The file's own image is not part of the animation: the first frame is the first fcTL after it.
    const at = chunks.findIndex((c, i) => i > firstData && c.type === 'fcTL');
    const fctl = chunks[at]!.data;
    if (fctl.length < 26) throw damaged();
    const frame = { width: u32(fctl, 4), height: u32(fctl, 8), x: u32(fctl, 12), y: u32(fctl, 16) };
    if (frame.width < 1 || frame.height < 1 || frame.x + frame.width > canvas.width || frame.y + frame.height > canvas.height) throw damaged();
    const parts: Uint8Array[] = [];
    for (let i = at + 1; i < chunks.length && chunks[i]!.type !== 'fcTL'; i++) {
      if (chunks[i]!.type === 'fdAT') parts.push(chunks[i]!.data.subarray(4)); // after the sequence number
    }
    const pixels = decodeImage({ ...header, width: frame.width, height: frame.height }, join(parts), plte, trns);
    raster = placeOnCanvas(pixels, canvas, frame.x, frame.y);
  } else {
    raster = decodeImage(header, join(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)), plte, trns);
  }

  const exif = chunks.find((c) => c.type === 'eXIf')?.data;
  const finished = finishPicture(raster, exif ? exifOrientation(exif) : 1, readProfile(chunks.find((c) => c.type === 'iCCP')?.data));
  return { ...finished, animated };
}

const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const ascii = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);

/** Every chunk up to IEND. A chunk cut off by the end of the file keeps what is there. */
function walkChunks(bytes: Uint8Array): Chunk[] {
  const chunks: Chunk[] = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = u32(bytes, at), type = ascii(bytes, at + 4);
    chunks.push({ type, data: bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + length)) });
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return chunks;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Bytes of filtered image data a picture needs: one filter byte per row, in each pass when interlaced. */
function imageDataSize(h: Header): number {
  const bits = h.depth * CHANNELS[h.colourType]!;
  const rows = (width: number, height: number) => (width && height ? height * (1 + Math.ceil((width * bits) / 8)) : 0);
  if (!h.interlaced) return rows(h.width, h.height);
  return ADAM7.reduce((n, [x0, y0, dx, dy]) => n + rows(Math.ceil((h.width - x0) / dx), Math.ceil((h.height - y0) / dy)), 0);
}

/**
 * Unpacks a zlib stream CHUNK packed bytes at a time, and stops as soon as it
 * has `limit` bytes, so a stream that unpacks to far more costs no more than
 * the picture. Fills `into` when given (its length is the limit), otherwise
 * collects up to `limit` bytes. A stream that is broken or ends before the
 * limit is damaged; one that breaks after the limit is not, since nothing
 * after it is used. The checksum of the stream is added to `sum` when given,
 * while the data is still in the cache.
 */
function inflate(zlib: Uint8Array, limit: number, into?: Uint8Array, sum?: Checksum): Uint8Array {
  const parts: Uint8Array[] = [];
  let size = 0;
  const full = new Error('full');
  const inflater = new Unzlib((chunk) => {
    const take = chunk.subarray(0, limit - size);
    if (into) into.set(take, size);
    else parts.push(take.slice());
    if (sum) addToChecksum(sum, take);
    size += take.length;
    if (size === limit) throw full;
  });
  try {
    if (zlib.length === 0) throw damaged();
    for (let at = 0; at < zlib.length; at += CHUNK) inflater.push(zlib.subarray(at, at + CHUNK), at + CHUNK >= zlib.length);
  } catch (error) {
    if (error !== full && (into ? size < limit : true)) throw error instanceof ReadRefusal ? error : damaged();
  }
  if (into) {
    if (size < limit) throw damaged();
    return into;
  }
  return join(parts);
}

/** The running sums of a zlib stream's Adler-32 checksum. */
interface Checksum { a: number; b: number }

/**
 * Adds the data to the checksum. The sums are reduced every 5552 bytes, the
 * most that can be added before they would lose their exactness; the result is
 * the same as one pass over the whole data.
 */
function addToChecksum(sum: Checksum, data: Uint8Array): void {
  let { a, b } = sum;
  for (let i = 0; i < data.length;) {
    const end = Math.min(data.length, i + 5552);
    for (; i < end; i++) { a += data[i]!; b += a; }
    a %= 65521;
    b %= 65521;
  }
  sum.a = a;
  sum.b = b;
}

/**
 * A PNG holding only what fast-png needs: IHDR, PLTE, tRNS, and one IDAT
 * holding the already unpacked image data as stored (not compressed) zlib
 * blocks, which fast-png unpacks with a plain copy. A gray or RGB colour key
 * is read by `colourKey` instead: fast-png 8.0.0 refuses an RGB key on a
 * picture of fewer than three pixels.
 */
function cleanPng(h: Header, filtered: Uint8Array, plte: Chunk | undefined, trns: Chunk | undefined, checksum: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, h.width);
  view.setUint32(4, h.height);
  ihdr.set([h.depth, h.colourType, 0, 0, h.interlaced ? 1 : 0], 8);
  const blocks = Math.max(1, Math.ceil(filtered.length / STORED_BLOCK));
  const idatLength = 2 + blocks * 5 + filtered.length + 4;
  const chunks: Chunk[] = [{ type: 'IHDR', data: ihdr }, ...(plte ? [plte] : []), ...(trns && h.colourType === 3 ? [trns] : [])];
  const out = new Uint8Array(8 + chunks.reduce((n, c) => n + 12 + c.data.length, 0) + 12 + idatLength + 12);
  const outView = new DataView(out.buffer);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let at = 8;
  const head = (type: string, length: number) => {
    outView.setUint32(at, length);
    out.set(Array.from(type, (ch) => ch.charCodeAt(0)), at + 4);
    at += 8;
  };
  // Each chunk's CRC is left at zero: fast-png does not check it unless asked.
  for (const c of chunks) { head(c.type, c.data.length); out.set(c.data, at); at += c.data.length + 4; }
  head('IDAT', idatLength);
  out.set([0x78, 0x01], at); // zlib header: deflate, no dictionary
  at += 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * STORED_BLOCK, length = Math.min(STORED_BLOCK, filtered.length - start);
    out.set([b === blocks - 1 ? 1 : 0, length & 255, length >> 8, ~length & 255, (~length >> 8) & 255], at);
    out.set(filtered.subarray(start, start + length), at + 5);
    at += 5 + length;
  }
  outView.setUint32(at, checksum);
  at += 8;
  head('IEND', 0);
  return out;
}

/** Bytes in one stored deflate block, the most it can hold. */
const STORED_BLOCK = 65_535;

function adler32(data: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < data.length;) {
    const end = Math.min(data.length, i + 5552); // the most bytes before the sums can overflow
    for (; i < end; i++) { a += data[i]!; b += a; }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** The running sums as the checksum of a zlib stream. */
function checksumOf(sum: Checksum): number {
  return ((sum.b << 16) | sum.a) >>> 0;
}

function decodeWithFastPng(png: Uint8Array): DecodedPng {
  try {
    return decodePng(png, { checkCrc: false });
  } catch {
    throw damaged();
  }
}

/** The colour key of a gray (one value) or RGB (three values) picture, 16 bits each. */
function colourKey(h: Header, trns: Chunk | undefined): number[] | undefined {
  const count = h.colourType === 0 ? 1 : h.colourType === 2 ? 3 : 0;
  if (!trns || !count || trns.data.length < count * 2) return undefined;
  return Array.from({ length: count }, (_, i) => (trns.data[i * 2]! << 8) | trns.data[i * 2 + 1]!);
}

function toSamples(h: Header, decoded: DecodedPng, data: Samples['data'], trns: Chunk | undefined): Samples {
  const key = colourKey(h, trns);
  return {
    width: h.width, height: h.height, data, depth: h.depth, channels: CHANNELS[h.colourType]!,
    ...(h.colourType === 3 ? { palette: decoded.palette ?? [] } : {}),
    ...(key ? { key } : {}),
  };
}

function decodeImage(h: Header, zlib: Uint8Array, plte: Chunk | undefined, trns: Chunk | undefined): Raster {
  if (h.colourType === 3 && !plte) throw damaged();
  const needed = imageDataSize(h);
  const sum: Checksum = { a: 1, b: 0 };
  const filtered = inflate(zlib, needed, new Uint8Array(needed), sum);
  if (h.interlaced && h.depth < 8) return decodePasses(h, filtered, plte, trns);
  const decoded = decodeWithFastPng(cleanPng(h, filtered, plte, trns, checksumOf(sum)));
  return samplesToRgba(toSamples(h, decoded, decoded.data, trns));
}

/** An interlaced picture of 1, 2 or 4 bits: each Adam7 pass decoded on its own, then put in place. */
function decodePasses(h: Header, filtered: Uint8Array, plte: Chunk | undefined, trns: Chunk | undefined): Raster {
  const rowBytes = Math.ceil((h.width * h.depth) / 8);
  const packed = new Uint8Array(rowBytes * h.height);
  let decoded: DecodedPng | undefined;
  let at = 0;
  for (const [x0, y0, dx, dy] of ADAM7) {
    const width = Math.ceil((h.width - x0) / dx), height = Math.ceil((h.height - y0) / dy);
    if (!width || !height) continue;
    const passRow = Math.ceil((width * h.depth) / 8);
    const passBytes = height * (1 + passRow);
    const pass = { ...h, width, height, interlaced: false };
    const part = filtered.subarray(at, at + passBytes);
    decoded = decodeWithFastPng(cleanPng(pass, part, plte, trns, adler32(part)));
    at += passBytes;
    const mask = (1 << h.depth) - 1;
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const bit = px * h.depth;
        const v = (decoded.data[py * passRow + (bit >> 3)]! >> (8 - h.depth - (bit & 7))) & mask;
        const x = x0 + px * dx, y = y0 + py * dy, outBit = x * h.depth;
        const o = y * rowBytes + (outBit >> 3);
        packed[o] = packed[o]! | (v << (8 - h.depth - (outBit & 7)));
      }
    }
  }
  if (!decoded) throw damaged();
  return samplesToRgba(toSamples(h, decoded, packed, trns));
}

/** A frame drawn at (x, y) on a transparent canvas. */
function placeOnCanvas(frame: Raster, canvas: { width: number; height: number }, x: number, y: number): Raster {
  if (frame.width === canvas.width && frame.height === canvas.height) return frame;
  const data = new Uint8ClampedArray(canvas.width * canvas.height * 4);
  for (let row = 0; row < frame.height; row++) {
    data.set(frame.data.subarray(row * frame.width * 4, (row + 1) * frame.width * 4), ((y + row) * canvas.width + x) * 4);
  }
  return { width: canvas.width, height: canvas.height, data };
}

/** The colour profile from iCCP (a name, a compression byte, then zlib data), or undefined. */
function readProfile(iccp: Uint8Array | undefined): Uint8Array | undefined {
  if (!iccp) return undefined;
  const nameEnd = iccp.indexOf(0);
  if (nameEnd < 0 || iccp[nameEnd + 1] !== 0) return undefined;
  const zlib = iccp.subarray(nameEnd + 2);
  try {
    const profile = inflate(zlib, MAX_PROFILE_BYTES + 1);
    return profile.length <= MAX_PROFILE_BYTES ? profile : undefined;
  } catch {
    return undefined; // a broken profile is no profile
  }
}
