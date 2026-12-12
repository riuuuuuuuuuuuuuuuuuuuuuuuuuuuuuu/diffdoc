// The style sheet and the font table of a Word 97-2003 file ([MS-DOC] 2.9.271 STSH, 2.9.272
// STSHI, 2.9.274 Stshif, 2.9.258 STD, 2.9.260 StdfBase, 2.9.338 UpxPapx, 2.9.336 UpxChpx,
// 2.9.286 SttbfFfn, 2.9.82 FFN and 2.4.6.5 Determining Properties of a Style).
//
// The style sheet is read for two things: which built-in style a paragraph's `istd` names (a
// built-in heading, [MS-DOC] 2.9.260 StdfBase.sti, which for istd 1 to 9 is 1 to 9), and the
// character and paragraph properties the style itself sets, applied base style first as
// 2.4.6.5 says. The font table turns the index of sprmCRgFtc0 into a font name.

import { damaged } from '../refusal.ts';
import { readGrpprl, type Prl } from './sprm.ts';

/** The size of an FFN before its name: ffid, wWeight, chs, ixchSzAlt, panose (10) and fs (24). */
const FFN_HEADER = 39;
/** An StdfBase is 10 bytes ([MS-DOC] 2.9.260). */
const STDF_BASE = 10;

export interface DocStyle {
  readonly sti: number;
  /** 1 paragraph, 2 character, 3 table, 4 numbering ([MS-DOC] 2.9.260 StdfBase.stk). */
  readonly stk: number;
  /** The style this one is based on, or 0x0FFF when it is based on none. */
  readonly istdBase: number;
  readonly name: string;
  readonly papx: readonly Prl[];
  readonly chpx: readonly Prl[];
}

export class StyleSheet {
  private readonly styles: readonly (DocStyle | undefined)[];
  /** Stshif.ftcAsci: the font index of the document's default formatting (2.9.274). */
  readonly ftcAsci: number;


  constructor(table: Uint8Array, fc: number, lcb: number) {
    // A file with no style sheet (FibRgFcLcb97.lcbStshf is zero) has no styles: every paragraph
    // then has the default properties. The specification says every FIB holds one (2.9.271);
    // a file that has none is read, not refused.
    if (lcb <= 0 || fc + lcb > table.length) { this.styles = []; this.ftcAsci = 0; return; }
    const bytes = table.subarray(fc, fc + lcb);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (at: number) => (at + 2 <= bytes.length ? view.getUint16(at, true) : undefined);

    // LPStshi: cbStshi, then the STSHI (2.9.272), of which only Stshif is read.
    const cbStshi = u16(0);
    if (cbStshi === undefined || cbStshi < 18 || 2 + cbStshi > bytes.length) throw damaged();
    const cstd = u16(2);
    const cbStdBase = u16(4);
    if (cstd === undefined || cbStdBase === undefined) throw damaged();
    if (cstd < 0x000f || cstd > 0x0ffe) throw damaged();
    if (cbStdBase !== STDF_BASE && cbStdBase !== 0x0012) throw damaged();
    this.ftcAsci = view.getUint16(2 + 12, true);

    const styles: (DocStyle | undefined)[] = [];
    let at = 2 + cbStshi;
    for (let istd = 0; istd < cstd; istd++) {
      const cbStd = u16(at);
      if (cbStd === undefined) throw damaged();
      at += 2;
      if (cbStd === 0) { styles.push(undefined); continue; }
      if (at + cbStd > bytes.length) throw damaged();
      styles.push(readStd(bytes.subarray(at, at + cbStd), cbStdBase));
      // LPStd structures are stored on even-byte boundaries (2.9.271 STSH, 2.9.135 LPStd).
      at += cbStd + (cbStd % 2);
    }
    this.styles = styles;
  }

  private style(istd: number): DocStyle | undefined {
    return istd >= 0 && istd < this.styles.length ? this.styles[istd] : undefined;
  }

  /**
   * The heading level of a style, 1 to 9, when the style is one of the built-in headings
   * (StdfBase.sti 1 to 9, which [MS-DOC] 2.9.260 fixes for istd 1 to 9), else undefined.
   */
  headingLevel(istd: number): number | undefined {
    const sti = this.style(istd)?.sti;
    return sti !== undefined && sti >= 1 && sti <= 9 ? sti : undefined;
  }

  /** The style's name, for the reader's own diagnostics. */
  nameOf(istd: number): string | undefined { return this.style(istd)?.name; }

  /**
   * The paragraph properties of a style and of every style it is based on, base first, as
   * 2.4.6.5 says. A chain that loops is cut off after as many steps as the sheet has styles.
   */
  papxOf(istd: number): Prl[] {
    return this.chain(istd).flatMap((style) => [...style.papx]);
  }

  /** The character properties of a style and of every style it is based on, base first. */
  chpxOf(istd: number): Prl[] {
    return this.chain(istd).flatMap((style) => [...style.chpx]);
  }

  private chain(istd: number): DocStyle[] {
    const out: DocStyle[] = [];
    const seen = new Set<number>();
    let current = istd;
    while (out.length <= this.styles.length && !seen.has(current)) {
      seen.add(current);
      const style = this.style(current);
      if (!style) break;
      out.unshift(style);
      if (style.istdBase === 0x0fff) break;
      current = style.istdBase;
    }
    return out;
  }
}

/** One STD ([MS-DOC] 2.9.258): its StdfBase, its name and its formatting. */
function readStd(bytes: Uint8Array, cbStdBase: number): DocStyle {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < cbStdBase) throw damaged();
  const first = view.getUint16(0, true);
  const second = view.getUint16(2, true);
  const sti = first & 0x0fff;
  const stk = (first >> 12) & 0x0f;
  const istdBase = second & 0x0fff;

  // xstzName (2.9.354): cch, then cch characters, then the terminating null.
  let at = cbStdBase;
  const cch = at + 2 <= bytes.length ? view.getUint16(at, true) : undefined;
  if (cch === undefined || at + 2 + 2 * cch + 2 > bytes.length) throw damaged();
  let name = '';
  for (let k = 0; k < cch; k++) name += String.fromCharCode(view.getUint16(at + 2 + 2 * k, true));
  at += 2 + 2 * cch + 2;

  // GrLPUpxSw, by the kind of style (2.9.113). Each member is an LPUpx: cbUpx, then the UPX,
  // padded to an even length that cbUpx does not count.
  const upx = (): Uint8Array | undefined => {
    if (at + 2 > bytes.length) return undefined;
    const cbUpx = view.getUint16(at, true);
    const start = at + 2;
    if (start + cbUpx > bytes.length) return undefined;
    at = start + cbUpx + (cbUpx % 2);
    return bytes.subarray(start, start + cbUpx);
  };
  let papx: readonly Prl[] = [];
  let chpx: readonly Prl[] = [];
  if (stk === 1 || stk === 3) {
    if (stk === 3) upx(); // the table properties of a table style are not read
    // UpxPapx (2.9.338): istd, then the paragraph properties.
    const papxBytes = upx();
    if (papxBytes && papxBytes.length >= 2) papx = readGrpprl(papxBytes.subarray(2));
    const chpxBytes = upx();
    if (chpxBytes) chpx = readGrpprl(chpxBytes);
  } else if (stk === 2) {
    const chpxBytes = upx();
    if (chpxBytes) chpx = readGrpprl(chpxBytes);
  } else if (stk === 4) {
    const papxBytes = upx();
    if (papxBytes && papxBytes.length >= 2) papx = readGrpprl(papxBytes.subarray(2));
  }
  return { sti, stk, istdBase, name, papx, chpx };
}

/**
 * The font names of a SttbfFfn, by index ([MS-DOC] 2.9.286 and 2.9.82). An entry whose FFN is
 * too short to hold a name is left out rather than guessed.
 */
export function readFontNames(table: Uint8Array, fc: number, lcb: number): (string | undefined)[] {
  if (lcb <= 0 || fc + lcb > table.length) return [];
  const bytes = table.subarray(fc, fc + lcb);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 4) return [];
  const count = view.getUint16(0, true);
  const out: (string | undefined)[] = [];
  let at = 4;
  for (let k = 0; k < count; k++) {
    if (at >= bytes.length) break;
    const cch = bytes[at]!;
    at += 1;
    if (at + cch > bytes.length) break;
    const ffn = bytes.subarray(at, at + cch);
    at += cch;
    if (ffn.length <= FFN_HEADER) { out.push(undefined); continue; }
    // xszFfn: a null-terminated string of 16-bit characters.
    let name = '';
    for (let index = FFN_HEADER; index + 1 < ffn.length; index += 2) {
      const unit = ffn[index]! | (ffn[index + 1]! << 8);
      if (unit === 0) break;
      name += String.fromCharCode(unit);
    }
    out.push(name.length ? name : undefined);
  }
  return out;
}
