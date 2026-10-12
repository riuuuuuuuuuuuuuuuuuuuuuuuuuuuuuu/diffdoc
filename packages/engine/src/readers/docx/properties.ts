// docProps/core.xml and docProps/app.xml (SPEC 3.7; Stage 4 decisions 38, 41, 50, 59).
//
// Core properties compared: title, subject, author (dc:creator), keywords,
// description and category. Dates, revision numbers and "last modified by"
// are never read. A value is trimmed; an empty one counts as no value.
// app.xml's page count is only the file's own claim; the page limit uses the
// larger of it and the pages counted in the document.

import { parsePart } from './xml.ts';
import type { Package } from './package.ts';
import type { Relationship } from './opc.ts';

const DC = 'http://purl.org/dc/elements/1.1/';
const CP = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const NAMES: Readonly<Record<string, string>> = {
  [`${DC} title`]: 'title', [`${DC} subject`]: 'subject', [`${DC} creator`]: 'author',
  [`${CP} keywords`]: 'keywords', [`${DC} description`]: 'description', [`${CP} category`]: 'category',
};

const partOf = (rels: readonly Relationship[], suffix: string) => rels.find((r) => r.type.endsWith(suffix))?.part;

export function readCoreProperties(pkg: Package, rels: readonly Relationship[]): Record<string, string> {
  const part = partOf(rels, '/metadata/core-properties');
  const out: Record<string, string> = {};
  if (!part || !pkg.has(part)) return out;
  let current: string | undefined;
  let value = '';
  parsePart(pkg, part, {
    open(tag, depth) {
      current = depth === 2 ? NAMES[`${tag.uri} ${tag.local}`] : current;
      if (depth === 2) value = '';
    },
    close(_tag, depth) {
      if (depth !== 2 || current === undefined) return;
      const trimmed = value.trim();
      if (trimmed) out[current] = trimmed;
      current = undefined;
    },
    text(t) { if (current !== undefined) value += t; },
  });
  return out;
}

/** The page count docProps/app.xml claims, if any. */
export function claimedPages(pkg: Package, rels: readonly Relationship[]): number | undefined {
  const part = partOf(rels, '/extended-properties');
  if (!part || !pkg.has(part)) return undefined;
  let inPages = false;
  let value = '';
  parsePart(pkg, part, {
    open(tag, depth) { inPages = depth === 2 && tag.local === 'Pages'; },
    close() { inPages = false; },
    text(t) { if (inPages) value += t; },
  });
  const pages = Number(value.trim());
  return value.trim() !== '' && Number.isInteger(pages) && pages >= 0 ? pages : undefined;
}
