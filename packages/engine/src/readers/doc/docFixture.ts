// The Word 97-2003 structures the fixture writes: the File Information Block, the piece table,
// the character and paragraph property pages, the section table, the header story table, the
// style sheet, the font table, the document properties and the pictures. Used by tests only.
//
// Every structure is written as [MS-DOC] says, and the reader is checked on them:
// - FibBase, FibRgW97, FibRgLw97 and FibRgFcLcb97 (2.5.1 to 2.5.6);
// - Clx, Pcdt, PlcPcd, Pcd and FcCompressed (2.9.38, 2.9.178, 2.8.35, 2.9.177, 2.9.73);
// - PlcBteChpx, PlcBtePapx, ChpxFkp, Chpx, PapxFkp, PapxInFkp, GrpPrlAndIstd and BxPap (2.8.5,
//   2.8.6, 2.9.33, 2.9.32, 2.9.174, 2.9.175, 2.9.114, 2.9.23);
// - PlcfSed, Sed and Sepx (2.8.26, 2.9.243, 2.9.245);
// - Plcfhdd (2.8.22);
// - STSH, STSHI, Stshif, STD, StdfBase, UpxPapx and UpxChpx (2.9.271, 2.9.272, 2.9.274,
//   2.9.258, 2.9.260, 2.9.338 and 2.9.336);
// - SttbfFfn and FFN (2.9.286, 2.9.82);
// - DopBase (2.7.2);
// - PICF, PICMID, MFPF and the OfficeArt BLIP records ([MS-DOC] 2.9.190, 2.9.193 and 2.9.156,
//   [MS-ODRAW]
//   2.2.1, 2.2.23 and 2.2.28);
// - the SummaryInformation property set ([MS-OLEPS] 2.21, 2.20, 2.15 and 3.1).

import { buildContainer } from './containerFixture.ts';

/** One stretch of a paragraph's text with its own character properties. */
export interface DocRun {
  readonly text?: string;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  /** Half-points, as sprmCHps writes it. */
  readonly size?: number;
  /** The index in the font table, as sprmCRgFtc0 writes it. */
  readonly font?: number;
  /** An Ico palette index, as sprmCIco writes it. */
  readonly colour?: number;
  /** The character is one of the special characters of sprmCFSpec. */
  readonly special?: 'picture' | 'fieldBegin' | 'fieldSeparator' | 'fieldEnd' | 'object' | 'footnote' | 'comment';
  /** The text is deleted in a tracked change (sprmCFRMarkDel). */
  readonly deleted?: boolean;
  /** A manual page break inside the paragraph. */
  readonly pageBreak?: boolean;
}

export interface DocParagraph {
  /** A single plain run; ignored when `runs` is given. */
  readonly text?: string;
  readonly runs?: readonly DocRun[];
  /** The style index (istd), as sprmPIstd writes it. */
  readonly style?: number;
  /** The outline level (0 to 8), as sprmPOutLvl writes it. */
  readonly outlineLevel?: number;
  readonly pageBreakBefore?: boolean;
  /** The paragraph is in a table (sprmPFInTable). */
  readonly inTable?: boolean;
  /** The paragraph ends a table cell (a cell mark). */
  readonly cellEnd?: boolean;
  /** The paragraph ends a table row (a TTP mark). */
  readonly rowEnd?: boolean;
  /** The paragraph ends a section (an end-of-section character). */
  readonly sectionEnd?: boolean;
}

/** One section's page setup, as the Sepx writes it. */
export interface DocSection {
  readonly width?: number;
  readonly height?: number;
  readonly orientation?: 'portrait' | 'landscape';
  readonly marginTop?: number;
  readonly marginRight?: number;
  readonly marginBottom?: number;
  readonly marginLeft?: number;
  /** The section has a first page of its own (sprmSFTitlePage). */
  readonly titlePage?: boolean;
  /** The break that terminates the section: 0 continuous, 1 column, 2 page, 3 even, 4 odd. */
  readonly breakKind?: number;
}

/** A style of the style sheet. */
export interface DocStyle {
  readonly name: string;
  /** The built-in style identifier: 1 to 9 are the headings. */
  readonly sti?: number;
  /** 1 paragraph, 2 character. */
  readonly stk?: number;
  readonly basedOn?: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly size?: number;
}

export interface DocProperties {
  readonly title?: string;
  readonly subject?: string;
  readonly author?: string;
  readonly keywords?: string;
  readonly comments?: string;
  /** PIDSI_PAGECOUNT. */
  readonly pageCount?: number;
}

export interface DocParts {
  /** The paragraphs of the main document, in order. */
  readonly body?: readonly DocParagraph[];
  /**
   * The header and footer stories of the header document, in the order of [MS-DOC] 2.3.3: six
   * for every section, after the six separator stories the fixture writes itself. An undefined
   * story is empty.
   */
  readonly stories?: readonly (readonly DocParagraph[] | undefined)[];
  readonly sections?: readonly DocSection[];
  readonly properties?: DocProperties;
  /** The font names of the font table; the first is the document's default. */
  readonly fonts?: readonly string[];
  readonly styles?: readonly DocStyle[];
  /** The pictures, in the order the text names them. */
  readonly pictures?: readonly Uint8Array[];
  /** The text is written as compressed 8-bit characters instead of 16-bit ones. */
  readonly compressed?: boolean;
  /** The text is split into this many pieces, at paragraph boundaries. */
  readonly pieces?: number;
  /** The page count the Dop claims (DopBase.cPg). */
  readonly dopPages?: number;
  /** Even and odd pages have different headers and footers (DopBase.fFacingPages). */
  readonly facingPages?: boolean;
  /** The file is marked as encrypted (FibBase.fEncrypted). */
  readonly encrypted?: boolean;
  /** The table stream is `0Table` instead of `1Table`. */
  readonly table0?: boolean;
  /** The streams are written in this order in the directory. */
  readonly streamOrder?: readonly string[];
  /** A macro storage, with a stream inside it, is added to the container. */
  readonly macroStorage?: boolean;
  /** An OLE object's storage is added to the container. */
  readonly objectStorage?: boolean;
  /** The WordDocument stream is padded to this many bytes, so it lives in whole sectors. */
  readonly padWord?: number;
  /** The container's FAT cycles at this sector. */
  readonly cycleAt?: number;
  /** Extra empty streams, to reach a number of directory entries. */
  readonly filler?: number;
  /** The container's header is written wrong. */
  readonly brokenHeader?: boolean;
  /** The `WordDocument` stream is left out of the container. */
  readonly noWordDocument?: boolean;
}

const TEXT_AT = 1024;
const FIB_SIZE = 900;
const DOP_SIZE = 500;
const SECTOR = 512;

/** The sprm codes the fixture writes (the same values as sprm.ts). */
const SPRM = {
  cFRMarkDel: 0x0800, cFBold: 0x0835, cFItalic: 0x0836, cKul: 0x2a3e, cIco: 0x2a42, cHps: 0x4a43,
  cRgFtc0: 0x4a4f, cFSpec: 0x0855, cPicLocation: 0x6a03,
  pFPageBreakBefore: 0x2407, pFInTable: 0x2416, pFTtp: 0x2417, pOutLvl: 0x2640,
  sBkc: 0x3009, sFTitlePage: 0x300a, sBOrientation: 0x301d, sXaPage: 0xb01f, sYaPage: 0xb020,
  sDxaLeft: 0xb021, sDxaRight: 0xb022, sDyaTop: 0x9023, sDyaBottom: 0x9024,
} as const;

/** A growable byte buffer that can also be written at an offset. */
class Bytes {
  private bytes: number[] = [];
  get length(): number { return this.bytes.length; }
  set(at: number, value: number): void {
    while (this.bytes.length <= at) this.bytes.push(0);
    this.bytes[at] = value & 0xff;
  }
  write(at: number, values: ArrayLike<number>): void {
    for (let k = 0; k < values.length; k++) this.set(at + k, values[k]!);
  }
  pushAll(values: ArrayLike<number>): void { for (let k = 0; k < values.length; k++) this.set(this.bytes.length, values[k]!); }
  push(...values: readonly number[]): void { for (const value of values) this.set(this.bytes.length, value); }
  padTo(offset: number): void { while (this.bytes.length < offset) this.bytes.push(0); }
  toBytes(): Uint8Array { return Uint8Array.from(this.bytes); }
}

const u16 = (bytes: Bytes, at: number, value: number) => bytes.write(at, [value & 0xff, (value >>> 8) & 0xff]);
const u32 = (bytes: Bytes, at: number, value: number) =>
  bytes.write(at, [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);

/** A Prl: the sprm, then its operand. */
const prl = (sprm: number, operand: readonly number[]) => [sprm & 0xff, (sprm >> 8) & 0xff, ...operand];

interface WrittenChar { readonly code: number; readonly run: number; readonly para: number }
interface WrittenRun { readonly prls: number[] }
interface WrittenPara { readonly istd: number; readonly prls: number[] }

/** The properties of one run, as the Chpx writes them. */
function runPrls(run: DocRun, picturePosition: number | undefined): number[] {
  const out: number[] = [];
  if (run.deleted) out.push(...prl(SPRM.cFRMarkDel, [1]));
  if (run.bold) out.push(...prl(SPRM.cFBold, [1]));
  if (run.italic) out.push(...prl(SPRM.cFItalic, [1]));
  if (run.underline) out.push(...prl(SPRM.cKul, [1]));
  if (run.size !== undefined) out.push(...prl(SPRM.cHps, [run.size & 0xff, (run.size >> 8) & 0xff]));
  if (run.font !== undefined) out.push(...prl(SPRM.cRgFtc0, [run.font & 0xff, (run.font >> 8) & 0xff]));
  if (run.colour !== undefined) out.push(...prl(SPRM.cIco, [run.colour]));
  if (run.special !== undefined) {
    out.push(...prl(SPRM.cFSpec, [1]));
    if (run.special === 'picture' && picturePosition !== undefined) {
      const value = picturePosition;
      out.push(...prl(SPRM.cPicLocation, [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]));
    }
  }
  return out;
}

/** The properties of one paragraph, as the GrpPrlAndIstd writes them. */
function paraPrls(paragraph: DocParagraph): number[] {
  const out: number[] = [];
  if (paragraph.outlineLevel !== undefined) out.push(...prl(SPRM.pOutLvl, [paragraph.outlineLevel]));
  if (paragraph.pageBreakBefore) out.push(...prl(SPRM.pFPageBreakBefore, [1]));
  if (paragraph.inTable || paragraph.cellEnd || paragraph.rowEnd) out.push(...prl(SPRM.pFInTable, [1]));
  if (paragraph.rowEnd) out.push(...prl(SPRM.pFTtp, [1]));
  return out;
}

const SPECIAL_CODES: Readonly<Record<string, number>> = {
  picture: 0x01, footnote: 0x02, comment: 0x05, object: 0x08, fieldBegin: 0x13, fieldSeparator: 0x14, fieldEnd: 0x15,
};

/** The characters of one paragraph, its mark included, and the runs and properties they use. */
function paragraphChars(paragraph: DocParagraph, picturePositions: readonly number[], pictureFrom: number): {
  chars: WrittenChar[]; runs: WrittenRun[]; para: WrittenPara; pictures: number;
} {
  const runs = paragraph.runs ?? [{ text: paragraph.text ?? '' }];
  const chars: WrittenChar[] = [];
  const written: WrittenRun[] = [];
  let picture = pictureFrom;
  runs.forEach((run, index) => {
    const position = run.special === 'picture' ? picturePositions[picture++] : undefined;
    written.push({ prls: runPrls(run, position) });
    if (run.special !== undefined) { chars.push({ code: SPECIAL_CODES[run.special]!, run: index, para: 0 }); return; }
    if (run.pageBreak) { chars.push({ code: 0x0c, run: index, para: 0 }); return; }
    for (const character of run.text ?? '') chars.push({ code: character.charCodeAt(0), run: index, para: 0 });
  });
  const mark = paragraph.rowEnd || paragraph.cellEnd ? 0x07 : paragraph.sectionEnd ? 0x0c : 0x0d;
  written.push({ prls: [] });
  chars.push({ code: mark, run: written.length - 1, para: 0 });
  return { chars, runs: written, para: { istd: paragraph.style ?? 0, prls: paraPrls(paragraph) }, pictures: picture };
}

/** One ChpxFkp page ([MS-DOC] 2.9.33): the runs of a stretch of the stream and their properties. */
function chpxFkp(runs: readonly { from: number; to: number; prls: readonly number[] }[]): Uint8Array {
  const page = new Uint8Array(SECTOR);
  const count = runs.length;
  runs.forEach((run, k) => {
    new DataView(page.buffer).setUint32(4 * k, run.from, true);
    new DataView(page.buffer).setUint32(4 * (k + 1), run.to, true);
  });
  // The Chpx structures start after the rgb array, and each one starts on an even offset, as
  // rgb[i] is the offset divided by 2 ([MS-DOC] 2.9.33).
  let at = 4 * (count + 1) + count;
  if (at % 2 === 1) at++;
  runs.forEach((run, k) => {
    page[4 * (count + 1) + k] = at / 2;
    page[at] = run.prls.length;
    page.set(run.prls, at + 1);
    at += 1 + run.prls.length;
    if (at % 2 === 1) at++;
  });
  page[SECTOR - 1] = count;
  return page;
}

/** One PapxFkp page ([MS-DOC] 2.9.174): the paragraphs of a stretch and their properties. */
function papxFkp(paras: readonly { from: number; to: number; istd: number; prls: readonly number[] }[]): Uint8Array {
  const page = new Uint8Array(SECTOR);
  const view = new DataView(page.buffer);
  const count = paras.length;
  paras.forEach((para, k) => {
    view.setUint32(4 * k, para.from, true);
    view.setUint32(4 * (k + 1), para.to, true);
  });
  let at = 4 * (count + 1) + 13 * count;
  if (at % 2 === 1) at++;
  paras.forEach((para, k) => {
    page[4 * (count + 1) + 13 * k] = at / 2;
    const body = [para.istd & 0xff, (para.istd >> 8) & 0xff, ...para.prls];
    // PapxInFkp (2.9.175): cb is the size of the GrpPrlAndIstd in bytes when that size is odd;
    // when it is even the other form is used, whose first byte is half the size.
    if (body.length % 2 === 1) {
      page[at] = (body.length + 1) / 2;
      page.set(body, at + 1);
      at += 1 + body.length;
    } else {
      page[at] = 0;
      page[at + 1] = body.length / 2;
      page.set(body, at + 2);
      at += 2 + body.length;
    }
  });
  page[SECTOR - 1] = count;
  return page;
}

/** Split items into pages that fit in 511 bytes, with at most `max` items in one page. */
function pack<T>(items: readonly T[], fixed: (count: number) => number, size: (item: T) => number, max: number): T[][] {
  const pages: T[][] = [];
  let page: T[] = [];
  let used = 0;
  for (const item of items) {
    if (page.length > 0 && (page.length >= max || fixed(page.length + 1) + used + size(item) > SECTOR - 1)) {
      pages.push(page);
      page = [];
      used = 0;
    }
    used += size(item);
    page.push(item);
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

/** The SttbfFfn ([MS-DOC] 2.9.286): the font names, each in an FFN. */
function fontTable(fonts: readonly string[]): Uint8Array {
  const out = new Bytes();
  u16(out, 0, fonts.length);
  u16(out, 2, 0);
  let at = 4;
  for (const font of fonts) {
    const ffn = new Bytes();
    ffn.push(0x00, 0x00, 0x90, 0x01, 0x00); // ffid, wWeight (400), chs, ixchSzAlt
    ffn.pushAll(new Array(10).fill(0)); // panose
    ffn.pushAll(new Array(24).fill(0)); // fs
    for (const character of font) u16(ffn, ffn.length, character.charCodeAt(0));
    u16(ffn, ffn.length, 0); // the terminating null
    out.set(at, ffn.length);
    out.write(at + 1, ffn.toBytes());
    at += 1 + ffn.length;
  }
  return out.toBytes();
}

/** The STSH ([MS-DOC] 2.9.271): the style sheet, with the fixed-index styles the file must hold. */
function styleSheet(styles: readonly DocStyle[]): Uint8Array {
  const fixed: DocStyle[] = [
    { name: 'Normal', sti: 0, stk: 1 },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => ({ name: `heading ${level}`, sti: level, stk: 1 })),
    { name: 'Default Paragraph Font', sti: 65, stk: 2 },
    { name: 'Normal Table', sti: 105, stk: 3 },
    { name: 'No List', sti: 107, stk: 4 },
    { name: 'reserved', sti: 0, stk: 1 },
    { name: 'reserved', sti: 0, stk: 1 },
  ];
  const entries = [...fixed, ...styles];
  const stshi = new Bytes();
  u16(stshi, 0, entries.length); // Stshif.cstd
  u16(stshi, 2, 10); // Stshif.cbSTDBaseInFile: an StdfBase only
  u16(stshi, 4, 0x0001); // fStdStylenamesWritten
  u16(stshi, 6, 0x006a); // stiMaxWhenSaved
  u16(stshi, 8, 15); // istdMaxFixedWhenSaved
  u16(stshi, 10, 0); // nVerBuiltInNamesWhenSaved
  u16(stshi, 12, 0); // ftcAsci
  u16(stshi, 14, 0); // ftcFE
  u16(stshi, 16, 0); // ftcOther
  u16(stshi, 18, 0); // ftcBi
  u16(stshi, 20, 4); // StshiLsd.cbLSD
  stshi.padTo(22 + 4 * 0x6a);
  stshi.padTo(stshi.length + 8); // the two empty LPStshiGrpPrl
  const out = new Bytes();
  u16(out, 0, stshi.length);
  out.write(2, stshi.toBytes());
  let at = 2 + stshi.length;
  entries.forEach((style, istd) => {
    const std = new Bytes();
    // StdfBase (2.9.260): sti and stk in the first two bytes, istdBase and cupx in the next.
    u16(std, 0, (((style.stk ?? 1) << 12) | ((style.sti ?? 0x0ffe) & 0x0fff)) & 0xffff);
    u16(std, 2, (((style.stk ?? 1) === 1 ? 2 : 1) << 12) | ((style.basedOn ?? 0x0fff) & 0x0fff));
    u16(std, 4, istd); // istdNext
    u16(std, 6, 0); // bchUpe
    u16(std, 8, 0); // grfstd
    // xstzName (2.9.354): cch, the characters, then the terminating null.
    u16(std, 10, style.name.length);
    let nameAt = 12;
    for (const character of style.name) { u16(std, nameAt, character.charCodeAt(0)); nameAt += 2; }
    u16(std, nameAt, 0);
    nameAt += 2;
    const chpx: number[] = [];
    if (style.bold) chpx.push(...prl(SPRM.cFBold, [1]));
    if (style.italic) chpx.push(...prl(SPRM.cFItalic, [1]));
    if (style.size !== undefined) chpx.push(...prl(SPRM.cHps, [style.size & 0xff, (style.size >> 8) & 0xff]));
    if ((style.stk ?? 1) === 1) {
      // LPUpxPapx: cbUpx, then the istd and the paragraph properties (none here).
      u16(std, nameAt, 2);
      u16(std, nameAt + 2, istd);
      nameAt += 4;
    }
    // LPUpxChpx: cbUpx, then the character properties, padded to an even length.
    u16(std, nameAt, chpx.length);
    std.write(nameAt + 2, chpx);
    nameAt += 2 + chpx.length + (chpx.length % 2);
    const bytes = std.toBytes();
    u16(out, at, bytes.length);
    out.write(at + 2, bytes);
    at += 2 + bytes.length + (bytes.length % 2);
  });
  return out.toBytes();
}

/** The Dop ([MS-DOC] 2.7.2): DopBase.fFacingPages in the first byte, DopBase.cPg at offset 48. */
function dop(pages: number | undefined, facing: boolean): Uint8Array {
  const bytes = new Uint8Array(DOP_SIZE);
  if (facing) bytes[0] = 0x01;
  if (pages !== undefined) new DataView(bytes.buffer).setInt16(48, pages, true);
  return bytes;
}

/** A picture in the Data stream: a PICF of 68 bytes, then the OfficeArt BLIP record. */
export function pictureRecord(image: Uint8Array): Uint8Array {
  const blipHeader = 8;
  const uid = 16;
  const tag = 1;
  const total = 68 + blipHeader + uid + tag + image.length;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setInt32(0, total, true); // PICF.lcb
  view.setUint16(4, 68, true); // PICF.cbHeader
  view.setInt16(6, 0x0064, true); // MFPF.mm: MM_SHAPE
  view.setInt16(0x1c, 1440, true); // PICMID.dxaGoal, in twips
  view.setInt16(0x1e, 720, true); // PICMID.dyaGoal
  view.setUint16(0x20, 1000, true); // PICMID.mx
  view.setUint16(0x22, 1000, true); // PICMID.my
  const at = 68;
  // OfficeArtRecordHeader ([MS-ODRAW] 2.2.1): recVer 0, recInstance 0x6E0 (one UID), recType
  // 0xF01E (PNG), then the length of what follows.
  view.setUint16(at, 0x6e0, true);
  view.setUint16(at + 2, 0xf01e, true);
  view.setUint32(at + 4, uid + tag + image.length, true);
  out[at + blipHeader + uid] = 0xff; // the tag
  out.set(image, at + blipHeader + uid + tag);
  return out;
}

/** The `\005SummaryInformation` stream ([MS-OLEPS] 2.21 and 3.1). */
export function summaryInformation(properties: DocProperties): Uint8Array {
  const values: { id: number; type: number; bytes: number[] }[] = [];
  const text = (id: number, value: string | undefined) => {
    if (value === undefined) return;
    const bytes = [...new TextEncoder().encode(value), 0];
    values.push({
      id, type: 0x001e,
      bytes: [bytes.length & 0xff, (bytes.length >> 8) & 0xff, (bytes.length >> 16) & 0xff, (bytes.length >>> 24) & 0xff, ...bytes],
    });
  };
  text(2, properties.title);
  text(3, properties.subject);
  text(4, properties.author);
  text(5, properties.keywords);
  text(6, properties.comments);
  if (properties.pageCount !== undefined) {
    const value = properties.pageCount;
    values.push({ id: 14, type: 0x0003, bytes: [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff] });
  }
  const out = new Bytes();
  u16(out, 0, 0xfffe); // ByteOrder
  u16(out, 2, 0); // Version
  out.padTo(8);
  out.padTo(24); // SystemIdentifier and CLSID
  u32(out, 24, 1); // NumPropertySets
  // FMTID_SummaryInformation
  out.write(28, [0xe0, 0x85, 0x9f, 0xf2, 0xf9, 0x4f, 0x68, 0x10, 0xab, 0x91, 0x08, 0x00, 0x2b, 0x27, 0xb3, 0xd9]);
  u32(out, 44, 48); // Offset0
  const header = 8 + 8 * values.length;
  let size = header;
  for (const value of values) size += 8 + value.bytes.length;
  size = Math.ceil(size / 4) * 4;
  u32(out, 48, size);
  u32(out, 52, values.length);
  let offset = header;
  values.forEach((value, k) => {
    u32(out, 56 + 8 * k, value.id);
    u32(out, 60 + 8 * k, offset);
    offset += 8 + value.bytes.length;
  });
  let at = 48 + header;
  for (const value of values) {
    u16(out, at, value.type);
    u16(out, at + 2, 0);
    out.write(at + 4, value.bytes);
    at += 8 + value.bytes.length;
  }
  out.padTo(48 + size);
  return out.toBytes();
}

/**
 * A small, valid Word 97-2003 file. Every part of it is written here; nothing in it comes from
 * `cfb`.
 */
export function buildDoc(parts: DocParts = {}): Uint8Array {
  const body = parts.body ?? [{ text: 'Hello' }];
  const sections = parts.sections ?? [{}];
  const pictures = parts.pictures ?? [];
  const compressed = parts.compressed === true;
  const width = compressed ? 1 : 2;

  // The Data stream: every picture in turn, each at the position the text names.
  const data = new Bytes();
  const picturePositions: number[] = [];
  for (const picture of pictures) {
    picturePositions.push(data.length);
    data.pushAll(pictureRecord(picture));
  }

  // The text: the main document, then the six separator stories, then the header and footer
  // stories of every section, and the one extra character the piece table's last CP covers when
  // a subdocument exists ([MS-DOC] 2.8.35).
  const allChars: WrittenChar[] = [];
  const allRuns: WrittenRun[] = [];
  const allParas: WrittenPara[] = [];
  let pictureCursor = 0;
  const addParagraphs = (paragraphs: readonly DocParagraph[]): { starts: number[]; length: number } => {
    const starts: number[] = [];
    const first = allChars.length;
    for (const paragraph of paragraphs) {
      const written = paragraphChars(paragraph, picturePositions, pictureCursor);
      pictureCursor = written.pictures;
      const paraIndex = allParas.length;
      allParas.push(written.para);
      starts.push(allChars.length);
      const runBase = allRuns.length;
      allRuns.push(...written.runs);
      for (const char of written.chars) allChars.push({ code: char.code, run: char.run + runBase, para: paraIndex });
    }
    return { starts, length: allChars.length - first };
  };
  const bodyStarts = addParagraphs(body).starts;
  const ccpText = allChars.length;
  addParagraphs(new Array(6).fill({ text: '' })); // the six separator stories, each one mark
  const storyBounds: number[] = [];
  let cursor = 0;
  for (let k = 0; k < 6; k++) { storyBounds.push(cursor); cursor += 1; }
  const stories = parts.stories ?? [];
  const storyCount = Math.max(stories.length, sections.length * 6);
  for (let index = 0; index < storyCount; index++) {
    storyBounds.push(cursor);
    const story = stories[index];
    if (story) cursor += addParagraphs(story).length;
  }
  storyBounds.push(cursor); // the second-to-last CP ends the last story
  storyBounds.push(cursor); // the last CP is undefined and ignored
  const ccpHdd = cursor;
  if (ccpHdd > 0) {
    // The extra character the last CP of the piece table covers when a subdocument exists.
    allParas.push({ istd: 0, prls: [] });
    allRuns.push({ prls: [] });
    allChars.push({ code: 0x0d, run: allRuns.length - 1, para: allParas.length - 1 });
  }

  // The pieces: the text is split at paragraph boundaries only, so a paragraph never spans two
  // pieces and every run is contiguous in the stream.
  const pieceCount = Math.max(1, Math.min(parts.pieces ?? 1, bodyStarts.length));
  const pieceStarts: number[] = [];
  for (let k = 0; k < pieceCount; k++) pieceStarts.push(bodyStarts[Math.floor((k * bodyStarts.length) / pieceCount)] ?? 0);
  pieceStarts.push(allChars.length);
  const textBytes = TEXT_AT + allChars.length * width;

  const word = new Bytes();
  word.padTo(TEXT_AT);
  for (let cp = 0; cp < allChars.length; cp++) {
    const code = allChars[cp]!.code;
    const at = TEXT_AT + cp * width;
    if (compressed) {
      if (code > 0xff) throw new Error(`a compressed piece cannot hold U+${code.toString(16)}`);
      word.set(at, code);
    } else u16(word, at, code);
  }

  // The character and paragraph ranges, in stream order.
  const runStart = new Map<number, number>();
  const paraStart = new Map<number, number>();
  for (let cp = 0; cp < allChars.length; cp++) {
    const { run, para } = allChars[cp]!;
    if (!runStart.has(run)) runStart.set(run, cp);
    if (!paraStart.has(para)) paraStart.set(para, cp);
  }
  const offsetAt = (cp: number) => TEXT_AT + cp * width;
  const charRanges = [...runStart.keys()].sort((a, b) => a - b).map((run, k, all) => {
    const next = all[k + 1];
    const from = offsetAt(runStart.get(run)!);
    const to = next === undefined ? textBytes : offsetAt(runStart.get(next)!);
    return { from, to, prls: allRuns[run]!.prls };
  });
  const paraRanges = [...paraStart.keys()].sort((a, b) => a - b).map((para, k, all) => {
    const next = all[k + 1];
    const from = offsetAt(paraStart.get(para)!);
    const to = next === undefined ? textBytes : offsetAt(paraStart.get(next)!);
    return { from, to, istd: allParas[para]!.istd, prls: allParas[para]!.prls };
  });

  const chpxSize = (range: { prls: number[] }) => 1 + range.prls.length + ((1 + range.prls.length) % 2);
  const chpxPages = pack(charRanges, (count) => 4 * (count + 1) + count + (4 * (count + 1) + count) % 2, chpxSize, 0x65);
  // A PapxInFkp is one byte of size and the GrpPrlAndIstd (istd and the properties); when that
  // body is even the other form is used, which adds one more byte ([MS-DOC] 2.9.175).
  const papxSize = (range: { prls: number[] }) => {
    const body = 2 + range.prls.length;
    return body + (body % 2 === 0 ? 2 : 1);
  };
  const papxPages = pack(paraRanges, (count) => 4 * (count + 1) + 13 * count + (4 * (count + 1) + 13 * count) % 2, papxSize, 0x1d);

  // The pages sit in the WordDocument stream after the text, each on a 512-byte boundary.
  let pageAt = Math.ceil(textBytes / SECTOR) * SECTOR;
  const chpxOffsets: number[] = [];
  for (const page of chpxPages) { chpxOffsets.push(pageAt); word.write(pageAt, chpxFkp(page)); pageAt += SECTOR; }
  const papxOffsets: number[] = [];
  for (const page of papxPages) { papxOffsets.push(pageAt); word.write(pageAt, papxFkp(page)); pageAt += SECTOR; }

  // The Sepx of every section, after the pages.
  const sepxOffsets: number[] = [];
  for (const section of sections) {
    const prls: number[] = [];
    if (section.width !== undefined) prls.push(...prl(SPRM.sXaPage, [section.width & 0xff, (section.width >> 8) & 0xff]));
    if (section.height !== undefined) prls.push(...prl(SPRM.sYaPage, [section.height & 0xff, (section.height >> 8) & 0xff]));
    if (section.orientation !== undefined) prls.push(...prl(SPRM.sBOrientation, [section.orientation === 'landscape' ? 2 : 1]));
    if (section.marginLeft !== undefined) prls.push(...prl(SPRM.sDxaLeft, [section.marginLeft & 0xff, (section.marginLeft >> 8) & 0xff]));
    if (section.marginRight !== undefined) prls.push(...prl(SPRM.sDxaRight, [section.marginRight & 0xff, (section.marginRight >> 8) & 0xff]));
    if (section.marginTop !== undefined) prls.push(...prl(SPRM.sDyaTop, [section.marginTop & 0xff, (section.marginTop >> 8) & 0xff]));
    if (section.marginBottom !== undefined) prls.push(...prl(SPRM.sDyaBottom, [section.marginBottom & 0xff, (section.marginBottom >> 8) & 0xff]));
    if (section.titlePage) prls.push(...prl(SPRM.sFTitlePage, [1]));
    if (section.breakKind !== undefined) prls.push(...prl(SPRM.sBkc, [section.breakKind]));
    sepxOffsets.push(pageAt);
    u16(word, pageAt, prls.length);
    word.write(pageAt + 2, prls);
    pageAt += 2 + prls.length;
  }
  if (parts.padWord !== undefined) word.padTo(parts.padWord);
  const cbMac = Math.min(word.length, pageAt);

  // The table stream.
  const table = new Bytes();
  const place = (bytes: Uint8Array): { fc: number; lcb: number } => {
    const fc = table.length;
    table.write(fc, bytes);
    table.padTo(Math.ceil(table.length / 4) * 4);
    return { fc, lcb: bytes.length };
  };
  const stshf = place(styleSheet(parts.styles ?? []));
  const sttbfFfn = place(fontTable(parts.fonts ?? ['Times New Roman']));
  const dopRange = place(dop(parts.dopPages, parts.facingPages === true));

  // The Clx: a Pcdt holding the PlcPcd (2.9.38, 2.9.178, 2.8.35).
  const clx = new Bytes();
  clx.set(0, 0x02);
  u32(clx, 1, 4 + 12 * (pieceStarts.length - 1));
  pieceStarts.forEach((start, k) => u32(clx, 5 + 4 * k, start));
  const pcdAt = 5 + 4 * pieceStarts.length;
  for (let k = 0; k < pieceStarts.length - 1; k++) {
    const offset = TEXT_AT + pieceStarts[k]! * width;
    // FcCompressed: the offset in its low 30 bits, and bit 30 when the piece is compressed.
    const fc = compressed ? offset * 2 + 0x40000000 : offset;
    u16(clx, pcdAt + 8 * k, 0);
    u32(clx, pcdAt + 8 * k + 2, fc);
    u16(clx, pcdAt + 8 * k + 6, 0);
  }
  const clxRange = place(clx.toBytes());

  const plcBte = (pages: readonly { from: number; to: number }[][], pageOffsets: readonly number[]): Uint8Array => {
    const out = new Bytes();
    const starts = pages.map((page) => page[0]!.from);
    const last = pages[pages.length - 1]!;
    [...starts, last[last.length - 1]!.to].forEach((value, k) => u32(out, 4 * k, value));
    pageOffsets.forEach((offset, k) => u32(out, 4 * (pages.length + 1) + 4 * k, offset / SECTOR));
    return out.toBytes();
  };
  const plcfBteChpx = place(plcBte(chpxPages, chpxOffsets));
  const plcfBtePapx = place(plcBte(papxPages, papxOffsets));

  // The PlcfSed: where each section begins, and a Sed for each (2.8.26).
  const sectionStarts: number[] = [0];
  const ends = body.map((paragraph, at) => (paragraph.sectionEnd ? at : -1)).filter((at) => at >= 0);
  for (let k = 1; k < sections.length; k++) {
    // A section ends at its last character, the end-of-section character of the paragraph that
    // carries it, so the next section starts at the paragraph after it ([MS-DOC] 2.8.26).
    const index = ends[k - 1];
    sectionStarts.push(index === undefined ? ccpText : bodyStarts[index + 1] ?? ccpText);
  }
  const sed = new Bytes();
  [...sectionStarts, ccpText].forEach((value, k) => u32(sed, 4 * k, value));
  sections.forEach((_, k) => {
    const at = 4 * (sections.length + 1) + 12 * k;
    u16(sed, at, 0); // Sed.fn
    u32(sed, at + 2, sepxOffsets[k]!); // Sed.fcSepx
    u16(sed, at + 6, 0); // Sed.fnMpr
    u32(sed, at + 8, 0); // Sed.fcMpr
  });
  const plcfSed = place(sed.toBytes());

  // The Plcfhdd: the story bounds (2.8.22).
  const hdd = new Bytes();
  storyBounds.forEach((bound, k) => u32(hdd, 4 * k, bound));
  const plcfHdd = place(hdd.toBytes());

  // The FIB (2.5): FibBase, FibRgW97, FibRgLw97 and FibRgFcLcb97.
  const fib = new Bytes();
  u16(fib, 0x00, 0xa5ec);
  u16(fib, 0x02, 0x00c1);
  u16(fib, 0x0a, (parts.encrypted ? 0x0100 : 0) | (parts.table0 ? 0 : 0x0200) | 0x1000);
  u16(fib, 0x0c, 0x00bf);
  u16(fib, 0x20, 0x000e);
  u16(fib, 0x3e, 0x0016);
  u32(fib, 0x40, cbMac);
  u32(fib, 0x4c, ccpText);
  u32(fib, 0x50, 0); // ccpFtn
  u32(fib, 0x54, ccpHdd);
  u16(fib, 0x98, 0x005d);
  const pair = (index: number, range: { fc: number; lcb: number }) => {
    u32(fib, 0x9a + 8 * index, range.fc);
    u32(fib, 0x9a + 8 * index + 4, range.lcb);
  };
  // The pair indexes of FibRgFcLcb97 ([MS-DOC] 2.5.6): fcStshf 1, fcPlcfSed 6, fcPlcfHdd 11,
  // fcPlcfBteChpx 12, fcPlcfBtePapx 13, fcSttbfFfn 15, fcDop 31 and fcClx 33.
  pair(1, stshf);
  pair(6, plcfSed);
  pair(11, plcfHdd);
  pair(12, plcfBteChpx);
  pair(13, plcfBtePapx);
  pair(15, sttbfFfn);
  pair(31, dopRange);
  pair(33, clxRange);
  word.write(0, fib.toBytes());

  const tableName = parts.table0 ? '0Table' : '1Table';
  const streams = [
    { name: 'WordDocument', data: word.toBytes() },
    { name: tableName, data: table.toBytes() },
    { name: 'Data', data: data.toBytes() },
    { name: '\u0005SummaryInformation', data: summaryInformation(parts.properties ?? {}) },
  ];
  const extra: { name: string; data: Uint8Array }[] = [];
  if (parts.macroStorage) extra.push({ name: 'VBA', data: new Uint8Array([0xde, 0xad, 0xbe, 0xef]) });
  const all = [...streams, ...extra].filter((stream) => !(parts.noWordDocument && stream.name === 'WordDocument'));
  const order = parts.streamOrder;
  const ordered = order ? [...all].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)) : all;
  const storages: string[] = [];
  if (parts.macroStorage) storages.push('Macros', '_VBA_PROJECT_CUR');
  if (parts.objectStorage) storages.push('ObjectPool');
  return buildContainer(ordered, {
    storages,
    ...(parts.filler !== undefined ? { filler: parts.filler } : {}),
    ...(parts.cycleAt !== undefined ? { cycleAt: parts.cycleAt } : {}),
    ...(parts.brokenHeader ? { brokenHeader: true } : {}),
  });
}
