// @vitest-environment node
//
// The layout of the PNG export against the export model (Stage 9 Part D, plan decisions 6 and 11):
// which lines and which numbered boxes the picture draws, on the answer key's own pairs, with the
// real engine's result and the real export model. The picture itself is drawn by the browser
// (pngDraw.ts); this test says what it would draw.
//
// The text is measured with an estimate (there is no canvas in Node), so the lines are not the
// browser's lines; what is checked is what the picture holds: the changes it shows, the boxes it
// draws and where, and the cut-off line.
//
// A PDF pair needs the browser to draw its pages (pdf.js) and an SVG pair needs the browser's own
// drawing of the cleaned text, so those two are checked by the browser check
// (tools/browser-checks/exports.mjs) and not here.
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
import { isAreaCard, pictureBoxes } from '../pictureBoxes.ts';
import type { Shown } from '../Result.tsx';
import { exportModel, type ExportInput } from './model.ts';
import { layoutPng, PNG_COLOURS, PNG_COLUMN, PNG_MAX_PIXELS, PNG_WIDTH, pngPictureSize, pngSymbol, pngSymbolColours, type PngLayout, type PngMeasure } from './pngLayout.ts';
import { pngViews, type PictureSources, type PngViews } from './pngViews.ts';
import { LONG_LINE_CHARS, hasLongLine } from '../shortLine.ts';

// JPEG and WebP are decoded by the browser on the site; in Node, sharp stands in, as in the answer key (decision 89).
useDecoder(sharpDecoder);

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);

/** The fixed clock of the golden files: exported at 21:00 UTC, compared two minutes before, UTC+01:00. */
const CLOCK = { exportedAt: new Date('2026-11-15T21:00:00Z'), comparedAt: new Date('2026-11-15T20:58:00Z'), zoneOffsetMinutes: 60 };

type ChangeType = ChangeResult['type'];
type ChangeResult = ComparisonResult['changes'][number];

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
  readonly slider?: boolean;
}

const CASES: readonly Case[] = [
  { name: 'text-07-hundred-changes', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'text-07-modified-off', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, types: ['Modified'] },
  { name: 'text-07-search', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, query: 'tower' },
  { name: 'md-03-bold-added', dir: 'md-03-bold-added', ext: ['md', 'md'], switches: RICH },
  { name: 'text-01-words-edited', dir: 'text-01-words-edited', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'docx-20-repeated-swap', dir: 'docx-20-repeated-swap', ext: ['docx', 'docx'], switches: RICH },
  { name: 'img-02-several-areas-edited', dir: 'img-02-several-areas-edited', ext: ['png', 'png'], switches: [], slider: true },
  { name: 'img-12-camera-data-edited', dir: 'img-12-camera-data-edited', ext: ['jpg', 'jpg'], switches: [], slider: true },
  { name: 'text-03-paragraph-moved', dir: 'text-03-paragraph-moved', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'code-05-function-moved', dir: 'code-05-function-moved', ext: ['py', 'py'], switches: TEXT },
];

/** The result of a pair, with the document views the worker builds (the views the export draws). */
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
    ...(c.slider ? { slider: { cutoff: SENSITIVITY, defaultCutoff: SENSITIVITY, hidden: 0 } } : {}),
    ...CLOCK,
  };
}

/** The measure of the text in a test: an estimate of a sans-serif's width (there is no canvas here). */
const measure: PngMeasure = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  return text.length * size * 0.55;
};

/** The two pictures of an image result, with the pixels the site would draw (only their size matters here). */
function picturesOf(shown: Shown): PictureSources | undefined {
  const old = shown.fileDetails.old, newer = shown.fileDetails.new;
  if (!old.dimensions || !newer.dimensions) return undefined;
  const fake = (size: { width: number; height: number }) => ({ width: size.width, height: size.height, data: new Uint8ClampedArray(size.width * size.height * 4) });
  return {
    old: { name: old.name, size: old.dimensions, raster: fake(old.dimensions) },
    new: { name: newer.name, size: newer.dimensions, raster: fake(newer.dimensions) },
  };
}

/** The layout of the picture of a pair. */
async function layoutFor(c: Case): Promise<{ layout: PngLayout; shown: Shown; total: number; views: PngViews }> {
  const shown = await resultOf(c.dir, c.ext);
  const input = inputOf(shown, c);
  const model = exportModel(input);
  const pictures = picturesOf(shown);
  const views = await pngViews({
    shown, model, order: input.order,
    ...(pictures ? { pictures, imageBoxes: pictureBoxes(shown.changes) } : {}),
  });
  const layout = layoutPng({
    title: model.files.new.name,
    subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
    date: 'Exported at 2026-11-15 21:00 (UTC+01:00)',
    leftOut: model.leftOut.lines,
    pairs: views.pairs,
    key: views.key,
    rows: views.rows,
    total: views.total,
    cutLine: MESSAGES.pngMoreChanges,
    measure,
  });
  return { layout, shown, total: views.total, views };
}

/**
 * The layout of the picture of a pair whose one line is longer than LIMITS.longLineChars
 * (Stage 12 Part J, round 4, the owner's answer 12.34): the changed place is drawn shorter,
 * around its change, and the picture carries the quiet line.
 */
async function layoutOfLongLine(): Promise<{ layout: PngLayout; views: PngViews }> {
  const words = Array.from({ length: 400 }, (_, k) => `word${k}`);
  const oldText = words.join(' ');
  const newWords = [...words];
  newWords[200] = 'changed';
  const bytes = (text: string) => new TextEncoder().encode(`${text}\n`);
  const oldFile: InputFile = { name: 'old.txt', bytes: bytes(oldText) };
  const newFile: InputFile = { name: 'new.txt', bytes: bytes(newWords.join(' ')) };
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onDocuments: (o, n) => { docs = [o, n]; } });
  if (outcome.kind !== 'result') throw new Error(`refused: ${outcome.message}`);
  const view = docs ? buildDocumentView(docs[0], docs[1], outcome.changes, {}) : undefined;
  const shown = { ...outcome, ...(view ? { view } : {}) } as Shown;
  const input = inputOf(shown, { name: 'long-line', dir: 'long-line', ext: ['txt', 'txt'], switches: TEXT });
  const model = exportModel(input);
  const views = await pngViews({ shown, model, order: input.order });
  const layout = layoutPng({
    title: model.files.new.name,
    subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
    date: 'Exported at 2026-11-15 21:00 (UTC+01:00)',
    leftOut: model.leftOut.lines,
    quiet: hasLongLine(model.changes) ? MESSAGES.lineDrawnShorter : undefined,
    pairs: views.pairs,
    key: views.key,
    rows: views.rows,
    total: views.total,
    cutLine: MESSAGES.pngMoreChanges,
    measure,
  });
  return { layout, views };
}

/**
 * The layout of the picture of a pair made here: two texts with the names the two files have (a
 * .txt pair or a code pair).
 */
async function layoutOfText(oldText: string, newText: string, names: readonly [string, string]): Promise<{ layout: PngLayout; views: PngViews }> {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const oldFile: InputFile = { name: names[0], bytes: bytes(oldText) };
  const newFile: InputFile = { name: names[1], bytes: bytes(newText) };
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onDocuments: (o, n) => { docs = [o, n]; } });
  if (outcome.kind !== 'result') throw new Error(`refused: ${outcome.message}`);
  const view = docs ? buildDocumentView(docs[0], docs[1], outcome.changes, {}) : undefined;
  const shown = { ...outcome, ...(view ? { view } : {}) } as Shown;
  const input = inputOf(shown, { name: 'made-here', dir: 'made-here', ext: ['txt', 'txt'], switches: TEXT });
  const model = exportModel(input);
  const views = await pngViews({ shown, model, order: input.order });
  const layout = layoutPng({
    title: model.files.new.name,
    subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
    date: 'Exported at 2026-11-15 21:00 (UTC+01:00)',
    leftOut: model.leftOut.lines,
    pairs: views.pairs,
    key: views.key,
    rows: views.rows,
    total: views.total,
    cutLine: MESSAGES.pngMoreChanges,
    measure,
  });
  return { layout, views };
}

/** The four texts of the moved pairs: a paragraph and a line, each moved up and each moved down. */
const PARAGRAPHS = ['Alpha line one.', 'Beta line two.', 'Gamma line three.', 'Delta line four.'];
const paragraphDown = `${PARAGRAPHS[0]}\n\n${PARAGRAPHS[1]}\n\n${PARAGRAPHS[2]}\n\n${PARAGRAPHS[3]}\n`;
const paragraphUp = `${PARAGRAPHS[0]}\n\n${PARAGRAPHS[2]}\n\n${PARAGRAPHS[3]}\n\n${PARAGRAPHS[1]}\n`;
const LINES = ['const first = 1;', 'const second = 2;', 'const third = 3;', 'const fourth = 4;'];
const lineDown = `${LINES[0]}\n${LINES[1]}\n${LINES[2]}\n${LINES[3]}\n`;
const lineUp = `${LINES[0]}\n${LINES[2]}\n${LINES[3]}\n${LINES[1]}\n`;

describe('the layout of the PNG export (Stage 9 Part D, decision 6)', () => {
  it('a very long line is drawn shorter, around its change, and the quiet line says so (12.34)', async () => {
    const { layout, views } = await layoutOfLongLine();
    // The changed place: the words are cut around the change, with an ellipsis at both ends.
    const row = views.rows[0]!;
    const old = row.old?.map((p) => p.text).join('') ?? '';
    const newer = row.new?.map((p) => p.text).join('') ?? '';
    expect(old.length).toBeLessThan(LONG_LINE_CHARS + 40);
    expect(newer.length).toBeLessThan(LONG_LINE_CHARS + 40);
    expect(old.startsWith('…')).toBe(true);
    expect(old.endsWith('…')).toBe(true);
    expect(newer.startsWith('…')).toBe(true);
    expect(newer.endsWith('…')).toBe(true);
    // The change is in the part that is drawn.
    expect(newer).toContain('changed');
    // The quiet line, word for word.
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => (op.kind === 'text' ? op.text : ''));
    expect(texts).toContain(MESSAGES.lineDrawnShorter);
    expect(MESSAGES.lineDrawnShorter).toBe('This line is very long, so only the part around the change is shown.');
  });

  it('text-07: the cut-off line is at the top and at the foot, and the changes add up', async () => {
    const { layout, total } = await layoutFor(CASES[0]!);
    expect(total).toBe(100);
    // The picture is too tall for 100 changes, so it is cut.
    expect(layout.facts.cut).toBeDefined();
    const line = layout.facts.cut!.line;
    expect(line).toBe(MESSAGES.pngMoreChanges(layout.facts.cut!.count));
    // The line is in the "Left out" block at the top...
    expect(layout.facts.leftOut).toContain(line);
    expect(layout.facts.leftOut).not.toContain(MESSAGES.everyChangeIncluded);
    // ...and at the foot.
    const texts = layout.ops.filter((op) => op.kind === 'text');
    expect(texts.at(-1)?.text).toBe(line);
    // The changes the picture shows and the ones it leaves out are the hundred of the export.
    expect(layout.facts.changes.length + layout.facts.cut!.count).toBe(100);
    // The picture is within the limit of 16 megapixels.
    expect(layout.width * layout.height).toBeLessThanOrEqual(PNG_MAX_PIXELS);
  });

  it('text-07 with Modified off: the "Left out" block names the filter, and the picture is not cut', async () => {
    const { layout, total } = await layoutFor(CASES[1]!);
    expect(layout.facts.leftOut).toContain(MESSAGES.leftOutType('Modified'));
    expect(total).toBe(40);
    // Forty changes fit in the picture, so nothing is cut.
    expect(layout.facts.cut).toBeUndefined();
    expect(layout.facts.changes.length).toBe(40);
  });

  it('text-07 with a search: only the changes that match are in the picture', async () => {
    const { layout, total } = await layoutFor(CASES[2]!);
    expect(total).toBe(3);
    expect(layout.facts.changes.length).toBe(3);
    expect(layout.facts.leftOut).toContain(MESSAGES.leftOutSearch('tower'));
    expect(layout.facts.cut).toBeUndefined();
  });

  it('md-03: the change is named, with its symbol and its location', async () => {
    const { layout } = await layoutFor(CASES[3]!);
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => op.text);
    expect(texts).toContain('Formatting changed');
    expect(texts).toContain('Line 5');
  });

  it('text-01: the changed place is drawn with the old words struck and the new words highlighted', async () => {
    const { layout } = await layoutFor(CASES[4]!);
    const struck = layout.ops.filter((op) => op.kind === 'text' && op.strike);
    const highlighted = layout.ops.filter((op) => op.kind === 'text' && op.background);
    expect(struck.length).toBeGreaterThan(0);
    expect(highlighted.length).toBeGreaterThan(0);
    // The old words are struck in red and the new words are highlighted in green (SPEC section 2).
    expect(struck[0]!.kind).toBe('text');
    expect(highlighted[0]!.kind).toBe('text');
    if (struck[0]!.kind !== 'text' || highlighted[0]!.kind !== 'text') throw new Error('a text step');
    expect(struck[0]!.fill).toBe('#dc2626');
    expect(highlighted[0]!.fill).toBe('#16a34a');
  });

  it('docx-20: a table row\'s cells are separated, so the row never reads as one number', async () => {
    const { views } = await layoutFor(CASES[5]!);
    const row = views.rows.find((r) => r.label === 'Table row changed')!;
    // "Q4 | 1,400" and not "Q41,400": the cells are joined the way the Text View joins them.
    expect(row.old?.map((p) => p.text).join('')).toBe('Q4 | 1,400');
    expect(row.new?.map((p) => p.text).join('')).toBe('Q1 | 1,400');
  });

  it('docx-20: the three changes of the swap are in the picture', async () => {
    const { layout, total } = await layoutFor(CASES[5]!);
    expect(total).toBe(3);
    expect(layout.facts.changes.length).toBe(3);
    expect(layout.facts.changes.map((c) => c.label).sort()).toEqual(['Header changed', 'Table row changed', 'Text changed']);
  });

  it('img-02: the three boxes are drawn where the screen draws them', async () => {
    const { layout, shown } = await layoutFor(CASES[6]!);
    expect(layout.facts.boxes.length).toBe(3);
    // The boxes of the areas, in the order the list shows them.
    const areas = shown.changes.filter((card) => card.label.startsWith('Area'));
    expect(layout.facts.boxes.map((b) => b.number)).toEqual(areas.map((card) => card.location.kind === 'area' ? card.location.area : 0));
    // Each box is where the screen draws it: the area's own box, in the drawn picture's pixels.
    const picture = layout.facts.pictures.find((p) => p.id === 'new')!;
    const scale = picture.width / picture.naturalWidth;
    areas.forEach((card, k) => {
      if (!isAreaCard(card)) return;
      const box = layout.facts.boxes[k]!;
      expect(box.x - picture.x).toBeCloseTo(card.detail.box.x * scale, 0);
      expect(box.y - picture.y).toBeCloseTo(card.detail.box.y * scale, 0);
      expect(box.width).toBeCloseTo(card.detail.box.width * scale, 0);
    });
    // The key under the pictures names every change of the export.
    expect(layout.facts.leftOut).toContain(MESSAGES.everyChangeIncluded);
    expect(layout.ops.filter((op) => op.kind === 'box').length).toBe(3);
  });

  it('img-02: every box carries the type of its change, so the symbol can be drawn inside it (decision 201)', async () => {
    const { layout } = await layoutFor(CASES[6]!);
    const boxes = layout.ops.filter((op) => op.kind === 'box');
    expect(boxes.map((op) => op.type)).toEqual(['Modified', 'Modified', 'Modified']);
    // The symbol of each type is the one the summary counts use.
    expect(boxes.map((op) => pngSymbol(op.type))).toEqual(['~', '~', '~']);
    // The symbol's own colours: the type's tint, and the type's colour dark enough to read on it.
    expect(pngSymbolColours('Added')).toEqual({ bg: PNG_COLOURS.greenBg, fg: PNG_COLOURS.greenText });
    expect(pngSymbolColours('Removed')).toEqual({ bg: PNG_COLOURS.redBg, fg: PNG_COLOURS.redText });
    expect(pngSymbolColours('Modified')).toEqual({ bg: PNG_COLOURS.yellowBg, fg: PNG_COLOURS.yellowText });
  });

  it('a picture is drawn at most 4,000 px on its longer side (decision 6)', () => {
    // A wide picture fits its column.
    expect(pngPictureSize({ width: 800, height: 600 }, PNG_COLUMN)).toEqual({ width: 732, height: 549 });
    // A small picture is not made bigger.
    expect(pngPictureSize({ width: 300, height: 200 }, PNG_COLUMN)).toEqual({ width: 300, height: 200 });
    // A very large picture is made smaller, and never over 4,000 px on its longer side.
    const big = pngPictureSize({ width: 8000, height: 6250 }, PNG_COLUMN);
    expect(Math.max(big.width, big.height)).toBeLessThanOrEqual(4000);
    expect(big.width).toBe(732);
    // A tall picture is made smaller too, so the PNG stays within its limit.
    const tall = pngPictureSize({ width: 500, height: 20000 }, PNG_COLUMN);
    expect(Math.max(tall.width, tall.height)).toBeLessThanOrEqual(4000);
  });

  it('every pair: the picture is within the limits and holds the changes of the export', async () => {
    for (const c of CASES) {
      const { layout, total } = await layoutFor(c);
      expect(layout.width).toBe(1600);
      expect(layout.width * layout.height).toBeLessThanOrEqual(PNG_MAX_PIXELS);
      expect(layout.height).toBeLessThanOrEqual(10000);
      for (const change of layout.facts.changes) expect(change.label).toBeTruthy();
      expect(layout.facts.changes.length + (layout.facts.cut?.count ?? 0)).toBe(total);
    }
  });
});

/**
 * A moved card in the PNG export (Stage 12 Part K, round 2, the owner's answer of 2026-12-03,
 * 12.40): the old place and the new place are drawn, the way the screen's Side by Side draws them.
 */
describe('a moved card in the PNG export (12.40)', () => {
  it('a .txt pair with a paragraph moved up: the old place and the new place, each with its own note', async () => {
    const { layout, views } = await layoutFor(CASES[8]!);
    const row = views.rows[0]!;
    expect(row.label).toBe('Paragraph moved');
    // Both sides are drawn.
    expect(row.old).toBeDefined();
    expect(row.new).toBeDefined();
    // Each side has its own note, in the screen's own words.
    expect(row.oldTag).toBe('Moved to Line 1');
    expect(row.newTag).toBe('Moved from Line 7');
    // The notes are drawn in the picture.
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => op.text);
    expect(texts).toContain('Moved to Line 1');
    expect(texts).toContain('Moved from Line 7');
  });

  it('a .txt pair with a paragraph moved down: the old place and the new place, each with its own note', async () => {
    const { layout, views } = await layoutOfText(paragraphDown, paragraphUp, ['old.txt', 'new.txt']);
    const row = views.rows[0]!;
    expect(row.label).toBe('Paragraph moved');
    expect(row.old).toBeDefined();
    expect(row.new).toBeDefined();
    expect(row.oldTag).toBe('Moved to Line 7');
    expect(row.newTag).toBe('Moved from Line 3');
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => op.text);
    expect(texts).toContain('Moved to Line 7');
    expect(texts).toContain('Moved from Line 3');
  });

  it('a code pair with a line moved down: the old place and the new place, each with its own note', async () => {
    const { layout, views } = await layoutFor(CASES[9]!);
    const row = views.rows[0]!;
    expect(row.label).toBe('Line moved');
    expect(row.old).toBeDefined();
    expect(row.new).toBeDefined();
    expect(row.oldTag).toBe('Moved to Line 6');
    expect(row.newTag).toBe('Moved from Line 2');
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => op.text);
    expect(texts).toContain('Moved to Line 6');
    expect(texts).toContain('Moved from Line 2');
  });

  it('a code pair with a line moved up: the old place and the new place, each with its own note', async () => {
    const { layout, views } = await layoutOfText(lineDown, lineUp, ['old.js', 'new.js']);
    const row = views.rows[0]!;
    expect(row.label).toBe('Line moved');
    expect(row.old).toBeDefined();
    expect(row.new).toBeDefined();
    expect(row.oldTag).toBe('Moved to Line 4');
    expect(row.newTag).toBe('Moved from Line 2');
    const texts = layout.ops.filter((op) => op.kind === 'text').map((op) => op.text);
    expect(texts).toContain('Moved to Line 4');
    expect(texts).toContain('Moved from Line 2');
  });
});

/**
 * A code result whose line is one long run (Stage 12 Part K, round 4, the owner's answer of
 * 2026-12-04, 12.42): the picture holds the change, and the text it draws lies inside the picture.
 */
describe('a code result whose line is one long run (12.42)', () => {
  /** A one-line .js file of about 1 MB whose line is one run of letters, with one character changed. */
  function oneRunPair(): [InputFile, InputFile] {
    const half = 499_000;
    const old = `const value = '${'a'.repeat(half * 2)}';`;
    const at = old.indexOf('a', Math.floor(old.length / 2));
    const newer = old.slice(0, at) + 'b' + old.slice(at + 1);
    const bytes = (text: string) => new TextEncoder().encode(`${text}\n`);
    return [
      { name: 'old.js', bytes: bytes(old) },
      { name: 'new.js', bytes: bytes(newer) },
    ];
  }

  it('the picture holds the change, and every text it draws lies inside the picture', async () => {
    const pair = oneRunPair();
    let docs: [DocumentModel, DocumentModel] | undefined;
    const outcome = await compareFiles(pair[0], pair[1], {}, { onDocuments: (o, n) => { docs = [o, n]; } });
    if (outcome.kind !== 'result') throw new Error(`refused: ${outcome.message}`);
    const view = docs ? buildDocumentView(docs[0], docs[1], outcome.changes, {}) : undefined;
    const shown = { ...outcome, ...(view ? { view } : {}) } as Shown;
    const input = inputOf(shown, { name: 'one-run', dir: 'one-run', ext: ['js', 'js'], switches: TEXT });
    const model = exportModel(input);
    const views = await pngViews({ shown, model, order: input.order });
    // The new side of the change holds the character that changed, with the ellipsis at the cut.
    const newer = views.rows[0]?.new?.map((p) => p.text).join('') ?? '';
    expect(newer).toContain('b');
    expect(newer).toContain('…');
    // The text the picture draws lies inside the picture: nothing is drawn past its right edge.
    const layout = layoutPng({
      title: model.files.new.name,
      subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
      date: 'Exported at 2026-11-15 21:00 (UTC+01:00)',
      leftOut: model.leftOut.lines,
      pairs: views.pairs,
      key: views.key,
      rows: views.rows,
      total: views.total,
      cutLine: MESSAGES.pngMoreChanges,
      measure,
    });
    for (const op of layout.ops) {
      if (op.kind !== 'text') continue;
      expect(op.x + measure(op.text, op.font)).toBeLessThanOrEqual(PNG_WIDTH);
    }
  });
});

/**
 * A line with no real change to centre on (Stage 12 Part K, round 5, the owner's answer of
 * 2026-12-07, 12.44): the picture draws the cut line of a line that was added or removed, and the
 * text it draws lies inside the picture. A line that was left unchanged is context: the picture
 * draws the changed place only, so it holds no run over the limit.
 */
describe('a code result whose line has no real change to centre on (12.44)', () => {
  /** The 1 MB line that is one run, and the short line beside it: the pairs (A), (B) and (C). */
  const RUN = `const value = '${'a'.repeat(998_000)}';`;
  const SHORT = 'const first = 1;';
  const bytes = (lines: readonly string[]) => new TextEncoder().encode(`${lines.join('\n')}\n`);
  function pairOf(kind: 'A' | 'B' | 'C'): [InputFile, InputFile] {
    if (kind === 'A') return [{ name: 'old.js', bytes: bytes([SHORT]) }, { name: 'new.js', bytes: bytes([SHORT, RUN]) }];
    if (kind === 'B') return [{ name: 'old.js', bytes: bytes([SHORT, RUN]) }, { name: 'new.js', bytes: bytes([SHORT]) }];
    return [{ name: 'old.js', bytes: bytes([RUN, 'const last = 1;']) }, { name: 'new.js', bytes: bytes([RUN, 'const last = 2;']) }];
  }
  /** What the picture draws for the run line: the 15 characters before the run, its first 1,000 characters and one ellipsis. */
  const DRAWN = `const value = '${'a'.repeat(LONG_LINE_CHARS)}…`;

  /** What the PNG export draws for a pair, and the layout of the picture. */
  async function drawnOf(kind: 'A' | 'B' | 'C'): Promise<{ views: PngViews; layout: PngLayout }> {
    const pair = pairOf(kind);
    let docs: [DocumentModel, DocumentModel] | undefined;
    const outcome = await compareFiles(pair[0], pair[1], {}, { onDocuments: (o, n) => { docs = [o, n]; } });
    if (outcome.kind !== 'result') throw new Error(`refused: ${outcome.message}`);
    const view = docs ? buildDocumentView(docs[0], docs[1], outcome.changes, {}) : undefined;
    const shown = { ...outcome, ...(view ? { view } : {}) } as Shown;
    const input = inputOf(shown, { name: `run-${kind}`, dir: `run-${kind}`, ext: ['js', 'js'], switches: TEXT });
    const model = exportModel(input);
    const views = await pngViews({ shown, model, order: input.order });
    const layout = layoutPng({
      title: model.files.new.name,
      subtitle: `Old: ${model.files.old.name} · New: ${model.files.new.name}`,
      date: 'Exported at 2026-11-15 21:00 (UTC+01:00)',
      leftOut: model.leftOut.lines,
      pairs: views.pairs,
      key: views.key,
      rows: views.rows,
      total: views.total,
      cutLine: MESSAGES.pngMoreChanges,
      measure,
    });
    return { views, layout };
  }

  it('(A) the added line is cut, and every text the picture draws lies inside the picture', async () => {
    const { views, layout } = await drawnOf('A');
    const newer = views.rows[0]?.new?.map((p) => p.text).join('') ?? '';
    expect(newer).toBe(DRAWN);
    expect(views.rows[0]?.old).toBeUndefined();
    for (const op of layout.ops) {
      if (op.kind !== 'text') continue;
      expect(op.x + measure(op.text, op.font)).toBeLessThanOrEqual(PNG_WIDTH);
    }
  });

  it('(B) the removed line is cut, and every text the picture draws lies inside the picture', async () => {
    const { views, layout } = await drawnOf('B');
    const older = views.rows[0]?.old?.map((p) => p.text).join('') ?? '';
    expect(older).toBe(DRAWN);
    expect(views.rows[0]?.new).toBeUndefined();
    for (const op of layout.ops) {
      if (op.kind !== 'text') continue;
      expect(op.x + measure(op.text, op.font)).toBeLessThanOrEqual(PNG_WIDTH);
    }
  });

  it('(C) the picture draws the changed place only, and holds no text over the limit', async () => {
    const { views, layout } = await drawnOf('C');
    // The run line is context: the picture draws the changed short line, and nothing over the limit.
    const texts = views.rows.flatMap((row) => [...(row.old ?? []), ...(row.new ?? [])].map((p) => p.text));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((text) => text.length <= LONG_LINE_CHARS)).toBe(true);
    for (const op of layout.ops) {
      if (op.kind !== 'text') continue;
      expect(op.text.length).toBeLessThanOrEqual(LONG_LINE_CHARS);
      expect(op.x + measure(op.text, op.font)).toBeLessThanOrEqual(PNG_WIDTH);
    }
  });
});
