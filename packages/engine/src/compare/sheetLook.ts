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
// (compare/sheets.ts) calls them for two cells, each with its own file's default, and asks which
// properties differ by `differingProperties`, by the same rules.
//
// "Automatic" and black are one colour (the owner's answer of 2026-12-24, 14.58): ""Automatic" (no
// colour written) and black (#000000) are the same colour for a text and for a border, because they
// look the same. A fill is not changed by this: no fill is not black." Only `sameLook` reads them as
// one; the look itself keeps what the file says.
//
// One number format written two ways (the owner's answer of 2026-12-24, 14.64): "Two number format
// codes that show every value the same way are the same number format. The built-in codes and a
// code with no locale tag are read in their English (United States) form, so the built-in formats
// 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as Excel and LibreOffice show them. Any two codes
// that can show one value differently stay different." The readers give a built-in format its
// English (United States) code (readers/xlsx/styles.ts); only `sameLook` reads two codes as one, by
// the rules of `formatKey` below, and the look itself keeps what the file says.

import type { FormattingProperty } from '../model/change.ts';
import type { CellFormat, CellValue, UnsetProperty } from '../model/sheet.ts';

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
// ---------------------------------------------------------------------------
// The number format codes of 14.64. Every rule was measured with LibreOffice 26.2, which showed
// 0, 1, -1, 0.5, 1234.5, -1234.567, 46380.75, 1E10 and a text the same with both codes of each pair
// it makes one, and the rules make nothing else one (review-shots/s14-e-round7.md).
//
// A code is read as its parts, in order, and two codes are one number format when their parts are
// the same:
// - a text the code shows as it is, however the code writes it: after a backslash ("\-"), in quotes
//   ("\"-\""), or plain for the seven characters a code shows as they are ("$", "-", "+", "(", ")",
//   ":" and the space), and split another way ("\"($\"" and "\\(\"$\"");
// - a date or time letter (y, m, d, h, s) in either letter case, so "M/D/YYYY" is "m/d/yyyy";
// - a colour name in brackets ("[Red]" and "[RED]"), a colour number ("[Color5]") and an elapsed
//   time ("[H]" and "[h]"), in either letter case;
// - the locale tag "[$-409]", which is English (United States), is no tag ("[$-en-US]" is not: LibreOffice
//   26.2 reads no number format at all from a code that holds it, so it shows 46380.75 where
//   "m/d/yyyy" shows 12/24/2026, and it stays a part);
// - a currency in English (United States) or with no locale is its text: "[$$-409]" and "[$$]" are
//   the text "$", and "[$X-409]" and "[$X]" the text X (the brief of round 8, section 4);
// - in a section that holds a date or time letter and no digit place (0, # or ?), a slash is a text,
//   so "dd/mm/yyyy", "dd\/mm\/yyyy" and "dd"/"mm"/"yyyy" are one code (the real file
//   ex45698-22488.xls writes the second); everywhere else a slash stays a part, so "# ?/?" stays a
//   fraction (round 8, section 4);
// - every other part as the code writes it. So another locale tag ("[$-407]", "[$-F800]"), another
//   currency ("[$€-407]", "[$$-0409]"), "m" and "mm", "yy" and "yyyy", "0" and "0.00", a fraction's
//   slash and a slash after a backslash, "E+" and "E\+", "AM/PM" and none, "_)" or "* " and a space,
//   and another number of sections all stay different, and so do "am/pm" and "AM/PM", "e+" and "E+",
//   "!" and "\!" and "[$-0409]", which this does not make one.
// An empty quoted text ("m""mm") and a tag left out ("yy[$-409]yy") still keep the letters or
// digits on their two sides apart: LibreOffice shows "m""mm" as "1212" where "mmm" shows "Dec"
// (round 8, section 4). A tag at the start of a section still changes nothing.
// A code that cannot be read so (a quote or a bracket left open, a backslash, "_" or "*" at its end,
// two quoted texts with nothing between them) is compared as it is written.

/** The characters a code shows as they are when it writes them plain (measured, LibreOffice 26.2). */
const PLAIN_TEXT: ReadonlySet<string> = new Set(['$', '-', '+', '(', ')', ':', ' ']);
/** The date and time letters, which a code may write in either letter case. */
const DATE_LETTERS: ReadonlySet<string> = new Set(['y', 'm', 'd', 'h', 's']);
/** The colours a code may name in brackets (ECMA-376, 18.8.31), in either letter case. */
const COLOUR_NAMES: ReadonlySet<string> = new Set(['black', 'blue', 'cyan', 'green', 'magenta', 'red', 'white', 'yellow']);
/** A colour number or an elapsed time in brackets, in either letter case. */
const CASELESS_BRACKET = /^(?:color\d+|h+|m+|s+)$/i;
/** The locale tag that is English (United States): no tag (14.64). */
const NO_TAG = /^\$-409$/;
/** The two words a code writes for the time of day, AM/PM and A/P, in either letter case. */
const AM_PM = /^(?:AM\/PM|A\/P)/i;
/** The start of a text part, which no other part starts with. */
const TEXT = '\u0001';
/** Between two parts. */
const NEXT = '\u0000';
/** The start of a code compared as it is written, which no code read as its parts starts with. */
const AS_WRITTEN = '\u0002';
/** Between two letters or digits that an empty quoted text or a tag left out keeps apart. */
const APART = '\u0004';
/** A part that is one letter, one digit or one digit place: two of them side by side read as one run. */
const RUN_PART = /^[A-Za-z0-9#?]$/;

/**
 * For each section of a code (split by ";" outside quotes, backslashes and brackets), whether it
 * holds a date or time letter and no digit place (0, # or ?): a slash there is a text (round 8).
 * AM/PM and A/P are not date letters, and nothing inside quotes or brackets is looked at.
 */
function dateSections(code: string): boolean[] {
  const sections: boolean[] = [];
  let letter = false;
  let digit = false;
  for (let at = 0; at < code.length; at++) {
    const ch = code[at]!;
    if (ch === '"' || ch === '[') {
      const end = code.indexOf(ch === '"' ? '"' : ']', at + 1);
      if (end < 0) break;
      at = end;
    } else if (ch === '\\' || ch === '_' || ch === '*') {
      at++;
    } else if (AM_PM.test(code.slice(at, at + 5))) {
      at += (/^AM\/PM/i.test(code.slice(at, at + 5)) ? 5 : 3) - 1;
    } else if (ch === ';') {
      sections.push(letter && !digit);
      letter = false;
      digit = false;
    } else if (DATE_LETTERS.has(ch.toLowerCase())) {
      letter = true;
    } else if (ch === '0' || ch === '#' || ch === '?') {
      digit = true;
    }
  }
  sections.push(letter && !digit);
  return sections;
}

/**
 * The text a currency in brackets shows when its locale is English (United States) or none:
 * "[$$-409]" and "[$$]" show "$", "[$X-409]" and "[$X]" show X (round 8). Undefined for anything
 * else, which stays a part: another number after the dash ("[$€-407]", "[$$-0409]"), or no text.
 */
function currencyText(inside: string): string | undefined {
  if (inside[0] !== '$') return undefined;
  const dash = inside.lastIndexOf('-');
  const symbol = dash < 0 ? inside.slice(1) : inside.slice(1, dash);
  if (symbol === '' || (dash >= 0 && inside.slice(dash + 1) !== '409')) return undefined;
  return symbol;
}

/** A number format code as its parts (14.64), or as it is written when it cannot be read so. */
function codeParts(code: string): string {
  const parts: string[] = [];
  const dates = dateSections(code);
  let section = 0;
  let text = '';
  // An empty quoted text or a tag left out came after the last part (round 8).
  let apart = false;
  const part = (value: string): void => {
    if (text !== '') {
      parts.push(TEXT + text);
      text = '';
      apart = false;
    }
    if (apart && RUN_PART.test(parts[parts.length - 1] ?? '') && RUN_PART.test(value)) parts.push(APART);
    apart = false;
    parts.push(value);
  };
  let at = 0;
  while (at < code.length) {
    const ch = code[at]!;
    if (ch === '"') {
      const end = code.indexOf('"', at + 1);
      // A quote left open, or two quoted texts with nothing between them, which a file may mean as one quote.
      if (end < 0 || code[end + 1] === '"') return AS_WRITTEN + code;
      if (end === at + 1) apart = true;
      text += code.slice(at + 1, end);
      at = end + 1;
    } else if (ch === '\\') {
      if (at + 1 >= code.length) return AS_WRITTEN + code;
      text += code[at + 1];
      at += 2;
    } else if (ch === '_' || ch === '*') {
      if (at + 1 >= code.length) return AS_WRITTEN + code;
      part(code.slice(at, at + 2));
      at += 2;
    } else if (ch === '[') {
      const end = code.indexOf(']', at + 1);
      if (end < 0) return AS_WRITTEN + code;
      const inside = code.slice(at + 1, end);
      const lower = inside.toLowerCase();
      const currency = currencyText(inside);
      if (NO_TAG.test(inside)) apart = true;
      else if (currency !== undefined) text += currency;
      else part(COLOUR_NAMES.has(lower) || CASELESS_BRACKET.test(inside) ? `[${lower}]` : `[${inside}]`);
      at = end + 1;
    } else if (ch === '/' && dates[section] === true) {
      text += ch;
      at++;
    } else if ((ch === 'E' || ch === 'e') && (code[at + 1] === '+' || code[at + 1] === '-')) {
      part(code.slice(at, at + 2));
      at += 2;
    } else if (AM_PM.test(code.slice(at, at + 5))) {
      const length = /^AM\/PM/i.test(code.slice(at, at + 5)) ? 5 : 3;
      part(code.slice(at, at + length));
      at += length;
    } else if (PLAIN_TEXT.has(ch)) {
      text += ch;
      at++;
    } else {
      if (ch === ';') section++;
      const lower = ch.toLowerCase();
      part(DATE_LETTERS.has(lower) ? lower : ch);
      at++;
    }
  }
  if (text !== '') parts.push(TEXT + text);
  return parts.join(NEXT);
}

/**
 * The code LibreOffice writes for a boolean when it saves an XLS or an XLSX file (measured). It
 * shows TRUE and FALSE as no code shows a boolean, and TRUE where no code shows the number 1.
 */
const BOOLEAN_CODE = codeParts('"TRUE";"TRUE";"FALSE"');
/** The code the ODS reader writes for an ODS boolean style: no code on two booleans too (round 8). */
const ODS_BOOLEAN_CODE = codeParts('BOOLEAN');

// An ODS data style, as the ODS reader writes it (readers/ods/styles.ts): its code, and after a space,
// in braces, what the code has no word for, each part as `element.attribute="value"`, a condition as
// `map("condition"→the code it applies)` or an element written down whole, the parts split by
// spaces ("0.00 {number.min-decimal-places=\"2\"}"). LibreOffice 26.2 adds these attributes when it
// saves a file, and each changes nothing shown when its value is the one the code already says
// (measured on cachedValue.ods saved again, and on the styles LibreOffice writes for the same codes,
// review-shots/s14-e-round7.md):
// - number:min-decimal-places on a number or a scientific number, equal to the decimals the code shows
//   ("0.00" shows two, always): fewer would leave out trailing zeros, as "0.0#" does;
// - number:exponent-interval="1" on a scientific number: an exponent of any whole number, as "E+00"
//   shows it ("3" is the engineering form "##0.0E+0");
// - number:forced-exponent-sign="true" on a scientific number: the exponent's sign shown always, as
//   "E+" shows it ("false" shows "1.50E00");
// - number:max-denominator-value on a fraction whose denominator is digits it chooses, equal to the most
//   those digits hold ("9" for "?", "99" for "??");
// - max-numerator-digits on a fraction (LibreOffice writes it as loext:max-numerator-digits), equal to
//   the digits of its numerator ("1" for "?").
// These are not read; every other part in braces is compared as it is written.
//
// A data style in English (United States), with the language "en" and the country "US" on the style
// itself (`number-style.language="en"` and `number-style.country="US"`, both), is one that names
// neither: a code with no locale is read in its English (United States) form (14.64; the brief of
// round 8, section 4). Any other language or country, or one of the two alone, stays a part, and so
// does the language of a currency symbol (`currency-symbol.language`), which says whose currency it is.

/** The data style elements whose own attributes the ODS reader writes as `element.attribute`. */
const ODS_STYLE_ELEMENTS: readonly string[] = [
  'number-style', 'currency-style', 'percentage-style', 'date-style', 'time-style', 'boolean-style', 'text-style',
];

/** The parts in braces with a style's own English (United States) language and country taken out. */
function withoutUsEnglish(extras: readonly string[]): readonly string[] {
  let out = extras;
  for (const element of ODS_STYLE_ELEMENTS) {
    const language = `${element}.language="en"`;
    const country = `${element}.country="US"`;
    if (out.includes(language) && out.includes(country)) out = out.filter((extra) => extra !== language && extra !== country);
  }
  return out;
}

/** The parts of an ODS data style as the ODS reader writes them: the code, and what is in braces. */
interface OdsStyle {
  readonly code: string;
  readonly extras: readonly string[];
}

/** Where a value in quotes that starts at `at` ends (after its closing quote), or -1 when it does not. */
function quotedEnd(text: string, at: number, escapes: boolean): number {
  for (let k = at + 1; k < text.length; k++) {
    if (escapes && text[k] === '\\') k++;
    else if (text[k] === '"') return k + 1;
  }
  return -1;
}

/** An ODS data style's code and the parts in its braces, or undefined when the text is not one. */
function odsStyle(text: string): OdsStyle | undefined {
  // The braces start at the first "{" outside a quoted text, at the start or after a space.
  let open = -1;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '"') {
      const end = quotedEnd(text, at, false);
      if (end < 0) return undefined;
      at = end - 1;
    } else if (text[at] === '{') {
      open = at;
      break;
    }
  }
  if (open < 0 || !text.endsWith('}') || (open > 0 && text[open - 1] !== ' ')) return undefined;
  const extras: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let at = open + 1; at < text.length - 1; at++) {
    const ch = text[at]!;
    if (ch === '"') {
      const end = quotedEnd(text, at, true);
      if (end < 0) return undefined;
      at = end - 1;
    } else if (ch === '(' || ch === '{') depth++;
    else if (ch === ')' || ch === '}') {
      if (--depth < 0) return undefined;
    } else if (ch === ' ' && depth === 0) {
      extras.push(text.slice(start, at));
      start = at + 1;
    }
  }
  if (depth !== 0) return undefined;
  extras.push(text.slice(start, text.length - 1));
  return { code: open > 0 ? text.slice(0, open - 1) : '', extras };
}

/** Every place a pattern is found in a code, outside its quoted texts. */
function runsOf(code: string, pattern: RegExp): RegExpExecArray[] {
  const plain = code.replace(/"[^"]*"/g, (quoted) => ' '.repeat(quoted.length));
  return [...plain.matchAll(pattern)];
}
const FRACTION_RUN = /(?:(?:#|(?:#,##)?0+) )?(\?+)\/(\?+|\d+)/g;
const SCIENTIFIC_RUN = /(?:#,##)?0+(?:\.(0*))?E\+0+/g;
const NUMBER_RUN = /(?:#,##)?0+(?:\.(0*))?/g;

/** One part in braces as `element.attribute="value"`, or undefined for any other part. */
const ATTRIBUTE_PART = /^([A-Za-z][\w-]*)\.([A-Za-z][\w-]*)=("(?:[^"\\]|\\.)*")$/;

/** Whether one part in braces is an attribute LibreOffice adds that changes nothing shown with this code. */
function changesNothing(code: string, extra: string): boolean {
  const found = ATTRIBUTE_PART.exec(extra);
  if (found === null) return false;
  const [, element, attribute, quoted] = found;
  let value: unknown;
  try {
    value = JSON.parse(quoted!);
  } catch {
    return false;
  }
  const fractions = runsOf(code, FRACTION_RUN);
  const scientific = runsOf(code, SCIENTIFIC_RUN);
  const numbers = runsOf(code.replace(SCIENTIFIC_RUN, ' ').replace(FRACTION_RUN, ' '), NUMBER_RUN);
  const decimals = (run: RegExpExecArray | undefined) => String(run?.[1]?.length ?? 0);
  switch (`${element}.${attribute}`) {
    case 'number.min-decimal-places':
      return numbers.length === 1 && scientific.length === 0 && value === decimals(numbers[0]);
    case 'scientific-number.min-decimal-places':
      return scientific.length === 1 && value === decimals(scientific[0]);
    case 'scientific-number.exponent-interval':
      return scientific.length === 1 && value === '1';
    case 'scientific-number.forced-exponent-sign':
      return scientific.length === 1 && value === 'true';
    case 'fraction.max-denominator-value': {
      const denominator = fractions.length === 1 ? fractions[0]![2]! : '';
      return /^\?+$/.test(denominator) && value === String(10 ** denominator.length - 1);
    }
    case 'fraction.max-numerator-digits':
      return fractions.length === 1 && value === String(fractions[0]![1]!.length);
    default:
      return false;
  }
}

/** The parts of an ODS data style that `sameLook` compares: its code's parts and every part in braces it reads. */
function odsKey(style: OdsStyle): string {
  const kept = withoutUsEnglish(style.extras).flatMap((extra) => {
    if (changesNothing(style.code, extra)) return [];
    // A condition's own code is read the same way.
    const condition = /^map\(("(?:[^"\\]|\\.)*")→(.*)\)$/s.exec(extra);
    return [condition === null ? extra : `map(${condition[1]}→${formatKey(condition[2]!, false) ?? ''})`];
  });
  // A style whose parts in braces all change nothing is its code alone.
  return kept.length === 0 ? codeParts(style.code) : `${codeParts(style.code)}\u0003${kept.join(' ')}`;
}

/**
 * The number format `sameLook` compares (14.64): undefined for no code, else the code's parts. A
 * code is one of an ODS data style when the ODS reader wrote it so. `booleans` says both cells hold
 * a boolean, on which the code LibreOffice writes for a boolean is no code, and so is the code the
 * ODS reader writes for an ODS boolean style, "BOOLEAN" (round 8).
 */
function formatKey(code: string | undefined, booleans: boolean): string | undefined {
  if (code === undefined) return undefined;
  const ods = odsStyle(code);
  const key = ods === undefined ? codeParts(code) : odsKey(ods);
  return booleans && (key === BOOLEAN_CODE || key === ODS_BOOLEAN_CODE) ? undefined : key;
}

/**
 * Whether two looks are the same: the same number format ("General" and none alike, and two codes
 * that show every value the same way alike, 14.64), the same bold and italic (off and absent alike),
 * and the same font, size, colour, fill, border and alignment, with no colour and black alike for
 * the text and for each side of the border (14.58). Each is a look `cellLook` gave; a format with no
 * default under it is read the same way. The two cells' values are given for one rule only: the code
 * LibreOffice writes for a boolean, and an ODS boolean style, is no code when both cells hold a
 * boolean (14.64).
 */
export function sameLook(a: CellFormat, b: CellFormat, valueA?: CellValue, valueB?: CellValue): boolean {
  const x = cellLook(undefined, a);
  const y = cellLook(undefined, b);
  const booleans = valueA?.kind === 'boolean' && valueB?.kind === 'boolean';
  return formatKey(x.numberFormat, booleans) === formatKey(y.numberFormat, booleans)
    && x.bold === y.bold && x.italic === y.italic
    && x.font === y.font && x.size === y.size && textColour(x.colour) === textColour(y.colour)
    && x.fill === y.fill && borderOf(x.border) === borderOf(y.border) && x.alignment === y.alignment;
}

// ---------------------------------------------------------------------------
// The properties one by one (Stage 14 Part G1): a Formatting changed card names one property
// (14.35, 14.40, 14.83), so the comparer asks which properties of two looks differ, by the same
// rules as `sameLook`.

/** The properties of a cell's look a Formatting changed card names, in the one order the cards take them. */
export const LOOK_PROPERTIES: readonly FormattingProperty[] = [
  'number format', 'bold', 'italic', 'font', 'size', 'colour', 'fill colour', 'border', 'alignment',
];

/** What one property of a whole look is, as `sameLook` compares it. */
function propertyKey(look: CellFormat, property: FormattingProperty, booleans: boolean): string | number | boolean | undefined {
  switch (property) {
    case 'number format': return formatKey(look.numberFormat, booleans);
    case 'bold': return look.bold === true;
    case 'italic': return look.italic === true;
    case 'font': return look.font;
    case 'size': return look.size;
    case 'colour': return textColour(look.colour);
    case 'fill colour': return look.fill;
    case 'border': return borderOf(look.border);
    case 'alignment': return look.alignment;
    // A cell has no underline in the model.
    case 'underline': return undefined;
  }
}

/**
 * The properties in which two looks differ, in the order of `LOOK_PROPERTIES`, by the rules of
 * `sameLook`: none exactly when `sameLook` says the two are the same. Each is a look `cellLook`
 * gave, or a format with no default under it.
 */
export function differingProperties(a: CellFormat, b: CellFormat, valueA?: CellValue, valueB?: CellValue): FormattingProperty[] {
  const x = cellLook(undefined, a);
  const y = cellLook(undefined, b);
  const booleans = valueA?.kind === 'boolean' && valueB?.kind === 'boolean';
  return LOOK_PROPERTIES.filter((property) => propertyKey(x, property, booleans) !== propertyKey(y, property, booleans));
}

/**
 * What a card says one property of a look is, as Word's cards say it (compare/text.ts): the number
 * format's code ("General" for none), "bold" or "not bold", "italic" or "not italic", the font's
 * name ("default" for none), the size in points ("default"), the colour ("automatic"), the fill
 * colour ("none"), the border as the file stores it ("none") and the alignment ("default").
 */
export function lookValue(look: CellFormat, property: FormattingProperty): string {
  switch (property) {
    case 'number format': return look.numberFormat ?? 'General';
    case 'bold': return look.bold ? 'bold' : 'not bold';
    case 'italic': return look.italic ? 'italic' : 'not italic';
    case 'font': return look.font ?? 'default';
    case 'size': return look.size === undefined ? 'default' : `${look.size} pt`;
    case 'colour': return look.colour ?? 'automatic';
    case 'fill colour': return look.fill ?? 'none';
    case 'border': return look.border ?? 'none';
    case 'alignment': return look.alignment ?? 'default';
    case 'underline': return 'not underlined';
  }
}

/** A whole look with one property taken from another whole look (for the replay of the tests). */
export function withProperty(look: CellFormat, property: FormattingProperty, from: CellFormat): CellFormat {
  const out: MutableLook = { ...look };
  const field = ({
    'number format': 'numberFormat', bold: 'bold', italic: 'italic', font: 'font', size: 'size',
    colour: 'colour', 'fill colour': 'fill', border: 'border', alignment: 'alignment', underline: undefined,
  } as const)[property];
  if (field === undefined) return out;
  const value = from[field];
  if (value === undefined) delete out[field];
  else (out as Record<string, unknown>)[field] = value;
  return out;
}
