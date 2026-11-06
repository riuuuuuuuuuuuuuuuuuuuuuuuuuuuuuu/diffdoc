// Test helpers: build Word files (and broken ones) by hand. Used by tests only.

import { deflateSync } from 'fflate';

export interface FixtureEntry {
  readonly name: string;
  readonly data: Uint8Array | string;
  /** 8 (deflate, the default) or 0 (stored). */
  readonly method?: 0 | 8;
  /** Lie about the unpacked size. */
  readonly declaredSize?: number;
  /** Lie about the packed size (central directory only). */
  readonly declaredPacked?: number;
}

const encoder = new TextEncoder();
const bytesOf = (data: Uint8Array | string) => (typeof data === 'string' ? encoder.encode(data) : data);

/** A zip of the entries, in order. CRCs are 0: the reader does not check them. */
export function buildZip(entries: readonly FixtureEntry[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const raw = bytesOf(e.data);
    const method = e.method ?? 8;
    const packed = method === 8 ? deflateSync(raw) : raw;
    const name = encoder.encode(e.name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, method, true);
    local.setUint32(18, packed.length, true);
    local.setUint32(22, e.declaredSize ?? raw.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, packed);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(10, method, true);
    entry.setUint32(20, e.declaredPacked ?? packed.length, true);
    entry.setUint32(24, e.declaredSize ?? raw.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + packed.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Math.min(entries.length, 0xffff), true);
  end.setUint16(10, Math.min(entries.length, 0xffff), true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NAMESPACES = `xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" `
  + 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
  + 'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" '
  + 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"';

/** A main document part around `body` (the inside of w:body). */
export const documentXml = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NAMESPACES}><w:body>${body}</w:body></w:document>`;

/** The inside of a styles part. */
export const stylesXml = (inner: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NAMESPACES}>${inner}</w:styles>`;

export interface DocxParts {
  /** The inside of w:body. */
  readonly body: string;
  /** The inside of w:styles. */
  readonly styles?: string;
  /** The inside of w:numbering. */
  readonly numbering?: string;
  /** Extra entries, added after the usual ones. */
  readonly extra?: readonly FixtureEntry[];
  /** Replaces the main document's content type. */
  readonly mainType?: string;
  /** Major and minor Latin typefaces for a theme part. */
  readonly theme?: { readonly major: string; readonly minor: string };
  /** Header and footer parts: word/<id>.xml, related by Id "<id>"; `body` is the inside of w:hdr or w:ftr. */
  readonly headers?: readonly { readonly id: string; readonly kind: 'header' | 'footer'; readonly body: string; readonly images?: readonly FixtureImage[] }[];
  /** Pictures related to the main document: word/media/<name>, by Id `id`; or a link outside the file. */
  readonly images?: readonly FixtureImage[];
  /** A settings part with w:evenAndOddHeaders. */
  readonly evenAndOddHeaders?: boolean;
  /** The inside of cp:coreProperties (docProps/core.xml). */
  readonly core?: string;
  /** The inside of Properties (docProps/app.xml). */
  readonly app?: string;
  /** More parts related to the main document: word/<name>, with a relationship of `type` (the last part of the type URI). */
  readonly related?: readonly { readonly name: string; readonly type: string; readonly xml: string }[];
}

/** A picture part (word/media/<name>), or a link outside the file (TargetMode External) when `link` is given. */
export interface FixtureImage { readonly id: string; readonly name?: string; readonly data?: Uint8Array; readonly link?: string }

const IMAGE_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const imageRels = (images: readonly FixtureImage[], prefix: string) => images.map((i) => (i.link !== undefined
  ? `<Relationship Id="${i.id}" Type="${IMAGE_TYPE}" Target="${i.link}" TargetMode="External"/>`
  : `<Relationship Id="${i.id}" Type="${IMAGE_TYPE}" Target="${prefix}${i.name}"/>`)).join('');
const imageParts = (images: readonly FixtureImage[]): FixtureEntry[] =>
  images.filter((i) => i.link === undefined && i.data).map((i) => ({ name: `word/media/${i.name}`, data: i.data!, method: 0 as const }));

/** A small, valid Word file. */
export function buildDocx(parts: DocxParts): Uint8Array {
  const type = parts.mainType ?? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
  const rels = [
    parts.styles !== undefined ? '<Relationship Id="rS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' : '',
    parts.numbering !== undefined ? '<Relationship Id="rN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' : '',
    parts.theme !== undefined ? '<Relationship Id="rT" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>' : '',
    ...(parts.headers ?? []).map((h) => `<Relationship Id="${h.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${h.kind}" Target="${h.id}.xml"/>`),
    parts.evenAndOddHeaders ? '<Relationship Id="rSet" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : '',
    ...(parts.related ?? []).map((r, k) => `<Relationship Id="rRel${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${r.type}" Target="${r.name}"/>`),
    imageRels(parts.images ?? [], 'media/'),
  ].join('');
  // Pictures with the same part name in several places are one part.
  const media = new Map<string, FixtureEntry>();
  for (const e of imageParts([...(parts.images ?? []), ...(parts.headers ?? []).flatMap((h) => h.images ?? [])])) media.set(e.name, e);
  return buildZip([
    { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + `<Override PartName="/word/document.xml" ContentType="${type}"/></Types>` },
    { name: '_rels/.rels', data: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
      + (parts.core !== undefined ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' : '')
      + (parts.app !== undefined ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' : '')
      + '</Relationships>' },
    ...(parts.core !== undefined ? [{ name: 'docProps/core.xml', data: '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
      + `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">${parts.core}</cp:coreProperties>` }] : []),
    ...(parts.app !== undefined ? [{ name: 'docProps/app.xml', data: `<?xml version="1.0"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">${parts.app}</Properties>` }] : []),
    { name: 'word/document.xml', data: documentXml(parts.body) },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>` },
    ...(parts.styles !== undefined ? [{ name: 'word/styles.xml', data: stylesXml(parts.styles) }] : []),
    ...(parts.numbering !== undefined ? [{ name: 'word/numbering.xml', data: `<?xml version="1.0"?><w:numbering ${NAMESPACES}>${parts.numbering}</w:numbering>` }] : []),
    ...(parts.theme !== undefined ? [{ name: 'word/theme/theme1.xml', data: '<?xml version="1.0"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office">'
      + `<a:themeElements><a:fontScheme name="Office"><a:majorFont><a:latin typeface="${parts.theme.major}"/><a:ea typeface=""/></a:majorFont>`
      + `<a:minorFont><a:latin typeface="${parts.theme.minor}"/><a:ea typeface=""/></a:minorFont></a:fontScheme></a:themeElements></a:theme>` }] : []),
    ...(parts.headers ?? []).map((h) => ({ name: `word/${h.id}.xml`, data: `<?xml version="1.0"?><w:${h.kind === 'header' ? 'hdr' : 'ftr'} ${NAMESPACES}>${h.body}</w:${h.kind === 'header' ? 'hdr' : 'ftr'}>` })),
    ...(parts.evenAndOddHeaders ? [{ name: 'word/settings.xml', data: `<?xml version="1.0"?><w:settings ${NAMESPACES}><w:evenAndOddHeaders/></w:settings>` }] : []),
    ...(parts.related ?? []).map((r) => ({ name: `word/${r.name}`, data: `<?xml version="1.0"?>${r.xml.replace('NAMESPACES', NAMESPACES)}` })),
    ...(parts.headers ?? []).filter((h) => h.images?.length).map((h) => ({
      name: `word/_rels/${h.id}.xml.rels`,
      data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imageRels(h.images!, 'media/')}</Relationships>`,
    })),
    ...media.values(),
    ...(parts.extra ?? []),
  ]);
}
