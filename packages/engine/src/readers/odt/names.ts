// OpenDocument names (ODF 1.2): the namespaces every producer writes, and the lengths ODF uses.
//
// The element and attribute names used here were read from the ODF 1.2 specification, Part 1
// (docs.oasis-open.org/office/v1.2/os/OpenDocument-v1.2-os-part1.html), section by section:
// text:h 5.1.2, text:p 5.1.3, text:soft-page-break 5.6, text:list 5.3.1, text:note 6.3.2,
// text:span 6.1.7, text:page-number and text:page-count 7.5.18, table:table 9.1.2,
// table:covered-table-cell 9.1.5, draw:frame 10.4.2, draw:image 10.4.3, style:master-page 16.9,
// style:header 16.10, style:footer 16.11, style:header-left 16.12, style:footer-left 16.13,
// style:page-layout-properties 16.5, meta:document-statistic 4.3.2.18 and meta:page-count 19.332.

import type { Tag } from '../docx/xml.ts';
import { attribute } from '../docx/xml.ts';

export { attribute };
export type { Tag };

export const OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
export const TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
export const TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
export const DRAW = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
export const STYLE = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0';
export const FO = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0';
export const SVG = 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0';
export const XLINK = 'http://www.w3.org/1999/xlink';
export const DC = 'http://purl.org/dc/elements/1.1/';
export const META = 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0';

/** Points in one unit of an ODF length. */
const POINTS: Readonly<Record<string, number>> = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pc: 12, px: 0.75 };
/** Beyond any real page (22 in is 31,680 twips), so an absurd value is rejected, not kept. */
const MAX_TWIPS = 1_000_000;

/** A length in points. Undefined when it is missing, not a length, or negative. */
export function lengthPoints(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const match = /^\s*([0-9]+(?:\.[0-9]+)?)\s*([a-z]+)\s*$/i.exec(raw);
  if (!match) return undefined;
  const unit = POINTS[match[2]!.toLowerCase()];
  const value = Number(match[1]);
  if (unit === undefined || !Number.isFinite(value)) return undefined;
  return value * unit;
}

/**
 * A bounded twip measurement (1/1440 inch), rounded to a whole twip. A missing, non-numeric,
 * negative or absurd value becomes undefined, never a crash. An A4 page written as 21cm by
 * 29.7cm reads as 11906 by 16838 twips, the same numbers a Word file writes.
 */
export function lengthTwips(raw: string | undefined, min = 0): number | undefined {
  const points = lengthPoints(raw);
  if (points === undefined) return undefined;
  const twips = Math.round(points * 20);
  return twips >= min && twips <= MAX_TWIPS ? twips : undefined;
}
