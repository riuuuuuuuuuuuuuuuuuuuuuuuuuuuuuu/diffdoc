// Decision 76 across page breaks, Stage 6 Part C2 T3 (owner decision 2026-11-05):
// a paragraph never runs on into one of another font size, nor into a list
// marker such as "b)". What decision 76 joined before still joins.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPdf } from './read.ts';
import { buildPdf, type FixtureText } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import { textOf, isTextBlock } from '../../compare/text.ts';

const line = (text: string, y: number, size = 12): FixtureText => ({ text, x: 72, y, size });
/** A slide: a 16 pt heading and one 12 pt line. */
const slide = (heading: string, text: string): FixtureText[] => [line(heading, 742, 16), line(text, 712)];
const paragraphs = async (pages: FixtureText[][]) =>
  (await readPdf(buildPdf({ pages: pages.map((texts) => ({ texts })) }), 'x.pdf')).story.filter(isTextBlock).map((b) => `p${b.placement.page}: ${textOf(b)}`);
const FULL = 'This line of body text is written so that it runs right across the width of the text area here';

test('a slide\'s line never runs on into the next slide\'s heading, a change of font size', async () => {
  // The line has no full stop and is the widest line: before, it was joined with "Timeline".
  assert.deepEqual(await paragraphs([slide('Costs', 'Twelve tablets and one licence cost nine thousand'), slide('Timeline', 'Pilot in March')]),
    ['p1: Costs', 'p1: Twelve tablets and one licence cost nine thousand', 'p2: Timeline', 'p2: Pilot in March']);
});

test('nor into a smaller line that starts in lowercase', async () => {
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line('small print below the line', 742, 8)]]),
    [`p1: ${FULL}`, 'p2: small print below the line']);
});

test('a list item at the top of a page never runs on from the item before it', async () => {
  const item = 'a) Disclaiming warranty or limiting liability differently from the terms of this licence; or';
  assert.deepEqual(await paragraphs([[line(item, 742)], [line('b) Requiring preservation of specified reasonable legal notices.', 742)]]),
    [`p1: ${item}`, 'p2: b) Requiring preservation of specified reasonable legal notices.']);
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line('c. Convey the object code.', 742)]]), [`p1: ${FULL}`, 'p2: c. Convey the object code.']);
});

test('what decision 76 joins at the same size still joins: lowercase next, or a full line without a full stop', async () => {
  assert.deepEqual(await paragraphs([[line('A short line that ends here.', 742)], [line('continues on the next page.', 742)]]),
    ['p1: A short line that ends here. continues on the next page.']);
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line('Bridge continues here.', 742)]]), [`p1: ${FULL} Bridge continues here.`]);
  // A word like "e.g." or "and" is not a list marker.
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line('e.g. the deck.', 742)]]), [`p1: ${FULL} e.g. the deck.`]);
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line('and the deck.', 742)]]), [`p1: ${FULL} and the deck.`]);
});

test('three pages running on: the size of the paragraph\'s last line is the one compared', async () => {
  assert.deepEqual(await paragraphs([[line(FULL, 742)], [line(FULL.toLowerCase(), 742)], [line('and the end.', 742)], [line('Note', 742, 16)]]),
    [`p1: ${FULL} ${FULL.toLowerCase()} and the end.`, 'p4: Note']);
});

test('slides: an edited line and an inserted slide are one Text changed and one Page added (pdf-24, pdf-25)', async () => {
  const slides = [['Costs', 'Twelve tablets and one licence cost nine thousand'], ['Timeline', 'Pilot in March, all crews by June'],
    ['Risks', 'Battery life in cold weather and lost devices']] as const;
  const file = (s: readonly (readonly [string, string])[]) => buildPdf({ pages: s.map(([h, t]) => ({ texts: slide(h, t) })) });
  const edited = [['Costs', 'Fifteen tablets and two licences cost eleven thousand'], slides[1], ['Support', 'Help desk answers device problems'], slides[2]] as const;
  const outcome = await compareWithUnfinishedReaders({ name: 'a.pdf', bytes: file(slides) }, { name: 'b.pdf', bytes: file(edited) });
  if (outcome.kind !== 'result') return assert.fail(outcome.message);
  assert.deepEqual(outcome.changes.map((c) => `${c.label} @ ${formatLocation(c.location)}: ${c.newValue}`),
    ['Page added @ Page 3: Support', 'Text changed @ Page 1: Fifteen tablets and two licences cost eleven thousand']);
});

// ---- Part C2 round 3, R2: what the size rule compares, case by case. Each page is written as a real content stream:
// one text block, sizes changed with Tf and raised text with Ts, as PDF producers write them.

const streamParagraphs = async (pages: string[]) =>
  (await readPdf(buildPdf({ pages: pages.map((data) => ({ texts: [], rawContent: { data } })) }), 'x.pdf')).story.filter(isTextBlock).map((b) => `p${b.placement.page}: ${textOf(b)}`);
const FULL_PAGE = `BT /F1 12 Tf 72 742 Td (${FULL}) Tj ET`;

test('a superscript at the start of a continued line does not stop the join', async () => {
  assert.deepEqual(await streamParagraphs([FULL_PAGE, 'BT /F1 7 Tf 72 742 Td 5 Ts (2) Tj /F1 12 Tf 0 Ts ( and later work confirms the reading of the deck.) Tj ET']),
    [`p1: ${FULL} 2 and later work confirms the reading of the deck.`]);
});

test('a footnote marker ending the page does not stop the join', async () => {
  assert.deepEqual(await streamParagraphs([`BT /F1 12 Tf 72 742 Td (${FULL}) Tj /F1 7 Tf 5 Ts (3) Tj ET`, 'BT /F1 12 Tf 72 742 Td (continues on the next page.) Tj ET']),
    [`p1: ${FULL}3 continues on the next page.`]);
});

test('a bold run (fill and stroke) at the start of a continued line does not stop the join: same size', async () => {
  assert.deepEqual(await streamParagraphs([FULL_PAGE, 'BT /F1 12 Tf 2 Tr 72 742 Td (Important:) Tj 0 Tr ( the rest of the sentence ends here.) Tj ET']),
    [`p1: ${FULL} Important: the rest of the sentence ends here.`]);
});

test('footnote text at the foot of a page is never joined with the next page', async () => {
  assert.deepEqual(await streamParagraphs([`${FULL_PAGE}\nBT /F1 8 Tf 72 60 Td (3 A footnote in small print at the foot of the page.) Tj ET`, 'BT /F1 12 Tf 72 742 Td (continues on the next page.) Tj ET']),
    [`p1: ${FULL}`, 'p1: 3 A footnote in small print at the foot of the page.', 'p2: continues on the next page.']);
});

test('a heading at the bottom of a page is never joined with the body text on the next page', async () => {
  assert.deepEqual(await streamParagraphs(['BT /F1 12 Tf 72 742 Td (The last paragraph of the first page.) Tj ET\nBT /F1 16 Tf 72 100 Td (Chapter two) Tj ET', 'BT /F1 12 Tf 72 742 Td (the bridge was opened in May.) Tj ET']),
    ['p1: The last paragraph of the first page.', 'p1: Chapter two', 'p2: the bridge was opened in May.']);
});

test('a line mostly in smaller code still joins when it shares the body size: ending a page, or leading the next', async () => {
  assert.deepEqual(await streamParagraphs(['BT /F1 12 Tf 72 742 Td (The build is started with) Tj /F1 10 Tf ( npm run build --production --verbose --watch) Tj ET', 'BT /F1 12 Tf 72 742 Td (and then the files are checked.) Tj ET']),
    ['p1: The build is started with npm run build --production --verbose --watch and then the files are checked.']);
  assert.deepEqual(await streamParagraphs([FULL_PAGE, 'BT /F1 10 Tf 72 742 Td (npm run build --production --verbose --watch) Tj /F1 12 Tf ( runs it.) Tj ET']),
    [`p1: ${FULL} npm run build --production --verbose --watch runs it.`]);
});
