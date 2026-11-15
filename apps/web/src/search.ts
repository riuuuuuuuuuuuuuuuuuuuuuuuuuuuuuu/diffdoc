// The search (NAV-4, Stage 8 Part F, plan decision 9, SPEC decision 177): plain text, not
// case-sensitive, no patterns. It finds the changes whose label, location, old or new value, words,
// cells, property or element name hold the text, and the places in the text of both files: the
// paragraphs, table cells, headers and footers of the document views (a scanned page's read text
// is among them, and so is the text of a page that was added or removed), and the SVG source.
// Everything it reads is already on the screen; the page never reads a file (PERF-1).
import { cardWhere, formatLocation, type ChangeCard, type SvgSourceLine, type SvgSourceView, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable } from '@diffdoc/engine';
import { countIn, searchPattern } from './words.tsx';

type Row = ViewRow | ViewTable | ViewBand;

/** A Word picture's placeholder line in a header or footer band ("Picture (EMF) · 300 × 188 pt"): not text of the file. */
const PLACEHOLDER = /^Picture(?: \([^)]*\))?(?: · \d+ × \d+ pt)?$/;
/** A band's text without its picture placeholders. */
export const bandText = (text: string) => text.split('\n').filter((line) => !PLACEHOLDER.test(line)).join('\n');

/** Every string inside a card's detail: its words, cells, property, style and element names. Pixels are left out. */
function detailStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) detailStrings(v, out);
  else if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) for (const v of Object.values(value)) detailStrings(v, out);
}

/** The paragraphs of one side of the views on one page: what a Page added or removed card's page holds (SPEC 3.5). */
function pageText(rows: readonly Row[], side: 'old' | 'new', page: number): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (row.kind === 'band') continue;
    if (row.kind === 'table') {
      if (row.page !== page) continue;
      for (const r of row.rows) {
        const one = side === 'old' ? (r.kind !== 'new' ? r.old : undefined) : (r.kind !== 'old' ? r.new : undefined);
        if (one) out.push(...one.cells.map((c) => c.text));
      }
      continue;
    }
    const p = side === 'old' ? (row.kind !== 'new' ? row.old : undefined) : (row.kind !== 'old' ? row.new : undefined);
    if (p && !p.picture && p.page === page) out.push(p.text);
  }
  return out;
}

/** The text a card is found by. */
export function cardText(card: ChangeCard, rows: readonly Row[] | undefined): string[] {
  const out = [card.label, cardWhere(card)];
  if (card.oldLocation) out.push(formatLocation(card.oldLocation));
  if (card.oldValue) out.push(card.oldValue);
  if (card.newValue) out.push(card.newValue);
  if ('detail' in card) detailStrings(card.detail, out);
  // A page added or removed is one card, and its card stands for what is on the page (SPEC 3.5).
  if (rows && card.location.kind === 'page' && card.location.page !== undefined && (card.label === 'Page added' || card.label === 'Page removed')) {
    out.push(...pageText(rows, card.label === 'Page added' ? 'new' : 'old', card.location.page));
  }
  return out;
}

/** Whether a card holds the search text. */
export function cardMatches(card: ChangeCard, query: string, rows: readonly Row[] | undefined): boolean {
  const pattern = searchPattern(query);
  if (!pattern) return true;
  return cardText(card, rows).some((t) => { pattern.lastIndex = 0; return pattern.test(t); });
}

const paragraphText = (p: ViewParagraph | undefined) => (p && !p.picture ? [p.text] : []);

/** One SVG element as the source view writes it, in the pieces the view draws: the name, each attribute, the text. */
export const svgLinePieces = (line: SvgSourceLine): string[] =>
  [`<${line.name}`, ...line.attributes.map((a) => ` ${a.name}="${a.value}"`), ...(line.text === undefined ? [] : [line.text])];

/** The text of both files, as the views draw it: one entry per paragraph, cell, header or footer, or SVG piece. */
export function fileTexts(rows: readonly Row[] | undefined, svg: SvgSourceView | undefined): string[] {
  const out: string[] = [];
  for (const row of rows ?? []) {
    if (row.kind === 'band') {
      for (const p of [row.old, row.new]) if (p) out.push(bandText(p.text));
    } else if (row.kind === 'table') {
      for (const r of row.rows) {
        if (r.kind !== 'new') out.push(...r.old.cells.map((c) => c.text));
        if (r.kind !== 'old') out.push(...r.new.cells.map((c) => c.text));
      }
    } else {
      out.push(...paragraphText(row.kind !== 'new' ? row.old : undefined), ...paragraphText(row.kind !== 'old' ? row.new : undefined));
    }
  }
  for (const row of svg?.rows ?? []) {
    if (row.kind !== 'new') out.push(...svgLinePieces(row.old));
    if (row.kind !== 'old') out.push(...svgLinePieces(row.new));
  }
  return out;
}

/** How many places in the text of both files hold the search text. */
export const placesIn = (texts: readonly string[], query: string): number => texts.reduce((n, t) => n + countIn(t, query), 0);
