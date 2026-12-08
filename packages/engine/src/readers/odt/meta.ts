// meta.xml: the document properties (SPEC 3.7) and the page count the producer stored.
//
// The properties compared are the ones the Word reader compares: title, subject, author
// (dc:creator), keywords and description. Dates, editing cycles and the generator are never
// read, as for Word. The stored page count is meta:document-statistic's meta:page-count
// attribute (ODF 1.2, 4.3.2.18 and 19.332: "the number of pages that an OpenDocument producer
// has calculated for a document"; the value is implementation-dependent).

import type { Package } from '../docx/package.ts';
import { parsePart } from '../docx/xml.ts';
import { DC, META, OFFICE, attribute } from './names.ts';

export interface OdtMeta {
  readonly properties: Record<string, string>;
  /** What meta:document-statistic says, when it says it. */
  readonly pageCount?: number;
}

const NAMES: Readonly<Record<string, string>> = {
  [`${DC} title`]: 'title',
  [`${DC} subject`]: 'subject',
  [`${DC} creator`]: 'author',
  [`${DC} description`]: 'description',
};

export function readMeta(pkg: Package, part: string): OdtMeta {
  const properties: Record<string, string> = {};
  const keywords: string[] = [];
  let pageCount: number | undefined;
  let meta = 0;
  let current: string | undefined;
  let value = '';
  parsePart(pkg, part, {
    open(tag, depth) {
      if (tag.uri === OFFICE && tag.local === 'meta') { meta = depth; return; }
      if (meta === 0 || depth !== meta + 1) return;
      if (tag.uri === META && tag.local === 'document-statistic') {
        const raw = attribute(tag, META, 'page-count');
        const pages = Number(raw);
        if (raw !== undefined && raw.trim() !== '' && Number.isInteger(pages) && pages >= 0) pageCount = pages;
        return;
      }
      current = tag.uri === META && tag.local === 'keyword' ? 'keyword' : NAMES[`${tag.uri} ${tag.local}`];
      value = '';
    },
    close(tag, depth) {
      if (tag.uri === OFFICE && tag.local === 'meta' && meta === depth) { meta = 0; return; }
      if (meta === 0 || depth !== meta + 1 || current === undefined) return;
      const trimmed = value.trim();
      if (trimmed) {
        if (current === 'keyword') keywords.push(trimmed);
        else properties[current] = trimmed;
      }
      current = undefined;
    },
    text(text) { if (current !== undefined) value += text; },
  });
  if (keywords.length) properties.keywords = keywords.join(', ');
  return { properties, ...(pageCount !== undefined ? { pageCount } : {}) };
}
