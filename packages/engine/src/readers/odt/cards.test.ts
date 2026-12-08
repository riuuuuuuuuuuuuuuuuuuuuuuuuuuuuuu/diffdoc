// An ODT pair gives the same kinds of card as a Word pair, with the Word labels and locations
// (Stage 13 Part C). The pairs are built by the test itself, and the comparison runs through the
// engine's own comparers (`compareReadDocuments`), because the front desk still refuses an ODT
// file until the owner approves the wording that would let it through.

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
import { buildOdt, type OdtParts } from './fixture.ts';
import { readOdt } from './read.ts';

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
const pair = async (oldParts: OdtParts, newParts: OdtParts) => {
  const oldBytes = buildOdt(oldParts);
  const newBytes = buildOdt(newParts);
  const outcome = await compareReadDocuments(
    { name: 'old.odt', bytes: oldBytes }, { name: 'new.odt', bytes: newBytes },
    readOdt(oldBytes, 'old.odt'), readOdt(newBytes, 'new.odt'),
  );
  return result(outcome);
};
const brief = (card: ChangeCard) => `${card.type} ${card.label} @ ${formatLocation(card.location)}`
  + ('oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '');
const cards = async (oldParts: OdtParts, newParts: OdtParts) => (await pair(oldParts, newParts)).changes.map(brief);

const p = (text: string) => `<text:p>${text}</text:p>`;
const heading = (text: string) => `<text:h text:outline-level="1">${text}</text:h>`;
const BOLD = '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>';
const master = (header: string, footer: string) => '<style:page-layout style:name="pm1">'
  + '<style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait"/></style:page-layout>'
  + `<style:master-page style:name="Standard" style:page-layout-name="pm1"><style:header><text:p>${header}</text:p></style:header>`
  + `<style:footer><text:p>${footer}</text:p></style:footer></style:master-page>`;

test('a word changed is one Text changed card', async () => {
  const body = (month: string) => `${heading('2. Timeline')}${p(`The first release is planned for ${month}.`)}`;
  const outcome = await pair({ body: body('March') }, { body: body('May') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Text changed @ Under "2. Timeline"']);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
  assert.equal(outcome.changes[0]!.significance, 'Major');
});

test('a paragraph added is one Paragraph added card', async () => {
  const body = (extra: string) => `${heading('1. Introduction')}${p('First')}${p('Second')}${extra}`;
  const outcome = await pair({ body: body('') }, { body: body(p('Third')) });
  assert.deepEqual(outcome.changes.map(brief), ['Added Paragraph added @ Under "1. Introduction"']);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
});

test('a paragraph moved is one Paragraph moved card, never an add plus a remove', async () => {
  const body = (order: readonly string[]) => order.map((text) => p(text)).join('');
  const outcome = await pair(
    { body: body(['Alpha', 'Beta', 'Gamma']) },
    { body: body(['Beta', 'Alpha', 'Gamma']) },
  );
  assert.deepEqual(outcome.changes.map(brief), ['Modified Paragraph moved @ Start of document from Start of document']);
  assert.equal(outcome.changes.length, 1);
  assert.equal(outcome.changes[0]!.contentType, 'Text');
});

test('bold added is one Formatting changed card', async () => {
  const outcome = await pair(
    { body: p('Hello world') },
    { contentStyles: BOLD, body: '<text:p>Hello <text:span text:style-name="T1">world</text:span></text:p>' },
  );
  assert.deepEqual(outcome.changes.map(brief), ['Modified Formatting changed @ Start of document']);
  assert.equal(outcome.changes[0]!.contentType, 'Formatting');
  assert.equal(outcome.changes[0]!.significance, 'Minor');
});

test('a heading turned into a paragraph is one Style changed card', async () => {
  const outcome = await pair({ body: heading('Title') }, { body: p('Title') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Style changed @ Start of document']);
  assert.equal(outcome.changes[0]!.contentType, 'Formatting');
});

test('a table row changed is one Table row changed card at its row', async () => {
  const cell = (text: string) => `<table:table-cell>${p(text)}</table:table-cell>`;
  const row = (...cells: string[]) => `<table:table-row>${cells.map(cell).join('')}</table:table-row>`;
  const body = (second: string) => '<table:table table:name="Table1">'
    + row('Quarter', 'Sales') + row('Q1', '1,100') + row('Q2', second) + '</table:table>';
  const outcome = await pair({ body: body('13,200') }, { body: body('13,750') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Table row changed @ Table 1, row 3']);
  assert.equal(outcome.changes[0]!.contentType, 'Table');
  assert.equal(outcome.changes[0]!.oldValue, 'Q2 | 13,200');
  assert.equal(outcome.changes[0]!.newValue, 'Q2 | 13,750');
});

test('a header edited and a footer edited are cards apart from the body', async () => {
  const body = p('The body is the same.');
  const header = await pair({ masterStyles: master('Acme Corp | Draft', 'Page 1'), body }, { masterStyles: master('Acme Corp | Final', 'Page 1'), body });
  assert.deepEqual(header.changes.map(brief), ['Modified Header changed @ Header']);
  assert.equal(header.changes[0]!.contentType, 'Text');
  const footer = await pair({ masterStyles: master('Acme Corp | Draft', 'Page 1'), body }, { masterStyles: master('Acme Corp | Draft', 'Page 1 of 2'), body });
  assert.deepEqual(footer.changes.map(brief), ['Modified Footer changed @ Footer']);
});

test('a picture added is one Image added card, and a picture swapped is one Image changed card', async () => {
  const frame = (name: string) => `<text:p><draw:frame draw:name="Picture 1" text:anchor-type="as-char" svg:width="2cm" svg:height="1cm">`
    + `<draw:image xlink:href="Pictures/${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>`;
  const added = await pair({ body: p('Photos') }, { body: p('Photos') + frame('pic.png'), pictures: [{ name: 'pic.png', data: await png(10) }] });
  assert.deepEqual(added.changes.map(brief), ['Added Image added @ Start of document']);
  assert.equal(added.changes[0]!.contentType, 'Image');
  const swapped = await pair(
    { body: p('Photos') + frame('pic.png'), pictures: [{ name: 'pic.png', data: await shape(10) }] },
    { body: p('Photos') + frame('pic.png'), pictures: [{ name: 'pic.png', data: await shape(60) }] },
  );
  assert.deepEqual(swapped.changes.map(brief), ['Modified Image changed @ Start of document']);
  assert.equal(swapped.changes[0]!.contentType, 'Image');
});

test('the title and the author changed are two Document property changed cards at Whole file', async () => {
  const meta = (title: string, author: string) => `<dc:title>${title}</dc:title><dc:creator>${author}</dc:creator>`;
  const outcome = await pair({ meta: meta('Visitor centre plan', 'Ann Lee') }, { meta: meta('Visitor centre plan, second draft', 'Bo Chan') });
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
  const landscape = '<style:page-layout style:name="pm1">'
    + '<style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape"/></style:page-layout>'
    + '<style:master-page style:name="Standard" style:page-layout-name="pm1"/>';
  const outcome = await pair({ body: p('Same words') }, { masterStyles: landscape, body: p('Same words') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Page layout changed @ Section 1']);
  assert.equal(outcome.changes[0]!.contentType, 'Page');
  // The card names only what changed: the orientation, not the size.
  assert.equal(outcome.changes[0]!.oldValue, 'Portrait');
  assert.equal(outcome.changes[0]!.newValue, 'Landscape');
  // A different paper is a change of size.
  const letter = '<style:page-layout style:name="pm1">'
    + '<style:page-layout-properties fo:page-width="8.5in" fo:page-height="11in" style:print-orientation="portrait"/></style:page-layout>'
    + '<style:master-page style:name="Standard" style:page-layout-name="pm1"/>';
  const sized = await pair({ body: p('Same words') }, { masterStyles: letter, body: p('Same words') });
  assert.deepEqual(sized.changes.map((c) => [c.label, c.oldValue, c.newValue]), [['Page layout changed', 'A4', 'US Letter']]);
});

test('the same parts packed again in another order and another compression are no change', async () => {
  const parts: OdtParts = {
    contentStyles: BOLD,
    body: `${heading('1. Introduction')}${p('First')}<text:p>Hello <text:span text:style-name="T1">world</text:span></text:p>`
      + '<text:list><text:list-item><text:p>Item</text:p></text:list-item></text:list>'
      + '<table:table><table:table-row><table:table-cell><text:p>Cell</text:p></table:table-cell></table:table-row></table:table>',
    masterStyles: master('Acme Corp', 'Page 1'),
  };
  const outcome = await pair(parts, { ...parts, reverse: true, stored: true });
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});
