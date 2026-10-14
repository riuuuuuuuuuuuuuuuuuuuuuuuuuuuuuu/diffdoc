// WebP reader: bytes in, an upright sRGB picture out (SPEC Stage 5 decisions
// 89, 91, 94, 97 to 99).
//
// - The size comes from the first chunk (VP8, VP8L or VP8X) first, and a
//   picture above the ceiling is refused before anything is decoded.
// - A file shorter than its RIFF header says is damaged, before the browser
//   sees it.
// - The chunks are walked here: VP8X for the animation flag, ICCP for the
//   colour profile, EXIF for the orientation tag.
// - An animated WebP gives its first frame (the browser decodes frame 0) and
//   the animated flag (decision 91).
// - The browser decodes (readers/raster/browser.ts), given a copy whose
//   orientation tag says upright; then our orientation, our colour
//   conversion, and reduction above 50 megapixels.

import { damaged } from '../refusal.ts';
import { decodeStored } from '../raster/browser.ts';
import { clearOrientation, exifOrientation } from '../raster/orientation.ts';
import { finishPicture, type OpenedPicture } from '../raster/picture.ts';
import { checkedSize } from '../raster/size.ts';

/** VP8X flag bits. */
const ANIMATION = 0x02;

interface Chunks {
  readonly animated: boolean;
  readonly exif?: Uint8Array;
  readonly icc?: Uint8Array;
}

export async function readWebp(bytes: Uint8Array): Promise<OpenedPicture> {
  const size = checkedSize(bytes, 'webp');
  const { animated, exif, icc } = walkChunks(bytes);
  const decoded = await decodeStored(exif ? clearOrientation(bytes, exif) : bytes, 'image/webp');
  if (decoded.width !== size.width || decoded.height !== size.height) throw damaged();
  return { ...finishPicture(decoded, exif ? exifOrientation(exif) : 1, icc), animated };
}

const u32le = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0;
const ascii = (b: Uint8Array, i: number) => String.fromCharCode(b[i]!, b[i + 1]!, b[i + 2]!, b[i + 3]!);

function walkChunks(b: Uint8Array): Chunks {
  const end = 8 + u32le(b, 4);
  if (b.length < end) throw damaged();
  let animated = false, exif: Uint8Array | undefined, icc: Uint8Array | undefined;
  for (let at = 12; at + 8 <= end;) {
    const type = ascii(b, at), length = u32le(b, at + 4);
    if (at + 8 + length > end) throw damaged();
    const data = b.subarray(at + 8, at + 8 + length);
    if (type === 'VP8X' && length > 0) animated = (data[0]! & ANIMATION) !== 0;
    else if (type === 'EXIF' && !exif) exif = data;
    else if (type === 'ICCP' && !icc) icc = data;
    at += 8 + length + (length & 1); // chunks are padded to an even length
  }
  return { animated, ...(exif ? { exif } : {}), ...(icc ? { icc } : {}) };
}
