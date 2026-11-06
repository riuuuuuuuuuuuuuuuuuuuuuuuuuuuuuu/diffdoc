// Headers and footers of a Word file (SPEC 3.6, DOC-8; Stage 4 decision 56).
//
// Each section points to its header and footer parts through
// w:headerReference and w:footerReference, of type default, first or even.
// - "first" counts only when the section has w:titlePg, and "even" only when
//   word/settings.xml has w:evenAndOddHeaders. Parts that no section uses
//   are never read.
// - A section with no reference of its own for a kind and variant uses the
//   previous section's. That is resolved here, before comparing, so an
//   inherited header is never "added".
// Each part is read like the body (decision 46), and its blocks become one
// line of text per paragraph. Its pictures (Stage 6 Part G, decision 149)
// are kept beside the text, in order, with their bytes from the part's own
// relationships.

import type { DocumentImage, HeaderFooter, Inline, RunFormat } from '../../model/document.ts';
import type { Package } from './package.ts';
import type { Relationship } from './opc.ts';
import { RELATIONSHIP } from './opc.ts';
import { parsePart } from './xml.ts';
import { isW } from './names.ts';
import { bodyReader, type Section } from './body.ts';
import type { Styles } from './styles.ts';
import type { Numbering } from './numbering.ts';
import type { ThemeFonts } from './theme.ts';
import { tableText } from '../../compare/tables.ts';
import { isTextBlock } from '../../compare/text.ts';
import { pictureResolver } from './pictures.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };
const VARIANTS = ['default', 'first', 'even'] as const;

/** Whether word/settings.xml turns on separate even-page headers. */
export function evenAndOddHeaders(pkg: Package, part: string | undefined): boolean {
  if (!part || !pkg.has(part)) return false;
  let on = false;
  parsePart(pkg, part, {
    open(tag) {
      if (isW(tag) && tag.local === 'evenAndOddHeaders') {
        const value = Object.values(tag.attributes).find((a) => a.local === 'val')?.value;
        on = value === undefined || !['0', 'false', 'off'].includes(value);
      }
    },
  });
  return on;
}

export interface HeaderContext {
  readonly pkg: Package;
  readonly related: readonly Relationship[];
  readonly styles: Styles;
  readonly numbering: Numbering;
  readonly theme: ThemeFonts;
  readonly evenPages: boolean;
}

export function readHeadersAndFooters(
  context: HeaderContext, sections: readonly Section[], firstPage: readonly number[] | undefined,
): { headers: HeaderFooter[]; footers: HeaderFooter[]; hasTextBox: boolean } {
  const cache = new Map<string, { inlines: Inline[]; images: DocumentImage[] }>();
  let hasTextBox = false;
  const read = (part: string): { inlines: Inline[]; images: DocumentImage[] } => {
    const known = cache.get(part);
    if (known) return known;
    const body = bodyReader(context.styles, context.numbering, context.theme);
    parsePart(context.pkg, part, body.handlers);
    const result = body.finish(pictureResolver(context.pkg, part));
    hasTextBox ||= result.hasTextBox;
    // A header picture is located by its band, never by a page or table row of the header part.
    const images = result.story.flatMap((b): DocumentImage[] => (b.kind === 'image' ? [{ ...b, placement: {} }] : []));
    const lines = result.story.flatMap((b): Inline[][] => {
      if (b.kind === 'table') return [[{ kind: 'text', text: tableText(b), format: PLAIN }]];
      return isTextBlock(b) ? [[...b.inlines]] : [];
    });
    const inlines = lines.flatMap((line, k) => (k === 0 ? line : [{ kind: 'text', text: '\n', format: PLAIN } as Inline, ...line]));
    const read = { inlines, images };
    cache.set(part, read);
    return read;
  };
  const partOf = (id: string) => context.related.find((r) => r.id === id && (r.type === `${RELATIONSHIP}/header` || r.type === `${RELATIONSHIP}/footer`))?.part;

  const headers: HeaderFooter[] = [];
  const footers: HeaderFooter[] = [];
  const inherited = new Map<string, string>(); // kind + variant -> relationship id
  sections.forEach((section, k) => {
    for (const r of section.references) inherited.set(`${r.kind} ${r.variant}`, r.id);
    for (const kind of ['header', 'footer'] as const) {
      for (const variant of VARIANTS) {
        if (variant === 'first' && !section.titlePage) continue;
        if (variant === 'even' && !context.evenPages) continue;
        const id = inherited.get(`${kind} ${variant}`);
        const part = id === undefined ? undefined : partOf(id);
        if (!part || !context.pkg.has(part)) continue;
        const { inlines, images } = read(part);
        if (inlines.length === 0 && images.length === 0) continue;
        const page = firstPage?.[k];
        (kind === 'header' ? headers : footers).push({
          kind, section: k + 1, variant, inlines, ...(images.length ? { images } : {}), ...(page !== undefined ? { page } : {}),
        });
      }
    }
  });
  return { headers, footers, hasTextBox };
}
