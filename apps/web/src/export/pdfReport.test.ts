// @vitest-environment node
//
// The plan of the PDF report (Stage 9 Part E2a, plan decisions 1, 7 and 8): the summary page and
// the changes, on the answer key's own pairs, with the real engine's result and the real export
// model. The report itself is drawn by the browser (pdf.ts); this test says what it would hold.
//
// A PDF pair needs the browser to draw its pages (pdf.js) and an SVG pair needs the browser's own
// drawing of the cleaned text, so the pictures of those two are checked by the browser check
// (tools/browser-checks/exports.mjs) and not here. The scan pair (pdf-09) needs the reading
// engine, so its marker is checked by the browser check too.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MESSAGES, SENSITIVITY, buildDocumentView, compareFiles,
  type ComparisonResult, type ContentType, type DocumentModel, type InputFile, type Switch,
} from '@diffdoc/engine';
import { buildWordView } from '../../../../packages/engine/src/view/word.ts';
import { useDecoder } from '../../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { listOrder, listRows } from '../listRows.ts';
import { cardMatches } from '../search.ts';
import type { Shown } from '../Result.tsx';
import { exportModel, type ExportInput } from './model.ts';
import { buildReport, type PdfReport } from './pdfReport.ts';
import { PDF_LINE_HEIGHT, splitToWidth } from './pdf.ts';
import { pdfWords } from './pdfViews.ts';

// JPEG and WebP are decoded by the browser on the site; in Node, sharp stands in, as in the answer key (decision 89).
useDecoder(sharpDecoder);

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);

/** The fixed clock of the golden files: exported at 21:00 UTC, compared two minutes before, UTC+01:00. */
const CLOCK = { exportedAt: new Date('2026-11-15T21:00:00Z'), comparedAt: new Date('2026-11-15T20:58:00Z'), zoneOffsetMinutes: 60 };

type ChangeType = ComparisonResult['changes'][number]['type'];

/** The switches each format shows (Result.tsx, IGNORE_SWITCHES). */
const TEXT: readonly Switch[] = ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'];
const RICH: readonly Switch[] = [...TEXT, 'ignoreFormatting'];

interface Case {
  readonly name: string;
  readonly dir: string;
  readonly ext: readonly [string, string];
  readonly switches: readonly Switch[];
  readonly types?: readonly ChangeType[];
  readonly contents?: readonly ContentType[];
  readonly query?: string;
}

const CASES: readonly Case[] = [
  { name: 'text-07-hundred-changes', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'text-07-modified-off', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, types: ['Modified'] },
  { name: 'text-07-search', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, query: 'tower' },
  { name: 'docx-20-repeated-swap', dir: 'docx-20-repeated-swap', ext: ['docx', 'docx'], switches: RICH },
  { name: 'text-03-paragraph-moved', dir: 'text-03-paragraph-moved', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'img-34-real-market', dir: 'img-34-real-market', ext: ['jpg', 'jpg'], switches: [] },
];

/** The result of a pair, with the document views the worker builds (the views the report reads). */
async function resultOf(dir: string, ext: readonly [string, string]): Promise<Shown> {
  const file = (side: string, e: string): InputFile => ({ name: `${side}.${e}`, bytes: new Uint8Array(readFileSync(new URL(`${dir}/${side}.${e}`, KEY))) });
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(file('old', ext[0]), file('new', ext[1]), {}, { onDocuments: (o, n) => { docs = [o, n]; } });
  if (outcome.kind !== 'result') throw new Error(`${dir}: refused: ${outcome.message}`);
  const view = docs
    ? (docs[0].format === 'docx' || docs[0].format === 'pdf'
      ? buildWordView(docs[0], docs[1], outcome.changes, {})
      : buildDocumentView(docs[0], docs[1], outcome.changes, {}))
    : undefined;
  return { ...outcome, ...(view ? { view } : {}) } as Shown;
}

/** The export input the screen hands over: the list order as the screen makes it. */
function inputOf(result: Shown, c: Case): ExportInput {
  const types = c.types ?? [], contents = c.contents ?? [], query = c.query ?? '';
  const visible = result.changes.flatMap((card, k) => (!types.includes(card.type) && !contents.includes(card.contentType)
    && (!query || cardMatches(card, query, undefined)) ? [k] : []));
  return {
    result,
    order: listOrder(listRows(result.changes, visible)),
    filters: { types, contents },
    query,
    switches: { available: c.switches, on: [], hidden: {} },
    ...CLOCK,
  };
}

/** The plan of the report of a pair. */
async function reportFor(c: Case): Promise<{ report: PdfReport; shown: Shown; input: ExportInput }> {
  const shown = await resultOf(c.dir, c.ext);
  const input = inputOf(shown, c);
  const model = exportModel(input);
  const report = buildReport({ model, input, words: pdfWords(shown, input.order) });
  return { report, shown, input };
}

/** The text of the summary page's lines. */
const summaryTexts = (report: PdfReport) => report.summary.map((item) => item.text);

describe('the plan of the PDF report (Stage 9 Part E2a, decisions 1, 7 and 8)', () => {
  it('text-07: the summary page holds the files, the times, the "Left out" block, the totals and the link', async () => {
    const { report, input } = await reportFor(CASES[0]!);
    const texts = summaryTexts(report);
    // The files compared.
    expect(texts).toContain('new.txt');
    expect(texts.some((text) => text.startsWith('Old: old.txt') && text.includes('New: new.txt'))).toBe(true);
    // The time the report was made, and the time the comparison was made (they differ).
    expect(texts.some((text) => text.includes('Exported at 2026-11-15 22:00 (UTC+01:00)'))).toBe(true);
    expect(texts.some((text) => text.includes('Compared at 2026-11-15 21:58 (UTC+01:00)'))).toBe(true);
    // The "Left out of this export" block, at the top of the report.
    expect(texts).toContain(MESSAGES.leftOutTitle);
    expect(texts).toContain(MESSAGES.everyChangeIncluded);
    // The totals by change type and by content type.
    expect(texts).toContain(MESSAGES.pdfTotalsByType);
    expect(texts).toContain('100 changes detected · 20 added · 20 removed · 60 modified');
    expect(texts).toContain(MESSAGES.pdfTotalsByContent);
    expect(texts).toContain('Text (100)');
    // The link to the first change.
    const link = report.summary.find((item) => item.kind === 'link');
    expect(link?.kind).toBe('link');
    expect(link?.change).toBe(1);
    expect(link && 'text' in link ? link.text : '').toContain('Text changed');
    // Every change the list shows is in the report, in list order.
    const changes = report.entries.filter((entry) => entry.kind === 'change');
    expect(changes.length).toBe(input.order.length);
    expect(changes.map((entry) => entry.kind === 'change' ? entry.change.number : 0)).toEqual([...input.order.keys()].map((k) => k + 1));
  });

  it('text-07 with Modified off: the "Left out" block names the filter, and the report holds 40 changes', async () => {
    const { report } = await reportFor(CASES[1]!);
    expect(summaryTexts(report)).toContain(MESSAGES.leftOutType('Modified'));
    expect(report.entries.filter((entry) => entry.kind === 'change').length).toBe(40);
  });

  it('text-07 with a search: only the changes that match are in the report', async () => {
    const { report } = await reportFor(CASES[2]!);
    expect(summaryTexts(report)).toContain(MESSAGES.leftOutSearch('tower'));
    expect(report.entries.filter((entry) => entry.kind === 'change').length).toBe(3);
  });

  it('docx-20: the group is one row with its cards, and the table row reads "Q4 | 1,400"', async () => {
    const { report } = await reportFor(CASES[3]!);
    const group = report.entries.find((entry) => entry.kind === 'group');
    expect(group?.kind).toBe('group');
    expect(group && 'label' in group ? group.label : '').toContain('Text changed');
    // The swap in words, as the screen writes it, with the arrow as the word "to" (the report's
    // font has no glyph for the arrow).
    expect(group && 'swap' in group ? group.swap : '').toBe('“Q4” to “Q1”');
    // The row's words: the cells joined the Text View's way.
    const row = report.entries.find((entry) => entry.kind === 'change' && entry.change.label === 'Table row changed');
    const words = row?.kind === 'change' ? row.change.words ?? [] : [];
    // The row's cells, joined the Text View's way: the old cell struck, the new cell highlighted.
    expect(words.map((word) => word.text).join('')).toBe('Q4Q1 | 1,400');
    expect(words.map((word) => word.op)).toEqual(['removed', 'added', 'same', 'same']);
  });

  it('text-03: a moved paragraph prints its text once, not "text → text"', async () => {
    const { report } = await reportFor(CASES[4]!);
    const change = report.entries.find((entry) => entry.kind === 'change');
    expect(change?.kind).toBe('change');
    const words = change?.kind === 'change' ? change.change.words ?? [] : [];
    const text = words.map((word) => word.text).join('');
    expect(text).toContain('Safety note');
    // The text once: no arrow, and the text is not written twice.
    expect(text).not.toContain('→');
    expect(change?.kind === 'change' ? change.change.muted ?? [] : []).toEqual([]);
    // The location line writes the arrow as the word "to": the report's font has no glyph for it,
    // and a word is real text (the owner's fix of 2026-11-16, the second round).
    expect(change?.kind === 'change' ? change.change.where : '').toMatch(/^Line \d+ to Line \d+$/);
  });

  it('text-01: a card with marked words says what changed once, and a card without them says the old and the new value', async () => {
    // A Text changed card: its marked words are the report's account of the change, so the old and
    // the new value are not written again (the owner's fix of 2026-11-16, the second round).
    const text01 = await reportFor({ ...CASES[0]!, name: 'text-01', dir: 'text-01-words-edited', ext: ['txt', 'txt'] });
    const marked = text01.report.entries.find((entry) => entry.kind === 'change' && entry.change.words?.length);
    expect(marked?.kind).toBe('change');
    expect(marked?.kind === 'change' ? marked.change.muted ?? [] : []).toEqual([]);
    // A card with no marked words (a formatting change): the report says the old and the new value.
    const property = await reportFor({ ...CASES[0]!, name: 'md-03', dir: 'md-03-bold-added', ext: ['md', 'md'], switches: RICH });
    const quiet = property.report.entries.find((entry) => entry.kind === 'change');
    expect(quiet?.kind).toBe('change');
    expect(quiet?.kind === 'change' ? quiet.change.words ?? [] : []).toEqual([]);
    expect(quiet?.kind === 'change' ? quiet.change.muted ?? [] : []).toHaveLength(1);
    expect(quiet?.kind === 'change' ? (quiet.change.muted ?? [])[0] : '').toContain('→');
  });

  it('img-34: the area cards have their crops (the picture of the change, decision 8)', async () => {
    const { report } = await reportFor(CASES[5]!);
    const changes = report.entries.filter((entry) => entry.kind === 'change');
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.every((entry) => entry.kind === 'change' && entry.change.picture === 'crops')).toBe(true);
  });
});

describe('a word too long for the line in the PDF report (12.39)', () => {
  /** The width of a text, for the test: every character is the same width (a monospace measure). */
  const each = 10;
  const measure = (text: string): number => text.length * each;

  it('is one piece when it fits', () => {
    expect(splitToWidth('hello', 100, measure)).toEqual(['hello']);
  });

  it('is broken at the character, and nothing is lost and nothing is doubled', () => {
    const word = 'abcdefghij';
    const pieces = splitToWidth(word, 30, measure);
    expect(pieces).toEqual(['abc', 'def', 'ghi', 'j']);
    // The pieces, put one after the other, are the word itself.
    expect(pieces.join('')).toBe(word);
  });

  it('keeps a character that is wider than the line, and loses nothing', () => {
    const pieces = splitToWidth('ab', 5, measure);
    expect(pieces.join('')).toBe('ab');
  });

  it('breaks a word of a million characters without measuring every prefix of it', () => {
    const word = 'x'.repeat(1_000_000);
    const pieces = splitToWidth(word, 1000, (text) => text.length);
    expect(pieces.join('')).toBe(word);
    expect(pieces.length).toBe(1000);
    // Every piece fits the line.
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(1000);
  });

  it('needs as many lines as the word is long', () => {
    // A line of the report is 499 points wide (PDF_TEXT_WIDTH) and the body is 10.5 points, so
    // about 95 characters fit on it. A word of 1,000,000 characters needs over 10,000 lines.
    const pieces = splitToWidth('x'.repeat(1_000_000), 499, (text) => text.length * 5.25);
    expect(pieces.length * PDF_LINE_HEIGHT).toBeGreaterThan(10_000 * PDF_LINE_HEIGHT);
  });
});
