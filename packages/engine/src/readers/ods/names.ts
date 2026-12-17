// The names an ODS reader needs (Stage 14 Part D, docs/STAGE14_PLAN.md, the plan's Part D and
// section 6.2).
//
// The reader asks the package for five parts and nothing else: `META-INF/manifest.xml` (only to
// see whether the package says it is encrypted), `mimetype`, `content.xml`, `styles.xml` and
// `meta.xml`. Every other part (a macro under `Basic/`, a script under `Scripts/`, an embedded
// object's replacement under `ObjectReplacements/`, a picture under `Pictures/`, a thumbnail,
// `settings.xml`) is never unpacked.
//
// The element and attribute names used here were read from the ODF 1.2 specification, Part 1
// (docs.oasis-open.org/office/v1.2/os/OpenDocument-v1.2-os-part1.html): table:table 9.1.2,
// table:table-row 9.1.3 and its number-rows-repeated 19.677, table:table-cell 9.1.4 and its
// number-columns-repeated 19.675.3, table:covered-table-cell 9.1.5, office:value-type 19.385 and
// its Table 14 (the value attribute of each type), table:formula 19.642, style:style 16.2,
// style:table-cell-properties 16.17, style:text-properties 16.16, style:paragraph-properties 16.14,
// style:map 16.3, and the data styles of 16.27.
//
// The default cell styles of 14.45 are read from the same specification: table:table-column 9.1.6
// (usable in table:table 9.1.2, table:table-column-group 9.1.10, table:table-header-columns 9.1.11
// and table:table-columns 9.1.12) and its number-columns-repeated 19.675.4, and
// table:default-cell-style-name 19.615 on a column and on a row ("Cells defined by a
// <table:table-cell> element that do not have a table:style-name attribute value use the specified
// default cell style. If an individual cell has a default style specified by a
// table:default-cell-style-name attribute on a <table:table-column> element and by a
// style:default-cell-style-name on a <table:table-row> element, the default style specified by the
// <table:table-row> element shall be applied to the cell and the default style specified by the
// <table:table-column element shall be ignored"), with table:style-name 19.726.13 ("If a cell does
// not have a cell style assigned, then the table:default-cell-style-name attribute of the table row
// specifies the cell style. If that does not exist, the table:default-cell-style-name attribute of
// the table column specifies the cell style").

import { DRAW, FO, OFFICE, STYLE, TABLE, TEXT, attribute, type Tag } from '../odt/names.ts';

export { attribute, DRAW, FO, OFFICE, STYLE, TABLE, TEXT };
export type { Tag };

/** The data-style namespace (ODF 1.2, 16.27): the number formats a cell's style names. */
export const NUMBER = 'urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0';

/** The part that says what the package is; it is the package's first entry and is stored. */
export const MIMETYPE = 'mimetype';
/** The package's index, the one part that can be read before any other (the password check). */
export const MANIFEST = 'META-INF/manifest.xml';
/** The tables, the rows and the cells, and the automatic styles they use. */
export const CONTENT = 'content.xml';
/** The named styles and the data styles they name. */
export const STYLES = 'styles.xml';
/** The document properties. */
export const META = 'meta.xml';

/** The namespace declarations saxes puts among an element's attributes. */
export const XMLNS = 'http://www.w3.org/2000/xmlns/';
