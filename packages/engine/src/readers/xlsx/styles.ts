// The style tables of an XLSX file, read once and resolved once (Stage 14 Part C, the plan's Part C
// and section 6.1: "the styles and number formats", and the plan's measured approach, where the
// style index of each cell is resolved against a table read once instead of per cell).
//
// A cell names a style by index; the index points at a cell style (`cellXfs/xf`), which names a
// number format, a font, a fill and a border, and may carry an alignment. The reader turns each
// cell style into one `CellFormat` object and hands the same object to every cell that uses it, so
// a million cells with one style hold one format between them.
//
// The shared language's CellFormat (model/sheet.ts) has nine properties: number format, bold,
// italic, font, size, colour, fill, border and alignment. A property the file does not set is
// absent, and a style that sets nothing is no format at all: a cell that is empty and has such a
// style is not a cell.
//
// What a style resolves to is compared with the workbook's own default, the look of a cell that
// nothing styles: the first cell style (`cellXfs[0]`, which a cell that names no style uses, as a
// cell with `s="0"` does), with its font, fill, border, number format and alignment (the owner's
// answer of 2026-12-18, 14.52). A property is written only when it differs from the default's, so
// two cells that look the same give the same format whatever style or font record they name. A
// property the default does not set is compared with "not set", so any value a style has for it is
// a difference; a property the style itself does not set has no value to write, and when the
// default sets it the cell turns it off (`unset`, below).
//
// "General" (number format 0) is the file's own word for "no number format", so it is not written;
// a number format of the file's own whose code is "General", in any letter case, is not written
// either (the owner's answer of 2026-12-24, 14.56).
//
// The workbook keeps its own default look beside its cells (14.56, `Workbook.defaultFormat`), and a
// cell's format says also what it turns off in that default (`unset`): the properties the default
// sets and the cell's style does not, among the number format, the font, the size, the colour, the
// fill, the border and the alignment. Bold and italic are compared as on or off, so "not bold" is
// the same as not set unless the default is bold, and a cell that is not bold where the default is
// bold says `bold: false`. This rule is shared by the three spreadsheet readers (`formatDifference`
// and `defaultLook`).
//
// A cell style's own number format, font, fill, border and alignment always count, whatever its
// apply flags say (`applyFont="0"`, `applyFill="false"` and the others), and whether a cell shows a
// date does not depend on them either: LibreOffice shows a cell style's own values with every flag at
// "0" or "false", whether its named style (`xfId`) holds the same values or other ones, and it writes
// `applyFont="false"` on the first cell style of every XLSX it saves (measured in round 6 with
// LibreOffice 26.2, review-shots/s14-e-round6.md). A font, a fill or a border the file does not hold
// is the default's. The horizontal alignment "general" is the alignment nobody set, so it is no
// alignment (LibreOffice writes it on every cell style).
//
// A colour is read as the real colour, "#RRGGBB" (the owner's answer of 2026-12-24, 14.57), and the
// colours of the fonts, the fills (foreground and background) and the borders all go through one
// function (`colourOf`), whatever they name. A colour names what LibreOffice reads first (measured
// in round 5 with LibreOffice 26.2, review-shots/s14-e-round5.md): a theme colour (`theme`), else an RGB
// value (`rgb`), else an indexed colour (`indexed`); `auto` and a colour that names none of them
// give no colour. A theme colour is the colour of the workbook's theme part at that index
// (theme.ts); an indexed colour is the file's own `<colors><indexedColors>` at that index when the
// file's list reaches it, else the standard palette (ECMA-376 18.8.27), which is the XLS reader's
// own table (xls/palette.ts); 64, 65 and up are system colours and give no colour. The tint
// (ECMA-376 18.8.19), clamped to -1 and 1, moves the colour's lightness in HLS towards black or
// white, for a theme, an RGB and an indexed colour alike, as LibreOffice applies it. A theme colour
// the file cannot give (no theme part, or an index the theme does not hold) is what LibreOffice
// shows for it: white in a fill, and no colour (automatic) in a font or a border.

import type { CellFormat, UnsetProperty } from '../../model/sheet.ts';
import type { Package } from '../docx/package.ts';
import { parsePart, type Tag } from '../docx/xml.ts';
import { BASIC_COLOURS, DEFAULT_PALETTE } from '../xls/palette.ts';
import { attr, path } from './names.ts';
import type { ThemeColours } from './theme.ts';

/** What a reader needs from the style tables. */
export interface StyleTable {
  /** How many cell styles the file holds. */
  readonly size: number;
  /** The format of a style index, or undefined when the index is out of range or the style adds nothing to the workbook's default. */
  formatOf(index: number | undefined): CellFormat | undefined;
  /** The workbook's own default look (14.56), or undefined when it sets nothing. */
  readonly defaultFormat: CellFormat | undefined;
  /** Whether a style index's number format shows a date or a time. */
  isDate(index: number | undefined): boolean;
}

/** A workbook with no styles part: every cell is unstyled. */
export const NO_STYLES: StyleTable = {
  size: 0,
  formatOf: () => undefined,
  defaultFormat: undefined,
  isDate: () => false,
};

/**
 * The number formats every spreadsheet program knows by number (ECMA-376, 18.8.30). A file names
 * one of these by id and writes no code of its own; 0 is "General" and is not written. A code the
 * file writes of its own for one of these numbers comes first, as LibreOffice shows it.
 *
 * Each is in its English (United States) form, as Excel and LibreOffice show it (the owner's answer
 * of 2026-12-24, 14.64: "The built-in codes and a code with no locale tag are read in their English
 * (United States) form, so the built-in formats 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as
 * Excel and LibreOffice show them."). Measured with LibreOffice 26.2: given each code here as a
 * code of the file's own, it shows 0, 1, -1, 0.5, 1234.5, -1234.567, 46380.75, 1E10 and a text the
 * same way, with the same colour, as the built-in format of that number
 * (review-shots/s14-e-round7.md). Whether a code shows a date is as it was: 14 to 22 and 45 to 47.
 */
export const BUILT_IN_NUMBER_FORMATS: Readonly<Record<number, string>> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  5: '$#,##0_);($#,##0)', 6: '$#,##0_);[Red]($#,##0)', 7: '$#,##0.00_);($#,##0.00)', 8: '$#,##0.00_);[Red]($#,##0.00)',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM',
  20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm',
  37: '#,##0_);(#,##0)', 38: '#,##0_);[Red](#,##0)', 39: '#,##0.00_);(#,##0.00)', 40: '#,##0.00_);[Red](#,##0.00)',
  41: '_(* #,##0_);_(* \\(#,##0\\);_(* "-"_);_(@_)', 42: '_("$"* #,##0_);_("$"* \\(#,##0\\);_("$"* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)', 44: '_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
};

/**
 * Whether a number format shows a date or a time: it holds a y, m, d, h or s token outside a quoted
 * text, an escape, a padding sign or a bracketed section (so `[Red]`, `[$-409]` and `0.00E+00` are
 * not dates, and `"m"` in a unit is not one either).
 */
export function looksLikeDate(code: string): boolean {
  let at = 0;
  while (at < code.length) {
    const ch = code[at]!;
    if (ch === '"') { const end = code.indexOf('"', at + 1); at = end < 0 ? code.length : end + 1; continue; }
    if (ch === '[') { const end = code.indexOf(']', at + 1); at = end < 0 ? code.length : end + 1; continue; }
    if (ch === '\\' || ch === '_' || ch === '*') { at += 2; continue; }
    const lower = ch.toLowerCase();
    if (lower === 'y' || lower === 'm' || lower === 'd' || lower === 'h' || lower === 's') return true;
    at++;
  }
  return false;
}

/** "#RRGGBB" from a colour the file writes as ARGB or RGB (the alpha is not read), or undefined for anything else. */
function rgb(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (/^[0-9A-Fa-f]{8}$/.test(value)) return `#${value.slice(2).toUpperCase()}`;
  if (/^[0-9A-Fa-f]{6}$/.test(value)) return `#${value.toUpperCase()}`;
  return undefined;
}

/** A colour as the style part names it (`<color>`, `<fgColor>`, `<bgColor>`), with its tint. */
interface ColourRef {
  /** A theme index; -1 for one that is not a whole number of 0 or more. */
  readonly theme?: number;
  readonly rgb?: string;
  /** A palette index; -1 for one that is not a whole number of 0 or more. */
  readonly indexed?: number;
  /** From -1 (black) to 1 (white); 0 is the colour itself. */
  readonly tint: number;
}

/** The standard palette of indexed colours 0 to 63 (ECMA-376 18.8.27): the XLS reader's own tables. */
const STANDARD_INDEXED: readonly string[] = [...BASIC_COLOURS, ...DEFAULT_PALETTE];

/** What a theme colour the file cannot give reads as in a fill: white, as LibreOffice shows it (14.57). */
const FILL_WITHOUT_THEME = '#FFFFFF';

/** A whole number of 0 or more, or -1 for anything else. */
const wholeIndex = (value: string): number => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : -1;
};

/** The colour an element names, or undefined when it names none (`auto`, or no attribute LibreOffice reads). */
function colourRef(tag: Tag): ColourRef | undefined {
  const tintText = attr(tag, 'tint');
  const t = tintText === undefined ? 0 : Number(tintText);
  const tint = Number.isFinite(t) ? Math.min(1, Math.max(-1, t)) : 0;
  const theme = attr(tag, 'theme');
  if (theme !== undefined) return { theme: wholeIndex(theme), tint };
  const value = attr(tag, 'rgb');
  if (value !== undefined) return { rgb: value, tint };
  const indexed = attr(tag, 'indexed');
  if (indexed !== undefined) return { indexed: wholeIndex(indexed), tint };
  return undefined;
}

/**
 * A colour with a tint applied (ECMA-376 Part 1, 18.8.19): the colour's lightness in HLS moves
 * towards black (`L * (1 + tint)`) or towards white (`L * (1 - tint) + tint`), and the hue and the
 * saturation stay. Each channel is rounded to the nearest whole value at the end.
 */
export function tinted(colour: string, tint: number): string {
  const r = parseInt(colour.slice(1, 3), 16) / 255;
  const g = parseInt(colour.slice(3, 5), 16) / 255;
  const b = parseInt(colour.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;
  if (max !== min) {
    const d = max - min;
    saturation = lightness > 0.5 ? d / (2 - max - min) : d / (max + min);
    hue = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  }
  const l = tint < 0 ? lightness * (1 + tint) : lightness * (1 - tint) + tint;
  let channels: [number, number, number];
  if (saturation === 0) channels = [l, l, l];
  else {
    const q = l < 0.5 ? l * (1 + saturation) : l + saturation - l * saturation;
    const p = 2 * l - q;
    const of = (at: number): number => {
      const h = at < 0 ? at + 1 : at > 1 ? at - 1 : at;
      if (h < 1 / 6) return p + (q - p) * 6 * h;
      if (h < 1 / 2) return q;
      if (h < 2 / 3) return p + (q - p) * (2 / 3 - h) * 6;
      return p;
    };
    channels = [of(hue + 1 / 3), of(hue), of(hue - 1 / 3)];
  }
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${byte(channels[0])}${byte(channels[1])}${byte(channels[2])}`;
}

/**
 * The real colour a colour of the style part names (14.57), or undefined for none. `withoutTheme`
 * is what a theme colour the file cannot give reads as: white in a fill, nothing elsewhere.
 */
function colourOf(
  ref: ColourRef | undefined, theme: ThemeColours | undefined, palette: readonly (string | undefined)[], withoutTheme: string | undefined,
): string | undefined {
  if (ref === undefined) return undefined;
  let base: string | undefined;
  if (ref.theme !== undefined) {
    base = ref.theme >= 0 ? theme?.[ref.theme] : undefined;
    if (base === undefined) return withoutTheme;
  } else if (ref.rgb !== undefined) base = rgb(ref.rgb);
  else if (ref.indexed !== undefined && ref.indexed >= 0) base = palette[ref.indexed];
  if (base === undefined) return undefined;
  return ref.tint === 0 ? base : tinted(base, ref.tint);
}

/** A non-negative whole number, or 0 for anything else (the default of every table). */
function id(value: string | undefined): number {
  const n = value === undefined ? 0 : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** A font's `<b>` or `<i>`: on unless the file says "0" or "false". */
const applies = (value: string | undefined) => value !== '0' && value !== 'false';

type MutableFormat = { -readonly [K in keyof CellFormat]: CellFormat[K] };

/** The properties a cell can turn off in the default look, in the one order `unset` lists them (14.56). */
const UNSETTABLE: readonly UnsetProperty[] = ['numberFormat', 'font', 'size', 'colour', 'fill', 'border', 'alignment'];

/** A number format, or undefined for none: "General", in any letter case, is no number format (14.56). */
const codeOrNone = (code: string | undefined): string | undefined =>
  code === undefined || code.toLowerCase() === 'general' ? undefined : code;

/**
 * The format of a cell whose whole look is `look`, in a workbook whose default look is `base`, or
 * undefined when it is the default look (14.52, 14.56). A property is written only when the look
 * sets it and it differs from the default's; bold and italic are written when they are on in one
 * and off (or not set) in the other; and `unset` names, in one order, the properties the default
 * sets and the look does not. "General" is no number format, in the look and in the default alike.
 * The three spreadsheet readers share this rule.
 */
export function formatDifference(look: CellFormat, base: CellFormat | undefined): CellFormat | undefined {
  const own = { ...look, numberFormat: codeOrNone(look.numberFormat) };
  const under = base === undefined ? undefined : { ...base, numberFormat: codeOrNone(base.numberFormat) };
  const out: MutableFormat = {};
  if (own.numberFormat !== undefined && own.numberFormat !== under?.numberFormat) out.numberFormat = own.numberFormat;
  const bold = own.bold ?? false;
  if (bold !== (under?.bold ?? false)) out.bold = bold;
  const italic = own.italic ?? false;
  if (italic !== (under?.italic ?? false)) out.italic = italic;
  if (own.font !== undefined && own.font !== under?.font) out.font = own.font;
  if (own.size !== undefined && own.size !== under?.size) out.size = own.size;
  if (own.colour !== undefined && own.colour !== under?.colour) out.colour = own.colour;
  if (own.fill !== undefined && own.fill !== under?.fill) out.fill = own.fill;
  if (own.border !== undefined && own.border !== under?.border) out.border = own.border;
  if (own.alignment !== undefined && own.alignment !== under?.alignment) out.alignment = own.alignment;
  const unset = under === undefined ? [] : UNSETTABLE.filter((property) => own[property] === undefined && under[property] !== undefined);
  if (unset.length > 0) out.unset = unset;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The workbook's default look as the model keeps it (`Workbook.defaultFormat`, 14.56): every
 * property it sets, bold and italic only when they are on, no number format for "General", and
 * undefined when it sets nothing.
 */
export function defaultLook(look: CellFormat | undefined): CellFormat | undefined {
  if (look === undefined) return undefined;
  const out: MutableFormat = {};
  const numberFormat = codeOrNone(look.numberFormat);
  if (numberFormat !== undefined) out.numberFormat = numberFormat;
  if (look.bold === true) out.bold = true;
  if (look.italic === true) out.italic = true;
  if (look.font !== undefined) out.font = look.font;
  if (look.size !== undefined) out.size = look.size;
  if (look.colour !== undefined) out.colour = look.colour;
  if (look.fill !== undefined) out.fill = look.fill;
  if (look.border !== undefined) out.border = look.border;
  if (look.alignment !== undefined) out.alignment = look.alignment;
  return Object.keys(out).length > 0 ? out : undefined;
}

interface Font {
  bold?: boolean;
  italic?: boolean;
  font?: string;
  size?: number;
  colour?: string;
}

/** A font as the style part writes it, its colour not yet resolved (the indexed colours come after the fonts). */
interface RawFont {
  bold?: boolean;
  italic?: boolean;
  font?: string;
  size?: number;
  colour?: ColourRef;
}

/** A side of a border as the style part writes it, its colour not yet resolved. */
interface RawSide {
  readonly name: string;
  readonly style: string;
  colour?: ColourRef;
}

interface CellStyle {
  numFmtId: number;
  fontId: number;
  fillId: number;
  borderId: number;
  alignment?: string;
}

const BORDER_SIDES = ['left', 'right', 'top', 'bottom'] as const;

/**
 * Read `xl/styles.xml` and resolve every cell style once. `theme` is the colours of the workbook's
 * theme part (theme.ts), or undefined when the workbook has none.
 */
export function readStyles(pkg: Package, part: string, theme?: ThemeColours): StyleTable {
  const custom = new Map<number, string>();
  const rawFonts: RawFont[] = [];
  const rawFills: { pattern?: string; fg?: ColourRef; bg?: ColourRef }[] = [];
  const rawBorders: RawSide[][] = [];
  const ownIndexed: (string | undefined)[] = [];
  const styles: CellStyle[] = [];
  const track = path();

  let font: RawFont | undefined;
  let fill: { pattern?: string; fg?: ColourRef; bg?: ColourRef } | undefined;
  let border: RawSide[] | undefined;
  let side: RawSide | undefined;
  let style: CellStyle | undefined;

  parsePart(pkg, part, {
    open(tag, depth) {
      track.open(tag, depth);
      const parent = track.parentOf(depth);
      const local = tag.local;
      if (local === 'numFmt' && parent === 'numFmts') {
        const code = attr(tag, 'formatCode');
        if (code !== undefined) custom.set(id(attr(tag, 'numFmtId')), code);
        return;
      }
      if (local === 'font' && parent === 'fonts') { font = {}; return; }
      if (font && parent === 'font') {
        const value = attr(tag, 'val');
        if (local === 'b') font.bold = applies(value);
        else if (local === 'i') font.italic = applies(value);
        else if (local === 'sz') { const size = Number(value); if (value !== undefined && Number.isFinite(size)) font.size = size; }
        else if (local === 'color') { const colour = colourRef(tag); if (colour) font.colour = colour; }
        else if (local === 'name' && value !== undefined) font.font = value;
        return;
      }
      if (local === 'fill' && parent === 'fills') { fill = {}; return; }
      if (fill && local === 'patternFill' && parent === 'fill') {
        const pattern = attr(tag, 'patternType');
        if (pattern !== undefined) fill.pattern = pattern;
        return;
      }
      if (fill && (local === 'fgColor' || local === 'bgColor') && parent === 'patternFill') {
        const colour = colourRef(tag);
        if (colour) { if (local === 'fgColor') fill.fg = colour; else fill.bg = colour; }
        return;
      }
      if (local === 'border' && parent === 'borders') { border = []; return; }
      if (border && (BORDER_SIDES as readonly string[]).includes(local) && parent === 'border') {
        const styleName = attr(tag, 'style');
        if (styleName !== undefined) { side = { name: local, style: styleName }; border.push(side); }
        return;
      }
      if (side && local === 'color' && parent === side.name) {
        const colour = colourRef(tag);
        if (colour) side.colour = colour;
        return;
      }
      // The file's own indexed colours (14.57), in index order from 0.
      if (local === 'rgbColor' && parent === 'indexedColors') { ownIndexed.push(rgb(attr(tag, 'rgb'))); return; }
      if (local === 'xf' && parent === 'cellXfs') {
        // The apply flags are not read: a cell style's own values always count (round 6).
        style = {
          numFmtId: id(attr(tag, 'numFmtId')), fontId: id(attr(tag, 'fontId')),
          fillId: id(attr(tag, 'fillId')), borderId: id(attr(tag, 'borderId')),
        };
        return;
      }
      if (style && local === 'alignment' && parent === 'xf') {
        const horizontal = attr(tag, 'horizontal');
        // "general" is the alignment nobody set. The shared language writes the middle alignment
        // "centre"; every other value is the file's own.
        if (horizontal !== undefined && horizontal !== 'general') style.alignment = horizontal === 'center' ? 'centre' : horizontal;
      }
    },
    close(tag, depth) {
      track.close(tag, depth);
      const parent = track.parentOf(depth);
      const local = tag.local;
      if (local === 'font' && parent === 'fonts') { rawFonts.push(font!); font = undefined; return; }
      if (local === 'fill' && parent === 'fills') { rawFills.push(fill!); fill = undefined; return; }
      if (side && local === side.name) { side = undefined; return; }
      if (local === 'border' && parent === 'borders') { rawBorders.push(border!); border = undefined; return; }
      if (local === 'xf' && parent === 'cellXfs') { styles.push(style!); style = undefined; }
    },
  });

  // 14.57: the colours are resolved once the whole part is read, for the file's own indexed colours
  // come after the fonts, the fills and the borders. The file's list replaces the standard palette as
  // far as it reaches, as LibreOffice reads it; 64 and up are system colours and give no colour.
  const palette = STANDARD_INDEXED.map((standard, at) => (at < ownIndexed.length ? ownIndexed[at] : standard));
  const fonts: Font[] = rawFonts.map((raw) => {
    const out: Font = {};
    if (raw.bold !== undefined) out.bold = raw.bold;
    if (raw.italic !== undefined) out.italic = raw.italic;
    if (raw.font !== undefined) out.font = raw.font;
    if (raw.size !== undefined) out.size = raw.size;
    const colour = colourOf(raw.colour, theme, palette, undefined);
    if (colour !== undefined) out.colour = colour;
    return out;
  });
  const fills = rawFills.map((raw) => fillOf(
    raw.pattern,
    colourOf(raw.fg, theme, palette, FILL_WITHOUT_THEME),
    colourOf(raw.bg, theme, palette, FILL_WITHOUT_THEME),
  ));
  const borders = rawBorders.map((sides) => (sides.length > 0
    ? sides.map((s) => `${s.name}:${s.style}${colourOf(s.colour, theme, palette, undefined) ?? ''}`).join(' ')
    : undefined));

  const codeOf = (numFmtId: number) => custom.get(numFmtId) ?? BUILT_IN_NUMBER_FORMATS[numFmtId];
  /**
   * Every property a cell style resolves to, as the file writes it: its own number format, font,
   * fill, border and alignment, whatever its apply flags say. A font, a fill or a border the file
   * does not hold is taken from `under` (the default's), so it is neither a difference nor turned off.
   */
  const lookOf = (s: CellStyle, under: CellFormat | undefined): CellFormat => {
    const format: MutableFormat = {};
    if (s.numFmtId !== 0) {
      const code = codeOf(s.numFmtId);
      if (code !== undefined) format.numberFormat = code;
    }
    // A font record and a format name the font's five properties alike.
    const font: Font | CellFormat | undefined = s.fontId < fonts.length ? fonts[s.fontId] : under;
    if (font) {
      if (font.bold !== undefined) format.bold = font.bold;
      if (font.italic !== undefined) format.italic = font.italic;
      if (font.font !== undefined) format.font = font.font;
      if (font.size !== undefined) format.size = font.size;
      if (font.colour !== undefined) format.colour = font.colour;
    }
    const fill = s.fillId < fills.length ? fills[s.fillId] : under?.fill;
    if (fill !== undefined) format.fill = fill;
    const border = s.borderId < borders.length ? borders[s.borderId] : under?.border;
    if (border !== undefined) format.border = border;
    if (s.alignment !== undefined) format.alignment = s.alignment;
    return format;
  };
  // 14.52 and 14.56: the workbook's own default is what the first cell style resolves to, and a
  // cell's format is its difference from it, with what it turns off. (A cell with no style index
  // uses the first cell style, so `<c r="A1"/>` and `<c r="A1" s="0"/>` are the same cell.)
  const base = styles.length > 0 ? lookOf(styles[0]!, undefined) : undefined;
  const formats = styles.map((s, index) => formatDifference(index === 0 ? base! : lookOf(s, base), base));
  const dates = styles.map((s) => {
    const code = codeOf(s.numFmtId);
    return code !== undefined && looksLikeDate(code);
  });

  return {
    size: styles.length,
    defaultFormat: defaultLook(base),
    // A cell with no style index uses the first cell style, exactly as a cell with `s="0"` does.
    formatOf: (index) => formats[index ?? 0],
    isDate: (index) => dates[index ?? 0] === true,
  };
}

/**
 * A fill as the file stores it: the colour of a solid fill ("#FFFF00"), and for any other pattern
 * the pattern with the colours it draws ("darkGrid #FF0000 #FFFFFF"). A fill with no pattern is
 * none.
 */
function fillOf(pattern: string | undefined, fg: string | undefined, bg: string | undefined): string | undefined {
  if (pattern === undefined || pattern === 'none') return undefined;
  if (pattern === 'solid') return fg ?? bg;
  return [pattern, fg, bg].filter((part) => part !== undefined).join(' ');
}
