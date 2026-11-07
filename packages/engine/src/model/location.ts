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

export type Location =
  | PageLocation | LineLocation | UnderHeadingLocation | StartOfDocumentLocation | HeaderLocation | FooterLocation
  | TableRowLocation | AreaLocation | SvgElementLocation | WholeFileLocation | SectionLocation;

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
  }
}
