// What an RTF file declares about itself before its text: the font table, the colour table, the
// stylesheet and the list tables (Stage 13 Part D; docs/STAGE13_PLAN.md section 3.2).
//
// Everything a style decides (a run's format, a paragraph's heading level and list) is asked after
// the whole file has been walked, so a table declared late is still found. Chains of styles are
// followed without recursion and cut off at MAX_CHAIN steps, so a looping or hostile chain cannot
// hang the reader (as the Word reader's styles.ts does).

import type { RunFormat } from '../../model/document.ts';
import type { Size } from '../../model/file.ts';

const MAX_CHAIN = 32;
/** Beyond any real page (22 in is 31,680 twips), so an absurd value is rejected, not kept. */
const MAX_TWIPS = 1_000_000;
/** A picture's display size in points beyond any real page. */
const MAX_POINTS = 100_000;

/** The character formatting in effect: what a control word set, or what a style set. */
export interface CharProps {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  /** The index in the font table (`\fN`). */
  readonly font?: number;
  /** Half-points (`\fsN`), as RTF writes it. */
  readonly size?: number;
  /** The index in the colour table (`\cfN`); 0 and an absent value are the automatic colour. */
  readonly colour?: number;
}

/** The paragraph formatting in effect. */
export interface ParaProps {
  /** The index in the stylesheet (`\sN`). */
  readonly style?: number;
  /** 0 to 8 is a heading of level 1 to 9, 9 is body text (`\outlinelevelN`). */
  readonly outlineLevel?: number;
  /** The list override (`\lsN`); 0 is no list. */
  readonly listId?: number;
  /** The list level, from 0 (`\ilvlN`). */
  readonly listLevel?: number;
  /** The old numbering (`\pntext`, `\pnlvlbody`, `\pnlvlN`): a bullet or a number before the text. */
  readonly legacy?: { readonly level: number; readonly ordered: boolean };
  /** `\pagebb`: the paragraph starts a new page. */
  readonly pageBreakBefore?: boolean;
  /** `\intbl`: the paragraph is in a table cell. */
  readonly inTable?: boolean;
}

export interface RtfStyle {
  readonly index: number;
  readonly name: string;
  readonly basedOn: number | undefined;
  readonly char: CharProps;
  readonly para: ParaProps;
}

/** A picture as the file states it, before its bytes are read (body.ts). */
export interface PictureShape {
  /** The control word that named the format: "png", "jpeg", "emf", "wmf", "dib" or "bmp". */
  readonly declared: string | undefined;
  /** Display size in points; 0 by 0 when the file does not say. */
  readonly size: Size;
}

/** Every declaration of one file, and the answers the reader needs from them. */
export class Declarations {
  /** `\fN` -> the font's name. */
  readonly fonts = new Map<number, string>();
  /** The colour table, by index; an entry with no colour is the automatic colour (undefined). */
  readonly colours: (string | undefined)[] = [];
  /** The stylesheet, by index. */
  readonly styles = new Map<number, RtfStyle>();
  /** `\listid` -> its levels -> whether the level is numbered. */
  private readonly lists = new Map<number, Map<number, boolean>>();
  /** `\lsN` -> the `\listid` its override names. */
  private readonly overrides = new Map<number, number>();
  /** `\deffN`: the font a paragraph uses when it names none. */
  defaultFont: number | undefined;

  addFont(index: number, name: string): void {
    if (!this.fonts.has(index)) this.fonts.set(index, name);
  }

  addColour(colour: string | undefined): void {
    this.colours.push(colour);
  }

  addStyle(style: RtfStyle): void {
    if (!this.styles.has(style.index)) this.styles.set(style.index, style);
  }

  /** A level of a list definition: `\levelnfc23` and `\levelnfc255` are bullets, the rest are numbers. */
  addListLevel(listId: number, level: number, format: number | undefined): void {
    const levels = this.lists.get(listId) ?? new Map<number, boolean>();
    levels.set(level, format !== undefined && format !== 23 && format !== 255);
    this.lists.set(listId, levels);
  }

  addOverride(ls: number, listId: number): void {
    if (!this.overrides.has(ls)) this.overrides.set(ls, listId);
  }

  /** Whether level `level` of list override `ls` is numbered. A list the file does not define is not. */
  ordered(ls: number, level: number): boolean {
    const listId = this.overrides.get(ls);
    if (listId === undefined) return false;
    return this.lists.get(listId)?.get(level) ?? false;
  }

  /** A style and the styles it is based on, nearest first. */
  chain(index: number | undefined): RtfStyle[] {
    const out: RtfStyle[] = [];
    const seen = new Set<number>();
    for (let at = index; at !== undefined && !seen.has(at) && out.length < MAX_CHAIN;) {
      seen.add(at);
      const style = this.styles.get(at);
      if (!style) break;
      out.push(style);
      at = style.basedOn;
    }
    return out;
  }

  /** The first value a chain sets for one character property. */
  private charOf(chain: readonly RtfStyle[], name: keyof CharProps): CharProps[keyof CharProps] {
    for (const style of chain) {
      const value = style.char[name];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  /** The first value a chain sets for one paragraph property. */
  private paraOf(chain: readonly RtfStyle[], name: keyof ParaProps): ParaProps[keyof ParaProps] {
    for (const style of chain) {
      const value = style.para[name];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  /**
   * The chain a paragraph's style gives: its own `\sN`, else the stylesheet's first style (the
   * one Word calls Normal), so `\pard\plain` and `\pard\plain\s0` are the same paragraph.
   */
  paragraphChain(style: number | undefined): RtfStyle[] {
    return this.chain(style ?? 0);
  }

  /**
   * A run's format, resolved as Word resolves it: the run's own control words first, then the
   * paragraph's style and the styles it is based on. Bold and italic are plain values here: RTF's
   * `\b0` turns bold off for the run, and a style that says bold is overridden by it.
   */
  format(style: number | undefined, own: CharProps): RunFormat {
    const chain = this.paragraphChain(style);
    const pick = <K extends keyof CharProps>(name: K): CharProps[K] | undefined =>
      (own[name] as CharProps[K] | undefined) ?? (this.charOf(chain, name) as CharProps[K] | undefined);
    const fontIndex = pick('font') ?? this.defaultFont;
    const font = fontIndex === undefined ? undefined : this.fonts.get(fontIndex);
    const half = pick('size');
    const colourIndex = pick('colour');
    const colour = colourIndex === undefined ? undefined : this.colours[colourIndex];
    return {
      bold: pick('bold') ?? false,
      italic: pick('italic') ?? false,
      underline: pick('underline') ?? false,
      ...(font !== undefined ? { font } : {}),
      ...(half !== undefined && half > 0 ? { size: half / 2 } : {}),
      ...(colour !== undefined ? { colour } : {}),
    };
  }

  /** A heading's level from 1, or undefined for a paragraph that is not a heading. */
  headingLevel(style: number | undefined, own: ParaProps): number | undefined {
    const chain = this.paragraphChain(style);
    const outline = own.outlineLevel ?? (this.paraOf(chain, 'outlineLevel') as number | undefined);
    if (outline !== undefined) return outline >= 0 && outline <= 8 ? outline + 1 : undefined;
    // A built-in heading style whose name says its level ("Heading 1" to "Heading 9").
    for (const s of chain) {
      const match = /^heading ([1-9])$/i.exec(s.name);
      if (match) return Number(match[1]);
    }
    return undefined;
  }

  /** What a paragraph is in a list: its level and whether it is numbered, or undefined. */
  listItem(style: number | undefined, own: ParaProps): { readonly level: number; readonly ordered: boolean } | undefined {
    const chain = this.paragraphChain(style);
    const listId = own.listId ?? (this.paraOf(chain, 'listId') as number | undefined);
    if (listId !== undefined && listId > 0) {
      const level = own.listLevel ?? (this.paraOf(chain, 'listLevel') as number | undefined) ?? 0;
      return { level: Math.max(0, Math.min(level, 8)), ordered: this.ordered(listId, Math.max(0, level)) };
    }
    const legacy = own.legacy ?? (this.paraOf(chain, 'legacy') as ParaProps['legacy']);
    return legacy;
  }

  /** A bounded twip measurement: a negative or absurd value is undefined, never a crash. */
  static twips(value: number | undefined, min = 0): number | undefined {
    return value !== undefined && Number.isInteger(value) && value >= min && value <= MAX_TWIPS ? value : undefined;
  }

  /**
   * A picture's display size in points. `\picwgoalN` and `\pichgoalN` are twips (the size the
   * file wants), `\picwN` and `\pichN` are hundredths of a millimetre (the picture's own size),
   * and `\picscalexN` and `\picscaleyN` are percentages of it.
   */
  static pictureSize(shape: {
    readonly goalWidth: number | undefined; readonly goalHeight: number | undefined;
    readonly width: number | undefined; readonly height: number | undefined;
    readonly scaleX: number | undefined; readonly scaleY: number | undefined;
  }): Size {
    const side = (goal: number | undefined, own: number | undefined, scale: number | undefined): number => {
      const points = goal !== undefined ? goal / 20 : own !== undefined ? (own * 72) / 2540 : 0;
      const scaled = points * ((scale ?? 100) / 100);
      return Number.isFinite(scaled) && scaled >= 0 && scaled <= MAX_POINTS ? scaled : 0;
    };
    return { width: side(shape.goalWidth, shape.width, shape.scaleX), height: side(shape.goalHeight, shape.height, shape.scaleY) };
  }
}

/** Whether two runs carry the same control words, so their text can be one run. */
export function sameCharProps(a: CharProps, b: CharProps): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.underline === b.underline
    && a.font === b.font && a.size === b.size && a.colour === b.colour;
}
