// PDF lines into the shared language and compared (Part C2; SPEC Stage 4 decisions 72 to 79).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zlibSync } from 'fflate';
import { groupLines, readPdf, readPdfText, type Item, type PdfLine } from './read.ts';
import { lineSteps } from './layout.ts';
import { buildPdf, type FixturePage, type FixtureText } from './fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import { summarize } from '../../model/result.ts';
import { textOf, isTextBlock } from '../../compare/text.ts';
import type { ChangeCard } from '../../model/change.ts';

/**
 * A page of one column: each string is a line, "" a paragraph gap. Lines
 * start at the top (y 742) every 18 points; a gap adds 12 more.
 */
function column(lines: readonly string[], x = 72, top = 742): FixtureText[] {
  const out: FixtureText[] = [];
  let y = top;
  for (const line of lines) {
    if (line === '') { y -= 12; continue; }
    out.push({ text: line, x, y });
    y -= 18;
  }
  return out;
}
const page = (lines: readonly string[], more: Partial<FixturePage> = {}): FixturePage => ({ texts: column(lines), ...more });
const pdf = (...pages: FixturePage[]) => buildPdf({ pages });
const paragraphs = async (bytes: Uint8Array) => (await readPdf(bytes, 'x.pdf')).story.filter(isTextBlock).map((b) => `p${b.placement.page}: ${textOf(b)}`);
async function compare(a: Uint8Array, b: Uint8Array) {
  const outcome = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: a }, { name: 'b.pdf', bytes: b });
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return outcome;
}
const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}${c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;
const FULL = 'This line of body text is written so that it runs right across the width of the text area here';

// ---- Step 1: never skip a page silently (decision 72)

test('a page pdf.js cannot fully read refuses the whole file; a page with no text reads as empty', async () => {
  const garbage = buildPdf({ pages: [page(['Page one.']), { texts: [], rawContent: { data: 'BT not a flate stream ET', filter: '/FlateDecode' } }, page(['Page three.'])] });
  await assert.rejects(readPdfText(garbage), (e) => e instanceof ReadRefusal && e.refusal === MESSAGES.unsafe);
  const empty = await readPdfText(pdf(page(['Page one.']), { texts: [] }, page(['Page three.'])));
  assert.deepEqual(empty.pages.map((p) => p.lines.length), [1, 0, 1]);
});

test('known limit: a cut-off compressed stream that pdf.js decodes without a warning reads as partial (decision 79)', async () => {
  const ops = 'BT /F1 12 Tf 72 700 Td (Page two) Tj ET';
  const packed = Array.from(zlibSync(Uint8Array.from(ops, (c) => c.charCodeAt(0))), (c) => String.fromCharCode(c)).join('');
  const cut = buildPdf({ pages: [page(['Page one.']), { texts: [], rawContent: { data: packed.slice(0, Math.floor(packed.length / 2)), filter: '/FlateDecode' } }] });
  const read = await readPdfText(cut);
  assert.deepEqual(read.pages.map((p) => p.lines.length), [1, 0]);
});

// ---- Step 2: lines into paragraphs in reading order (decision 73)

test('small raised or lowered text joins its line; it never becomes a line of its own', async () => {
  const bytes = buildPdf({ pages: [{ texts: [
    // Right after the word they belong to, as real files place them ("1932" ends at about x 222, "H" at about 128).
    { text: 'The bridge was built in 1932', x: 72, y: 700 }, { text: '1', x: 222.5, y: 705, size: 7 }, { text: ' and painted.', x: 226.5, y: 700 },
    { text: 'Water is H', x: 72, y: 682 }, { text: '2', x: 128.2, y: 679, size: 7 }, { text: 'O here.', x: 132.3, y: 682 },
  ] }] });
  const lines = (await readPdfText(bytes)).pages[0]!.lines.map((l) => l.text);
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /^The bridge was built in 1932 ?1 ?and painted\.$/);
  assert.match(lines[1]!, /^Water is H ?2 ?O here\.$/);
});

const left = (lines: string[]) => column(lines, 72, 700);
const right = (lines: string[]) => column(lines, 320, 700);

test('reading order: a full-width title above two columns reads title, left column, right column', async () => {
  const bytes = buildPdf({ pages: [{ texts: [
    { text: 'A full width title that runs across both of the columns below it', x: 72, y: 760, size: 16 },
    ...right(['Right column one', 'right column two.']), ...left(['Left column one', 'left column two.']),
  ] }] });
  assert.deepEqual(await paragraphs(bytes), [
    'p1: A full width title that runs across both of the columns below it',
    'p1: Left column one left column two.', 'p1: Right column one right column two.',
  ]);
});

test('reading order: three columns, left to right', async () => {
  const bytes = buildPdf({ pages: [{ texts: [...column(['Third one', 'third two.'], 400, 700), ...column(['First one', 'first two.'], 72, 700), ...column(['Second one', 'second two.'], 236, 700)] }] });
  assert.deepEqual(await paragraphs(bytes), ['p1: First one first two.', 'p1: Second one second two.', 'p1: Third one third two.']);
});

test('a page of one column is never split, even with short and indented lines', async () => {
  const bytes = pdf(page(['A short line', '    Indented a little', 'A much longer line of text that runs on and on', 'end.']));
  assert.equal((await paragraphs(bytes)).length <= 2, true);
  assert.deepEqual((await readPdf(bytes, 'x.pdf')).story.flatMap((b) => (isTextBlock(b) ? [textOf(b)] : [])).join(' ').split(' ').filter(Boolean).length, 18);
});

test('paragraph breaks: a wide gap or an indent; lines join with one space; a line-end hyphen before lowercase is dropped', async () => {
  const bytes = buildPdf({ pages: [{ texts: [
    ...column(['The first paragraph has two', 'lines of text.', '', 'The second para-', 'graph is hyphenated.']),
    { text: 'Indented third paragraph', x: 96, y: 640 }, { text: 'starts with an indent.', x: 72, y: 622 },
  ] }] });
  assert.deepEqual(await paragraphs(bytes), [
    'p1: The first paragraph has two lines of text.', 'p1: The second paragraph is hyphenated.',
    'p1: Indented third paragraph starts with an indent.',
  ]);
});

test('normal line step: per font size, from lines at one left edge, the smallest common step (decision 88)', () => {
  const line = (baseline: number, x = 63.6, fontSize = 10.5): PdfLine => ({ text: 't', x, baseline, width: 100, fontSize });
  // 10.5 pt: steps of 14 inside paragraphs and 21 between one-line items; 9 pt: a table at 22.
  const steps = lineSteps([[
    line(700), line(686), line(672), line(651), line(637), line(616), line(595, 85.6), line(574, 85.6), line(553, 85.6), line(532, 85.6),
    line(400, 87, 9), line(378, 87, 9), line(356, 87, 9), line(334, 87, 9),
  ]]);
  assert.equal(steps(10.5), 14);
  assert.equal(steps(9), 22);
  // A size with too few steps uses single spacing.
  assert.equal(steps(16), 1.25 * 16);
});

test('paragraph breaks: a step wider than 1.4 times the normal step for the size, even when most steps are wide (decision 88)', async () => {
  // As pdf-real-01: a two-line paragraph at 14 pt steps, then one-line items 21 pt apart.
  const at = (text: string, y: number, x = 72): FixtureText => ({ text, x, y, size: 10.5 });
  const bytes = buildPdf({ pages: [{ texts: [
    at('The first paragraph has a first line', 700), at('and a second line.', 686),
    at('The second paragraph is one line', 672), at('and so is the third.', 658),
    at('The intake checklist is:', 637),
    at('Item one.', 616, 94), at('Item two.', 595, 94), at('Item three.', 574, 94), at('Item four.', 553, 94),
  ] }] });
  assert.deepEqual(await paragraphs(bytes), [
    'p1: The first paragraph has a first line and a second line. The second paragraph is one line and so is the third.',
    'p1: The intake checklist is:', 'p1: Item one.', 'p1: Item two.', 'p1: Item three.', 'p1: Item four.',
  ]);
});

test('a line whose size differs by more than 10 percent from the line above starts a paragraph; headings stay plain paragraphs (decision 88)', async () => {
  // As pdf-real-01: 20 pt title, 8.5 pt label, 16 pt heading, 10.5 pt body; each step is close to the body's.
  const bytes = buildPdf({ pages: [{ texts: [
    { text: 'Northstar Support Guide', x: 72, y: 714, size: 20 }, { text: 'Version: OLD', x: 72, y: 700, size: 8.5 },
    { text: 'Purpose', x: 72, y: 684, size: 16 },
    { text: 'This guide explains how the team', x: 72, y: 670, size: 10.5 }, { text: 'receives requests.', x: 72, y: 656, size: 10.5 },
    { text: 'Slightly bigger text', x: 72, y: 642, size: 11 },
  ] }] });
  assert.deepEqual(await paragraphs(bytes), [
    'p1: Northstar Support Guide', 'p1: Version: OLD', 'p1: Purpose',
    'p1: This guide explains how the team receives requests. Slightly bigger text',
  ]);
  assert.deepEqual((await readPdf(bytes, 'x.pdf')).story.map((b) => b.kind), ['paragraph', 'paragraph', 'paragraph', 'paragraph']);
});

test('a line\'s size is the size of most of its characters, not its biggest glyph (decision 88)', () => {
  const lines = groupLines([
    { text: 'x', x: 63.6, y: 517.2, width: 9.5, size: 12 },
    { text: 'Confirm the customer\'s preferred contact method.', x: 76, y: 518.7, width: 208.9, size: 10.5 },
  ]);
  assert.deepEqual(lines.map((l) => [l.fontSize, l.baseline]), [[10.5, 518.7]]);
});

test('bullets: a glyph in another font, first on its line, stays on its line and is dropped (pdf.js item order from pdf-real-01, decision 88)', () => {
  // Exactly as pdf.js gives them: the 12 pt ZapfDingbats "l" first, 1.5 pt lower, then its text 12.5 pt to the right.
  // (The space item between them is dropped as only spaces.) The gap is over one font size, so before
  // decision 88 the glyph became a line of its own and, being lower, was read after its text.
  const lines = groupLines([
    { text: 'The intake checklist is:', x: 63.6, y: 539.7, width: 97.1, size: 10.5, font: 'g_d0_f2' },
    { text: 'l', x: 63.6, y: 517.2, width: 9.5, size: 12, font: 'g_d0_f4' },
    { text: 'Confirm the customer\'s preferred contact method.', x: 85.6, y: 518.7, width: 208.9, size: 10.5, font: 'g_d0_f2' },
    { text: 'l', x: 63.6, y: 496.2, width: 9.5, size: 12, font: 'g_d0_f4' },
    { text: 'Record the issue and any error message.', x: 85.6, y: 497.7, width: 168.8, size: 10.5, font: 'g_d0_f2' },
  ]);
  assert.deepEqual(lines.map((l) => [l.text, l.x, l.fontSize, l.bullet ?? false]), [
    ['The intake checklist is:', 63.6, 10.5, false],
    ['Confirm the customer\'s preferred contact method.', 85.6, 10.5, true],
    ['Record the issue and any error message.', 85.6, 10.5, true],
  ]);
});

test('bullets: Unicode and private-use bullets count on their own, in any font (decision 88c)', () => {
  const at = (text: string, x: number, width: number, font = 'f1', size = 10): Item => ({ text, x, y: 700, width, size, font });
  const read = (...items: Item[]) => groupLines(items).map((l) => [l.text, l.bullet ?? false]);
  const body = at('Text of the item after the mark', 85, 120);
  // "• text" in one item, in the text's own font: dropped.
  assert.deepEqual(read(at('• Glyph and text in one item', 72, 150)), [['Glyph and text in one item', true]]);
  // Its own item, same font, any size and gap: dropped.
  assert.deepEqual(read(at('•', 72, 5), body), [['Text of the item after the mark', true]]);
  assert.deepEqual(read(at('▪', 72, 5, 'f1', 20), { ...body, x: 78 }), [['Text of the item after the mark', true]]);
  // Private-use bullets (Symbol, Wingdings): dropped, in the same font or another.
  for (const mark of ['\uF0B7', '\uF0A7', '\uF076', '\uF0D8']) {
    assert.deepEqual(read(at(mark, 72, 5), body), [['Text of the item after the mark', true]]);
    assert.deepEqual(read(at(mark, 72, 5, 'f2'), body), [['Text of the item after the mark', true]]);
  }
  // A glyph inside an item with no space after it is text.
  assert.deepEqual(read(at('•Glyph glued to its text', 72, 150)), [['•Glyph glued to its text', false]]);
});

test('bullets: a letter needs every safeguard: other font, size, gap and a repeat at one left edge (decision 88c)', () => {
  const at = (text: string, x: number, y: number, width: number, size: number, font: string): Item => ({ text, x, y, width, size, font });
  const read = (...items: Item[]) => groupLines(items).map((l) => [l.text, l.bullet ?? false]);
  const pair = (mark: string, x: number, y: number, size = 10, font = 'f2', gapX = 85) => [
    at(mark, x, y, 5, size, font), at(`Item text ${y}`, gapX, y, 60, 10, 'f1'),
  ];
  const twice = (mark = 'l', size = 10, font = 'f2', gapX = 85) => [...pair(mark, 72, 700, size, font, gapX), ...pair(mark, 72, 686, size, font, gapX)];
  const flags = (items: Item[]) => read(...items).map((l) => l[1]);
  // Two "l" lines at one edge, other font, in range: bullets, text without the letter.
  assert.deepEqual(read(...twice()), [['Item text 700', true], ['Item text 686', true]]);
  assert.deepEqual(flags(twice('x')), [true, true], 'any letter, not only l n u o p q v m');
  // A one-off "l" stays text, even in range.
  assert.deepEqual(read(...pair('l', 72, 700)), [['l Item text 700', false]]);
  // Each safeguard failing keeps both letters as text.
  assert.deepEqual(flags(twice('l', 10, 'f1')), [false, false], 'same font as the text');
  assert.deepEqual(flags(twice('l', 14)), [false, false], 'too big');
  assert.deepEqual(flags(twice('l', 7)), [false, false], 'too small');
  assert.deepEqual(flags(twice('l', 10, 'f2', 78)), [false, false], 'gap under 0.3 of the size');
  assert.deepEqual(flags(twice('l', 10, 'f2', 120)).length, 4, 'gap over 2.5 times the size splits the line');
  assert.deepEqual(flags([...pair('l', 72, 700), ...pair('l', 90, 686)]), [false, false], 'another left edge');
  assert.deepEqual(flags([...pair('l', 72, 700), ...pair('l', 72, 686, 10, 'f3')]), [false, false], 'another font');
  // A one-letter word is text.
  assert.deepEqual(read(at('A', 72, 700, 7, 10, 'f2'), at('word in italics after a word space', 81.5, 700, 150, 10, 'f1')), [['A word in italics after a word space', false]]);
});

test('bullets: a drop-cap letter and a footnote letter stay text (decision 88c)', () => {
  const at = (text: string, x: number, y: number, width: number, size: number, font: string): Item => ({ text, x, y, width, size, font });
  const read = (...items: Item[]) => groupLines(items).map((l) => [l.text, l.bullet ?? false]);
  // Each twice, so only the size test keeps it as text.
  const drop = (y: number) => [at('T', 72, y, 12, 30, 'f9'), at('he bridge was built in 1932.', 88, y, 130, 10, 'f1')];
  assert.deepEqual(read(...drop(700), ...drop(600)).map((l) => l[1]), [false, false]);
  assert.deepEqual(read(...drop(700))[0], ['T he bridge was built in 1932.', false]);
  const note = (y: number) => [at('a', 72, y + 3, 4, 6, 'f9'), at('See the note at the foot of the page.', 80, y, 150, 10, 'f1')];
  assert.deepEqual(read(...note(700), ...note(600)).map((l) => l[1]), [false, false]);
  assert.deepEqual(read(...note(700))[0], ['a See the note at the foot of the page.', false]);
});

test('bullets start paragraphs; a wrapped item continues at its text edge; no bullet glyph in the text (decision 88)', async () => {
  const at = (text: string, y: number, x = 94): FixtureText => ({ text, x, y, size: 10.5 });
  const dot = (y: number): FixtureText => ({ text: 'l', x: 72, y: y - 1.5, size: 12, dingbats: true });
  const bytes = buildPdf({ pages: [{ texts: [
    at('The checklist is:', 700, 72),
    dot(679), at('First item, on one line.', 679),
    dot(658), at('Second item, long enough that it', 658), at('wraps onto a second line.', 644),
    dot(623), at('Third item.', 623),
  ] }] });
  assert.deepEqual(await paragraphs(bytes), [
    'p1: The checklist is:', 'p1: First item, on one line.', 'p1: Second item, long enough that it wraps onto a second line.', 'p1: Third item.',
  ]);
});

test('known limit: a real compound word split at a line end loses its hyphen (decision 79)', async () => {
  assert.deepEqual(await paragraphs(pdf(page(['A well-', 'known bridge.']))), ['p1: A wellknown bridge.']);
});

test('every PDF block is a plain paragraph, and PDF formatting is never reported (decision 74)', async () => {
  const a = buildPdf({ pages: [{ texts: [{ text: 'Big title', x: 72, y: 760, size: 24 }, ...column(['Body text.'], 72, 700)] }] });
  const b = buildPdf({ pages: [{ texts: [{ text: 'Big title', x: 72, y: 760, size: 12 }, ...column(['Body text.'], 72, 700)] }] });
  const doc = await readPdf(a, 'a.pdf');
  assert.deepEqual(doc.story.map((s) => s.kind), ['paragraph', 'paragraph']);
  // No Formatting changed or Style changed. Since Stage 6 Part E the page is drawn differently with the same words,
  // which is one Page layout changed (decision 147), not a formatting card.
  assert.deepEqual((await compare(a, b)).changes.map(brief), ['Page layout changed @ Page 1']);
});

// ---- Step 3: headers and footers (decision 75)

const withBands = (header: (n: number) => string, footer: (n: number) => string, bodies: string[][]) =>
  buildPdf({ pages: bodies.map((body, k) => ({ texts: [{ text: header(k + 1), x: 72, y: 803 }, ...column(body), { text: footer(k + 1), x: 72, y: 40 }] })) });

test('repeated lines in the top and bottom bands are the header and footer; page numbers become page fields', async () => {
  const doc = await readPdf(withBands(() => 'Northwind | Report', (n) => `Page ${n} of 3`, [['One.'], ['Two.'], ['Three.']]), 'x.pdf');
  assert.deepEqual(doc.story.filter(isTextBlock).map(textOf), ['One.', 'Two.', 'Three.']);
  assert.deepEqual(doc.headers.map((h) => [h.page, h.inlines.map((i) => (i.kind === 'text' ? i.text : `{${i.shown}}`)).join('')]), [[1, 'Northwind | Report']]);
  assert.deepEqual(doc.footers.map((h) => h.inlines.map((i) => (i.kind === 'text' ? i.text : `{${i.shown}}`)).join('')), ['Page {1} of 3']);
});

test('page numbers that start at 5 still count up; other numbers stay text', async () => {
  const doc = await readPdf(withBands(() => 'Annex 2', (n) => `${n + 4}`, [['One.'], ['Two.'], ['Three.']]), 'x.pdf');
  assert.deepEqual(doc.footers[0]!.inlines.map((i) => i.kind), ['field']);
  assert.deepEqual(doc.headers[0]!.inlines.map((i) => (i.kind === 'text' ? i.text : '{}')), ['Annex 2']);
});

test('lines that vary from page to page stay body text; a one-page document has no header', async () => {
  const doc = await readPdf(withBands((n) => ['Chapter one', 'Chapter two', 'Chapter three'][n - 1]!, () => 'Footer', [['One.'], ['Two.'], ['Three.']]), 'x.pdf');
  assert.equal(doc.headers.length, 0);
  assert.deepEqual(doc.story.filter(isTextBlock).map(textOf).slice(0, 2), ['Chapter one', 'One.']);
  const single = await readPdf(withBands(() => 'Top', () => 'Bottom', [['Only.']]), 'x.pdf');
  assert.deepEqual([single.headers.length, single.footers.length], [0, 0]);
});

test('a header edited on every page is one change at the first page, running throughout; counting pages is no change', async () => {
  const bodies = [['One.'], ['Two.'], ['Three.']];
  const old = withBands(() => 'Northwind | Quarterly report', (n) => `Page ${n} of 3`, bodies);
  const neu = withBands(() => 'Northwind | Annual report', (n) => `Page ${n} of 3`, bodies);
  const { changes } = await compare(old, neu);
  assert.deepEqual(changes.map(brief), ['Header changed @ Header, page 1']);
  assert.deepEqual(changes[0]!.label === 'Header changed' && changes[0]!.detail.runsThroughout, true);
  // "Page 3 of 10" to "Page 3 of 12" is a change; the page number itself never is.
  const twelve = withBands(() => 'Northwind | Quarterly report', (n) => `Page ${n} of 12`, bodies);
  assert.deepEqual((await compare(old, twelve)).changes.map(brief), ['Footer changed @ Footer, page 1']);
  assert.deepEqual((await compare(old, old)).changes, []);
});

// ---- Step 4: one story across pages (decision 76)

test('a paragraph running onto the next page is one paragraph, at the page where it starts', async () => {
  const doc = await paragraphs(pdf(page([FULL]), page(['continues on the next page.', '', 'New paragraph.'])));
  assert.deepEqual(doc, [`p1: ${FULL} continues on the next page.`, 'p2: New paragraph.']);
});

test('an edit that pushes a paragraph over a page break, and back, is only the edit', async () => {
  const before = pdf(page(['Short opening paragraph.', '', 'The second paragraph starts here and', 'ends here on the first page.']), page(['Last paragraph.']));
  const after = pdf(page(['Short opening paragraph, now longer.', '', 'The second paragraph starts here and']), page(['ends here on the first page.', '', 'Last paragraph.']));
  const forward = await compare(before, after);
  assert.deepEqual(forward.changes.map(brief), ['Text changed @ Page 1']);
  assert.deepEqual((await compare(after, before)).changes.map(brief), ['Text changed @ Page 1']);
});

test('a short paragraph before a page break is not joined to the next page\'s heading-like line', async () => {
  assert.deepEqual(await paragraphs(pdf(page(['Thanks', '']), page(['Chapter Two', '', 'Body.']))), ['p1: Thanks', 'p2: Chapter Two', 'p2: Body.']);
});

// ---- Steps 5, 6 and 10: cards (decisions 34, 41, 59, 78)

test('identical PDFs give no changes; one word edited is a Text changed on the right page', async () => {
  const one = pdf(page(['First page.']), page(['The bridge was inspected in May.']));
  assert.deepEqual((await compare(one, one)).changes, []);
  const { changes } = await compare(one, pdf(page(['First page.']), page(['The bridge was inspected in June.'])));
  assert.deepEqual(changes.map(brief), ['Text changed @ Page 2']);
  assert.deepEqual(changes[0]!.label === 'Text changed' && changes[0]!.detail.words.filter((w) => w.op !== 'same').map((w) => w.text.trim()), ['May', 'June']);
});

test('a paragraph added and removed on different pages, and a paragraph moved to another page', async () => {
  const base = pdf(page(['Alpha paragraph text.', '', 'Beta paragraph text.']), page(['Gamma paragraph text.']));
  const edited = pdf(page(['Alpha paragraph text.']), page(['Gamma paragraph text.', '', 'Delta brand new words.']));
  assert.deepEqual((await compare(base, edited)).changes.map(brief), ['Paragraph removed @ Page 1', 'Paragraph added @ Page 2']);
  const moved = pdf(page(['Beta paragraph text.']), page(['Gamma paragraph text.', '', 'Alpha paragraph text.']));
  const changes = (await compare(base, moved)).changes;
  assert.deepEqual(changes.map(brief), ['Paragraph moved @ Page 2 from Page 1']);
  assert.equal(changes[0]!.type, 'Modified');
});

test('a changed title is a Document property changed at Whole file; creator and dates are not compared', async () => {
  const doc = (info: string) => buildPdf({ info, pages: [page(['Body.'])] });
  const { changes } = await compare(doc('/Title (Plan) /Creator (A) /CreationDate (D:2026)'), doc('/Title (Plan B) /Creator (B) /CreationDate (D:2027) /Author ( )'));
  assert.deepEqual(changes.map((c) => [brief(c), c.label === 'Document property changed' && c.detail.property]), [['Document property changed @ Whole file', 'title']]);
});

test('page numbers counting up are no change', async () => {
  const bodies = [['One.'], ['Two.']];
  const a = withBands(() => 'Report', (n) => `${n}`, bodies);
  const b = withBands(() => 'Report', (n) => `${n}`, bodies);
  assert.deepEqual((await compare(a, b)).changes, []);
});

// ---- Step 7: honest notices, as data (decision 77)

test('notice flags: a page with no text sets no-text, which changes no count; pictures-and-layout is gone (Part E)', async () => {
  const a = pdf(page(['Text.']), { texts: [] });
  const b = pdf(page(['Text edited.']), { texts: [] });
  const outcome = await compare(a, b);
  assert.deepEqual(outcome.notCompared, ['pdfPagesWithoutText']);
  assert.deepEqual(summarize(outcome.changes), { total: 1, added: 0, removed: 0, modified: 1 });
  const plain = await compare(pdf(page(['Text.'])), pdf(page(['Other text.'])));
  assert.equal(plain.notCompared, undefined);
});

// ---- Step 9: cancel

test('cancel stops a PDF comparison while it reads', async () => {
  const many = buildPdf({ pages: Array.from({ length: 60 }, (_, k) => page([`Page ${k + 1} text.`])) });
  const cancel = new AbortController();
  const pending = compareWithUnfinishedReaders({ name: 'a.pdf', bytes: many }, { name: 'b.pdf', bytes: many }, {}, { signal: cancel.signal });
  cancel.abort(); // the comparison has started and is waiting to read: cancel stops it
  await assert.rejects(pending, (e) => e instanceof Error && e.name === 'AbortError');
});

test('the PDF notice (decision 83): no-text when a page has none; never on identical files; the pictures-and-layout notice is gone (Part E)', async () => {
  const a = pdf(page(['Text.']), { texts: [] });
  const b = pdf(page(['Text edited.']), { texts: [] });
  const both = await compare(a, b);
  assert.deepEqual(both.notices, [MESSAGES.pdfPagesWithoutText]);
  assert.equal(both.changes.length, 1);
  const nothing = await compare(pdf(page(['Same words.'])), buildPdf({ info: '/Producer (other)', pages: [page(['Same words.'])] }));
  assert.deepEqual(nothing.notices, [MESSAGES.noDifferences]);
  const same = pdf(page(['Same.']), { texts: [] });
  assert.deepEqual((await compare(same, same)).notices, [MESSAGES.identical]);
  assert.equal('pdfPicturesAndLayoutNotCompared' in MESSAGES, false);
  assert.equal(MESSAGES.pdfPagesWithoutText, "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet.");
});
