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
//
// "Automatic" and black are one colour (the owner's answer of 2026-12-24, 14.58): ""Automatic" (no
// colour written) and black (#000000) are the same colour for a text and for a border, because they
// look the same. A fill is not changed by this: no fill is not black." Only `sameLook` reads them as
// one; the look itself keeps what the file says.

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

/** Black, in any letter case, as a whole colour and at the end of a side. */
const BLACK = /^#000000$/i;
const BLACK_END = /#000000$/i;

/** A text colour with black written as no colour (14.58). */
const textColour = (colour: string | undefined): string | undefined =>
  (colour !== undefined && BLACK.test(colour) ? undefined : colour);

/** One side of an XLSX or XLS border as the readers write it: "left:thin", or "left:thin#FF0000" with its colour. */
const SHEET_SIDE = /^[a-z]+:[A-Za-z0-9]+(#[0-9A-Fa-f]{6})?$/;
/** An ODS border whose four sides differ, as the ODS reader writes it. */
const ODS_SIDES = /^left=(.*) right=(.*) top=(.*) bottom=(.*)$/;

/** One side of an ODS border ("0.74pt solid #000000") with a black colour at its end taken off. */
const odsSide = (side: string): string => side.replace(/\s+#000000$/i, '');

/**
 * A border with the black of every side written as no colour (14.58), so a side with no colour and
 * the same side in black read alike. An XLSX or XLS border is its sides ("left:thin#000000
 * right:thin"); an ODS border is one value for the four sides, or each side's own value.
 */
function borderOf(border: string | undefined): string | undefined {
  if (border === undefined) return undefined;
  const sides = border.split(' ');
  if (sides.every((side) => SHEET_SIDE.test(side))) return sides.map((side) => side.replace(BLACK_END, '')).join(' ');
  const four = ODS_SIDES.exec(border);
  if (four === null) return odsSide(border);
  const values = four.slice(1).map(odsSide);
  // Four sides that are the same once black is taken off are written as one value, as the reader writes them.
  return values.every((value) => value === values[0]) ? values[0]
    : `left=${values[0]} right=${values[1]} top=${values[2]} bottom=${values[3]}`;
}
/**
 * Whether two looks are the same: the same number format ("General" and none alike), the same bold
 * and italic (off and absent alike), and the same font, size, colour, fill, border and alignment,
 * with no colour and black alike for the text and for each side of the border (14.58). Each is a
 * look `cellLook` gave; a format with no default under it is read the same way.
 */
export function sameLook(a: CellFormat, b: CellFormat): boolean {
  const x = cellLook(undefined, a);
  const y = cellLook(undefined, b);
  return x.numberFormat === y.numberFormat
    && x.bold === y.bold && x.italic === y.italic
    && x.font === y.font && x.size === y.size && textColour(x.colour) === textColour(y.colour)
    && x.fill === y.fill && borderOf(x.border) === borderOf(y.border) && x.alignment === y.alignment;
}
