// The bytes of the pictures of an ODT (Stage 13 Part C): the parts its frames point at.
//
// A frame's draw:image names its bytes with xlink:href: a part of the package, or a link outside
// it. The rules are the Word reader's (decision 149, decisions 94 and 136):
// - PNG, JPEG and WebP (told apart by their bytes, as the front desk does) are compared as
//   pictures later, and their header size is checked here: a picture over the 120 megapixel
//   ceiling refuses the whole file as unsafe, before anything is decoded. One whose header
//   cannot be read is compared by its bytes only.
// - Anything else is compared by its bytes only.
// - A link outside the file is never fetched or opened: its text stands in for its bytes.
// - A reference inside the document (#name), a path that leaves the package, and a part the
//   package does not have are no picture.
// Each part is unpacked once, however many frames use it, with the same limits as every other
// part of the package.

import type { RasterFormat } from '../../model/file.ts';
import { MESSAGES } from '../../model/messages.ts';
import { detectFormat } from '../../intake/detect.ts';
import { DECODED_TYPES, LINK_TYPE } from '../docx/pictures.ts';
import type { Package } from '../docx/package.ts';
import { checkCeiling, headerSize } from '../raster/size.ts';
import { ReadRefusal } from '../refusal.ts';
import type { PictureResolver } from './body.ts';

/** The name the views show for each format that is compared as a picture (the Word reader's names). */
const NAMES: Readonly<Record<RasterFormat, string>> = { png: 'PNG', jpg: 'JPEG', webp: 'WebP' };
/** Bytes-only formats, named by the part's extension (the Word reader's names). */
const OTHER_NAMES: Readonly<Record<string, string>> = {
  emf: 'EMF', wmf: 'WMF', tif: 'TIFF', tiff: 'TIFF', gif: 'GIF', bmp: 'BMP', svg: 'SVG', emz: 'EMZ', wmz: 'WMZ',
};

const mediaTypeOf = (format: RasterFormat) => Object.entries(DECODED_TYPES).find(([, f]) => f === format)?.[0] ?? 'application/octet-stream';
const isRaster = (format: string): format is RasterFormat => format === 'png' || format === 'jpg' || format === 'webp';
const extensionOf = (part: string) => part.slice(part.lastIndexOf('.') + 1).toLowerCase();

/** The pictures of an ODT: a resolver for odtReader's finish. `onPart` is called for every part unpacked. */
export function pictureResolver(pkg: Package, onPart?: (part: string) => void): PictureResolver {
  const cache = new Map<string, ReturnType<PictureResolver>>();
  const read = (href: string): ReturnType<PictureResolver> => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
      return { bytes: new TextEncoder().encode(href), mediaType: LINK_TYPE, formatName: 'link' };
    }
    if (href.startsWith('#')) return undefined;
    const name = href.replace(/^\//, '');
    if (name === '' || name.split('/').includes('..') || !pkg.has(name)) return undefined;
    onPart?.(name);
    const chunks: Uint8Array[] = [];
    let length = 0;
    pkg.read(name, (chunk) => { chunks.push(chunk.slice()); length += chunk.length; });
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
    const detected = detectFormat(bytes, 'picture');
    const format = detected.supported && isRaster(detected.format) ? detected.format : undefined;
    if (format) {
      try {
        checkCeiling(headerSize(bytes, format));
        return { bytes, mediaType: mediaTypeOf(format), formatName: NAMES[format] };
      } catch (error) {
        // Over the ceiling: the whole file is refused. A header that cannot be read: bytes only.
        if (!(error instanceof ReadRefusal) || error.refusal !== MESSAGES.damaged) throw error;
        return { bytes, mediaType: 'application/octet-stream', formatName: NAMES[format] };
      }
    }
    return { bytes, mediaType: 'application/octet-stream', formatName: OTHER_NAMES[extensionOf(name)] ?? extensionOf(name).toUpperCase() };
  };
  return (href) => {
    if (!cache.has(href)) cache.set(href, read(href));
    return cache.get(href);
  };
}
