// The style tables of an XLS file, read once and resolved once (Stage 14 Part E; [MS-XLS] 2.4.122
// Font, 2.4.126 Format, 2.4.196 Palette, 2.4.353 XF).
//
// A cell names a format by index (ixfe); the index points at an XF record, which names a number
// format, a font, a fill, a border and an alignment. The reader turns each XF into one `CellFormat`
// object and hands the same object to every cell that uses it, so a million cells with one format
// hold one object between them, as the XLSX reader does.
//
// The shared language's CellFormat (model/sheet.ts) has nine properties: number format, bold,
// italic, font, size, colour, fill, border and alignment. A property the file does not set is
// absent, and an XF that adds nothing to the workbook's default is no format at all: a cell that
// is empty and has such a format is not a cell.
//
// What an XLS file says, and how it is read here:
// - the number format is the code of the FORMAT record with the XF's index, or the built-in code
//   of that index (the same table the XLSX reader uses); index 0 is "General" and is not written;
// - the font is the FONT record the XF names. There is no font 4: an index above 4 names the record
//   before it. A font is compared by what it is and not by its number (the owner's answer of
//   2026-12-18, 14.49), and the font it is compared with is the workbook's default font: the font
//   the default cell XF names (the owner's answer of 2026-12-19, 14.54; the default cell XF is the
//   one 14.52 names, below), which is font 0 in most files and font 5 in FormulaEvalTestData.xls.
//   Each property (bold, italic, the name, the size, the colour) is written only when it differs
//   from the default font's, so a cell on the default font has no font of its own, a font that is
//   the default font under another number adds nothing, and bold false and italic false are absent
//   unless the default font is bold or italic. When the default cell XF names a font the file does
//   not hold (font 4, or an index past the table), or the file holds no cell XF, the default font
//   is font 0, as before 14.54. The reader writes no underline (the shared language has none);
// - a colour is an index into the palette (the file's own PALETTE record, or the default palette
//   when it has none); an index that names no palette colour (64 and up: the system colours and
//   "automatic") gives no colour, as an indexed or themed colour gives none in the XLSX reader;
// - the fill is the pattern and the colours the XF names, written as the XLSX reader writes them;
// - the border is read per side, as the XLSX reader reads it; the diagonal is not;
// - the alignment is the horizontal one, in the shared language's word ("centre" for the middle).
//
// Every property is compared with the workbook's own default, the look of a cell that nothing
// styles (the owner's answer of 2026-12-18, 14.52): the first XF that is a cell XF (fStyle = 0),
// which is the default cell XF. The number format, the fill, the border and the alignment are
// compared with that XF's, and the font's properties with those of the font it names (14.54), so
// XLS and XLSX use the same default. A property is written only when it differs from the
// default's, so two cells that look the same give the same format whatever XF they name. The
// workbook keeps that default look beside its cells (the owner's answer of 2026-12-24, 14.56;
// `defaultFormat`), and a cell's format says also what it turns off in it (`unset`): the number
// format, the font's name, its size or its colour, the fill, the border or the alignment the
// default sets and the XF does not. "General", in any letter case, is no number format. The rule is
// the XLSX reader's own (`formatDifference`), so the three readers agree. An XF that names a font
// the file does not hold is read with the default font.
//
// The "apply" bits of an XF (fAtrNum, fAtrFnt, fAtrAlc, fAtrBdr, fAtrPat) are not read. Real files
// do not keep them: `ex45698-22488.xls` gives 44 of its 46 cell formats fAtrFnt = 0 and
// fAtrBdr = 0 while each names a font and four borders, and LibreOffice reads those fonts and
// borders (measured: the file converted to XLSX holds them). What the XF names is what the cell has.
//
// The tables are kept as the bytes the file wrote, in two buffers that grow: a hostile stream can
// hold millions of FONT and XF records, and a resolved `CellFormat` is made only for an XF a cell
// really names.

import type { CellFormat } from '../../model/sheet.ts';
import { BUILT_IN_NUMBER_FORMATS, defaultLook, formatDifference, looksLikeDate } from '../xlsx/styles.ts';
import { Stream } from './records.ts';
import { decode } from './strings.ts';

/** The size of an XF record ([MS-XLS] 2.4.353). */
const XF_SIZE = 20;

/** The weight of a bold font, in the FONT record's `bls` (0x0190 is normal). */
const BOLD_WEIGHT = 0x02bc;

/** The flag of an italic font, in the FONT record's `grbit`. */
const ITALIC = 0x0002;

/** The most colours a palette holds (colour indices 8 to 63). */
const PALETTE_SIZE = 56;

/** The sides of a border, in the order the XLSX reader writes them. */
const BORDER_SIDES = ['left', 'right', 'top', 'bottom'] as const;

/** The eight colours a colour index names without the palette ([MS-XLS] 2.5.84, 0x00 to 0x07). */
const BASIC_COLOURS: readonly string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
];

/** The default palette (colour indices 8 to 63), used when the file has no PALETTE record. */
const DEFAULT_PALETTE: readonly string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#C0C0C0', '#808080',
  '#9999FF', '#993366', '#FFFFCC', '#CCFFFF', '#660066', '#FF8080', '#0066CC', '#CCCCFF',
  '#000080', '#FF00FF', '#FFFF00', '#00FFFF', '#800080', '#800000', '#008080', '#0000FF',
  '#00CCFF', '#CCFFFF', '#CCFFCC', '#FFFF99', '#99CCFF', '#FF99CC', '#CC99FF', '#FFCC99',
  '#3366FF', '#33CCCC', '#99CC00', '#FFCC00', '#FF9900', '#FF6600', '#666699', '#969696',
  '#003366', '#339966', '#003300', '#333300', '#993300', '#993366', '#333399', '#333333',
];

/** The fill patterns an XF can name ([MS-XLS] 2.4.353, fls), in the specification's own words. */
const FILL_PATTERNS: readonly string[] = [
  'none', 'solid', 'fine dots', 'alt bars', 'sparse dots', 'thick horizontal bands',
  'thick vertical bands', 'thick backward diagonal', 'thick forward diagonal', 'big spots', 'bricks',
  'thin horizontal bands', 'thin vertical bands', 'thin backward diagonal', 'thin forward diagonal',
  'squares', 'diamonds',
];

/** The line styles an XF can name for a border ([MS-XLS] 2.4.353, dgLeft and the others). */
const BORDER_STYLES: readonly string[] = [
  'none', 'thin', 'medium', 'dashed', 'dotted', 'thick', 'double', 'hair', 'mediumDashed',
  'dashDot', 'mediumDashDot', 'dashDotDot', 'mediumDashDotDot', 'slantDashDot',
];

/** The horizontal alignments an XF can name ([MS-XLS] 2.4.353, alc); 0 is "General" and is not written. */
const ALIGNMENTS: readonly (string | undefined)[] = [
  undefined, 'left', 'centre', 'right', 'fill', 'justify', 'centerContinuous',
];

type MutableFormat = { -readonly [K in keyof CellFormat]: CellFormat[K] };

/** The flag of a style XF, in the XF record's grbit (bit 2); a cell XF has it clear ([MS-XLS] 2.4.353). */
const STYLE_XF = 0x0004;

/** What an XF names, as the file writes it. */
interface Look {
  readonly fontIndex: number;
  readonly numberFormat?: string;
  readonly fill?: string;
  readonly border?: string;
  readonly alignment?: string;
}

/** A font as the FONT record says it. */
interface FontRecord {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly name?: string;
  readonly size?: number;
  readonly colour?: string;
}

const le16 = (bytes: Uint8Array, at: number) => bytes[at]! | (bytes[at + 1]! << 8);
const le32 = (bytes: Uint8Array, at: number) =>
  (bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16) | (bytes[at + 3]! << 24)) >>> 0;

const rgb = (r: number, g: number, b: number) =>
  `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();

/** The style tables of one workbook. */
export class StyleTables {
  /** The code of every FORMAT record, by its index. */
  private readonly formats = new Map<number, string>();
  /** The bytes of every FONT record, one after the other; `fontEnds[i]` is where font `i` ends. */
  private fonts = new Uint8Array(512);
  private fontBytes = 0;
  private readonly fontEnds: number[] = [];
  /** The 20 bytes of every XF record, one after the other. */
  private xfs = new Uint8Array(XF_SIZE * 16);
  private xfCount = 0;
  private palette: readonly string[] = DEFAULT_PALETTE;
  /** The look of the default cell XF (14.52), worked out when the first cell's format is asked for. */
  private base: Look | undefined;
  /** The default cell XF's whole look, its font's properties included (14.56); null before it is worked out. */
  private wholeBase: CellFormat | null = null;
  /** The resolved format of every XF a cell has named; null is an XF that sets nothing. */
  private readonly resolved = new Map<number, CellFormat | null>();
  private readonly dates = new Map<number, boolean>();

  /** A FORMAT record: its index and its code. A later record of the same index replaces an earlier one. */
  addFormat(index: number, code: string): void {
    this.formats.set(index, code);
  }

  /** A FONT record, kept as its bytes. */
  addFont(stream: Stream, at: number, length: number): void {
    if (this.fontBytes + length > this.fonts.length) {
      const grown = new Uint8Array(Math.max(this.fonts.length * 2, this.fontBytes + length));
      grown.set(this.fonts);
      this.fonts = grown;
    }
    this.fonts.set(stream.bytes.subarray(at, at + length), this.fontBytes);
    this.fontBytes += length;
    this.fontEnds.push(this.fontBytes);
  }

  /** An XF record, kept as its 20 bytes. */
  addXf(stream: Stream, at: number): void {
    const from = this.xfCount * XF_SIZE;
    if (from + XF_SIZE > this.xfs.length) {
      const grown = new Uint8Array(Math.max(this.xfs.length * 2, from + XF_SIZE));
      grown.set(this.xfs);
      this.xfs = grown;
    }
    this.xfs.set(stream.bytes.subarray(at, at + XF_SIZE), from);
    this.xfCount++;
  }

  /** A PALETTE record: its colours replace the default palette. A record shorter than it says gives what it holds. */
  addPalette(stream: Stream, at: number, length: number): void {
    const count = Math.min(stream.u16(at), Math.floor((length - 2) / 4), PALETTE_SIZE);
    const colours: string[] = [];
    for (let k = 0; k < count; k++) {
      colours.push(rgb(stream.u8(at + 2 + 4 * k), stream.u8(at + 3 + 4 * k), stream.u8(at + 4 + 4 * k)));
    }
    this.palette = colours;
  }

  /** The format of an XF index, or undefined when the index is out of range or the XF adds nothing to the workbook's default. */
  formatOf(index: number): CellFormat | undefined {
    return this.resolve(index) ?? undefined;
  }

  /** The workbook's own default look (14.56): the default cell XF with its font, or undefined when it sets nothing. */
  defaultFormat(): CellFormat | undefined {
    return defaultLook(this.baseWhole());
  }

  /** Whether an XF index adds anything to the workbook's default: the test that decides whether an empty cell is a cell. */
  setsAnything(index: number): boolean {
    return this.resolve(index) !== null;
  }

  /** Whether an XF index's number format shows a date or a time. */
  isDate(index: number): boolean {
    const known = this.dates.get(index);
    if (known !== undefined) return known;
    let date = false;
    if (index < this.xfCount) {
      const numberFormat = le16(this.xfs, index * XF_SIZE + 2);
      if (numberFormat !== 0) {
        const code = this.codeOf(numberFormat);
        date = code !== undefined && looksLikeDate(code);
      }
    }
    this.dates.set(index, date);
    return date;
  }

  private codeOf(index: number): string | undefined {
    return this.formats.get(index) ?? BUILT_IN_NUMBER_FORMATS[index];
  }

  /** "#RRGGBB" for a colour index, or undefined when the index names no colour of the palette. */
  private colourOf(index: number): string | undefined {
    if (index < 8) return BASIC_COLOURS[index];
    return this.palette[index - 8];
  }

  /** The FONT record at place `at` of the table (place 0 is font 0). */
  private record(at: number): FontRecord | undefined {
    if (at >= this.fontEnds.length) return undefined;
    const start = at === 0 ? 0 : this.fontEnds[at - 1]!;
    const bytes = this.fonts.subarray(start, this.fontEnds[at]!);
    const flags = le16(bytes, 2);
    const height = le16(bytes, 0);
    const nameLength = bytes[14]!;
    const wide = (bytes[15]! & 0x01) !== 0;
    const font: { -readonly [K in keyof FontRecord]: FontRecord[K] } = {
      bold: le16(bytes, 6) >= BOLD_WEIGHT,
      italic: (flags & ITALIC) !== 0,
    };
    if (nameLength > 0) {
      const name = new Stream(bytes);
      font.name = decode(name, 16, nameLength, wide);
    }
    if (height > 0) font.size = height / 20;
    const colour = this.colourOf(le16(bytes, 4));
    if (colour !== undefined) font.colour = colour;
    return font;
  }

  /** The FONT record a font index names, or undefined when the file holds no such font. */
  private fontAt(index: number): FontRecord | undefined {
    // There is no font 4: the fifth FONT record is font 5.
    if (index === 4) return undefined;
    return this.record(index > 4 ? index - 1 : index);
  }

  /** The workbook's default font: the one the default cell XF names (14.54), or font 0 when the file holds no such font. */
  private defaultFont(): FontRecord | undefined {
    return this.fontAt(this.baseLook().fontIndex) ?? this.record(0);
  }

  /**
   * The whole look of an XF: what it names, with the properties of its font. An XF that names a
   * font the file does not hold (font 4, or an index past the table) is read with the default font.
   */
  private whole(look: Look, font: FontRecord | undefined): CellFormat {
    const format: MutableFormat = {};
    if (look.numberFormat !== undefined) format.numberFormat = look.numberFormat;
    if (font !== undefined) {
      format.bold = font.bold;
      format.italic = font.italic;
      if (font.name !== undefined) format.font = font.name;
      if (font.size !== undefined) format.size = font.size;
      if (font.colour !== undefined) format.colour = font.colour;
    }
    if (look.fill !== undefined) format.fill = look.fill;
    if (look.border !== undefined) format.border = look.border;
    if (look.alignment !== undefined) format.alignment = look.alignment;
    return format;
  }

  /** The default cell XF's whole look, worked out once. */
  private baseWhole(): CellFormat {
    if (this.wholeBase === null) this.wholeBase = this.whole(this.baseLook(), this.defaultFont());
    return this.wholeBase;
  }

  private resolve(index: number): CellFormat | null {
    const known = this.resolved.get(index);
    if (known !== undefined) return known;
    const format = this.build(index);
    this.resolved.set(index, format);
    return format;
  }

  /** The look an XF names: its font, and the number format, fill, border and alignment it sets. */
  private lookOf(index: number): Look {
    const at = index * XF_SIZE;
    const lines = le16(this.xfs, at + 10);
    const sideColours = le16(this.xfs, at + 12);
    const moreColours = le32(this.xfs, at + 14);
    const fillColours = le16(this.xfs, at + 18);
    const look: { -readonly [K in keyof Look]: Look[K] } = { fontIndex: le16(this.xfs, at) };

    const numberFormat = le16(this.xfs, at + 2);
    if (numberFormat !== 0) {
      const code = this.codeOf(numberFormat);
      if (code !== undefined) look.numberFormat = code;
    }

    // The pattern sits in the high six bits of the four bytes at offset 14.
    const pattern = moreColours >>> 26;
    if (pattern !== 0) {
      const foreground = this.colourOf(fillColours & 0x7f);
      const background = this.colourOf((fillColours >>> 7) & 0x7f);
      if (pattern === 1) {
        const solid = foreground ?? background;
        if (solid !== undefined) look.fill = solid;
      } else {
        const name = FILL_PATTERNS[pattern] ?? String(pattern);
        look.fill = [name, foreground, background].filter((part) => part !== undefined).join(' ');
      }
    }

    const sides: string[] = [];
    for (let k = 0; k < BORDER_SIDES.length; k++) {
      const style = (lines >>> (4 * k)) & 0x0f;
      if (style === 0) continue;
      const colourIndex = k < 2 ? (sideColours >>> (7 * k)) & 0x7f : (moreColours >>> (7 * (k - 2))) & 0x7f;
      const colour = this.colourOf(colourIndex);
      sides.push(`${BORDER_SIDES[k]}:${BORDER_STYLES[style] ?? String(style)}${colour ?? ''}`);
    }
    if (sides.length > 0) look.border = sides.join(' ');

    const horizontal = ALIGNMENTS[this.xfs[at + 6]! & 0x07];
    if (horizontal !== undefined) look.alignment = horizontal;
    return look;
  }

  /**
   * The look of the default cell XF, the first XF that is a cell XF (14.52), or a look that sets
   * nothing when the file holds no cell XF. The XF records are all read before the first cell, so
   * the answer is worked out once, when the first cell's format is asked for.
   */
  private baseLook(): Look {
    if (this.base !== undefined) return this.base;
    let base: Look = { fontIndex: 0 };
    for (let index = 0; index < this.xfCount; index++) {
      if ((le16(this.xfs, index * XF_SIZE + 4) & STYLE_XF) === 0) { base = this.lookOf(index); break; }
    }
    this.base = base;
    return base;
  }

  private build(index: number): CellFormat | null {
    if (index >= this.xfCount) return null;
    const own = this.lookOf(index);
    // 14.49, 14.52, 14.54 and 14.56: the XF's whole look against the default cell XF's, its font
    // against the default font, with what it turns off.
    const look = this.whole(own, this.fontAt(own.fontIndex) ?? this.defaultFont());
    return formatDifference(look, this.baseWhole()) ?? null;
  }
}
