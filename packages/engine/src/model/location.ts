// Location forms, SPEC.md section 5. Each form is a small record; formatLocation
// writes it exactly as section 5 does ("Page 4", "Area 3 · top right", ...).

import type { LocationKind } from './catalogue.ts';

/** SPEC 3.8: the three-by-three grid used to name area positions. */
export const AREA_POSITIONS = [
  'top left', 'top centre', 'top right',
  'middle left', 'centre', 'middle right',
  'bottom left', 'bottom centre', 'bottom right',
] as const;
export type AreaPosition = (typeof AREA_POSITIONS)[number];

/** One step of an SVG element path, for example `path (2nd)` or `g#logo`. */
export interface SvgPathStep {
  readonly tag: string;
  readonly id?: string;
  /** Position among siblings with the same tag, counted from 1. */
  readonly ordinal?: number;
}

export interface PageLocation { readonly kind: 'page'; readonly page: number }
export interface LineLocation { readonly kind: 'line'; readonly line: number }
/** Word, when the page is not known: the nearest heading above. */
export interface UnderHeadingLocation { readonly kind: 'underHeading'; readonly heading: string }
/** Word, when the page is not known and no heading is above (SPEC Stage 4 decision 39, extending section 5). */
export interface StartOfDocumentLocation { readonly kind: 'startOfDocument' }
/** "Header, page 4", or plain "Header" when the page is not known. */
export interface HeaderLocation { readonly kind: 'header'; readonly page?: number }
export interface FooterLocation { readonly kind: 'footer'; readonly page?: number }
export interface TableRowLocation { readonly kind: 'tableRow'; readonly table: number; readonly row: number }
export interface AreaLocation { readonly kind: 'area'; readonly area: number; readonly position: AreaPosition }
export interface SvgElementLocation { readonly kind: 'svgElement'; readonly path: readonly [SvgPathStep, ...SvgPathStep[]] }
export interface WholeFileLocation { readonly kind: 'wholeFile' }
/** A Word section, counted from 1 (Stage 6 Part H, SPEC decision 150). */
export interface SectionLocation { readonly kind: 'section'; readonly section: number }
/**
 * A place in a spreadsheet (Stage 14 Part B, the owner's answer of 2026-12-16 to 14.4): the sheet's
 * name, which is what the user sees in its tab, and the cell's A1 address. A row, a column or the
 * sheet itself is the same form with only the part that names it (`Sheet "Sales", row 12`,
 * `Sheet "Sales", column C`, `Sheet "Sales"`). When two sheets of one file share a name, the
 * second one carries its position among them: `Sheet "Sales" (2nd)`. A CSV or a TSV has no sheet:
 * its one sheet's name is empty, and a place in it names none (`Cell B7`, `Row 12`, `Column C`;
 * the owner's answer of 2026-12-27, 14.74).
 */
export interface CellLocation {
  readonly kind: 'cell';
  readonly sheet: string;
  /** Position among the sheets of the file that share this name, counted from 1. Written only when it is not 1. */
  readonly ordinal?: number;
  /** 1-based row. Absent for a column and for the sheet itself. */
  readonly row?: number;
  /** 1-based column. Absent for a row and for the sheet itself. */
  readonly column?: number;
}

export type Location =
  | PageLocation | LineLocation | UnderHeadingLocation | StartOfDocumentLocation | HeaderLocation | FooterLocation
  | TableRowLocation | AreaLocation | SvgElementLocation | WholeFileLocation | SectionLocation | CellLocation;

/** The location shape for one kind. */
export type LocationOfKind<K extends LocationKind> = Extract<Location, { kind: K }>;

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

function svgStep(step: SvgPathStep): string {
  const base = step.id ? `${step.tag}#${step.id}` : step.tag;
  return step.ordinal ? `${base} (${ordinal(step.ordinal)})` : base;
}

/**
 * A column's letters in the A1 form every spreadsheet program writes (Stage 14 Part B, 14.4):
 * 1 is A, 26 is Z, 27 is AA, 703 is AAA.
 */
export function columnLetters(column: number): string {
  let letters = '';
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** Write a location in the SPEC section 5 form. */
export function formatLocation(location: Location): string {
  switch (location.kind) {
    case 'page': return `Page ${location.page}`;
    case 'line': return `Line ${location.line}`;
    case 'underHeading': return `Under "${location.heading}"`;
    case 'startOfDocument': return 'Start of document';
    case 'header': return location.page === undefined ? 'Header' : `Header, page ${location.page}`;
    case 'footer': return location.page === undefined ? 'Footer' : `Footer, page ${location.page}`;
    case 'tableRow': return `Table ${location.table}, row ${location.row}`;
    case 'area': return `Area ${location.area} · ${location.position}`;
    case 'svgElement': return location.path.map(svgStep).join(' › ');
    case 'wholeFile': return 'Whole file';
    case 'section': return `Section ${location.section}`;
    case 'cell': {
      // A CSV or a TSV has no sheet, so its one sheet has no name and the place names none (the
      // owner's answer of 2026-12-27, 14.74). The sheet itself keeps the form below.
      if (location.sheet === '') {
        if (location.row !== undefined && location.column !== undefined) return `Cell ${columnLetters(location.column)}${location.row}`;
        if (location.row !== undefined) return `Row ${location.row}`;
        if (location.column !== undefined) return `Column ${columnLetters(location.column)}`;
      }
      const sheet =`Sheet "${location.sheet}"${location.ordinal !== undefined && location.ordinal > 1 ? ` (${ordinal(location.ordinal)})` : ''}`;
      if (location.row !== undefined && location.column !== undefined) return `${sheet}, cell ${columnLetters(location.column)}${location.row}`;
      if (location.row !== undefined) return `${sheet}, row ${location.row}`;
      if (location.column !== undefined) return `${sheet}, column ${columnLetters(location.column)}`;
      return sheet;
    }
  }
}
