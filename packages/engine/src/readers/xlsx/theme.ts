// The colours of an XLSX file's theme (Stage 14 Part E round 5, the owner's answer of 2026-12-24,
// 14.57: "In an XLSX, a theme colour and an indexed colour are read as the real colour, "#RRGGBB",
// with the tint applied. For this the reader also opens the workbook's theme part, for its colours
// only.").
//
// The theme part is found through the workbook's own relationships (type `.../theme`, in the
// Transitional and the Strict namespace), never by a guessed path, and it is read with the package
// limits and the XML rules of every other part (no DOCTYPE, at most LIMITS.xmlMaxDepth levels,
// damaged when it is not well-formed). Only its colour scheme (`a:themeElements/a:clrScheme`) is
// read: a colour is `a:srgbClr val`, or `a:sysClr lastClr` (the colour the system colour had when
// the file was saved). The fonts, the effects and every other part of the theme are never read.

import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { attr, path } from './names.ts';

/**
 * The colour scheme's twelve colours in the order a colour of a cell style names them by index
 * (ECMA-376 Part 1, 18.8.3, `theme`): 0 lt1, 1 dk1, 2 lt2, 3 dk2, 4 to 9 accent1 to accent6,
 * 10 hlink and 11 folHlink. (The scheme itself writes dk1 before lt1 and dk2 before lt2.)
 */
const THEME_ORDER = [
  'lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink',
] as const;

/** The colours of a theme by index (0 to 11); undefined where the scheme holds no colour the reader can read. */
export type ThemeColours = readonly (string | undefined)[];

/** "#RRGGBB" from a six-digit hexadecimal value, or undefined for anything else. */
const hex = (value: string | undefined): string | undefined =>
  value !== undefined && /^[0-9A-Fa-f]{6}$/.test(value) ? `#${value.toUpperCase()}` : undefined;

/** Read the colour scheme of a theme part. */
export function readTheme(pkg: Package, part: string): ThemeColours {
  const colours = new Map<string, string>();
  const track = path();
  let inScheme = false;
  let slot: string | undefined;
  parsePart(pkg, part, {
    open(tag, depth) {
      track.open(tag, depth);
      const parent = track.parentOf(depth);
      const local = tag.local;
      if (local === 'clrScheme' && parent === 'themeElements') { inScheme = true; return; }
      if (!inScheme) return;
      if (parent === 'clrScheme' && (THEME_ORDER as readonly string[]).includes(local)) { slot = local; return; }
      if (slot === undefined || parent !== slot || colours.has(slot)) return;
      const colour = local === 'srgbClr' ? hex(attr(tag, 'val')) : local === 'sysClr' ? hex(attr(tag, 'lastClr')) : undefined;
      if (colour !== undefined) colours.set(slot, colour);
    },
    close(tag, depth) {
      track.close(tag, depth);
      if (tag.local === 'clrScheme') inScheme = false;
      else if (tag.local === slot) slot = undefined;
    },
  });
  return THEME_ORDER.map((name) => colours.get(name));
}
