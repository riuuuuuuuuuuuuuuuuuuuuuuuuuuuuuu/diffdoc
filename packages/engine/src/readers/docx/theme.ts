// word/theme/theme1.xml: the typefaces behind theme fonts (Stage 4 decision
// 53). A run that says "minorHAnsi" uses the theme's minor Latin typeface,
// so a run naming that typeface directly looks the same and is no change.

import { parsePart } from './xml.ts';
import type { Package } from './package.ts';

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

export interface ThemeFonts {
  /** The Latin typeface of the major (headings) and minor (body) fonts. */
  readonly major?: string;
  readonly minor?: string;
}

export function readTheme(pkg: Package, part: string | undefined): ThemeFonts {
  if (!part || !pkg.has(part)) return {};
  let current: 'major' | 'minor' | undefined;
  const fonts: { major?: string; minor?: string } = {};
  parsePart(pkg, part, {
    open(tag) {
      if (tag.uri !== A) return;
      if (tag.local === 'majorFont') current = 'major';
      else if (tag.local === 'minorFont') current = 'minor';
      else if (tag.local === 'latin' && current && fonts[current] === undefined) {
        const typeface = tag.attributes['typeface']?.value;
        if (typeface) fonts[current] = typeface;
      }
    },
    close(tag) {
      if (tag.uri === A && (tag.local === 'majorFont' || tag.local === 'minorFont')) current = undefined;
    },
  });
  return fonts;
}

/**
 * The typeface for a theme font slot ("minorHAnsi", "majorAscii"...). The
 * Latin slots (ascii, hAnsi) are the ones used as "the font". Without a theme
 * part, the slot name itself.
 */
export function themeTypeface(theme: ThemeFonts, slot: string): string {
  const match = /^(major|minor)/.exec(slot);
  return (match ? theme[match[1] as 'major' | 'minor'] : undefined) ?? slot;
}
