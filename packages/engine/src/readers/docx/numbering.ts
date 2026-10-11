// word/numbering.xml: whether a list level is numbered or bulleted. A
// paragraph's w:numId names a w:num, which points at a w:abstractNum whose
// w:lvl entries carry a w:numFmt; a w:num can override single levels.
// Bullets versus numbers is stored but never reported (Stage 4 decision 43).

import { parsePart } from './xml.ts';
import type { Package } from './package.ts';
import { isW, wAttr } from './names.ts';

export interface Numbering {
  /** True for a numbered level, false for a bullet or an unknown level. */
  ordered(numId: string, level: number): boolean;
}

export const NO_NUMBERING: Numbering = { ordered: () => false };

export function readNumbering(pkg: Package, part: string | undefined): Numbering {
  if (!part || !pkg.has(part)) return NO_NUMBERING;
  const abstractFormats = new Map<string, Map<number, string>>();
  const nums = new Map<string, { abstract?: string; overrides: Map<number, string> }>();
  let abstract: Map<number, string> | undefined;
  let num: { abstract?: string; overrides: Map<number, string> } | undefined;
  let level: number | undefined;
  parsePart(pkg, part, {
    open(tag) {
      if (!isW(tag)) return;
      switch (tag.local) {
        case 'abstractNum':
          abstract = new Map();
          abstractFormats.set(wAttr(tag, 'abstractNumId') ?? '', abstract);
          break;
        case 'num':
          num = { overrides: new Map() };
          nums.set(wAttr(tag, 'numId') ?? '', num);
          break;
        case 'abstractNumId':
          if (num) { const id = wAttr(tag, 'val'); if (id !== undefined) num.abstract = id; }
          break;
        case 'lvl': case 'lvlOverride':
          level = Number(wAttr(tag, 'ilvl'));
          break;
        case 'numFmt': {
          const format = wAttr(tag, 'val');
          if (format === undefined || level === undefined || !Number.isInteger(level)) break;
          if (num) num.overrides.set(level, format);
          else abstract?.set(level, format);
          break;
        }
        default: break;
      }
    },
    close(tag) {
      if (!isW(tag)) return;
      if (tag.local === 'abstractNum') abstract = undefined;
      else if (tag.local === 'num') num = undefined;
      else if (tag.local === 'lvl' || tag.local === 'lvlOverride') level = undefined;
    },
  });
  return {
    ordered(numId, lvl) {
      const n = nums.get(numId);
      const format = n?.overrides.get(lvl) ?? (n?.abstract !== undefined ? abstractFormats.get(n.abstract)?.get(lvl) : undefined);
      return format !== undefined && format !== 'bullet' && format !== 'none';
    },
  };
}
