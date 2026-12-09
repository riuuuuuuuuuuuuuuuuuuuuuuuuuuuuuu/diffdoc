// The bytes of the pictures of an RTF file (Stage 13 Part D): what `\pict` holds.
//
// The rules are the Word reader's (decisions 149, 94 and 136):
// - PNG, JPEG and WebP (told apart by their bytes, as the front desk does) are compared as
//   pictures later, and their header size is checked here: a picture over the 120 megapixel
//   ceiling refuses the whole file as unsafe, before anything is decoded. One whose header
//   cannot be read is compared by its bytes only.
// - Anything else (EMF, WMF, a device bitmap, or a `\pict` that says it is a PNG but is not) is
//   compared by its bytes only, and named by what the file declared.
// A picture's bytes are never text: they are data from the moment `\pict` opens.

import type { RasterFormat } from '../../model/file.ts';
import { MESSAGES } from '../../model/messages.ts';
import { DECODED_TYPES } from '../docx/pictures.ts';
import { checkCeiling, headerSize } from '../raster/size.ts';
import { ReadRefusal } from '../refusal.ts';
import type { PictureData, PictureResolver } from './body.ts';

/** The name the views show for each format that is compared as a picture (the Word reader's names). */
const NAMES: Readonly<Record<RasterFormat, string>> = { png: 'PNG', jpg: 'JPEG', webp: 'WebP' };
/** The names of the kinds that are compared by their bytes only. */
const OTHER_NAMES: Readonly<Record<string, string>> = { emf: 'EMF', wmf: 'WMF', dib: 'BMP', bmp: 'BMP' };

const startsWith = (b: Uint8Array, signature: readonly number[], offset = 0) => signature.every((v, i) => b[offset + i] === v);

function sniff(bytes: Uint8Array): RasterFormat | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return undefined;
}

const mediaTypeOf = (format: RasterFormat) => Object.entries(DECODED_TYPES).find(([, f]) => f === format)?.[0] ?? 'application/octet-stream';

/** The pictures of an RTF: a resolver for rtfReader's finish. */
export function pictureResolver(pictures: readonly PictureData[]): PictureResolver {
  const cache = new Map<number, ReturnType<PictureResolver>>();
  const read = (index: number): ReturnType<PictureResolver> => {
    const picture = pictures[index];
    if (!picture) return undefined;
    const format = sniff(picture.bytes);
    if (format) {
      try {
        checkCeiling(headerSize(picture.bytes, format));
        return { bytes: picture.bytes, mediaType: mediaTypeOf(format), formatName: NAMES[format] };
      } catch (error) {
        // Over the ceiling: the whole file is refused. A header that cannot be read: bytes only.
        if (!(error instanceof ReadRefusal) || error.refusal !== MESSAGES.damaged) throw error;
        return { bytes: picture.bytes, mediaType: 'application/octet-stream', formatName: NAMES[format] };
      }
    }
    const declared = picture.declared;
    const name = declared === undefined ? undefined : OTHER_NAMES[declared] ?? NAMES[declared === 'jpeg' ? 'jpg' : declared as RasterFormat];
    return { bytes: picture.bytes, mediaType: 'application/octet-stream', ...(name !== undefined ? { formatName: name } : {}) };
  };
  return (index) => {
    if (!cache.has(index)) cache.set(index, read(index));
    return cache.get(index);
  };
}
