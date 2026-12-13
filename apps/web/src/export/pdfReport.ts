// The plan of the PDF report (Stage 9 Part E2a, plan decisions 1, 7 and 8): what the report says,
// as plain data, so a test can say what the report would hold without a browser, without a font and
// without a canvas.
//
// The plan is made from the export model (decision 180 (a)), so the report cannot disagree with the
// screen: it holds the changes the list shows, in list order (a group's cards together), its
// summary is the screen's summary, and its "Left out of this export" block is the model's.
//
// What the report holds:
// - a summary page: the files compared, the time the report was made and the time the comparison was
//   made (when it is another), the notices, the "Left out of this export" block, the totals by change
//   type and by content type, and a link to the first change;
// - the changes: every change the list shows, in list order, with its symbol and label, its location,
//   its markers, its group, its words, and a thumbnail where a picture of the change exists
//   (decision 8).
import { CONTENT_TYPES, MESSAGES, type ChangeCard, type WordPart } from '@diffdoc/engine';
import type { ExportChange, ExportInput, ExportModel } from './model.ts';
import { readableLocal, zoneOffsetOf } from './model.ts';

/** The picture of one change (decision 8): the crops of an image area, or a page pair. */
export interface PdfPicture {
  /** The crops of an image area, or the page pair of a page card. */
  readonly kind: 'crops' | 'page';
  /** The old side, as PNG data (the browser drew it again, PRV-6), with its own size. */
  readonly old?: { readonly src: string; readonly width: number; readonly height: number };
  /** The new side, as PNG data, with its own size. */
  readonly new?: { readonly src: string; readonly width: number; readonly height: number };
  /** The page's name, for a page picture ("Page 5"). */
  readonly title?: string;
}

/** The kind of picture a change has: the crops of an image area, or the page pair of a page card. */
export type PdfPictureKind = 'crops' | 'page';

/** The two drawings of an SVG pair, shown once after the list (the owner's answer of 2026-11-16). */
export interface PdfDrawings {
  readonly old?: { readonly src: string; readonly width: number; readonly height: number };
  readonly new?: { readonly src: string; readonly width: number; readonly height: number };
}

/** One line of the summary page. */
export type PdfSummaryItem =
  | { readonly kind: 'title'; readonly text: string }
  | { readonly kind: 'name'; readonly text: string }
  | { readonly kind: 'muted'; readonly text: string }
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'bullet'; readonly text: string }
  | { readonly kind: 'summary'; readonly text: string }
  | { readonly kind: 'link'; readonly text: string; readonly change: number };

/** One change, as the report holds it. */
export interface PdfChange {
  /** Its place in the list, from 1. */
  readonly number: number;
  readonly symbol: string;
  readonly type: ExportChange['type'];
  readonly label: string;
  /** The location line, as the list writes it. */
  readonly where: string;
  /** The markers of the card ("Read from a scan", "Unsure"). */
  readonly markers: readonly string[];
  /** The "Unsure" line, on a card marked "Unsure". */
  readonly unsure?: string;
  /** The detail line the list shows under the location. */
  readonly detail?: string;
  /**
   * The old and the new value of the change (Stage 12 Part K, round 3, the owner's answer of
   * 2026-12-04, 12.41): the report asks whether the line is too long to draw whole, with the same
   * rule the screen and the PNG export use.
   */
  readonly oldValue?: string;
  readonly newValue?: string;
  /** The words of the change: the old ones struck, the new ones highlighted (as on screen). */
  readonly words?: readonly WordPart[];
  /** Quiet lines under the change: the old and the new value, or an element's changed properties. */
  readonly muted?: readonly string[];
  /** A line that says what the report does not hold (a Word picture card's picture). */
  readonly note?: string;
  /** The kind of thumbnail the change has, when a picture of it exists (decision 8). */
  readonly picture?: PdfPictureKind;
}

/** One entry of the report's list: a group's row, or a change of its own. */
export type PdfEntry =
  | { readonly kind: 'group'; readonly label: string; readonly where: string; readonly swap?: string }
  | { readonly kind: 'change'; readonly change: PdfChange };

/** The whole plan of the report. */
export interface PdfReport {
  readonly summary: readonly PdfSummaryItem[];
  readonly entries: readonly PdfEntry[];
  /** The two drawings of an SVG pair, after the list (the owner's answer of 2026-11-16). */
  readonly drawings?: PdfDrawings;
}

/** What the plan is made from. */
export interface PdfReportInput {
  /** The export model: what the list shows, in list order (decision 180 (a)). */
  readonly model: ExportModel;
  /** The result on screen and the screen's own state (for the times and the totals). */
  readonly input: ExportInput;
  /** The words of the changes, by their number in the list (the view's own words). */
  readonly words?: ReadonlyMap<number, readonly WordPart[]>;
  /** The two drawings of an SVG pair. */
  readonly drawings?: PdfDrawings;
}

/** The cards of a document that hold a picture inside it (SPEC 3.4). */
const DOCUMENT_IMAGE_LABELS: ReadonlySet<string> = new Set([
  'Image added', 'Image removed', 'Image changed', 'Image moved', 'Image resized',
]);

/**
 * The document formats whose picture card holds no picture in the report: the engine does not give
 * the page the picture's pixels. Word since Stage 9 Part E2a (the owner's answer of 2026-11-16),
 * and ODT, RTF and DOC since Stage 13 Part F (the owner's answer of 2026-12-08 to 13.10, Option A:
 * the note covers every document format that can carry pictures).
 */
const NO_PICTURE_FORMATS: ReadonlySet<string> = new Set(['docx', 'odt', 'rtf', 'doc']);

/** The cards the text views cannot show: their page is the only place to see them (decision 148). */
const PAGE_ONLY_LABELS: ReadonlySet<string> = new Set([
  'Image added', 'Image removed', 'Image changed', 'Image moved', 'Image resized', 'Page layout changed',
]);

/**
 * The kind of picture a change has (decision 8): an image area has its crops, a PDF's page card has
 * the page pair with the box on it. A Word picture card has none: the engine does not give the page
 * the picture's pixels (the owner's answer of 2026-11-16).
 */
function pictureKindOf(format: string, label: string): PdfPictureKind | undefined {
  if (label === 'Area added' || label === 'Area removed' || label === 'Area changed') return 'crops';
  if (format === 'pdf' && PAGE_ONLY_LABELS.has(label)) return 'page';
  return undefined;
}

/**
 * The arrow of the screen's own wording ("Line 265 → Line 23", "“Q4” → “Q1”"), as the report
 * writes it: **the word "to"**. The report's font has no glyph for the arrow (the known limit of
 * decision 7 (c)), and a word is real text: it can be selected, searched and read aloud, and the
 * browser check can prove that a moved card's line shows both places and the word that joins them.
 * The report's own line of old and new values keeps the arrow, which is drawn as a picture.
 */
export function withWordArrow(text: string): string {
  return text.replace(/\s*→\s*/g, ' to ');
}

/** The changed properties of an SVG element card, as lines of words ("fill: red → blue"). */
function elementProperties(card: ChangeCard | undefined): string[] | undefined {
  if (!card || card.label !== 'Element changed') return undefined;
  const changed = card.detail.changed;
  return changed.map((property) => {
    const name = property.kind === 'style' ? `style: ${property.name}` : property.name;
    if (property.oldValue !== undefined && property.newValue !== undefined) return `${name}: ${property.oldValue} → ${property.newValue}`;
    if (property.oldValue !== undefined) return `${name}: ${property.oldValue}`;
    if (property.newValue !== undefined) return `${name}: ${property.newValue}`;
    return name;
  });
}

/**
 * The words of a change: the view's own words when it has them (a text, a heading, a list item, a
 * header, a footer, a table row), the value of a card that has one (a paragraph added or removed),
 * and the text of a moved card once (never "text → text", the owner's fix of 2026-11-16).
 */
function wordsOf(change: ExportChange, words: readonly WordPart[] | undefined): readonly WordPart[] | undefined {
  if (words?.length) return words;
  // A move: the text once, the way the screen writes it.
  if (change.oldLocation !== undefined) {
    const text = change.newValue ?? change.oldValue;
    return text === undefined ? undefined : [{ op: 'same', text }];
  }
  if (change.newValue !== undefined && change.oldValue === undefined) return [{ op: 'added', text: change.newValue }];
  if (change.oldValue !== undefined && change.newValue === undefined) return [{ op: 'removed', text: change.oldValue }];
  return undefined;
}

/**
 * The quiet lines of a change: the old and the new value, or an element's changed properties.
 *
 * The old and the new value are written **only for a card that has no marked words** (a metadata
 * or a property change, a formatting change): a card whose words are marked already says what
 * changed, and writing the two values again would say it twice (the owner's fix of 2026-11-16).
 */
function mutedOf(change: ExportChange, card: ChangeCard | undefined, marked: boolean): string[] | undefined {
  const properties = elementProperties(card);
  if (properties?.length) return properties;
  // A card with two values and no marked words says what they were ("120 px up → 90 px up").
  if (!marked && change.oldValue !== undefined && change.newValue !== undefined && change.oldLocation === undefined) {
    return [`${change.oldValue} → ${change.newValue}`];
  }
  return undefined;
}

/**
 * The plan of the report: the summary page and the changes, in list order. A group is one row with
 * its cards, as the list shows it (decision 174).
 */
export function buildReport(data: PdfReportInput): PdfReport {
  const { model, input } = data;
  const offset = input.zoneOffsetMinutes ?? zoneOffsetOf(input.exportedAt);
  const summary: PdfSummaryItem[] = [
    { kind: 'title', text: MESSAGES.pdfTitle },
    { kind: 'name', text: model.files.new.name },
    { kind: 'muted', text: `Old: ${model.files.old.name} · New: ${model.files.new.name}` },
  ];
  const dates = [`${MESSAGES.exportedAt} ${readableLocal(input.exportedAt, offset)}`];
  if (model.date.comparedAt) dates.push(`${MESSAGES.comparedAt} ${readableLocal(input.comparedAt, offset)}`);
  summary.push({ kind: 'muted', text: dates.join(' · ') });
  for (const notice of model.notices) summary.push({ kind: 'muted', text: notice });
  summary.push({ kind: 'heading', text: MESSAGES.leftOutTitle });
  for (const line of model.leftOut.lines) summary.push({ kind: 'bullet', text: line });
  summary.push({ kind: 'heading', text: MESSAGES.pdfTotalsByType });
  summary.push({ kind: 'summary', text: model.summary.line });
  // The totals by content type are the Content menu's own counts: the full totals, never a
  // filter's (decision 173).
  const contents = CONTENT_TYPES
    .map((type) => ({ type, count: input.result.changes.filter((card) => card.contentType === type).length }))
    .filter((entry) => entry.count > 0);
  summary.push({ kind: 'heading', text: MESSAGES.pdfTotalsByContent });
  summary.push({ kind: 'muted', text: contents.map((entry) => MESSAGES.contentCount(entry.type, entry.count)).join(' · ') });
  if (model.shown.line) summary.push({ kind: 'muted', text: model.shown.line });

  const entries: PdfEntry[] = [];
  const groupAt = new Map(model.groups.map((group) => [group.members[0]!, group]));
  const changeAt = (number: number): PdfChange => {
    const change = model.changes[number - 1]!;
    const card = input.result.changes[input.order[number - 1]!];
    const picture = pictureKindOf(model.files.old.format, change.label);
    const words = wordsOf(change, data.words?.get(number));
    const muted = mutedOf(change, card, words !== undefined);
    return {
      number: change.number,
      symbol: change.symbol,
      type: change.type,
      label: change.label,
      // The location line writes the arrow as the word "to" (see withWordArrow).
      where: withWordArrow(change.where),
      markers: change.markers,
      ...(change.unsure ? { unsure: change.unsure } : {}),
      ...(change.detailLine ? { detail: change.detailLine } : {}),
      ...(change.oldValue !== undefined ? { oldValue: change.oldValue } : {}),
      ...(change.newValue !== undefined ? { newValue: change.newValue } : {}),
      ...(words ? { words } : {}),
      ...(muted ? { muted } : {}),
      // A Word picture card holds no picture in the report: the engine does not give the page the
      // picture's pixels (the owner's answer of 2026-11-16). The report says so, and so does the
      // card of an ODT, RTF or DOC file (13.10).
      ...(NO_PICTURE_FORMATS.has(model.files.old.format) && DOCUMENT_IMAGE_LABELS.has(change.label)
        ? { note: MESSAGES.pdfNoPicture } : {}),
      ...(picture ? { picture } : {}),
    };
  };
  for (let k = 0; k < model.changes.length; k++) {
    const change = model.changes[k]!;
    const group = groupAt.get(change.number);
    if (!group) {
      entries.push({ kind: 'change', change: changeAt(change.number) });
      continue;
    }
    entries.push({ kind: 'group', label: group.label, where: withWordArrow(change.where), ...(group.swap ? { swap: withWordArrow(group.swap) } : {}) });
    for (const member of group.members) entries.push({ kind: 'change', change: changeAt(member) });
    k += group.members.length - 1;
  }
  const first = model.changes[0];
  if (first) {
    summary.push({ kind: 'link', text: MESSAGES.pdfFirstChange(`${first.symbol} ${first.label} — ${withWordArrow(first.where)}`), change: first.number });
  }
  return { summary, entries, ...(data.drawings ? { drawings: data.drawings } : {}) };
}
