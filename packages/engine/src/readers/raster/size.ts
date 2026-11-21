// The stored width and height of a PNG, JPEG or WebP, read from its header
// alone, so a file that claims a huge picture is refused before any pixel is
// decoded (SPEC Stage 5 decision 94, PRV-7). The size is the stored one, before
// the orientation tag turns the picture upright.

import { LIMITS } from '../../model/limits.ts';
import type { RasterFormat, Size } from '../../model/file.ts';
import { damaged, pictureTooLarge } from '../refusal.ts';

const MEGAPIXEL = 1_000_000;

/** The stored size from the header. Throws the damaged refusal when the header cannot be read. */
export function headerSize(bytes: Uint8Array, format: RasterFormat): Size {
  const size = format === 'png' ? pngSize(bytes) : format === 'jpg' ? jpegSize(bytes) : webpSize(bytes);
  if (!size || size.width < 1 || size.height < 1) throw damaged();
  return size;
}

/**
 * Refuses a picture above the ceiling (Stage 11 Part B, SPEC decision 198). The refusal names
 * the picture's own size, so a user with a very large photo is not told that their file could
 * not be opened safely.
 */
export function checkCeiling(size: Size): void {
  const pixels = size.width * size.height;
  if (pixels > LIMITS.imageCeilingMegapixels * MEGAPIXEL) throw pictureTooLarge(pixels);
}

/** Reads the header size and applies the ceiling: the first thing every image reader does. */
export function checkedSize(bytes: Uint8Array, format: RasterFormat): Size {
  const size = headerSize(bytes, format);
  checkCeiling(size);
  return size;
}

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** PNG: the IHDR chunk must come first, right after the signature. */
function pngSize(b: Uint8Array): Size | undefined {
  if (b.length < 24 || PNG_SIGNATURE.some((v, i) => b[i] !== v) || ascii(b, 12, 4) !== 'IHDR') return undefined;
  return { width: u32be(b, 16), height: u32be(b, 20) };
}

/** JPEG: walk the marker segments to the first start-of-frame (SOF0 to SOF15, except DHT, JPG and DAC). */
function jpegSize(b: Uint8Array): Size | undefined {
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return undefined;
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; } // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; } // no length
    if (marker === 0xd9 || marker === 0xda) return undefined; // end of image or scan before any frame
    const length = u16be(b, i + 2);
    if (length < 2) return undefined;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 9 > b.length) return undefined;
      return { width: u16be(b, i + 7), height: u16be(b, i + 5) };
    }
    i += 2 + length;
  }
  return undefined;
}

/** WebP: RIFF, then the first chunk is VP8 (lossy), VP8L (lossless) or VP8X (extended, holds the canvas size). */
function webpSize(b: Uint8Array): Size | undefined {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return undefined;
  const chunk = ascii(b, 12, 4);
  const d = 20; // chunk data
  if (chunk === 'VP8X') return { width: u24le(b, d + 4) + 1, height: u24le(b, d + 7) + 1 };
  if (chunk === 'VP8L') {
    if (b[d] !== 0x2f) return undefined;
    const bits = (b[d + 1]! | (b[d + 2]! << 8) | (b[d + 3]! << 16) | (b[d + 4]! << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') {
    if (b[d + 3] !== 0x9d || b[d + 4] !== 0x01 || b[d + 5] !== 0x2a) return undefined;
    return { width: u16le(b, d + 6) & 0x3fff, height: u16le(b, d + 8) & 0x3fff };
  }
  return undefined;
}
