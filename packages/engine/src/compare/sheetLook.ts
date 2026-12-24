// The look a cell really has (Stage 14 Part E round 5, the owner's answer of 2026-12-24, 14.56):
// "Each workbook keeps its own default look beside its cells, and a cell says also what it turns
// off in that default, so Part G compares what two cells really look like and not only how each
// differs from its own file's default. "General" is the same as no number format, and "not bold"
// and "not italic" are the same as not set, unless the default is bold or italic. How a changed
// default is shown is decided in Part G."
//
// A cell's format (model/sheet.ts) is its difference from its own workbook's default look
// (`Workbook.defaultFormat`), with what it turns off in `unset`. This is the one place that puts the
// two together, and the one place that says whether two looks are the same; the comparer of Part G
// calls them for two cells, each with its own file's default. Nothing calls them yet.

import type { CellFormat, UnsetProperty } from '../model/sheet.ts';

type MutableLook = { -readonly [K in keyof CellFormat]: CellFormat[K] };

/** "General", in any letter case, is the same as no number format (14.56). */
const isGeneral = (code: string | undefined): boolean => code !== undefined && code.toLowerCase() === 'general';

/**
 * The look a cell really has: its workbook's default look, less what the cell turns off, with the
 * cell's own properties over it. The look is whole, so it names no `unset`, it writes bold and
 * italic only when they are on, and it writes no number format for "General". A cell with no
 * format has the default look; a workbook with no default look gives each cell its own format.
 */
export function cellLook(defaultFormat: CellFormat | undefined, format: CellFormat | undefined): CellFormat {
  const off = new Set<UnsetProperty>(format?.unset ?? []);
  /** The cell's own value of a property, else the default's unless the cell turns it off. */
  const pick = <K extends UnsetProperty>(property: K): CellFormat[K] | undefined => {
    const own = format?.[property];
    if (own !== undefined) return own;
    return off.has(property) ? undefined : defaultFormat?.[property];
  };
  const look: MutableLook = {};
  const numberFormat = pick('numberFormat');
  if (numberFormat !== undefined && !isGeneral(numberFormat)) look.numberFormat = numberFormat;
  if (format?.bold ?? defaultFormat?.bold ?? false) look.bold = true;
  if (format?.italic ?? defaultFormat?.italic ?? false) look.italic = true;
  const font = pick('font');
  if (font !== undefined) look.font = font;
  const size = pick('size');
  if (size !== undefined) look.size = size;
  const colour = pick('colour');
  if (colour !== undefined) look.colour = colour;
  const fill = pick('fill');
  if (fill !== undefined) look.fill = fill;
  const border = pick('border');
  if (border !== undefined) look.border = border;
  const alignment = pick('alignment');
  if (alignment !== undefined) look.alignment = alignment;
  return look;
}

/**
 * Whether two looks are the same: the same number format ("General" and none alike), the same bold
 * and italic (off and absent alike), and the same font, size, colour, fill, border and alignment.
 * Each is a look `cellLook` gave; a format with no default under it is read the same way.
 */
export function sameLook(a: CellFormat, b: CellFormat): boolean {
  const x = cellLook(undefined, a);
  const y = cellLook(undefined, b);
  return x.numberFormat === y.numberFormat
    && x.bold === y.bold && x.italic === y.italic
    && x.font === y.font && x.size === y.size && x.colour === y.colour
    && x.fill === y.fill && x.border === y.border && x.alignment === y.alignment;
}
