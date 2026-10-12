// word/styles.xml: what a paragraph's style says about it. Styles inherit
// through w:basedOn; chains are followed without recursion and cut off at
// MAX_CHAIN steps, so a looping or hostile chain cannot hang the reader.

import { parsePart, type Tag } from './xml.ts';
import type { Package } from './package.ts';
import { isW, toggle, wAttr } from './names.ts';
import { RunPropsReader, type RunProps } from './format.ts';

const MAX_CHAIN = 32;

export interface ParagraphProps {
  /** 0 to 8 from w:outlineLvl; 9 means body text. */
  readonly outlineLevel?: number;
  readonly pageBreakBefore?: boolean;
  /** w:numPr: the list the paragraph belongs to. "0" means no list. */
  readonly numId?: string;
  /** w:numPr: the list level, from 0. */
  readonly listLevel?: number;
}

export interface Style {
  readonly id: string;
  readonly type: string;
  readonly name?: string;
  readonly basedOn?: string;
  readonly paragraph: ParagraphProps;
  /** The run formatting the style sets (w:rPr). */
  readonly run: RunProps;
}

export interface Styles {
  readonly byId: ReadonlyMap<string, Style>;
  /** The style a paragraph without w:pStyle uses. */
  readonly defaultParagraph?: string;
  /** Document defaults for runs (w:docDefaults/w:rPrDefault). */
  readonly defaults: RunProps;
}

export const NO_STYLES: Styles = { byId: new Map(), defaults: {} };

/** Paragraph properties inside a w:pPr element, as its children arrive. */
export class ParagraphPropsReader {
  outlineLevel: number | undefined;
  pageBreakBefore: boolean | undefined;
  numId: string | undefined;
  listLevel: number | undefined;
  open(tag: Tag): void {
    if (!isW(tag)) return;
    if (tag.local === 'numId') {
      this.numId = wAttr(tag, 'val');
    } else if (tag.local === 'ilvl') {
      const level = Number(wAttr(tag, 'val'));
      if (Number.isInteger(level) && level >= 0) this.listLevel = level;
    } else if (tag.local === 'outlineLvl') {
      const level = Number(wAttr(tag, 'val'));
      if (Number.isInteger(level)) this.outlineLevel = level;
    } else if (tag.local === 'pageBreakBefore') {
      this.pageBreakBefore = toggle(tag);
    }
  }
  props(): ParagraphProps {
    return {
      ...(this.outlineLevel !== undefined ? { outlineLevel: this.outlineLevel } : {}),
      ...(this.pageBreakBefore !== undefined ? { pageBreakBefore: this.pageBreakBefore } : {}),
      ...(this.numId !== undefined ? { numId: this.numId } : {}),
      ...(this.listLevel !== undefined ? { listLevel: this.listLevel } : {}),
    };
  }
}

export function readStyles(pkg: Package, part: string | undefined): Styles {
  if (!part || !pkg.has(part)) return NO_STYLES;
  const byId = new Map<string, Style>();
  let defaultParagraph: string | undefined;
  let current: { id: string; type: string; name?: string; basedOn?: string; pPr?: ParagraphPropsReader; rPr?: RunPropsReader } | undefined;
  let inPPr = 0;
  let inRPr = 0;
  let inDefaults = false;
  const defaults = new RunPropsReader();
  let skip = 0;
  parsePart(pkg, part, {
    open(tag, d) {
      if (skip) { skip++; return; }
      if (!isW(tag)) return;
      if (tag.local === 'rPrDefault') { inDefaults = true; return; }
      if (inDefaults && tag.local === 'rPr' && !inRPr) { inRPr = d; return; }
      if (inDefaults && inRPr) { if (tag.local === 'rPrChange') skip = 1; else defaults.open(tag); return; }
      if (tag.local === 'style' && !current) {
        current = { id: wAttr(tag, 'styleId') ?? '', type: wAttr(tag, 'type') ?? 'paragraph' };
        if (current.type === 'paragraph' && ['1', 'true', 'on'].includes(wAttr(tag, 'default') ?? '')) defaultParagraph = current.id;
      } else if (current && tag.local === 'name') {
        const name = wAttr(tag, 'val');
        if (name !== undefined) current.name = name;
      } else if (current && tag.local === 'basedOn') {
        const based = wAttr(tag, 'val');
        if (based !== undefined) current.basedOn = based;
      } else if (current && tag.local === 'pPr' && !inPPr) {
        inPPr = d;
        current.pPr = new ParagraphPropsReader();
      } else if (current && inPPr) {
        if (tag.local === 'pPrChange' || tag.local === 'rPr') { skip = 1; return; }
        current.pPr?.open(tag);
      } else if (current && tag.local === 'rPr' && !inRPr) {
        inRPr = d;
        current.rPr = new RunPropsReader();
      } else if (current && inRPr) {
        if (tag.local === 'rPrChange') { skip = 1; return; }
        current.rPr?.open(tag);
      }
    },
    close(tag, d) {
      if (skip) { skip--; return; }
      if (inPPr === d) inPPr = 0;
      if (inRPr === d) inRPr = 0;
      if (isW(tag) && tag.local === 'rPrDefault') inDefaults = false;
      if (current && isW(tag) && tag.local === 'style') {
        const { pPr, rPr, ...rest } = current;
        byId.set(current.id, { ...rest, paragraph: pPr?.props() ?? {}, run: rPr?.result() ?? {} });
        current = undefined;
      }
    },
  });
  return { byId, defaults: defaults.result(), ...(defaultParagraph !== undefined ? { defaultParagraph } : {}) };
}

/** A style and the styles it is based on, nearest first. */
export function chain(styles: Styles, id: string | undefined): Style[] {
  const out: Style[] = [];
  const seen = new Set<string>();
  for (let at = id; at !== undefined && !seen.has(at) && out.length < MAX_CHAIN;) {
    seen.add(at);
    const style = styles.byId.get(at);
    if (!style) break;
    out.push(style);
    at = style.basedOn;
  }
  return out;
}

/** The first value a paragraph's own properties or its style chain give for one property. */
export function paragraphProp<K extends keyof ParagraphProps>(
  styles: Styles, own: ParagraphProps, styleId: string | undefined, key: K,
): ParagraphProps[K] | undefined {
  if (own[key] !== undefined) return own[key];
  for (const style of chain(styles, styleId ?? styles.defaultParagraph)) if (style.paragraph[key] !== undefined) return style.paragraph[key];
  return undefined;
}

/** A heading's level from 1, or undefined for a paragraph that is not a heading. */
export function headingLevel(styles: Styles, own: ParagraphProps, styleId: string | undefined): number | undefined {
  const outline = paragraphProp(styles, own, styleId, 'outlineLevel');
  if (outline !== undefined) return outline >= 0 && outline <= 8 ? outline + 1 : undefined;
  // Built-in heading styles without an outline level ("heading 1" ... "heading 9").
  for (const style of chain(styles, styleId ?? styles.defaultParagraph)) {
    const match = /^heading ([1-9])$/i.exec(style.name ?? '');
    if (match) return Number(match[1]);
  }
  return undefined;
}
