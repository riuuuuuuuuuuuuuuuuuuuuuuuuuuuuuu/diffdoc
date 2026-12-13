// Test helpers: build OpenDocument Text files (and broken ones) by hand. Used by tests only.
//
// The parts are the ones an ODF package holds: `mimetype` first and stored, META-INF/manifest.xml,
// content.xml, styles.xml, meta.xml and the picture parts. The zip itself is written by the Word
// reader's own test helper (readers/docx/fixture.ts), so the two fixtures cannot disagree.

import { buildZip, type FixtureEntry } from '../docx/fixture.ts';

export type { FixtureEntry };

export const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
  + 'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
  + 'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
  + 'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" '
  + 'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" '
  + 'xmlns:xlink="http://www.w3.org/1999/xlink" '
  + 'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" '
  + 'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" '
  + 'xmlns:dc="http://purl.org/dc/elements/1.1/" '
  + 'xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"';

export const ODT_TYPE = 'application/vnd.oasis.opendocument.text';

export interface OdtParts {
  /** The inside of office:text. */
  readonly body?: string;
  /** The inside of office:automatic-styles in content.xml. */
  readonly contentStyles?: string;
  /** A whole content.xml, when a test writes one itself. */
  readonly contentXml?: string;
  /** The inside of office:styles in styles.xml. */
  readonly namedStyles?: string;
  /** The inside of office:automatic-styles in styles.xml. */
  readonly styleAutomatic?: string;
  /** The inside of office:master-styles. The default is one master page with an A4 layout. */
  readonly masterStyles?: string;
  /** A whole styles.xml, when a test writes one itself. */
  readonly stylesXml?: string;
  /** Leave styles.xml out of the package. */
  readonly noStyles?: boolean;
  /** The inside of office:meta. */
  readonly meta?: string;
  /** A whole meta.xml, when a test writes one itself. */
  readonly metaXml?: string;
  /** A whole META-INF/manifest.xml, when a test writes one itself (an encrypted package's manifest). */
  readonly manifestXml?: string;
  /** The mimetype part's content. */
  readonly mimetype?: string;
  /** Picture parts, under Pictures/. */
  readonly pictures?: readonly { readonly name: string; readonly data: Uint8Array | string }[];
  /** Extra entries, added after the usual ones. */
  readonly extra?: readonly FixtureEntry[];
  /** Puts every part but `mimetype` in the opposite order (a package packed again). */
  readonly reverse?: boolean;
  /** Stores every part instead of deflating it. */
  readonly stored?: boolean;
  /** Lies about a part's unpacked size (a zip bomb). */
  readonly declaredSize?: number;
}

const DEFAULT_MASTER = '<style:page-layout style:name="pm1">'
  + '<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait"'
  + ' fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/>'
  + '</style:page-layout>'
  + '<style:master-page style:name="Standard" style:page-layout-name="pm1"/>';

const DEFAULT_BODY = '<text:p>Hello</text:p>';
const DEFAULT_META = '<dc:title>Probe</dc:title><dc:creator>DiffDoc</dc:creator>';

const contentPart = (parts: OdtParts) => parts.contentXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS} office:version="1.2">
 <office:automatic-styles>${parts.contentStyles ?? ''}</office:automatic-styles>
 <office:body><office:text>${parts.body ?? DEFAULT_BODY}</office:text></office:body>
</office:document-content>`;

const stylesPart = (parts: OdtParts) => parts.stylesXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS} office:version="1.2">
 <office:styles>${parts.namedStyles ?? ''}</office:styles>
 <office:automatic-styles>${parts.styleAutomatic ?? ''}</office:automatic-styles>
 <office:master-styles>${parts.masterStyles ?? DEFAULT_MASTER}</office:master-styles>
</office:document-styles>`;

const metaPart = (parts: OdtParts) => parts.metaXml ?? `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS} office:version="1.2">
 <office:meta>${parts.meta ?? DEFAULT_META}</office:meta>
</office:document-meta>`;

/** A small, valid OpenDocument Text file. */
export function buildOdt(parts: OdtParts = {}): Uint8Array {
  const method = parts.stored ? 0 : 8;
  const entry = (name: string, data: Uint8Array | string, force?: 0 | 8): FixtureEntry => ({
    name, data, method: force ?? method,
    ...(parts.declaredSize !== undefined ? { declaredSize: parts.declaredSize } : {}),
  });
  const rest: FixtureEntry[] = [
    entry('META-INF/manifest.xml', parts.manifestXml ?? '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"/>'),
    entry('content.xml', contentPart(parts)),
    ...(parts.noStyles ? [] : [entry('styles.xml', stylesPart(parts))]),
    entry('meta.xml', metaPart(parts)),
    ...(parts.pictures ?? []).map((p) => entry(`Pictures/${p.name}`, p.data)),
    ...(parts.extra ?? []),
  ];
  // `mimetype` is always first and stored, as an ODF package requires; the other parts may come
  // in any order.
  return buildZip([entry('mimetype', parts.mimetype ?? ODT_TYPE, 0), ...(parts.reverse ? [...rest].reverse() : rest)]);
}
