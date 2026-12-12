// The document properties of a Word 97-2003 file, from the `\005SummaryInformation` stream
// ([MS-DOC] 2.1.6 Summary Information Stream, [MS-OLEPS] 2.21 PropertySetStream, 2.20 PropertySet,
// 2.19 PropertyIdentifierAndOffset, 2.15 TypedPropertyValue and 3.1 SummaryInformation).
//
// Only the properties the Word reader compares are read: the title, the subject, the author, the
// keywords and the description ([MS-OLEPS] 3.1.2 to 3.1.6). The dates, the revision number, the
// last author and the application name are never read, as the Word reader never reads them. The
// property set's own page count (PIDSI_PAGECOUNT, [MS-OLEPS] 3.1.15) is the file's claim, used
// only for the page limit.

import { damaged } from '../refusal.ts';

/** The property identifiers of the SummaryInformation property set ([MS-OLEPS] 3.1). */
const PIDSI = { title: 2, subject: 3, author: 4, keywords: 5, comments: 6, pageCount: 14 } as const;
/** FMTID_SummaryInformation: {F29F85E0-4FF9-1068-AB91-08002B27B3D9}, as the bytes of a GUID. */
const FMTID_SUMMARY = [0xe0, 0x85, 0x9f, 0xf2, 0xf9, 0x4f, 0x68, 0x10, 0xab, 0x91, 0x08, 0x00, 0x2b, 0x27, 0xb3, 0xd9];
const VT_LPSTR = 0x001e;
const VT_I4 = 0x0003;

export interface SummaryInformation {
  readonly properties: Record<string, string>;
  /** PIDSI_PAGECOUNT, when the file stores one. */
  readonly pageCount?: number;
}

/**
 * Read one property set stream. A stream that is not a property set of the SummaryInformation
 * format, or one this reader cannot walk, gives no properties at all: a property is never
 * guessed from bytes this code does not understand.
 */
export function readSummaryInformation(stream: Uint8Array | undefined): SummaryInformation {
  if (!stream || stream.length < 48) return { properties: {} };
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  if (view.getUint16(0, true) !== 0xfffe) return { properties: {} };
  const sets = view.getUint32(24, true);
  if (sets < 1 || sets > 2) return { properties: {} };
  // ByteOrder (2), Version (2), SystemIdentifier (4), CLSID (16), NumPropertySets (4), then for
  // each set an FMTID of 16 bytes and an offset of 4 bytes ([MS-OLEPS] 2.21).
  let offset = -1;
  for (let k = 0; k < sets; k++) {
    const at = 28 + 20 * k;
    if (at + 20 > stream.length) return { properties: {} };
    const matches = FMTID_SUMMARY.every((byte, index) => stream[at + index] === byte);
    if (matches) { offset = view.getUint32(at + 16, true); break; }
  }
  if (offset < 0 || offset + 8 > stream.length) return { properties: {} };

  const size = view.getUint32(offset, true);
  const count = view.getUint32(offset + 4, true);
  if (size < 8 || offset + size > stream.length) return { properties: {} };
  if (count < 0 || count > (size - 8) / 8) throw damaged();

  const properties: Record<string, string> = {};
  let pageCount: number | undefined;
  for (let k = 0; k < count; k++) {
    const at = offset + 8 + 8 * k;
    const id = view.getUint32(at, true);
    const at2 = offset + view.getUint32(at + 4, true);
    if (at2 + 8 > offset + size) continue;
    const type = view.getUint16(at2, true);
    const name = id === PIDSI.title ? 'title' : id === PIDSI.subject ? 'subject' : id === PIDSI.author ? 'author'
      : id === PIDSI.keywords ? 'keywords' : id === PIDSI.comments ? 'description' : undefined;
    if (name !== undefined && type === VT_LPSTR) {
      // A VT_LPSTR value: the size in bytes, then that many bytes of a null-terminated string.
      const length = view.getUint32(at2 + 4, true);
      const start = at2 + 8;
      if (length < 0 || start + length > offset + size) continue;
      const bytes = stream.subarray(start, start + length);
      let text = '';
      for (const byte of bytes) { if (byte === 0) break; text += String.fromCharCode(byte); }
      const trimmed = text.trim();
      if (trimmed) properties[name] = trimmed;
    } else if (id === PIDSI.pageCount && type === VT_I4) {
      const value = view.getInt32(at2 + 4, true);
      if (value >= 0) pageCount = value;
    }
  }
  return { properties, ...(pageCount !== undefined ? { pageCount } : {}) };
}
