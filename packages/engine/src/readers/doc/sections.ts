// The sections of a Word 97-2003 file and the stories of its headers and footers ([MS-DOC]
// 2.8.26 PlcfSed, 2.9.245 Sepx, 2.8.22 Plcfhdd, 2.3.3 Headers and 2.6.4 Section Properties).
//
// A PlcfSed gives the character position where each section of the main document begins, and a
// Sed for each one that points at a Sepx in the `WordDocument` stream: the section's page size,
// orientation, margins and whether it has a first page of its own.
//
// The header document ([MS-DOC] 2.3.3) is a run of stories. Its first six are the footnote and
// endnote separators; after them every section has six stories, in this order: the even page
// header, the odd page header, the even page footer, the odd page footer, the first page header
// and the first page footer. An empty story means the section has none of that kind, and uses
// the previous section's.

import type { SectionLayout } from '../../model/document.ts';
import { damaged } from '../refusal.ts';
import { SPRM, lastPrl, operand16Signed, operand8, readGrpprl, type Prl } from './sprm.ts';

/** One section: where it starts in the main document, and its page setup. */
export interface DocSection {
  readonly cpFirst: number;
  /** The character position just past the section's last character. */
  readonly cpLim: number;
  readonly layout: SectionLayout;
  /** sprmSFTitlePage: the section's first page has its own header and footer ([MS-DOC] 2.6.4). */
  readonly titlePage: boolean;
  /**
   * sprmSBkc: the kind of break that terminates the section, as the SBkcOperand value
   * ([MS-DOC] 2.9.235 SBkcOperand): 0 continuous, 1 new column, 2 new page, 3 even page, 4 odd page. Absent
   * when the section says nothing, which is a new page.
   */
  readonly breakKind: number | undefined;
}

/** The six header and footer stories of one section ([MS-DOC] 2.3.3). */
export const STORY_SLOTS = ['evenHeader', 'oddHeader', 'evenFooter', 'oddFooter', 'firstHeader', 'firstFooter'] as const;

/** The six stories before them: the footnote and endnote separators, which are never compared. */
export const SEPARATOR_STORIES = 6;

/** The page setup a section's Sepx gives; every value is bounded, an absurd one is left out. */
function layoutOf(prls: readonly Prl[]): SectionLayout {
  const number = (sprm: number, limit = 1_000_000): number | undefined => {
    const value = lastPrl(prls, sprm);
    if (!value) return undefined;
    const signed = operand16Signed(value);
    return signed !== undefined && signed >= 0 && signed <= limit ? signed : undefined;
  };
  const orientation = lastPrl(prls, SPRM.sBOrientation);
  const orient = operand8(orientation ?? { sprm: 0, operand: new Uint8Array(0), at: 0 });
  return {
    width: number(SPRM.sXaPage),
    height: number(SPRM.sYaPage),
    orient: orient === 1 ? 'portrait' : orient === 2 ? 'landscape' : undefined,
    marginTop: number(SPRM.sDyaTop),
    marginRight: number(SPRM.sDxaRight),
    marginBottom: number(SPRM.sDyaBottom),
    marginLeft: number(SPRM.sDxaLeft),
  };
}

/** The sections of the main document, in order. A file with no PlcfSed has one default section. */
export function readSections(word: Uint8Array, table: Uint8Array, fc: number, lcb: number, ccpText: number): DocSection[] {
  if (lcb <= 0 || fc + lcb > table.length) {
    return [{ cpFirst: 0, cpLim: ccpText, layout: EMPTY_LAYOUT, titlePage: false, breakKind: undefined }];
  }
  const bytes = table.subarray(fc, fc + lcb);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // A PlcfSed: (n + 1) CPs of 4 bytes and n Sed structures of 12 bytes, so its size is 4 + 16n.
  const count = (lcb - 4) / 16;
  if (!Number.isInteger(count) || count < 1) throw damaged();
  const out: DocSection[] = [];
  for (let k = 0; k < count; k++) {
    const cpFirst = view.getInt32(4 * k, true);
    const cpLim = view.getInt32(4 * (k + 1), true);
    if (cpFirst < 0 || cpLim < cpFirst) throw damaged();
    const sed = 4 * (count + 1) + 12 * k;
    const fcSepx = view.getInt32(sed + 2, true);
    let prls: readonly Prl[] = [];
    if (fcSepx > 0 && fcSepx + 2 <= word.length) {
      const cb = word[fcSepx]! | (word[fcSepx + 1]! << 8);
      const end = fcSepx + 2 + cb;
      if (end > word.length) throw damaged();
      prls = readGrpprl(word.subarray(fcSepx + 2, end));
    }
    const titlePage = lastPrl(prls, SPRM.sFTitlePage);
    const bkc = lastPrl(prls, SPRM.sBkc);
    out.push({
      cpFirst,
      cpLim,
      layout: layoutOf(prls),
      titlePage: titlePage ? (operand8(titlePage) ?? 0) !== 0 : false,
      breakKind: bkc ? operand8(bkc) : undefined,
    });
  }
  return out;
}

const EMPTY_LAYOUT: SectionLayout = {
  width: undefined, height: undefined, orient: undefined,
  marginTop: undefined, marginRight: undefined, marginBottom: undefined, marginLeft: undefined,
};

/**
 * The character positions that bound the stories of the header document ([MS-DOC] 2.8.22).
 *
 * Every CP but the last two begins a story; the second-to-last CP only ends the last story and
 * the last CP is undefined and MUST be ignored. So story `i` runs from `bounds[i]` to
 * `bounds[i + 1]`, and the returned array holds every CP but the ignored last one. The CPs are
 * relative to the start of the header document, which begins at `ccpText + ccpFtn` ([MS-DOC]
 * 2.3.3).
 */
export function readStoryBounds(table: Uint8Array, fc: number, lcb: number, ccpHdd: number): number[] {
  if (ccpHdd <= 0 || lcb <= 0 || fc + lcb > table.length) return [];
  const count = lcb / 4;
  if (!Number.isInteger(count) || count < 3) return [];
  const view = new DataView(table.buffer, table.byteOffset + fc, lcb);
  const bounds: number[] = [];
  for (let k = 0; k < count - 1; k++) {
    const cp = view.getInt32(4 * k, true);
    if (cp < 0 || cp > ccpHdd) throw damaged();
    bounds.push(cp);
  }
  return bounds;
}
