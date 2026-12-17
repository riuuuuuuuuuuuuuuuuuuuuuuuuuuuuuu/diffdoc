// Test helpers: build ODS files (and broken ones) by hand. Used by tests only.
//
// The parts are the ones an ODF package holds: `mimetype` first and stored, META-INF/manifest.xml,
// content.xml, styles.xml and meta.xml. The zip itself is written by the Word reader's own test
// helper (readers/docx/fixture.ts) and the namespaces are the ODT fixture's, so the fixtures
// cannot disagree.

import { buildZip, type FixtureEntry } from '../docx/fixture.ts';
import { NS } from '../odt/fixture.ts';

export type { FixtureEntry };

/** The namespaces of an ODS part: the ODT fixture's and the data-style one (ODF 1.2, 16.27). */
export const NS_ODS = `${NS} xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0"`;

export const ODS_TYPE = 'application/vnd.oasis.opendocument.spreadsheet';

export interface OdsTable {
  readonly name: string;
  /** The inside of `<table:table>`: its columns and its rows. */
  readonly rows: string;
}

export interface OdsParts {
  /** The sheets, in file order. The default is one sheet with no row. */
  readonly tables?: readonly OdsTable[];
  /** The inside of office:automatic-styles in content.xml. */
  readonly contentStyles?: string;
  /** A whole content.xml, when a test writes one itself. */
  readonly contentXml?: string;
  /** The inside of office:styles in styles.xml. */
  readonly namedStyles?: string;
  /** The inside of office:automatic-styles in styles.xml. */
  readonly styleAutomatic?: string;
  /** A whole styles.xml, when a test writes one itself. */
  readonly stylesXml?: string;
  /** Leave styles.xml out of the package. */
  readonly noStyles?: boolean;
  /** The inside of office:meta. */
  readonly meta?: string;
  /** A whole meta.xml, when a test writes one itself. */
  readonly metaXml?: string;
  /** Leave meta.xml out of the package. */
  readonly noMeta?: boolean;
  /** A whole META-INF/manifest.xml, when a test writes one itself (an encrypted package's manifest). */
  readonly manifestXml?: string;
  /** Leave META-INF/manifest.xml out of the package. */
  readonly noManifest?: boolean;
  /** The mimetype part's content. */
  readonly mimetype?: string;
  /** Leave the mimetype part out of the package. */
  readonly noMimetype?: boolean;
  /** Extra entries, added after the usual ones: a macro, a script, an object, a picture, the settings. */
  readonly extra?: readonly FixtureEntry[];
  /** Stores every part instead of deflating it. */
  readonly stored?: boolean;
  /** Lies about a part's unpacked size (a zip bomb). */
  readonly declaredSize?: number;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const DEFAULT_MANIFEST = '<?xml version="1.0" encoding="UTF-8"?>'
  + '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
  + `<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${ODS_TYPE}"/>`
  + '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>'
  + '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>'
  + '<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>'
  + '</manifest:manifest>';

const contentPart = (parts: OdsParts) => parts.contentXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS_ODS} office:version="1.2">
 <office:automatic-styles>${parts.contentStyles ?? ''}</office:automatic-styles>
 <office:body><office:spreadsheet>${(parts.tables ?? [{ name: 'Sheet1', rows: '' }])
    .map((table) => `<table:table table:name="${escape(table.name)}">${table.rows}</table:table>`).join('')}</office:spreadsheet></office:body>
</office:document-content>`;

const stylesPart = (parts: OdsParts) => parts.stylesXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS_ODS} office:version="1.2">
 <office:styles>${parts.namedStyles ?? ''}</office:styles>
 <office:automatic-styles>${parts.styleAutomatic ?? ''}</office:automatic-styles>
 <office:master-styles/>
</office:document-styles>`;

const metaPart = (parts: OdsParts) => parts.metaXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS_ODS} office:version="1.2">
 <office:meta>${parts.meta ?? ''}</office:meta>
</office:document-meta>`;

/** A small, valid OpenDocument Spreadsheet file. */
export function buildOds(parts: OdsParts = {}): Uint8Array {
  const method = parts.stored ? 0 : 8;
  const entry = (name: string, data: Uint8Array | string, force?: 0 | 8): FixtureEntry => ({
    name, data, method: force ?? method,
    ...(parts.declaredSize !== undefined ? { declaredSize: parts.declaredSize } : {}),
  });
  const rest: FixtureEntry[] = [
    ...(parts.noManifest ? [] : [entry('META-INF/manifest.xml', parts.manifestXml ?? DEFAULT_MANIFEST)]),
    entry('content.xml', contentPart(parts)),
    ...(parts.noStyles ? [] : [entry('styles.xml', stylesPart(parts))]),
    ...(parts.noMeta ? [] : [entry('meta.xml', metaPart(parts))]),
    ...(parts.extra ?? []),
  ];
  // `mimetype` is always first and stored, as an ODF package requires; the other parts may come
  // in any order.
  return buildZip([...(parts.noMimetype ? [] : [entry('mimetype', parts.mimetype ?? ODS_TYPE, 0)]), ...rest]);
}

/** One `<table:table-row>` around its cells, repeated `repeat` times when that is given. */
export const row = (cells: string, repeat?: number) =>
  `<table:table-row${repeat === undefined ? '' : ` table:number-rows-repeated="${repeat}"`}>${cells}</table:table-row>`;

/** One `<table:table-cell>` with the attributes given and the content given. */
export const cell = (attributes = '', content = '') =>
  `<table:table-cell${attributes === '' ? '' : ` ${attributes}`}>${content}</table:table-cell>`;

/** One `<table:covered-table-cell>`: a cell covered by a merged range. */
export const covered = (attributes = '', content = '') =>
  `<table:covered-table-cell${attributes === '' ? '' : ` ${attributes}`}>${content}</table:covered-table-cell>`;

/** The shown text of a cell: one paragraph, or several (the lines of the cell). */
export const shown = (...lines: readonly string[]) => lines.map((line) => `<text:p>${line}</text:p>`).join('');
