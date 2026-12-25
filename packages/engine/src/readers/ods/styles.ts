// The style tables of an ODS file, read once and resolved once (Stage 14 Part D, the plan's Part D
// and section 6.2: "styles.xml for the cell styles and the number formats", and the brief's "the
// cell's style from content.xml's automatic styles and styles.xml").
//
// A cell names a style by name (`table:style-name`). The style is an automatic style in
// content.xml or a named style in styles.xml; it may name a parent style
// (`style:parent-style-name`) and a data style (`style:data-style-name`, the number format). The
// reader turns each cell style into one `CellFormat` object and hands the same object to every
// cell that uses it, so a million cells with one style hold one format between them.
//
// The shared language's CellFormat (model/sheet.ts) has nine properties: number format, bold,
// italic, font, size, colour, fill, border and alignment. A property the file does not set is
// absent, and a style that sets nothing is no format at all: a cell that is empty and has such a
// style is not a cell.
//
// Three things are read the way the file itself says they work (ODF 1.2):
// - A property a style sets to nothing (a border of "none", a background of "transparent") is
//   remembered as "set to nothing", so it overrides the parent and then counts as absent.
// - A cell style is resolved as LibreOffice shows it (the owner's answer of 2026-12-24, 14.60): "a
//   style that names no parent, or one that is not there, stands on "Default", and the family's
//   default style gives only its font name and its size." So `style:default-style` gives its font
//   name and its size and nothing else; the named style "Default" stands on them, and a style that
//   names no parent, or a parent the file does not hold, stands on "Default" (on the font name and
//   the size alone when the file has no "Default"). That is the workbook's own default, the look of
//   a cell that nothing styles (the owner's answer of 2026-12-18, 14.52); measured with
//   LibreOffice 26.2 (review-shots/s14-e-round6.md). A cell whose styles name no font size is
//   10 pt, as LibreOffice shows it, also when the file declares no family default at all (the
//   owner's answer of 2026-12-24, 14.66; review-shots/s14-e-round7.md). A property is written only when it differs
//   from that default, so two cells that look the same give the same format whatever style they
//   name. A property the default does not set is compared with "not set", so any value a style
//   has for it is a difference. The workbook keeps that default look beside its cells (the
//   owner's answer of 2026-12-24, 14.56; `defaultFormat`), and a cell's format says also what it
//   turns off in it (`unset`): a property the default sets and the style (with its parents) does
//   not set, or sets to nothing. Bold and italic are compared as on or off, so a style that says
//   "not bold" outright is the default's look unless the default is bold. The rule is the XLSX
//   reader's own (`formatDifference`), so the three readers agree.
// - The number format is the data style the cell's style names, written out as the format code it
//   stands for ("0.00", "m/d/yy", "$#,##0.00"). An ODS stores a data style as a tree of elements
//   rather than a code, so the reader writes that tree out in the code's own words, in document
//   order, and writes down in braces everything the code has no word for (the language and
//   country of a style, a condition, a colour inside a number format, an element of a namespace
//   it does not know). Two data styles therefore read as the same text only when they say the
//   same thing in every part, so a change of number format is never missed.
//
// The short and long forms of a date or time part follow ODF 1.2 19.358 (with the meaning fixed,
// not the one that depends on a language): a part with no `number:style` is the short form, which
// is what the real files' own shown text says ("1/3/00" for a style of month, day and year with no
// style attribute at all). ODF 1.2 defines "short" and "long" only; a part that says "medium" is
// read as the two-digit form, as "long" is.

import type { CellFormat } from '../../model/sheet.ts';
import type { Tag, XmlHandlers } from '../docx/xml.ts';
import { lengthPoints } from '../odt/names.ts';
import { defaultLook, formatDifference } from '../xlsx/styles.ts';
import { FO, NUMBER, OFFICE, STYLE, XMLNS, attribute } from './names.ts';

/** What a reader needs from the style tables. */
export interface StyleTable {
  /** How many cell styles the file holds. */
  readonly size: number;
  /** How many data styles (number formats) the file holds. */
  readonly dataStyles: number;
  /**
   * The format of a cell's style name, or undefined when the name is absent, when the file holds
   * no such style, or when the style (with its parents) adds nothing to the workbook's default.
   */
  formatOf(name: string | undefined): CellFormat | undefined;
  /** The workbook's own default look (14.56), or undefined when it sets nothing. */
  readonly defaultFormat: CellFormat | undefined;
}

/** A property a style sets to nothing, which overrides a parent's and then counts as absent. */
type Maybe<T> = T | null;

/** One cell style as the file writes it. `undefined` is "the style does not say". */
interface RawStyle {
  parent: string | undefined;
  dataStyle: string | undefined;
  fill: Maybe<string> | undefined;
  left: string | undefined;
  right: string | undefined;
  top: string | undefined;
  bottom: string | undefined;
  bold: Maybe<boolean> | undefined;
  italic: Maybe<boolean> | undefined;
  font: Maybe<string> | undefined;
  size: Maybe<number> | undefined;
  colour: Maybe<string> | undefined;
  alignment: Maybe<string> | undefined;
}

/** A cell style with its parents' properties under its own. */
interface Merged {
  numberFormat: Maybe<string> | undefined;
  bold: Maybe<boolean> | undefined;
  italic: Maybe<boolean> | undefined;
  font: Maybe<string> | undefined;
  size: Maybe<number> | undefined;
  colour: Maybe<string> | undefined;
  fill: Maybe<string> | undefined;
  border: Maybe<string> | undefined;
  alignment: Maybe<string> | undefined;
}

interface DataAttribute { readonly local: string; readonly uri: string; readonly value: string }

/** One element of a data style, as the file writes it. */
interface DataNode {
  readonly local: string;
  readonly uri: string;
  readonly attrs: readonly DataAttribute[];
  readonly children: DataNode[];
  text: string;
}

/** The elements that are a data style (ODF 1.2, 16.27). */
const DATA_STYLES: ReadonlySet<string> = new Set([
  'number-style', 'currency-style', 'percentage-style', 'date-style', 'time-style', 'boolean-style', 'text-style',
]);

/** How many styles a cell style may inherit from; deeper is a broken file, read as no parent. */
const MAX_PARENTS = 64;

/**
 * The font size of a cell whose styles name none, in points: LibreOffice's own (the owner's answer
 * of 2026-12-24, 14.66, measured with LibreOffice 26.2 on files with no family default at all and
 * with one that names no size; review-shots/s14-e-round7.md).
 */
const DEFAULT_SIZE = 10;
/** How many conditions deep a data style's map is followed; deeper is written as the name it names. */
const MAX_MAPS = 8;
/** How many digits one part of a format code may stand for; a bigger count is written down instead. */
const MAX_DIGITS = 30;

/** A colour as the shared language writes it ("#RRGGBB"), or null for anything else ("transparent"). */
function colourOf(raw: string): string | null {
  const found = /^#([0-9A-Fa-f]{6})$/.exec(raw);
  return found ? `#${found[1]!.toUpperCase()}` : null;
}

/** Whether a font weight is bold. Null for a value that is not a weight. */
function boldOf(raw: string): boolean | null {
  const weight = raw.toLowerCase();
  if (weight === 'bold' || weight === 'bolder') return true;
  if (weight === 'normal' || weight === 'lighter') return false;
  const number = Number(weight);
  return Number.isFinite(number) ? number >= 600 : null;
}

/**
 * The horizontal alignment in the shared language's words. The shared language writes the middle
 * alignment "centre"; "start" and "end" are the left and right of a left-to-right sheet.
 */
function alignmentOf(raw: string): string | null {
  switch (raw) {
    case 'start': case 'left': return 'left';
    case 'end': case 'right': return 'right';
    case 'center': return 'centre';
    case 'justify': return 'justify';
    default: return null;
  }
}

/** An attribute of a data style's element, by its namespace and local name. */
function attrOf(node: DataNode, uri: string, local: string): string | undefined {
  for (const a of node.attrs) if (a.local === local && a.uri === uri) return a.value;
  return undefined;
}

/** A data style's attributes in one order whatever order the file wrote them in. */
function sortedAttrs(node: DataNode): readonly DataAttribute[] {
  return [...node.attrs].sort((x, y) => (x.local < y.local ? -1 : x.local > y.local ? 1 : x.value < y.value ? -1 : x.value > y.value ? 1 : 0));
}

/**
 * A literal part of a format code. It is written as it is when no character of it could be read
 * as a part of the code (a space, a dash, a slash, a colon, a currency sign, a percent sign, which
 * a percentage element also writes), and in double quotes otherwise, so a literal "m" is never
 * the month.
 */
function literal(text: string): string {
  return /[\p{L}\p{N}#*?"_@;,.{}[\]\\]/u.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One element of a data style that the format code has no word for, written down whole. */
function unknownTerm(node: DataNode): string {
  const attrs = sortedAttrs(node).map((a) => `${a.local}=${JSON.stringify(a.value)}`).join(',');
  return `${node.local}(${attrs})${node.text !== '' ? `=${JSON.stringify(node.text)}` : ''}`;
}

/** The border of a style's four sides as the shared language writes it. */
function borderOf(style: RawStyle): Maybe<string> | undefined {
  const sides = [style.left, style.right, style.top, style.bottom];
  if (sides.every((side) => side === undefined)) return undefined;
  const values = sides.map((side) => side ?? 'none');
  // A border the file sets to none on every side is no border at all.
  if (values.every((side) => side === 'none')) return null;
  if (values.every((side) => side === values[0])) return values[0]!;
  return `left=${values[0]} right=${values[1]} top=${values[2]} bottom=${values[3]}`;
}

/** A merged style that sets nothing. */
const NOTHING: Merged = {
  numberFormat: undefined, bold: undefined, italic: undefined, font: undefined, size: undefined,
  colour: undefined, fill: undefined, border: undefined, alignment: undefined,
};

/**
 * A merged style over another: a property the style sets (even to nothing) is its own, else the one
 * under it.
 */
function under(own: Merged, base: Merged): Merged {
  const pick = <T>(ownValue: Maybe<T> | undefined, baseValue: Maybe<T> | undefined) => (ownValue !== undefined ? ownValue : baseValue);
  return {
    numberFormat: pick(own.numberFormat, base.numberFormat),
    bold: pick(own.bold, base.bold),
    italic: pick(own.italic, base.italic),
    font: pick(own.font, base.font),
    size: pick(own.size, base.size),
    colour: pick(own.colour, base.colour),
    fill: pick(own.fill, base.fill),
    border: pick(own.border, base.border),
    alignment: pick(own.alignment, base.alignment),
  };
}

/** A merged style's whole look: every property it sets; one it does not set, or sets to nothing, is absent. */
function lookOf(merged: Merged): CellFormat {
  const look: { -readonly [K in keyof CellFormat]: CellFormat[K] } = {};
  if (merged.numberFormat !== undefined && merged.numberFormat !== null) look.numberFormat = merged.numberFormat;
  if (merged.bold !== undefined && merged.bold !== null) look.bold = merged.bold;
  if (merged.italic !== undefined && merged.italic !== null) look.italic = merged.italic;
  if (merged.font !== undefined && merged.font !== null) look.font = merged.font;
  if (merged.size !== undefined && merged.size !== null) look.size = merged.size;
  if (merged.colour !== undefined && merged.colour !== null) look.colour = merged.colour;
  if (merged.fill !== undefined && merged.fill !== null) look.fill = merged.fill;
  if (merged.border !== undefined && merged.border !== null) look.border = merged.border;
  if (merged.alignment !== undefined && merged.alignment !== null) look.alignment = merged.alignment;
  return look;
}

/** The style tables of one file: fed with the events of styles.xml and of content.xml, asked afterwards. */
export class StyleSet implements StyleTable {
  private readonly cells = new Map<string, RawStyle>();
  private readonly data = new Map<string, DataNode>();
  /** The answer for a style name, and the generation of the tables it was worked out from. */
  private readonly formats = new Map<string, { generation: number; format: CellFormat | undefined }>();
  private generation = 0;
  /** The depth of the open `office:styles` or `office:automatic-styles` element, 0 when none is. */
  private declarations = 0;
  private styleDepth = 0;
  private style: RawStyle | undefined;
  /** The default style of the family (`style:default-style`), the one every cell has under its own. */
  private defaultStyle: RawStyle | undefined;
  /** The default style of the family as merged properties, and the generation it was worked out from. */
  private element: { generation: number; merged: Merged } | undefined;
  /** The workbook's own default, and the generation of the tables it was worked out from. */
  private base: { generation: number; merged: Merged } | undefined;
  private dataDepth = 0;
  private stack: DataNode[] = [];

  /** The handlers to give `parsePart` for each part that holds styles. */
  readonly handlers: XmlHandlers = {
    open: (tag, depth) => this.open(tag, depth),
    close: (tag, depth) => this.close(tag, depth),
    text: (text) => this.text(text),
  };

  get size(): number { return this.cells.size; }

  get dataStyles(): number { return this.data.size; }

  get defaultFormat(): CellFormat | undefined { return defaultLook(lookOf(this.defaultOf())); }

  formatOf(name: string | undefined): CellFormat | undefined {
    if (name === undefined) return undefined;
    const known = this.formats.get(name);
    // A style added after an answer was worked out (a file that puts its styles after its
    // tables) makes every earlier answer stale, so the answer is worked out again.
    if (known !== undefined && known.generation === this.generation) return known.format;
    const merged = this.mergedOf(name, new Set());
    // A style the file does not hold leaves the cell looking like the workbook's default.
    const format = merged === undefined ? undefined : formatDifference(lookOf(merged), lookOf(this.defaultOf()));
    this.formats.set(name, { generation: this.generation, format });
    return format;
  }

  private open(tag: Tag, depth: number): void {
    const local = tag.local;
    if (this.dataDepth !== 0) {
      const node = StyleSet.nodeOf(tag);
      const at = depth - this.dataDepth;
      const parent = this.stack[at - 1];
      if (parent === undefined) return;
      parent.children.push(node);
      this.stack[at] = node;
      this.stack.length = at + 1;
      return;
    }
    if (this.styleDepth !== 0) {
      if (depth === this.styleDepth + 1) this.readProperties(tag);
      return;
    }
    // The styles of the document are written straight into its root element (ODF 1.2, 3.15); a
    // block of styles anywhere else is not the document's.
    if (tag.uri === OFFICE && (local === 'styles' || local === 'automatic-styles')) {
      if (depth === 2) this.declarations = depth;
      return;
    }
    // Only a style or a data style written straight into the styles of the document is one.
    if (this.declarations === 0 || depth !== this.declarations + 1) return;
    if (tag.uri === STYLE && local === 'style') {
      if (attribute(tag, STYLE, 'family') !== 'table-cell') return;
      const name = attribute(tag, STYLE, 'name');
      if (name === undefined) return;
      this.style = {
        parent: attribute(tag, STYLE, 'parent-style-name'),
        dataStyle: attribute(tag, STYLE, 'data-style-name'),
        fill: undefined, left: undefined, right: undefined, top: undefined, bottom: undefined,
        bold: undefined, italic: undefined, font: undefined, size: undefined, colour: undefined, alignment: undefined,
      };
      // A style of content.xml is read after the styles of styles.xml, so it is the one a cell
      // that names the same style gets.
      this.cells.set(name, this.style);
      this.generation++;
      this.styleDepth = depth;
      return;
    }
    if (tag.uri === STYLE && local === 'default-style') {
      if (attribute(tag, STYLE, 'family') !== 'table-cell') return;
      // The default style of the family: no cell names it, and it sits under every style that
      // names no parent. One declared later (in content.xml) replaces one declared earlier.
      this.style = {
        parent: undefined,
        dataStyle: attribute(tag, STYLE, 'data-style-name'),
        fill: undefined, left: undefined, right: undefined, top: undefined, bottom: undefined,
        bold: undefined, italic: undefined, font: undefined, size: undefined, colour: undefined, alignment: undefined,
      };
      this.defaultStyle = this.style;
      this.generation++;
      this.styleDepth = depth;
      return;
    }
    if (tag.uri === NUMBER && DATA_STYLES.has(local)) {
      const name = attribute(tag, STYLE, 'name');
      if (name === undefined) return;
      const node = StyleSet.nodeOf(tag);
      this.data.set(name, node);
      this.generation++;
      this.dataDepth = depth;
      this.stack = [node];
    }
  }

  private close(tag: Tag, depth: number): void {
    if (this.dataDepth !== 0) {
      if (depth === this.dataDepth) { this.dataDepth = 0; this.stack = []; }
      else this.stack.length = depth - this.dataDepth;
      return;
    }
    if (this.styleDepth !== 0) {
      if (depth === this.styleDepth) { this.styleDepth = 0; this.style = undefined; }
      return;
    }
    if (this.declarations !== 0 && depth === this.declarations
      && tag.uri === OFFICE && (tag.local === 'styles' || tag.local === 'automatic-styles')) this.declarations = 0;
  }

  private text(text: string): void {
    if (this.dataDepth === 0) return;
    const top = this.stack[this.stack.length - 1];
    if (top !== undefined) top.text += text;
  }

  private static nodeOf(tag: Tag): DataNode {
    const attrs: DataAttribute[] = [];
    const attributes = tag.attributes;
    for (const key in attributes) {
      const a = attributes[key];
      if (a === undefined || a.uri === XMLNS) continue;
      attrs.push({ local: a.local, uri: a.uri, value: a.value });
    }
    return { local: tag.local, uri: tag.uri, attrs, children: [], text: '' };
  }

  /** The three property elements a cell style may hold (ODF 1.2, 16.14, 16.16 and 16.17). */
  private readProperties(tag: Tag): void {
    const style = this.style;
    if (style === undefined || tag.uri !== STYLE) return;
    if (tag.local === 'table-cell-properties') {
      const all = attribute(tag, FO, 'border');
      // A side the style sets overrides the one value for all four sides, "none" included.
      const side = (name: string): string | undefined => attribute(tag, FO, name) ?? all;
      style.left = side('border-left');
      style.right = side('border-right');
      style.top = side('border-top');
      style.bottom = side('border-bottom');
      const background = attribute(tag, FO, 'background-color');
      if (background !== undefined) style.fill = colourOf(background);
      return;
    }
    if (tag.local === 'text-properties') {
      const weight = attribute(tag, FO, 'font-weight');
      if (weight !== undefined) style.bold = boldOf(weight);
      const slant = attribute(tag, FO, 'font-style');
      if (slant !== undefined) style.italic = slant === 'italic' || slant === 'oblique';
      const font = attribute(tag, STYLE, 'font-name');
      if (font !== undefined) style.font = font === '' ? null : font;
      const size = attribute(tag, FO, 'font-size');
      if (size !== undefined) {
        const points = lengthPoints(size);
        style.size = points === undefined ? null : Math.round(points * 100) / 100;
      }
      const colour = attribute(tag, FO, 'color');
      if (colour !== undefined) style.colour = colourOf(colour);
      return;
    }
    if (tag.local === 'paragraph-properties') {
      const align = attribute(tag, FO, 'text-align');
      if (align !== undefined) style.alignment = alignmentOf(align);
    }
  }

  /** One style's own nine properties: what it says, and "set to nothing" for what it sets to nothing. */
  private ownOf(raw: RawStyle): Merged {
    return {
      numberFormat: raw.dataStyle === undefined ? undefined : (this.render(raw.dataStyle, new Set()) ?? null),
      bold: raw.bold,
      italic: raw.italic,
      font: raw.font,
      size: raw.size,
      colour: raw.colour,
      fill: raw.fill,
      border: borderOf(raw),
      alignment: raw.alignment,
    };
  }

  /**
   * What the default style of the family gives: its font name and its size, and nothing else
   * (14.60). A size it does not name, or a family default the file does not declare, is 10 pt, as
   * LibreOffice shows it (14.66).
   */
  private elementOf(): Merged {
    const known = this.element;
    if (known !== undefined && known.generation === this.generation) return known.merged;
    const family = this.defaultStyle === undefined ? NOTHING : this.ownOf(this.defaultStyle);
    const merged = { ...NOTHING, font: family.font, size: family.size === undefined ? DEFAULT_SIZE : family.size };
    this.element = { generation: this.generation, merged };
    return merged;
  }

  /**
   * The workbook's own default, the look of a cell that nothing styles (14.52): the named style
   * "Default" standing on what the default style of the family gives, or that alone when the file
   * has no "Default" (14.60).
   */
  private defaultOf(): Merged {
    const known = this.base;
    if (known !== undefined && known.generation === this.generation) return known.merged;
    const element = this.elementOf();
    const merged = this.cells.has('Default') ? (this.mergedOf('Default', new Set()) ?? element) : element;
    this.base = { generation: this.generation, merged };
    return merged;
  }

  /**
   * A cell style with the properties of its parents under its own; undefined when the file holds no
   * such style. A style that names no parent, or a parent the file does not hold, stands on
   * "Default" (14.60). "Default" itself stands on what the default style of the family gives, and
   * on no parent even when it names one, as LibreOffice shows it (review-shots/s14-e-round6.md).
   */
  private mergedOf(name: string, seen: Set<string>): Merged | undefined {
    const raw = this.cells.get(name);
    if (raw === undefined || seen.has(name) || seen.size >= MAX_PARENTS) return undefined;
    seen.add(name);
    const own = this.ownOf(raw);
    if (name === 'Default') return under(own, this.elementOf());
    if (raw.parent === undefined) return under(own, this.defaultOf());
    const base = this.mergedOf(raw.parent, seen);
    // A parent the file does not hold, one already followed (two styles that name each other) or a
    // chain too deep leaves the style standing on "Default".
    return under(own, base ?? this.defaultOf());
  }

  /** The format code a data style stands for, or undefined when the file holds no such style or it says nothing. */
  private render(name: string, seen: Set<string>): string | undefined {
    const root = this.data.get(name);
    if (root === undefined || seen.has(name)) return undefined;
    seen.add(name);
    const tokens: string[] = [];
    const extras: string[] = [];
    // A time style that does not truncate extends the range of its largest time component (ODF
    // 1.2, 19.365): hours past 23, or minutes or seconds past 59 when the style has no larger part.
    const truncate = root.local === 'time-style' ? attrOf(root, NUMBER, 'truncate-on-overflow') : undefined;
    const extend = { pending: truncate === 'false' };
    for (const a of sortedAttrs(root)) {
      // The style's own name is how it is found; "volatile" says whether an unused style is kept.
      if (a.local === 'name' && a.uri === STYLE) continue;
      if (a.local === 'volatile' && a.uri === STYLE) continue;
      if ((truncate === 'true' || truncate === 'false') && a.local === 'truncate-on-overflow' && a.uri === NUMBER) continue;
      extras.push(`${root.local}.${a.local}=${JSON.stringify(a.value)}`);
    }
    for (const child of root.children) this.renderNode(child, tokens, extras, seen, extend, false);
    const code = tokens.join('');
    const detail = extras.length > 0 ? `{${extras.join(' ')}}` : '';
    const text = code === '' ? detail : detail === '' ? code : `${code} ${detail}`;
    return text === '' ? undefined : text;
  }

  private renderNode(node: DataNode, tokens: string[], extras: string[], seen: Set<string>, extend: { pending: boolean }, insideUnknown: boolean): void {
    const consumed: string[] = [];
    const token = insideUnknown ? undefined : this.tokenOf(node, consumed, extend, seen, extras);
    if (token === undefined) {
      // An element the format code has no word for is written down whole, with what it holds.
      extras.push(unknownTerm(node));
      for (const child of node.children) this.renderNode(child, tokens, extras, seen, extend, true);
      return;
    }
    tokens.push(token);
    for (const a of sortedAttrs(node)) {
      if (!consumed.includes(a.local)) extras.push(`${node.local}.${a.local}=${JSON.stringify(a.value)}`);
    }
    for (const child of node.children) this.renderNode(child, tokens, extras, seen, extend, false);
  }

  /**
   * The part of the format code one element of a data style stands for, or undefined when the
   * code has no word for the element. The attributes the word uses are named in `consumed`; every
   * other attribute is written down by the caller, so nothing the file says is lost.
   */
  private tokenOf(node: DataNode, consumed: string[], extend: { pending: boolean }, seen: Set<string>, extras: string[]): string | undefined {
    if (node.uri === STYLE && node.local === 'map') {
      // A condition: the style to apply when it holds, written with that style's own code.
      const condition = attrOf(node, STYLE, 'condition') ?? '';
      const target = attrOf(node, STYLE, 'apply-style-name');
      consumed.push('condition', 'apply-style-name');
      let shown = '';
      if (target !== undefined) {
        shown = seen.has(target) || seen.size >= MAX_MAPS ? target : (this.render(target, new Set(seen)) ?? target);
      }
      extras.push(`map(${JSON.stringify(condition)}→${shown})`);
      return '';
    }
    if (node.uri !== NUMBER) return undefined;
    /** A count of digits; a value that is not a count of at most MAX_DIGITS is left to be written down. */
    const count = (local: string, fallback: number): number => {
      const raw = attrOf(node, NUMBER, local);
      if (raw === undefined) return fallback;
      const number = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
      if (!Number.isInteger(number) || number > MAX_DIGITS) return fallback;
      consumed.push(local);
      return number;
    };
    const flag = (local: string, fallback: boolean): boolean => {
      const raw = attrOf(node, NUMBER, local);
      if (raw === 'true' || raw === '1') { consumed.push(local); return true; }
      if (raw === 'false' || raw === '0') { consumed.push(local); return false; }
      return fallback;
    };
    /** Short or long (ODF 1.2 19.358); a part with no style, or one that is neither, is short. */
    const long = (): boolean => {
      const raw = attrOf(node, NUMBER, 'style');
      if (raw === 'short') { consumed.push('style'); return false; }
      if (raw === 'long' || raw === 'medium') { consumed.push('style'); return true; }
      return false;
    };
    /** The first time component of a style that does not truncate is the one whose range is extended. */
    const extended = (token: string): string => {
      if (!extend.pending) return token;
      extend.pending = false;
      return `[${token}]`;
    };
    const integer = (digits: number, grouping: boolean): string => (grouping ? '#,##' : '') + '0'.repeat(digits);
    const fraction = (places: number): string => (places > 0 ? `.${'0'.repeat(places)}` : '');
    switch (node.local) {
      case 'number': {
        const digits = count('min-integer-digits', 1);
        const grouping = flag('grouping', false);
        return integer(digits, grouping) + fraction(count('decimal-places', 0));
      }
      case 'scientific-number': {
        const digits = count('min-integer-digits', 1);
        const grouping = flag('grouping', false);
        return integer(digits, grouping) + fraction(count('decimal-places', 0)) + `E+${'0'.repeat(count('min-exponent-digits', 1))}`;
      }
      case 'fraction': {
        // A fraction that names no integer digits has no integer part: LibreOffice 26.2 shows 1.5 as
        // "3/2" when the element names none and as "1 1/2" when it names
        // number:min-integer-digits="0" (measured, review-shots/s14-e-round7.md), so its code is
        // "?/?" and not "# ?/?" (14.64: two codes that can show one value differently stay
        // different). Its grouping has no integer part to group, so it is not read here and is
        // written down with the other attributes the code does not use.
        const whole = attrOf(node, NUMBER, 'min-integer-digits') !== undefined;
        const digits = count('min-integer-digits', 0);
        const grouping = whole && flag('grouping', false);
        const numerator = '?'.repeat(Math.max(1, count('min-numerator-digits', 1)));
        const fixed = attrOf(node, NUMBER, 'denominator-value');
        let denominator: string;
        if (fixed !== undefined && /^\d+$/.test(fixed)) { consumed.push('denominator-value'); denominator = fixed; }
        else denominator = '?'.repeat(Math.max(1, count('min-denominator-digits', 1)));
        if (!whole) return `${numerator}/${denominator}`;
        return `${digits === 0 ? '#' : integer(digits, grouping)} ${numerator}/${denominator}`;
      }
      case 'text': case 'currency-symbol': return literal(node.text);
      case 'text-content': return '@';
      case 'percentage': return '%';
      case 'boolean': return 'BOOLEAN';
      case 'year': return long() ? 'yyyy' : 'yy';
      case 'month': return flag('textual', false) ? (long() ? 'mmmm' : 'mmm') : long() ? 'mm' : 'm';
      case 'day': return long() ? 'dd' : 'd';
      case 'day-of-week': return long() ? 'dddd' : 'ddd';
      case 'hours': return extended(long() ? 'hh' : 'h');
      case 'minutes': return extended(long() ? 'mm' : 'm');
      case 'seconds': return extended((long() ? 'ss' : 's') + fraction(count('decimal-places', 0)));
      case 'am-pm': return 'AM/PM';
      case 'week-of-year': return 'w';
      case 'quarter': return long() ? 'qq' : 'q';
      case 'era': return long() ? 'gg' : 'g';
      default: return undefined;
    }
  }
}
