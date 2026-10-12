// Run formatting (SPEC 3.2, Stage 4 decision 37): bold, italic, underline,
// font, size and colour, resolved the way Word resolves them.
//
// Order, later winning: document defaults, the paragraph's style (and the
// styles it is based on), the run's character style (and its bases), the
// run's own properties. Bold and italic are toggles: when the paragraph style
// and the character style both set one, they cancel out (ECMA-376 17.7.3);
// the run's own setting is absolute.
//
// Fonts: the Latin font (w:ascii, else w:hAnsi). A theme font
// (w:asciiTheme, w:hAnsiTheme), which Word uses instead of the named one when
// both are given, becomes the theme's real typeface (theme.ts); without a
// theme part it keeps its slot name ("minorHAnsi").

import type { RunFormat } from '../../model/document.ts';
import type { Tag } from './xml.ts';
import { isW, toggle, wAttr } from './names.ts';
import { chain, type Styles } from './styles.ts';
import { themeTypeface, type ThemeFonts } from './theme.ts';

/** Marks a font that is a theme slot, resolved by resolveFormat. */
const THEME = '\u0000theme:';

/** What one w:rPr sets. Absent means "not set here". `colour: 'auto'` sets the automatic colour. */
export interface RunProps {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly font?: string;
  /** Points. */
  readonly size?: number;
  readonly colour?: string;
  readonly characterStyle?: string;
}

/** Reads the children of one w:rPr. */
export class RunPropsReader {
  private props: { -readonly [K in keyof RunProps]?: RunProps[K] } = {};
  open(tag: Tag): void {
    if (!isW(tag)) return;
    const val = wAttr(tag, 'val');
    switch (tag.local) {
      case 'b': this.props.bold = toggle(tag); break;
      case 'i': this.props.italic = toggle(tag); break;
      case 'u': this.props.underline = val !== undefined && val !== 'none'; break;
      case 'rFonts': {
        const theme = wAttr(tag, 'asciiTheme') ?? wAttr(tag, 'hAnsiTheme');
        const font = theme !== undefined ? `${THEME}${theme}` : wAttr(tag, 'ascii') ?? wAttr(tag, 'hAnsi');
        if (font !== undefined) this.props.font = font;
        break;
      }
      case 'sz': {
        const half = Number(val);
        if (Number.isFinite(half) && half > 0) this.props.size = half / 2;
        break;
      }
      case 'color':
        if (val === 'auto') this.props.colour = 'auto';
        else if (val !== undefined && /^[0-9a-f]{6}$/i.test(val)) this.props.colour = `#${val.toUpperCase()}`;
        break;
      case 'rStyle':
        if (val !== undefined) this.props.characterStyle = val;
        break;
      default: break;
    }
  }
  result(): RunProps { return this.props; }
}

/** The nearest value a style chain sets for one property. */
function fromChain<K extends keyof RunProps>(styles: Styles, id: string | undefined, key: K): RunProps[K] | undefined {
  for (const style of chain(styles, id)) if (style.run[key] !== undefined) return style.run[key];
  return undefined;
}

export function resolveFormat(styles: Styles, paragraphStyle: string | undefined, run: RunProps, theme: ThemeFonts = {}): RunFormat {
  const pStyle = paragraphStyle ?? styles.defaultParagraph;
  const cStyle = run.characterStyle;
  const pick = <K extends 'underline' | 'font' | 'size' | 'colour'>(key: K): RunProps[K] | undefined =>
    run[key] ?? fromChain(styles, cStyle, key) ?? fromChain(styles, pStyle, key) ?? styles.defaults[key];
  const toggled = (key: 'bold' | 'italic'): boolean => {
    if (run[key] !== undefined) return run[key];
    const p = fromChain(styles, pStyle, key);
    const c = fromChain(styles, cStyle, key);
    if (p !== undefined && c !== undefined) return p !== c;
    return c ?? p ?? styles.defaults[key] ?? false;
  };
  const picked = pick('font');
  const font = picked?.startsWith(THEME) ? themeTypeface(theme, picked.slice(THEME.length)) : picked;
  const size = pick('size');
  const colour = pick('colour');
  return {
    bold: toggled('bold'),
    italic: toggled('italic'),
    underline: pick('underline') ?? false,
    ...(font !== undefined ? { font } : {}),
    ...(size !== undefined ? { size } : {}),
    ...(colour !== undefined && colour !== 'auto' ? { colour } : {}),
  };
}
