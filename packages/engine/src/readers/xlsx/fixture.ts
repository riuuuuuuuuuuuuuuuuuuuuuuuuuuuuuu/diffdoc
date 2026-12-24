// Test helpers: build XLSX files (and broken ones) by hand. Used by tests only.
//
// Every part is written here, so the reader is tested on files no library wrote: the package is
// `buildZip` from the Word reader's fixture, and the XML is the plain text below.

import { buildZip, type FixtureEntry } from '../docx/fixture.ts';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const STRICT_MAIN = 'http://purl.oclc.org/ooxml/spreadsheetml/main';
const STRICT_REL = 'http://purl.oclc.org/ooxml/officeDocument/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';

export interface XlsxSheet {
  readonly name: string;
  /** The inside of `<worksheet>`: `<sheetData>…</sheetData>`, `<mergeCells>…</mergeCells>`, and so on. */
  readonly xml: string;
  /** A chart sheet: a relationship of another type, so the sheet of the workbook has no cells. */
  readonly kind?: 'worksheet' | 'chartsheet';
}

export interface XlsxParts {
  readonly sheets: readonly XlsxSheet[];
  /** The inside of `<sst>`, the shared-string table. */
  readonly sharedStrings?: string;
  /** The inside of `<styleSheet>`. */
  readonly styles?: string;
  /** Strict Open XML namespaces (the `purl.oclc.org/ooxml` ones). */
  readonly strict?: boolean;
  /** Parts added after the usual ones: a macro, an outside link, an embedded object, a control. */
  readonly extra?: readonly FixtureEntry[];
  /** Replaces the whole workbook part. */
  readonly workbook?: string;
  /** Replaces the whole relationships part of the workbook. */
  readonly rels?: string;
  /** The whole sheet part of the first sheet, replacing the wrapper around `xml`. */
  readonly rawSheet?: string;
  /** The 1904 date system: the workbook part says `<workbookPr date1904="1"/>` (14.43). */
  readonly date1904?: boolean;
  /** The inside of `cp:coreProperties` (`docProps/core.xml`), related to the package as the Word fixture relates it (14.42). */
  readonly core?: string;
  /** The inside of `Properties` (`docProps/app.xml`), which the reader must never unpack. */
  readonly app?: string;
  /** The whole theme part (`xl/theme/theme1.xml`), related to the workbook as its theme (14.57). */
  readonly theme?: string;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A small, valid XLSX file with the parts given. */
export function buildXlsx(parts: XlsxParts): Uint8Array {
  const main = parts.strict ? STRICT_MAIN : MAIN;
  const rel = parts.strict ? STRICT_REL : REL;
  const sheets = parts.sheets.map((sheet, k) => ({
    ...sheet,
    id: `rId${k + 1}`,
    part: sheet.kind === 'chartsheet' ? `xl/chartsheets/sheet${k + 1}.xml` : `xl/worksheets/sheet${k + 1}.xml`,
    type: `${rel}/${sheet.kind ?? 'worksheet'}`,
  }));
  const workbook = parts.workbook ?? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<workbook xmlns="${main}" xmlns:r="${rel}">${parts.date1904 ? '<workbookPr date1904="1"/>' : ''}<sheets>`
    + sheets.map((sheet, k) => `<sheet name="${escape(sheet.name)}" sheetId="${k + 1}" r:id="${sheet.id}"/>`).join('')
    + '</sheets></workbook>';
  const rels = parts.rels ?? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="${PACKAGE_RELS}">`
    + sheets.map((sheet) => `<Relationship Id="${sheet.id}" Type="${sheet.type}" Target="${sheet.part.slice(3)}"/>`).join('')
    + (parts.theme !== undefined ? `<Relationship Id="rIdTheme" Type="${rel}/theme" Target="theme/theme1.xml"/>` : '')
    + '</Relationships>';
  const sheetXml = (sheet: (typeof sheets)[number], k: number) => (k === 0 && parts.rawSheet !== undefined
    ? parts.rawSheet
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${main}" xmlns:r="${rel}">${sheet.xml}</worksheet>`);

  return buildZip([
    { name: '[Content_Types].xml', data: `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>' },
    { name: '_rels/.rels', data: `<?xml version="1.0"?><Relationships xmlns="${PACKAGE_RELS}">`
      + `<Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`
      + (parts.core !== undefined ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' : '')
      + (parts.app !== undefined ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' : '')
      + '</Relationships>' },
    ...(parts.core !== undefined ? [{ name: 'docProps/core.xml', data: '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
      + `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">${parts.core}</cp:coreProperties>` }] : []),
    ...(parts.app !== undefined ? [{ name: 'docProps/app.xml', data: `<?xml version="1.0"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">${parts.app}</Properties>` }] : []),
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: rels },
    ...(parts.sharedStrings !== undefined
      ? [{ name: 'xl/sharedStrings.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="${main}">${parts.sharedStrings}</sst>` }]
      : []),
    ...(parts.styles !== undefined
      ? [{ name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${main}">${parts.styles}</styleSheet>` }]
      : []),
    ...sheets.map((sheet, k) => ({ name: sheet.part, data: sheetXml(sheet, k) })),
    ...(parts.theme !== undefined ? [{ name: 'xl/theme/theme1.xml', data: parts.theme }] : []),
    ...(parts.extra ?? []),
  ]);
}

/** `<sheetData>` rows from a list of `[row, cells]` pairs. */
export const rows = (list: readonly (readonly [number, string])[]) =>
  `<sheetData>${list.map(([r, cells]) => `<row r="${r}">${cells}</row>`).join('')}</sheetData>`;
