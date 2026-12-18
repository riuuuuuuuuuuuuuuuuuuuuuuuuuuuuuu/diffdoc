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
// "General" (number format 0) is the file's own word for "no number format", so it is not written.

import type { CellFormat } from '../../model/sheet.ts';
import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { attr, path } from './names.ts';

/** What a reader needs from the style tables. */
export interface StyleTable {
  /** How many cell styles the file holds. */
  readonly size: number;
  /** The format of a style index, or undefined when the index is out of range or the style sets nothing. */
  formatOf(index: number | undefined): CellFormat | undefined;
  /** Whether a style index's number format shows a date or a time. */
  isDate(index: number | undefined): boolean;
}

/** A workbook with no styles part: every cell is unstyled. */
export const NO_STYLES: StyleTable = {
  size: 0,
  formatOf: () => undefined,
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
  const formats = styles.map((s): CellFormat | undefined => {
    const format: { -readonly [K in keyof CellFormat]: CellFormat[K] } = {};
    if (s.applyNumberFormat && s.numFmtId !== 0) {
      const code = codeOf(s.numFmtId);
      if (code !== undefined) format.numberFormat = code;
    }
    // Font 0 is the workbook's default font, the one every cell has: a cell that uses it has no
    // font of its own, exactly like a cell with no style index at all. (Two files whose default
    // fonts differ therefore show no font change on a cell that uses its own file's default; the
    // two cells are still the same cell, `<c r="A1"/>` and `<c r="A1" s="0"/>` alike.)
    if (s.applyFont && s.fontId !== 0) {
      const f = fonts[s.fontId];
      if (f) {
        if (f.bold !== undefined) format.bold = f.bold;
        if (f.italic !== undefined) format.italic = f.italic;
        if (f.font !== undefined) format.font = f.font;
        if (f.size !== undefined) format.size = f.size;
        if (f.colour !== undefined) format.colour = f.colour;
      }
    }
    if (s.applyFill) {
      const fill = fills[s.fillId];
      if (fill !== undefined) format.fill = fill;
    }
    if (s.applyBorder) {
      const border = borders[s.borderId];
      if (border !== undefined) format.border = border;
    }
    if (s.applyAlignment && s.alignment !== undefined) format.alignment = s.alignment;
    return Object.keys(format).length > 0 ? format : undefined;
  });
  const dates = styles.map((s) => {
    if (!s.applyNumberFormat) return false;
    const code = codeOf(s.numFmtId);
    return code !== undefined && looksLikeDate(code);
  });

  return {
    size: styles.length,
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
