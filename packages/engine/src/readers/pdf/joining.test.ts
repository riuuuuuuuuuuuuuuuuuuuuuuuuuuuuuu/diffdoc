// Decision 76 across page breaks, Stage 6 Part C2 T3 (branch claude/d76-joining):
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
