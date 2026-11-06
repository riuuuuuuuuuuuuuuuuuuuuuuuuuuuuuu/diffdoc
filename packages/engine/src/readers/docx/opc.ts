// Open Packaging: how a Word file says which part is which. The main document
// is found through the package's relationships (_rels/.rels), never by its
// name, and its type is checked in [Content_Types].xml.

import { damaged } from '../refusal.ts';
import { parsePart } from './xml.ts';
import type { Package } from './package.ts';

const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types';
export const RELATIONSHIP = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const OFFICE_DOCUMENT = `${RELATIONSHIP}/officeDocument`;

/** The content types of a Word main document: plain, template and macro-enabled (macros are never run). */
const MAIN_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml',
  'application/vnd.ms-word.document.macroEnabled.main+xml',
  'application/vnd.ms-word.template.macroEnabledTemplate.main+xml',
]);

export interface Relationship {
  readonly id: string;
  readonly type: string;
  /** The part it points to, resolved to a name inside the zip. Undefined for links outside the file. */
  readonly part?: string;
  /** A link outside the file (TargetMode External): its target as written. Never fetched or opened. */
  readonly external?: string;
}

const directoryOf = (part: string) => part.slice(0, part.lastIndexOf('/') + 1);

/** A relationship target resolved against the part it belongs to. */
export function resolve(from: string, target: string): string {
  const path = target.startsWith('/') ? target.slice(1) : directoryOf(from) + target;
  const out: string[] = [];
  for (const step of path.split('/')) {
    if (step === '..') out.pop();
    else if (step !== '.' && step !== '') out.push(step);
  }
  return out.join('/');
}

/** The relationships of `part` ("" for the package itself). None when the part has no relationships file. */
export function relationships(pkg: Package, part: string): Relationship[] {
  const name = `${directoryOf(part)}_rels/${part.slice(part.lastIndexOf('/') + 1)}.rels`;
  if (!pkg.has(name)) return [];
  const out: Relationship[] = [];
  parsePart(pkg, name, {
    open(tag) {
      if (tag.uri !== PACKAGE_RELS || tag.local !== 'Relationship') return;
      const get = (n: string) => tag.attributes[n]?.value;
      const id = get('Id') ?? '';
      const type = get('Type') ?? '';
      const target = get('Target');
      if (target === undefined) return;
      const external = get('TargetMode') === 'External';
      out.push(external ? { id, type, external: target } : { id, type, part: resolve(part, target) });
    },
  });
  return out;
}

/** The main document part, checked against [Content_Types].xml. Damaged when there is none. */
export function mainDocument(pkg: Package): string {
  const main = relationships(pkg, '').find((r) => r.type === OFFICE_DOCUMENT)?.part;
  if (!main || !pkg.has(main)) throw damaged();
  let type: string | undefined;
  let byExtension: string | undefined;
  const extension = main.slice(main.lastIndexOf('.') + 1).toLowerCase();
  if (!pkg.has('[Content_Types].xml')) throw damaged();
  parsePart(pkg, '[Content_Types].xml', {
    open(tag) {
      if (tag.uri !== CONTENT_TYPES) return;
      const get = (n: string) => tag.attributes[n]?.value;
      if (tag.local === 'Override' && get('PartName')?.replace(/^\//, '').toLowerCase() === main.toLowerCase()) type = get('ContentType');
      if (tag.local === 'Default' && get('Extension')?.toLowerCase() === extension) byExtension = get('ContentType');
    },
  });
  if (!MAIN_TYPES.has(type ?? byExtension ?? '')) throw damaged();
  return main;
}


