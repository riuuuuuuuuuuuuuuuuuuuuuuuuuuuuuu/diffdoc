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
// bold says `bold: false`. A group of properties a style does not apply (`applyFont="0"` and the
// others) is read as the default's, so it is neither a difference nor turned off: such a style takes
// that group from its cell style, which this reader does not read, and which is the default in the
// files measured (no real file of the plan writes an apply flag of 0). This rule is shared by the
// three spreadsheet readers (`formatDifference` and `defaultLook`).

import type { CellFormat, UnsetProperty } from '../../model/sheet.ts';
import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { attr, path } from './names.ts';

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
 * one of these by id and writes no code of its own; 0 is "General" and is not written.
 */
export const BUILT_IN_NUMBER_FORMATS: Readonly<Record<number, string>> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  5: '($#,##0_);($#,##0)', 6: '($#,##0_);[Red]($#,##0)', 7: '($#,##0.00_);($#,##0.00)', 8: '($#,##0.00_);[Red]($#,##0.00)',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'mm-dd-yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM',
  20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm',
  37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  41: '_(* #,##0_);_(* \\(#,##0\\);_(* "-"_);_(@_)', 42: '_("$"* #,##0_);_("$"* \\(#,##0\\);_("$"* "-"_);_(@_)',
  43: '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)', 44: '_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@',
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

/** "#RRGGBB" from a colour the file writes as ARGB or RGB, or undefined for a theme or indexed colour. */
function rgb(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (/^[0-9A-Fa-f]{8}$/.test(value)) return `#${value.slice(2).toUpperCase()}`;
  if (/^[0-9A-Fa-f]{6}$/.test(value)) return `#${value.toUpperCase()}`;
  return undefined;
}

/** A non-negative whole number, or 0 for anything else (the default of every table). */
function id(value: string | undefined): number {
  const n = value === undefined ? 0 : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** An `applyX` flag: a style applies unless the file says "0" or "false". */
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

interface CellStyle {
  numFmtId: number;
  fontId: number;
  fillId: number;
  borderId: number;
  applyNumberFormat: boolean;
  applyFont: boolean;
  applyFill: boolean;
  applyBorder: boolean;
  applyAlignment: boolean;
  alignment?: string;
}

const BORDER_SIDES = ['left', 'right', 'top', 'bottom'] as const;

/** Read `xl/styles.xml` and resolve every cell style once. */
export function readStyles(pkg: Package, part: string): StyleTable {
  const custom = new Map<number, string>();
  const fonts: Font[] = [];
  const fills: (string | undefined)[] = [];
  const borders: (string | undefined)[] = [];
  const styles: CellStyle[] = [];
  const track = path();

  let font: Font | undefined;
  let fill: { pattern?: string; fg?: string; bg?: string } | undefined;
  let border: string[] | undefined;
  let side: { name: string; style: string } | undefined;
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
        else if (local === 'color') { const colour = rgb(attr(tag, 'rgb')); if (colour) font.colour = colour; }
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
        const colour = rgb(attr(tag, 'rgb'));
        if (colour) { if (local === 'fgColor') fill.fg = colour; else fill.bg = colour; }
        return;
      }
      if (local === 'border' && parent === 'borders') { border = []; return; }
      if (border && (BORDER_SIDES as readonly string[]).includes(local) && parent === 'border') {
        const styleName = attr(tag, 'style');
        if (styleName !== undefined) { side = { name: local, style: styleName }; border.push(`${local}:${styleName}`); }
        return;
      }
      if (side && local === 'color' && parent === side.name) {
        const colour = rgb(attr(tag, 'rgb'));
        if (colour) border![border!.length - 1] = `${side.name}:${side.style}${colour}`;
        return;
      }
      if (local === 'xf' && parent === 'cellXfs') {
        style = {
          numFmtId: id(attr(tag, 'numFmtId')), fontId: id(attr(tag, 'fontId')),
          fillId: id(attr(tag, 'fillId')), borderId: id(attr(tag, 'borderId')),
          applyNumberFormat: applies(attr(tag, 'applyNumberFormat')), applyFont: applies(attr(tag, 'applyFont')),
          applyFill: applies(attr(tag, 'applyFill')), applyBorder: applies(attr(tag, 'applyBorder')),
          applyAlignment: applies(attr(tag, 'applyAlignment')),
        };
        return;
      }
      if (style && local === 'alignment' && parent === 'xf') {
        const horizontal = attr(tag, 'horizontal');
        // The shared language writes the middle alignment "centre"; every other value is the file's own.
        if (horizontal !== undefined) style.alignment = horizontal === 'center' ? 'centre' : horizontal;
      }
    },
    close(tag, depth) {
      track.close(tag, depth);
      const parent = track.parentOf(depth);
      const local = tag.local;
      if (local === 'font' && parent === 'fonts') { fonts.push(font!); font = undefined; return; }
      if (local === 'fill' && parent === 'fills') { fills.push(fillOf(fill!)); fill = undefined; return; }
      if (side && local === side.name) { side = undefined; return; }
      if (local === 'border' && parent === 'borders') { borders.push(border!.length > 0 ? border!.join(' ') : undefined); border = undefined; return; }
      if (local === 'xf' && parent === 'cellXfs') { styles.push(style!); style = undefined; }
    },
  });

  const codeOf = (numFmtId: number) => custom.get(numFmtId) ?? BUILT_IN_NUMBER_FORMATS[numFmtId];
  /**
   * Every property a cell style resolves to, as the file writes it. A group the style does not
   * apply, or applies from a font, a fill or a border the file does not hold, is taken from `under`
   * (the default's), so it is neither a difference nor turned off.
   */
  const lookOf = (s: CellStyle, under: CellFormat | undefined): CellFormat => {
    const format: MutableFormat = {};
    if (!s.applyNumberFormat) {
      if (under?.numberFormat !== undefined) format.numberFormat = under.numberFormat;
    } else if (s.numFmtId !== 0) {
      const code = codeOf(s.numFmtId);
      if (code !== undefined) format.numberFormat = code;
    }
    // A font record and a format name the font's five properties alike.
    const font: Font | CellFormat | undefined = s.applyFont && s.fontId < fonts.length ? fonts[s.fontId] : under;
    if (font) {
      if (font.bold !== undefined) format.bold = font.bold;
      if (font.italic !== undefined) format.italic = font.italic;
      if (font.font !== undefined) format.font = font.font;
      if (font.size !== undefined) format.size = font.size;
      if (font.colour !== undefined) format.colour = font.colour;
    }
    const fill = s.applyFill && s.fillId < fills.length ? fills[s.fillId] : under?.fill;
    if (fill !== undefined) format.fill = fill;
    const border = s.applyBorder && s.borderId < borders.length ? borders[s.borderId] : under?.border;
    if (border !== undefined) format.border = border;
    const alignment = s.applyAlignment ? s.alignment : under?.alignment;
    if (alignment !== undefined) format.alignment = alignment;
    return format;
  };
  // 14.52 and 14.56: the workbook's own default is what the first cell style resolves to, and a
  // cell's format is its difference from it, with what it turns off. (A cell with no style index
  // uses the first cell style, so `<c r="A1"/>` and `<c r="A1" s="0"/>` are the same cell.)
  const base = styles.length > 0 ? lookOf(styles[0]!, undefined) : undefined;
  const formats = styles.map((s, index) => formatDifference(index === 0 ? base! : lookOf(s, base), base));
  const dates = styles.map((s) => {
    if (!s.applyNumberFormat) return false;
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
function fillOf(fill: { pattern?: string; fg?: string; bg?: string }): string | undefined {
  if (fill.pattern === undefined || fill.pattern === 'none') return undefined;
  if (fill.pattern === 'solid') return fill.fg ?? fill.bg;
  return [fill.pattern, fill.fg, fill.bg].filter((part) => part !== undefined).join(' ');
}
