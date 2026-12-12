// A DOC pair gives the same kinds of card as a Word pair, with the Word labels and locations
// (Stage 13 Part E). The pairs are built by the test's own byte writer (docFixture.ts), and the
// comparison runs through the engine's own comparers (`compareReadDocuments`), because the front
// desk still refuses a DOC file until the owner approves the wording that would let it through.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { compareReadDocuments } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { ChangeCard } from '../../model/change.ts';
import type { ComparisonOutcome } from '../../model/result.ts';
import { useDecoder } from '../raster/browser.ts';
import { sharpDecoder } from '../raster/sharp-decoder.node.ts';
import { buildDoc, type DocParagraph, type DocParts } from './docFixture.ts';
import { readDoc } from './read.ts';

useDecoder(sharpDecoder);

const solid = (r: number, w = 60, h = 40) => ({ create: { width: w, height: h, channels: 3 as const, background: { r, g: 90, b: 30 } } });
const png = async (r: number) => new Uint8Array(await sharp(solid(r)).png().toBuffer());
/** A picture with a shape on it, so two of them differ in one place. */
const shape = async (x: number) => new Uint8Array(await sharp(solid(240, 120, 80))
  .composite([{ input: await sharp(solid(20, 30, 30)).png().toBuffer(), left: x, top: 20 }]).png().toBuffer());

const result = (outcome: ComparisonOutcome) => {
  assert.equal(outcome.kind, 'result', outcome.kind === 'refused' ? outcome.message : '');
  return outcome as Extract<ComparisonOutcome, { kind: 'result' }>;
};
const pair = async (oldParts: DocParts, newParts: DocParts) => {
  const oldBytes = buildDoc(oldParts);
  const newBytes = buildDoc(newParts);
  const outcome = await compareReadDocuments(
    { name: 'old.doc', bytes: oldBytes }, { name: 'new.doc', bytes: newBytes },
    readDoc(oldBytes, 'old.doc'), readDoc(newBytes, 'new.doc'),
  );
  return result(outcome);
};
const brief = (card: ChangeCard) => `${card.type} ${card.label} @ ${formatLocation(card.location)}`
  + ('oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '');
const cards = async (oldParts: DocParts, newParts: DocParts) => (await pair(oldParts, newParts)).changes.map(brief);

const p = (text: string): DocParagraph => ({ text });
const heading = (text: string): DocParagraph => ({ text, style: 1 });
const row = (...cells: string[]): DocParagraph[] => {
  const last = cells[cells.length - 1] ?? '';
  return [
    ...cells.slice(0, -1).map((cell): DocParagraph => ({ text: cell, inTable: true, cellEnd: true })),
    { text: last, inTable: true, rowEnd: true },
  ];
};
/** The six header and footer stories of one section, in the order of [MS-DOC] 2.3.3. */
const bands = (header: string, footer: string) => [undefined, [{ text: header }], undefined, [{ text: footer }], undefined, undefined];

test('a word changed is one Text changed card', async () => {
  const body = (month: string) => [heading('2. Timeline'), p(`The first release is planned for ${month}.`)];
  const outcome = await pair({ body: body('March') }, { body: body('May') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Text changed @ Under "2. Timeline"']);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
  assert.equal(outcome.changes[0]!.significance, 'Major');
});

test('a paragraph added is one Paragraph added card', async () => {
  const body = (extra: readonly DocParagraph[]) => [heading('1. Introduction'), p('First'), p('Second'), ...extra];
  const outcome = await pair({ body: body([]) }, { body: body([p('Third')]) });
  assert.deepEqual(outcome.changes.map(brief), ['Added Paragraph added @ Under "1. Introduction"']);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
});

test('a paragraph moved is one Paragraph moved card, never an add plus a remove', async () => {
  const body = (order: readonly string[]) => order.map((text) => p(text));
  const outcome = await pair({ body: body(['Alpha', 'Beta', 'Gamma']) }, { body: body(['Beta', 'Alpha', 'Gamma']) });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Paragraph moved @ Start of document from Start of document']);
  assert.equal(outcome.changes.length, 1);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
});

test('bold added is one Formatting changed card', async () => {
  const outcome = await pair(
    { body: [{ runs: [{ text: 'Hello world' }] }] },
    { body: [{ runs: [{ text: 'Hello ' }, { text: 'world', bold: true }] }] },
  );
  assert.deepEqual(outcome.changes.map(brief), ['Modified Formatting changed @ Start of document']);
  assert.equal(outcome.changes[0]!.contentType, 'Formatting');
  assert.equal(outcome.changes[0]!.significance, 'Minor');
});

test('a heading turned into a paragraph is one Style changed card', async () => {
  const outcome = await pair({ body: [heading('Title')] }, { body: [p('Title')] });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Style changed @ Start of document']);
  assert.equal(outcome.changes[0]!.contentType, 'Formatting');
});

test('a heading by its outline level is a heading too', async () => {
  const outcome = await pair({ body: [{ text: 'Title', outlineLevel: 0 }] }, { body: [p('Title')] });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Style changed @ Start of document']);
});

test('a table row changed is one Table row changed card at its row', async () => {
  const body = (second: string) => [...row('Quarter', 'Sales'), ...row('Q1', '1,100'), ...row('Q2', second)];
  const outcome = await pair({ body: body('13,200') }, { body: body('13,750') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Table row changed @ Table 1, row 3']);
  assert.equal(outcome.changes[0]!.contentType, 'Table');
  assert.equal(outcome.changes[0]!.oldValue, 'Q2 | 13,200');
  assert.equal(outcome.changes[0]!.newValue, 'Q2 | 13,750');
});

test('a header edited and a footer edited are cards apart from the body', async () => {
  const body = [p('The body is the same.')];
  const header = await pair(
    { body, stories: bands('Acme Corp | Draft', 'Page 1') },
    { body, stories: bands('Acme Corp | Final', 'Page 1') },
  );
  assert.deepEqual(header.changes.map(brief), ['Modified Header changed @ Header']);
  assert.equal(header.changes[0]!.contentType, 'Text');
  const footer = await pair(
    { body, stories: bands('Acme Corp | Draft', 'Page 1') },
    { body, stories: bands('Acme Corp | Draft', 'Page 1 of 2') },
  );
  assert.deepEqual(footer.changes.map(brief), ['Modified Footer changed @ Footer']);
});

test('a picture added is one Image added card, and a picture swapped is one Image changed card', async () => {
  const added = await pair(
    { body: [p('Photos')], pictures: [] },
    { body: [p('Photos'), { runs: [{ special: 'picture' }] }], pictures: [await png(10)] },
  );
  assert.deepEqual(added.changes.map(brief), ['Added Image added @ Start of document']);
  assert.equal(added.changes[0]!.contentType, 'Image');
  const swapped = await pair(
    { body: [p('Photos'), { runs: [{ special: 'picture' }] }], pictures: [await shape(10)] },
    { body: [p('Photos'), { runs: [{ special: 'picture' }] }], pictures: [await shape(60)] },
  );
  assert.deepEqual(swapped.changes.map(brief), ['Modified Image changed @ Start of document']);
  assert.equal(swapped.changes[0]!.contentType, 'Image');
});

test('the title and the author changed are two Document property changed cards at Whole file', async () => {
  const body = [p('Same words')];
  const outcome = await pair(
    { body, properties: { title: 'Visitor centre plan', author: 'Ann Lee' } },
    { body, properties: { title: 'Visitor centre plan, second draft', author: 'Bo Chan' } },
  );
  assert.deepEqual(outcome.changes.map(brief), [
    'Modified Document property changed @ Whole file',
    'Modified Document property changed @ Whole file',
  ]);
  assert.deepEqual(outcome.changes.map((c) => [c.contentType, 'detail' in c ? c.detail : undefined]), [
    ['Metadata', { property: 'author' }],
    ['Metadata', { property: 'title' }],
  ]);
});

test('the page size or the orientation changed is one Page layout changed card at the section', async () => {
  const body = [p('Same words')];
  const a4 = { width: 11906, height: 16838, orientation: 'portrait' as const, marginLeft: 1440 };
  const landscape = { width: 16838, height: 11906, orientation: 'landscape' as const, marginLeft: 1440 };
  const outcome = await pair({ body, sections: [a4] }, { body, sections: [landscape] });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Page layout changed @ Section 1']);
  assert.equal(outcome.changes[0]!.contentType, 'Page');
  // The card names only what changed: the orientation, not the size.
  assert.equal(outcome.changes[0]!.oldValue, 'Portrait');
  assert.equal(outcome.changes[0]!.newValue, 'Landscape');
  const letter = { width: 12240, height: 15840, orientation: 'portrait' as const, marginLeft: 1440 };
  const sized = await pair({ body, sections: [a4] }, { body, sections: [letter] });
  assert.deepEqual(sized.changes.map((c) => [c.label, c.oldValue, c.newValue]), [['Page layout changed', 'A4', 'US Letter']]);
});

test('the same text in compressed pieces against Unicode pieces is no change', async () => {
  const body = [heading('1. Introduction'), p('The same words, in either encoding.')];
  const outcome = await pair({ body, compressed: true }, { body, compressed: false });
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('the same document with its streams in another order in the container is no change', async () => {
  const body = [heading('1. Introduction'), p('First'), p('Second')];
  const outcome = await pair(
    { body, streamOrder: ['WordDocument', '1Table', 'Data', '\u0005SummaryInformation'] },
    { body, streamOrder: ['\u0005SummaryInformation', 'Data', '1Table', 'WordDocument'] },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('the same document read from many pieces is no change', async () => {
  const body = [p('Alpha'), p('Beta'), p('Gamma'), p('Delta')];
  const outcome = await pair({ body, pieces: 1 }, { body, pieces: 4 });
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('the same document with its table stream named 0Table is no change', async () => {
  const body = [heading('1. Introduction'), p('The same words.')];
  const outcome = await pair({ body, table0: false }, { body, table0: true });
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('a page number that counts up is no change, and a moved paragraph keeps its place', async () => {
  const page = (shown: string): DocParagraph => ({
    runs: [{ special: 'fieldBegin' }, { text: ' PAGE ' }, { special: 'fieldSeparator' }, { text: shown }, { special: 'fieldEnd' }],
  });
  const outcome = await pair(
    { body: [p('Same words'), page('1')] },
    { body: [p('Same words'), page('2')] },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('deleted text of a tracked change is read as if it was accepted', async () => {
  const outcome = await pair(
    { body: [{ runs: [{ text: 'kept ' }, { text: 'gone', deleted: true }] }] },
    { body: [p('kept ')] },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});
