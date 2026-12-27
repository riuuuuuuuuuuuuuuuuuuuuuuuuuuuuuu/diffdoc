// The names an XLSX reader needs (Stage 14 Part C, the plan's Part C and section 6.1).
//
// The reader asks the package for the kinds of part read.ts names and nothing else: the workbook,
// the workbook's own relationships, the shared-string table, the styles, the sheet parts the
// relationships name, the document properties (through the package's own relationships), the
// theme part the workbook's relationships name, for its colours only (the owner's answer of
// 2026-12-24, 14.57), and the relationships of each external link part the workbook lists, for the
// linked file's name only (14.69, links.ts), with the link part itself only when its relationships
// name more than one path, for its `<externalBook>`'s `r:id` only (its cached values are never kept).
// Every other part (a macro, an embedded object, a control, a drawing, the calculation chain,
// `docProps/app.xml`) is never unpacked.
//
// Elements are matched by their local name, never by their namespace, so a Strict Open XML file
// (which uses the `purl.oclc.org/ooxml` namespaces) is read like a Transitional one. The two places
// where the namespace matters are the ones below: the relationship type of a sheet part (and of
// the theme part) and the `r:id` that ties a sheet to its relationship.

import type { Tag } from '../xml.ts';

/** The workbook part, the part the front desk (intake/spreadsheets.ts) tells an XLSX package by. */
export const WORKBOOK = 'xl/workbook.xml';
/** The shared-string table: every string a cell can point at by index. */
export const SHARED_STRINGS = 'xl/sharedStrings.xml';
/** The style tables: number formats, fonts, fills, borders and the cell styles that use them. */
export const STYLES = 'xl/styles.xml';

/** The relationships namespace, as Transitional and as Strict Open XML write it. */
const RELATIONSHIP_NAMESPACES = [
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  'http://purl.oclc.org/ooxml/officeDocument/relationships',
] as const;

/** The relationship types that name the workbook's theme part, in both namespaces (14.57). */
export const THEME_TYPES: readonly string[] = RELATIONSHIP_NAMESPACES.map((ns) => `${ns}/theme`);

/** The relationship types that name a sheet part with cells, in both namespaces. */
export const WORKSHEET_TYPES: readonly string[] = RELATIONSHIP_NAMESPACES.map((ns) => `${ns}/worksheet`);

/** The relationship types by which the workbook names an external link part, in both namespaces (14.69). */
export const EXTERNAL_LINK_TYPES: readonly string[] = RELATIONSHIP_NAMESPACES.map((ns) => `${ns}/externalLink`);

/**
 * The relationship types by which an external link part names the workbook it links to (14.69): the
 * standard one in both namespaces, and Microsoft's own for a path Excel could not find
 * (xlPathMissing, as the real file MissingPathExternal.xlsx writes it), for a workbook in Excel's
 * start-up folder (xlStartup, as XlStartupExternal.xlsx writes it) and for one in its library folder
 * (xlLibrary, which LibreOffice 26.2 reads). A DDE link names no file, and an OLE link names an
 * object (`oleObject`), so neither is a linked workbook.
 */
export const LINK_PATH_TYPES: readonly string[] = [
  ...RELATIONSHIP_NAMESPACES.map((ns) => `${ns}/externalLinkPath`),
  ...['xlPathMissing', 'xlStartup', 'xlLibrary'].map((kind) => `http://schemas.microsoft.com/office/2006/relationships/xlExternalLinkPath/${kind}`),
];

/**
 * The relationship types of a sheet that holds no cells (a chart sheet, a dialog sheet, a macro
 * sheet). Such a sheet is still a sheet of the workbook: it is read as a sheet with no cell, and
 * its part is never unpacked.
 */
export const SHEETS_WITHOUT_CELLS: readonly string[] = RELATIONSHIP_NAMESPACES.flatMap((ns) =>
  [`${ns}/chartsheet`, `${ns}/dialogsheet`, `${ns}/macrosheet`]);

/**
 * An attribute's value by its local name, whatever namespace it is in. An attribute written without
 * a prefix is found by its own name (the common case, and the cheap one); a prefixed one is found
 * by walking the element's attributes, which is what the Strict rule needs.
 */
export function attr(tag: Tag, local: string): string | undefined {
  const attributes = tag.attributes;
  const direct = attributes[local];
  if (direct !== undefined) return direct.value;
  for (const key in attributes) {
    const a = attributes[key];
    if (a !== undefined && a.local === local) return a.value;
  }
  return undefined;
}

/**
 * The `r:id` of a sheet: the attribute in either relationships namespace, or one written without a
 * namespace at all. Never the `id` attribute of an element that carries both.
 */
export function relationshipId(tag: Tag): string | undefined {
  let plain: string | undefined;
  for (const a of Object.values(tag.attributes)) {
    if (a.local !== 'id') continue;
    if ((RELATIONSHIP_NAMESPACES as readonly string[]).includes(a.uri)) return a.value;
    if (a.uri === '') plain ??= a.value;
  }
  return plain;
}

/**
 * The path of local names, by depth, for a streaming parse: `open` and `close` feed it every
 * element, and `parentOf(depth)` says what the element at `depth` sits in. Depth 1 is the root.
 */
export interface Path {
  open(tag: Tag, depth: number): void;
  close(tag: Tag, depth: number): void;
  /** The local name of the parent of the element at `depth`, or undefined for the root. */
  parentOf(depth: number): string | undefined;
}

export function path(): Path {
  const names: string[] = [];
  return {
    open(tag, depth) { names[depth - 1] = tag.local; names.length = depth; },
    close(_tag, depth) { names.length = depth - 1; },
    parentOf(depth) { return names[depth - 2]; },
  };
}
