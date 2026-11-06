// The bytes of the pictures in a Word part (Stage 6 Part G, SPEC decision 149).
//
// A picture names a relationship of the part it is in (the main document, a
// header or a footer). The relationship's part is unpacked from the zip with
// the same limits as every other part (decisions 40, 48, 49). Each part is
// unpacked once, however many pictures use it.
// - PNG, JPEG and WebP (told apart by their bytes, as the front desk does) are
//   compared as pictures later. Their header size is checked here: a picture
//   over the 120 megapixel ceiling refuses the whole Word file as unsafe
//   (decision 94), before anything is decoded. One whose header cannot be read
//   is compared by its bytes only (decision 149, default 5).
// - Anything else (EMF, WMF, TIFF, GIF, BMP...) is compared by its bytes only
//   (decision 136).
// - A linked picture (TargetMode External) is never fetched or opened: its
//   link's text stands in for its bytes, compared by the bytes-only rule.
// - A relationship that is missing, or points to a part the zip does not
//   have, is no picture.

import type { PictureResolver } from './body.ts';
import type { Package } from './package.ts';
import { relationships } from './opc.ts';
import { headerSize, checkCeiling } from '../raster/size.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { RasterFormat } from '../../model/file.ts';

/** The media types compared as pictures; every other type is compared by its bytes only. */
export const DECODED_TYPES: Readonly<Record<string, RasterFormat>> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** A link's stand-in for bytes (decision 149, default 3). */
export const LINK_TYPE = 'text/uri-list';

const startsWith = (b: Uint8Array, signature: readonly number[], offset = 0) => signature.every((v, i) => b[offset + i] === v);
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function sniff(bytes: Uint8Array): { mediaType: string; formatName: string } | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mediaType: 'image/png', formatName: 'PNG' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mediaType: 'image/jpeg', formatName: 'JPEG' };
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return { mediaType: 'image/webp', formatName: 'WebP' };
  return undefined;
}

/** Bytes-only formats, named by the part's extension for the views. */
const OTHER_NAMES: Readonly<Record<string, string>> = {
  emf: 'EMF', wmf: 'WMF', tif: 'TIFF', tiff: 'TIFF', gif: 'GIF', bmp: 'BMP', svg: 'SVG', emz: 'EMZ', wmz: 'WMZ',
};

const extension = (part: string) => part.slice(part.lastIndexOf('.') + 1).toLowerCase();

/** The pictures of `part`: a resolver for bodyReader's finish. */
export function pictureResolver(pkg: Package, part: string): PictureResolver {
  const related = relationships(pkg, part);
  const cache = new Map<string, ReturnType<PictureResolver>>();
  return (id) => {
    const rel = related.find((r) => r.id === id);
    if (!rel) return undefined;
    if (rel.external !== undefined) return { bytes: new TextEncoder().encode(rel.external), mediaType: LINK_TYPE, formatName: 'link' };
    const name = rel.part;
    if (!name || !pkg.has(name)) return undefined;
    if (cache.has(name)) return cache.get(name);
    const chunks: Uint8Array[] = [];
    let length = 0;
    pkg.read(name, (chunk) => { chunks.push(chunk.slice()); length += chunk.length; });
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) { bytes.set(c, at); at += c.length; }
    const found = sniff(bytes);
    let picture: ReturnType<PictureResolver>;
    if (found) {
      try {
        checkCeiling(headerSize(bytes, DECODED_TYPES[found.mediaType]!));
        picture = { bytes, ...found };
      } catch (error) {
        // Over the ceiling: the whole file is refused. A header that cannot be read: bytes only.
        if (!(error instanceof ReadRefusal) || error.refusal !== MESSAGES.damaged) throw error;
        picture = { bytes, mediaType: 'application/octet-stream', formatName: found.formatName };
      }
    } else {
      picture = { bytes, mediaType: 'application/octet-stream', formatName: OTHER_NAMES[extension(name)] ?? extension(name).toUpperCase() };
    }
    cache.set(name, picture);
    return picture;
  };
}
