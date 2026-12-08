// The styles of an ODT: what a style says about a run, a paragraph, a list, a page layout and a
// master page (ODF 1.2, sections 16 and 17).
//
// A package declares its styles in three places: styles.xml holds the named styles
// (office:styles), the automatic styles of the styles part (office:automatic-styles) and the
// master pages (office:master-styles); content.xml holds the automatic styles the body uses. All
// of them are collected here, in the order the parts are read, and every question about a style
// is asked after the whole package has been walked, so a style declared late is still found.
//
// A style inherits through style:parent-style-name, and a style without a parent falls back to
// the default style of its family (ODF 1.2, 19.507). Chains are followed without recursion and
// cut off at MAX_CHAIN steps, so a looping or hostile chain cannot hang the reader.

import type { RunFormat } from '../../model/document.ts';
import { FO, STYLE, attribute, lengthPoints, type Tag } from './names.ts';

const MAX_CHAIN = 32;

export interface TextProps {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly font?: string;
  /** Points. */
  readonly size?: number;
  /** "#RRGGBB". */
  readonly colour?: string;
}

export interface ParagraphProps {
  /** fo:break-before="page". */
  readonly breakBefore?: boolean;
  /** fo:break-after="page". */
  readonly breakAfter?: boolean;
  /** style:master-page-name: the paragraph starts a new page with this master page. */
  readonly masterPage?: string;
}

export interface Style {
  readonly name: string;
  readonly family: string;
  readonly parent?: string;
  readonly text: TextProps;
  readonly paragraph: ParagraphProps;
}

export interface PageLayout {
  /** Twips. */
  readonly width?: number;
  readonly height?: number;
  readonly orient?: 'portrait' | 'landscape';
  /** Twips. Read for safety, never compared (as the Word reader's margins). */
  readonly marginTop?: number;
  readonly marginRight?: number;
  readonly marginBottom?: number;
  readonly marginLeft?: number;
}

/** One list level of a list style: a number, or a bullet or an image (both "not ordered"). */
type ListLevel = 'number' | 'other';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };

/** fo:font-weight and fo:font-style, as booleans; undefined when the style does not say. */
function weight(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const value = raw.trim().toLowerCase();
  if (value === 'bold' || value === 'bolder') return true;
  if (value === 'normal' || value === 'lighter') return false;
  const number = Number(value);
  return Number.isFinite(number) ? number >= 600 : undefined;
}

function italic(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const value = raw.trim().toLowerCase();
  if (value === 'italic' || value === 'oblique') return true;
  return value === 'normal' ? false : undefined;
}

/** A font name: the declared face, else the first family of a CSS family list. */
function fontName(tag: Tag): string | undefined {
  const declared = attribute(tag, STYLE, 'font-name');
  if (declared !== undefined) return declared;
  const family = attribute(tag, FO, 'font-family');
  const first = family?.split(',')[0]?.trim().replace(/^["']|["']$/g, '');
  return first ? first : undefined;
}

/** The text properties of one style:text-properties element. */
export function textProperties(tag: Tag): TextProps {
  const underline = attribute(tag, STYLE, 'text-underline-style');
  const colour = attribute(tag, FO, 'color');
  const size = lengthPoints(attribute(tag, FO, 'font-size'));
  const bold = weight(attribute(tag, FO, 'font-weight'));
  const italicValue = italic(attribute(tag, FO, 'font-style'));
  const font = fontName(tag);
  return {
    ...(bold !== undefined ? { bold } : {}),
    ...(italicValue !== undefined ? { italic: italicValue } : {}),
    ...(underline !== undefined ? { underline: underline !== 'none' } : {}),
    ...(font !== undefined ? { font } : {}),
    ...(size !== undefined && size > 0 ? { size } : {}),
    ...(colour !== undefined && /^#[0-9a-f]{6}$/i.test(colour) ? { colour: colour.toUpperCase() } : {}),
  };
}

/** The paragraph properties of one style:paragraph-properties element. */
export function paragraphProperties(tag: Tag): ParagraphProps {
  const before = attribute(tag, FO, 'break-before');
  const after = attribute(tag, FO, 'break-after');
  return {
    ...(before === 'page' ? { breakBefore: true } : {}),
    ...(after === 'page' ? { breakAfter: true } : {}),
  };
}

/** Every style of a package, and the answers the reader needs from them. */
export class StyleSet {
  private readonly styles = new Map<string, Style>();
  private readonly defaults = new Map<string, Style>();
  private readonly pageLayouts = new Map<string, PageLayout>();
  private readonly lists = new Map<string, Map<number, ListLevel>>();
  /** The master pages, in the order styles.xml declares them. */
  readonly masterPages: { readonly name: string; readonly pageLayout?: string }[] = [];

  private static key(family: string, name: string): string {
    return `${family}\u0000${name}`;
  }

  add(style: Style, isDefault = false): void {
    if (isDefault) this.defaults.set(style.family, style);
    else this.styles.set(StyleSet.key(style.family, style.name), style);
  }

  addPageLayout(name: string, layout: PageLayout): void {
    this.pageLayouts.set(name, layout);
  }

  addMasterPage(name: string, pageLayout: string | undefined): void {
    this.masterPages.push({ name, ...(pageLayout !== undefined ? { pageLayout } : {}) });
  }

  setListLevel(style: string, level: number, kind: ListLevel): void {
    const levels = this.lists.get(style) ?? new Map<number, ListLevel>();
    levels.set(level, kind);
    this.lists.set(style, levels);
  }

  /** A style and the styles it is based on, nearest first, with the family's default at the end. */
  chain(family: string, name: string | undefined): Style[] {
    const out: Style[] = [];
    const seen = new Set<string>();
    let at = name;
    for (; at !== undefined && !seen.has(at) && out.length < MAX_CHAIN;) {
      seen.add(at);
      const style = this.styles.get(StyleSet.key(family, at));
      if (!style) break;
      out.push(style);
      at = style.parent;
    }
    const fallback = this.defaults.get(family);
    if (fallback && !out.includes(fallback)) out.push(fallback);
    return out;
  }

  /** The first value a chain sets for one text property. */
  private fromChain(family: string, name: string | undefined, key: keyof TextProps): TextProps[keyof TextProps] {
    for (const style of this.chain(family, name)) {
      const value = style.text[key];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  /**
   * A run's format: the run's own style chain wins, then the paragraph's style chain, then the
   * document's defaults. Bold and italic are plain values here: ODF has no toggle, so a span that
   * says "normal" inside a bold paragraph is not bold.
   */
  format(paragraphStyle: string | undefined, runStyle: string | undefined): RunFormat {
    const pick = <K extends keyof TextProps>(key: K): TextProps[K] | undefined =>
      (this.fromChain('text', runStyle, key) as TextProps[K] | undefined)
      ?? (this.fromChain('paragraph', paragraphStyle, key) as TextProps[K] | undefined);
    const font = pick('font');
    const size = pick('size');
    const colour = pick('colour');
    return {
      ...PLAIN,
      bold: pick('bold') ?? false,
      italic: pick('italic') ?? false,
      underline: pick('underline') ?? false,
      ...(font !== undefined ? { font } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(colour !== undefined ? { colour } : {}),
    };
  }

  /** What a paragraph's style says about its page: the breaks and the master page it starts. */
  paragraph(style: string | undefined): ParagraphProps {
    for (const s of this.chain('paragraph', style)) {
      if (s.paragraph.breakBefore !== undefined || s.paragraph.breakAfter !== undefined || s.paragraph.masterPage !== undefined) {
        return s.paragraph;
      }
    }
    return {};
  }

  /** Whether a list level is numbered. A list with no style, or a level the style does not name, is not. */
  ordered(listStyle: string | undefined, level: number): boolean {
    return (listStyle !== undefined && this.lists.get(listStyle)?.get(level)) === 'number';
  }

  /** A master page's page layout, when both are declared. */
  layoutOf(masterPage: string | undefined): PageLayout {
    const name = masterPage === undefined ? undefined : this.masterPages.find((m) => m.name === masterPage)?.pageLayout;
    return (name !== undefined ? this.pageLayouts.get(name) : undefined) ?? {};
  }
}
