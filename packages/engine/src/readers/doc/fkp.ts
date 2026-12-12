// The formatted-property pages of a Word 97-2003 file ([MS-DOC] 2.8.5 PlcBteChpx, 2.8.6
// PlcBtePapx, 2.9.33 ChpxFkp, 2.9.32 Chpx, 2.9.175 PapxFkp and 2.9.176 PapxInFkp).
//
// Character and paragraph formatting are sparse exceptions kept on 512-byte pages of the
// `WordDocument` stream. A PlcBteChpx (or PlcBtePapx) in the Table stream maps a stream offset to
// the page that holds the properties of the text at that offset; each page lists the offsets
// where a run (or a paragraph) begins, and where its properties sit inside the page.
//
// Both are read here into one flat, sorted list of segments over the stream's offsets, so the
// walker can ask for the properties at any offset with one binary search. Every page is bounded:
// a page is exactly 512 bytes, its run count is the last byte and cannot exceed what fits in the
// page (0x65 runs for a ChpxFkp, 0x1D for a PapxFkp), and every offset inside it is checked.

import { damaged } from '../refusal.ts';
import { readGrpprl, type Prl } from './sprm.ts';

const PAGE = 512;
/** ChpxFkp.crun MUST NOT exceed 0x65 ([MS-DOC] 2.9.33). */
const MAX_CHPX_RUNS = 0x65;
/** PapxFkp.cpara MUST NOT exceed 0x1D ([MS-DOC] 2.9.175). */
const MAX_PAPX_RUNS = 0x1d;

/** One stretch of the WordDocument stream with the character properties that apply to it. */
export interface CharSegment { readonly from: number; readonly to: number; readonly prls: readonly Prl[] }
/** One paragraph's stretch of the stream with its style index and paragraph properties. */
export interface ParaSegment { readonly from: number; readonly to: number; readonly istd: number; readonly prls: readonly Prl[] }

/** A sorted list of segments over stream offsets. */
export class Segments<T extends { readonly from: number; readonly to: number }> {
  private readonly items: readonly T[];
  constructor(items: readonly T[]) { this.items = items; }

  /** The segment that holds offset `fc`, or undefined when no segment does. */
  at(fc: number): T | undefined {
    let low = 0;
    let high = this.items.length - 1;
    let found = -1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      if (this.items[middle]!.from <= fc) { found = middle; low = middle + 1; } else high = middle - 1;
    }
    if (found < 0) return undefined;
    const item = this.items[found]!;
    return fc < item.to ? item : undefined;
  }

  get size(): number { return this.items.length; }
}

/** The n of a PlcBte whose data elements are `dataBytes` long: its size is 4 + (4 + dataBytes) n. */
function plcCount(lcb: number, dataBytes: number): number {
  const count = (lcb - 4) / (4 + dataBytes);
  if (!Number.isInteger(count) || count < 0) throw damaged();
  return count;
}

function pageOf(word: Uint8Array, pn: number): Uint8Array {
  const at = pn * PAGE;
  if (pn < 0 || !Number.isInteger(pn) || at + PAGE > word.length) throw damaged();
  return word.subarray(at, at + PAGE);
}

/** The page numbers a PlcBteChpx or PlcBtePapx lists: PnFkpChpx.pn and PnFkpPapx.pn (22 bits). */
function pageNumbers(table: Uint8Array, fc: number, lcb: number, count: number): number[] {
  if (lcb <= 0 || fc + lcb > table.length) throw damaged();
  const view = new DataView(table.buffer, table.byteOffset + fc, lcb);
  const out: number[] = [];
  for (let k = 0; k < count; k++) out.push(view.getUint32(4 * (count + 1) + 4 * k, true) & 0x3fffff);
  return out;
}

/** The character properties of the WordDocument stream, by offset. */
export function readCharSegments(word: Uint8Array, table: Uint8Array, fc: number, lcb: number): Segments<CharSegment> {
  const count = plcCount(lcb, 4);
  const segments: CharSegment[] = [];
  for (const pn of pageNumbers(table, fc, lcb, count)) {
    const page = pageOf(word, pn);
    const crun = page[PAGE - 1]!;
    if (crun === 0) continue;
    if (crun > MAX_CHPX_RUNS) throw damaged();
    const view = new DataView(page.buffer, page.byteOffset, PAGE);
    const rgfcAt = 4 * (crun + 1);
    const rgbAt = rgfcAt;
    if (rgfcAt + crun > PAGE - 1) throw damaged();
    for (let j = 0; j < crun; j++) {
      const from = view.getUint32(4 * j, true);
      const to = view.getUint32(4 * (j + 1), true);
      if (to < from) throw damaged();
      // ChpxFkp.rgb[j] is the offset of a Chpx divided by 2; zero means no properties.
      const offset = page[rgbAt + j]! * 2;
      let prls: readonly Prl[] = [];
      if (offset !== 0) {
        if (offset >= PAGE - 1) throw damaged();
        const cb = page[offset]!;
        if (offset + 1 + cb > PAGE - 1) throw damaged();
        prls = readGrpprl(page.subarray(offset + 1, offset + 1 + cb));
      }
      segments.push({ from, to, prls });
    }
  }
  segments.sort((a, b) => a.from - b.from);
  return new Segments(segments);
}

/** The paragraph properties of the WordDocument stream, by offset. */
export function readParaSegments(word: Uint8Array, table: Uint8Array, fc: number, lcb: number): Segments<ParaSegment> {
  const count = plcCount(lcb, 4);
  const segments: ParaSegment[] = [];
  for (const pn of pageNumbers(table, fc, lcb, count)) {
    const page = pageOf(word, pn);
    const cpara = page[PAGE - 1]!;
    if (cpara === 0) continue;
    if (cpara > MAX_PAPX_RUNS) throw damaged();
    const view = new DataView(page.buffer, page.byteOffset, PAGE);
    const rgfcAt = 4 * (cpara + 1);
    const rgbxAt = rgfcAt;
    // Every BxPap is 13 bytes: one byte of offset and twelve reserved bytes (2.9.24).
    if (rgbxAt + 13 * cpara > PAGE - 1) throw damaged();
    for (let k = 0; k < cpara; k++) {
      const from = view.getUint32(4 * k, true);
      const to = view.getUint32(4 * (k + 1), true);
      if (to < from) throw damaged();
      // BxPap.bOffset is the offset of the PapxInFkp divided by 2; zero means default properties.
      const offset = page[rgbxAt + 13 * k]! * 2;
      let istd = 0;
      let prls: readonly Prl[] = [];
      if (offset !== 0) {
        if (offset >= PAGE - 1) throw damaged();
        const cb = page[offset]!;
        // PapxInFkp (2.9.176): cb is the size of grpprlInPapx; when it is zero the first byte of
        // grpprlInPapx gives the size instead. Both forms hold a GrpPrlAndIstd: istd, then grpprl.
        let start: number;
        let end: number;
        if (cb !== 0) { start = offset + 1; end = start + (2 * cb - 1); } else {
          const inner = page[offset + 1];
          if (inner === undefined || inner < 1) throw damaged();
          start = offset + 2;
          end = start + 2 * inner;
        }
        if (end > PAGE - 1 || start + 2 > end) throw damaged();
        istd = page[start]! | (page[start + 1]! << 8);
        prls = readGrpprl(page.subarray(start + 2, end));
      }
      segments.push({ from, to, istd, prls });
    }
  }
  segments.sort((a, b) => a.from - b.from);
  return new Segments(segments);
}
