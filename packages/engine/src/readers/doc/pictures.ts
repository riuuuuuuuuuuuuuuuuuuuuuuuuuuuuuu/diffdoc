// The pictures of a Word 97-2003 file ([MS-DOC] 2.9.192 PICFAndOfficeArtData, 2.9.191 PICF,
// 2.9.190 PICMID, 2.9.193 MFPF and [MS-ODRAW] 2.2.1 OfficeArtRecordHeader, 2.2.15
// OfficeArtInlineSpContainer, 2.2.22 OfficeArtBStoreContainerFileBlock and 2.2.23 OfficeArtBlip).
//
// An inline picture is one character of the text (U+0001 with sprmCFSpec, [MS-DOC] 2.6.1), and
// sprmCPicLocation gives its position in the `Data` stream. There the file holds a PICF of 68
// bytes, then an OfficeArt container whose BLIP record carries the picture's own bytes.
//
// The rules are the Word reader's (readers/docx/pictures.ts, decisions 149, 94 and 136):
// - PNG, JPEG and WebP (told apart by their bytes, as the front desk does) are compared as
//   pictures, and their header size is checked here: a picture over the 120 megapixel ceiling
//   refuses the whole file as unsafe, before anything is decoded; one whose header cannot be
//   read is compared by its bytes only;
// - anything else (EMF, WMF, a device bitmap, TIFF, PICT) is compared by its bytes only and
//   named by the BLIP record it was found in;
// - a picture's bytes are never text.
//
// A floating object and a text box are not read at all (the plan's section 4.3).

import type { Size } from '../../model/file.ts';
import { MESSAGES } from '../../model/messages.ts';
import { DECODED_TYPES } from '../docx/pictures.ts';
import { checkCeiling, headerSize } from '../raster/size.ts';
import { ReadRefusal } from '../refusal.ts';
import type { RasterFormat } from '../../model/file.ts';

/** PICF.cbHeader MUST be 0x44, the size of a PICF ([MS-DOC] 2.9.191). */
const PICF_HEADER = 0x44;
/** MFPF.mm is MM_SHAPEFILE when a picture's own file name follows the PICF ([MS-DOC] 2.9.193). */
const MM_SHAPEFILE = 0x0066;

/** The BLIP record types of [MS-ODRAW] 2.2.23, and the name the views show for each. */
const BLIP_NAMES: Readonly<Record<number, string>> = {
  0xf01a: 'EMF', 0xf01b: 'WMF', 0xf01c: 'PICT', 0xf01d: 'JPEG', 0xf01e: 'PNG', 0xf01f: 'BMP',
  0xf029: 'TIFF', 0xf02a: 'JPEG',
};
/** The BLIP records whose data is a metafile: they carry a 34-byte header before the data. */
const METAFILE_BLIPS: readonly number[] = [0xf01a, 0xf01b, 0xf01c];

/** One picture as the file holds it. */
export interface DocPicture {
  readonly bytes: Uint8Array;
  readonly mediaType: string;
  readonly formatName: string;
  readonly displaySize: Size;
}

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((value, index) => bytes[offset + index] === value);

function sniff(bytes: Uint8Array): RasterFormat | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return undefined;
}

const mediaTypeOf = (format: RasterFormat) => Object.entries(DECODED_TYPES).find(([, f]) => f === format)?.[0] ?? 'application/octet-stream';
const NAME_OF: Readonly<Record<RasterFormat, string>> = { png: 'PNG', jpg: 'JPEG', webp: 'WebP' };

/**
 * Walk the OfficeArt records of `bytes` and return the first BLIP's own data ([MS-ODRAW] 2.2.1:
 * a record header is 8 bytes: recVer and recInstance in the first two, then recType and recLen).
 *
 * A record whose recVer is 0xF is a container, so the walk goes into it; an OfficeArtFBSE
 * (0xF007) holds its BLIP after 36 bytes and its own name ([MS-ODRAW] 2.2.32); any other record
 * is skipped whole. Every step moves forward by at least the 8 bytes of a header, so the walk
 * is bounded by the bytes it was given and never loops.
 */
function findBlip(bytes: Uint8Array): { type: number; instance: number; data: Uint8Array } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  while (at + 8 <= bytes.length) {
    const header = view.getUint16(at, true);
    const recVer = header & 0x0f;
    const instance = header >> 4;
    const type = view.getUint16(at + 2, true);
    const length = view.getUint32(at + 4, true);
    const start = at + 8;
    if (length > bytes.length - start) return undefined;
    if (BLIP_NAMES[type] !== undefined) return { type, instance, data: bytes.subarray(start, start + length) };
    if (recVer === 0x0f) { at = start; continue; }
    if (type === 0xf007) {
      // OfficeArtFBSE: btWin32, btMacOS, rgbUid (16), tag (2), size (4), cRef (4), foDelay (4),
      // then unused1, cbName, unused2 and unused3, then the name and the BLIP itself.
      const cbName = bytes[start + 33];
      if (cbName === undefined) return undefined;
      at = start + 36 + cbName;
      continue;
    }
    at = start + length;
  }
  return undefined;
}

/** The picture's own bytes inside a BLIP record: one or two 16-byte UIDs, then a tag or a header. */
function blipData(blip: { type: number; instance: number; data: Uint8Array }): Uint8Array | undefined {
  // The number of unique identifiers is told by recInstance: one, or two for the second value of
  // each pair the BLIP records define ([MS-ODRAW] 2.2.24 to 2.2.30).
  const twoUids = isOddInstance(blip.type, blip.instance);
  let at = twoUids ? 32 : 16;
  at += METAFILE_BLIPS.includes(blip.type) ? 34 : 1;
  return at <= blip.data.length ? blip.data.subarray(at) : undefined;
}

/** Whether recInstance names two UIDs: the odd member of each pair the BLIP records define. */
function isOddInstance(type: number, instance: number): boolean {
  const pairs: Readonly<Record<number, readonly [number, number]>> = {
    0xf01a: [0x3d4, 0x3d5], 0xf01b: [0x216, 0x217], 0xf01c: [0x542, 0x543], 0xf01d: [0x46a, 0x46b],
    0xf01e: [0x6e0, 0x6e1], 0xf01f: [0x7a8, 0x7a9], 0xf029: [0x6e4, 0x6e5], 0xf02a: [0x6e2, 0x6e3],
  };
  const pair = pairs[type];
  return pair !== undefined && instance === pair[1];
}

/**
 * One picture, read from the `Data` stream at `position` (sprmCPicLocation). Undefined when the
 * position holds nothing this reader can call a picture.
 */
export function readPicture(data: Uint8Array | undefined, position: number): DocPicture | undefined {
  if (!data || position < 0 || position + PICF_HEADER > data.length) return undefined;
  const view = new DataView(data.buffer, data.byteOffset + position, data.length - position);
  const lcb = view.getInt32(0, true);
  const cbHeader = view.getUint16(4, true);
  if (cbHeader !== PICF_HEADER || lcb < cbHeader) return undefined;
  const mm = view.getInt16(6, true);
  // PICMID (2.9.190): dxaGoal and dyaGoal in twips, then mx and my in tenths of a percent.
  const dxaGoal = view.getInt16(0x1c, true);
  const dyaGoal = view.getInt16(0x1e, true);
  const mx = view.getUint16(0x20, true);
  const my = view.getUint16(0x22, true);
  const displaySize = displaySizeOf(dxaGoal, dyaGoal, mx, my);

  let at = position + cbHeader;
  if (mm === MM_SHAPEFILE) {
    const cchPicName = data[at];
    if (cchPicName === undefined) return undefined;
    at += 1 + cchPicName;
  }
  const end = Math.min(data.length, position + lcb);
  if (at >= end) return undefined;
  const blip = findBlip(data.subarray(at, end));
  const bytes = blip ? blipData(blip) : undefined;
  if (!blip || !bytes || bytes.length === 0) return undefined;

  const format = sniff(bytes);
  if (format) {
    try {
      checkCeiling(headerSize(bytes, format));
      return { bytes, mediaType: mediaTypeOf(format), formatName: NAME_OF[format], displaySize };
    } catch (error) {
      // Over the ceiling: the whole file is refused. A header that cannot be read: bytes only.
      if (!(error instanceof ReadRefusal) || error.refusal !== MESSAGES.damaged) throw error;
      return { bytes, mediaType: 'application/octet-stream', formatName: NAME_OF[format], displaySize };
    }
  }
  const name = BLIP_NAMES[blip.type];
  return { bytes, mediaType: 'application/octet-stream', formatName: name ?? 'picture', displaySize };
}

/** The size on the page, in points, from the twips and the scaling of the PICMID. */
function displaySizeOf(dxaGoal: number, dyaGoal: number, mx: number, my: number): Size {
  const width = dxaGoal > 0 && mx > 0 ? (dxaGoal * mx) / 1000 / 20 : 0;
  const height = dyaGoal > 0 && my > 0 ? (dyaGoal * my) / 1000 / 20 : 0;
  return { width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 };
}
