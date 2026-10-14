// JPEG reader: bytes in, an upright sRGB picture out (SPEC Stage 5 decisions
// 89, 94, 97 to 99).
//
// - The size comes from the start-of-frame segment first, and a picture
//   above the ceiling is refused before anything is decoded.
// - The segments before the first scan are walked here: APP1 "Exif" for the
//   orientation tag, APP2 "ICC_PROFILE" (possibly split over several
//   segments) for the colour profile.
// - A file with no end-of-image marker after its scans is damaged. Browsers
//   decode a cut-off JPEG without complaint, grey where the data stops, so
//   this check is ours.
// - The browser decodes (readers/raster/browser.ts), given a copy whose
//   orientation tag says upright; then our orientation, our colour
//   conversion, and reduction above 50 megapixels. A CMYK JPEG is converted
//   to RGB by the browser; its profile is not an RGB one, so it is ignored.

import { damaged } from '../refusal.ts';
import { decodeStored } from '../raster/browser.ts';
import { clearOrientation, exifOrientation } from '../raster/orientation.ts';
import { finishPicture, type OpenedPicture } from '../raster/picture.ts';
import { checkedSize } from '../raster/size.ts';

const SOS = 0xda, EOI = 0xd9, APP1 = 0xe1, APP2 = 0xe2;
const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif\0\0"
const ICC = Array.from('ICC_PROFILE\0', (c) => c.charCodeAt(0));

interface Segments {
  /** The EXIF block of the first APP1 "Exif" segment, from its "Exif\0\0". */
  readonly exif?: Uint8Array;
  readonly icc?: Uint8Array;
  /** True when an end-of-image marker follows the first scan. */
  readonly complete: boolean;
}

export async function readJpg(bytes: Uint8Array): Promise<OpenedPicture> {
  const size = checkedSize(bytes, 'jpg');
  const { exif, icc, complete } = walkSegments(bytes);
  if (!complete) throw damaged();
  const decoded = await decodeStored(exif ? clearOrientation(bytes, exif) : bytes, 'image/jpeg');
  if (decoded.width !== size.width || decoded.height !== size.height) throw damaged();
  return { ...finishPicture(decoded, exif ? exifOrientation(exif) : 1, icc), animated: false };
}

const startsWith = (b: Uint8Array, at: number, prefix: readonly number[]) => prefix.every((v, i) => b[at + i] === v);

function walkSegments(b: Uint8Array): Segments {
  let exif: Uint8Array | undefined;
  const iccParts = new Map<number, Uint8Array>();
  let iccCount = 0;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw damaged();
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; } // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; } // no length
    if (marker === EOI) break;
    const length = (b[i + 2]! << 8) | b[i + 3]!;
    if (length < 2) throw damaged();
    const data = b.subarray(i + 4, Math.min(b.length, i + 2 + length));
    if (marker === SOS) {
      return { ...(exif ? { exif } : {}), ...assembleIcc(iccParts, iccCount), complete: hasEnd(b, i + 2 + length) };
    }
    if (marker === APP1 && !exif && startsWith(data, 0, EXIF)) exif = data;
    if (marker === APP2 && startsWith(data, 0, ICC) && data.length > ICC.length + 2) {
      iccParts.set(data[ICC.length]!, data.subarray(ICC.length + 2));
      iccCount = data[ICC.length + 1]!;
    }
    i += 2 + length;
  }
  return { complete: false }; // no scan
}

/** The profile from its numbered pieces (1 to count), or nothing when a piece is missing. */
function assembleIcc(parts: Map<number, Uint8Array>, count: number): { icc?: Uint8Array } {
  if (count < 1) return {};
  const pieces: Uint8Array[] = [];
  for (let n = 1; n <= count; n++) {
    const piece = parts.get(n);
    if (!piece) return {};
    pieces.push(piece);
  }
  const icc = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) { icc.set(p, at); at += p.length; }
  return { icc };
}

/** True when an end-of-image marker comes after `from`. Inside scan data a 0xFF byte is always followed by 0 or a restart marker, so FF D9 can only be the end. */
function hasEnd(b: Uint8Array, from: number): boolean {
  for (let i = b.indexOf(0xff, from); i >= 0 && i + 1 < b.length; i = b.indexOf(0xff, i + 1)) {
    if (b[i + 1] === EOI) return true;
  }
  return false;
}
