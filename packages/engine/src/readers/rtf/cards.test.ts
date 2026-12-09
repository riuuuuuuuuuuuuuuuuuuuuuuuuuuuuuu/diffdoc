// An RTF pair gives the same kinds of card as a Word pair, with the Word labels and locations
// (Stage 13 Part D). The pairs are built by the test itself, and the comparison runs through the
// engine's own comparers (`compareReadDocuments`), because the front desk still refuses an RTF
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
import { buildRtf, latin1Bytes, type RtfParts } from './fixture.ts';
import { readRtf } from './read.ts';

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
const pair = async (oldParts: RtfParts, newParts: RtfParts) => {
  const oldBytes = buildRtf(oldParts);
  const newBytes = buildRtf(newParts);
  const outcome = await compareReadDocuments(
    { name: 'old.rtf', bytes: oldBytes }, { name: 'new.rtf', bytes: newBytes },
    readRtf(oldBytes, 'old.rtf'), readRtf(newBytes, 'new.rtf'),
  );
  return result(outcome);
};
const brief = (card: ChangeCard) => `${card.type} ${card.label} @ ${formatLocation(card.location)}`
  + ('oldLocation' in card && card.oldLocation ? ` from ${formatLocation(card.oldLocation)}` : '');
const cards = async (oldParts: RtfParts, newParts: RtfParts) => (await pair(oldParts, newParts)).changes.map(brief);

const p = (text: string) => `\\pard\\plain ${text}\\par`;
const heading = (text: string) => `\\pard\\plain\\s1 ${text}\\par`;
const bands = (header: string, footer: string) => `{\\header \\pard\\plain ${header}\\par}{\\footer \\pard\\plain ${footer}\\par}`;
const pict = (hex: string) => `\\pard\\plain{\\pict\\pngblip\\picwgoal1440\\pichgoal720 ${hex}}\\par`;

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
  const outcome = await pair({ body: p('Hello world') }, { body: '\\pard\\plain Hello \\b world\\b0\\par' });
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
  const row = (...cells: string[]) => `\\pard\\plain\\trowd\\cellx2000\\cellx4000\\intbl ${cells.join('\\cell ')}\\cell\\row`;
  const body = (second: string) => row('Quarter', 'Sales') + row('Q1', '1,100') + row('Q2', second);
  const outcome = await pair({ body: body('13,200') }, { body: body('13,750') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Table row changed @ Table 1, row 3']);
  assert.equal(outcome.changes[0]!.contentType, 'Table');
  assert.equal(outcome.changes[0]!.oldValue, 'Q2 | 13,200');
  assert.equal(outcome.changes[0]!.newValue, 'Q2 | 13,750');
});

test('a header edited and a footer edited are cards apart from the body', async () => {
  const body = p('The body is the same.');
  const header = await pair({ body: bands('Acme Corp | Draft', 'Page 1') + body }, { body: bands('Acme Corp | Final', 'Page 1') + body });
  assert.deepEqual(header.changes.map(brief), ['Modified Header changed @ Header']);
  assert.equal(header.changes[0]!.contentType, 'Text');
  const footer = await pair({ body: bands('Acme Corp | Draft', 'Page 1') + body }, { body: bands('Acme Corp | Draft', 'Page 1 of 2') + body });
  assert.deepEqual(footer.changes.map(brief), ['Modified Footer changed @ Footer']);
});

test('a picture added is one Image added card, and a picture swapped is one Image changed card', async () => {
  const added = await pair({ body: p('Photos') }, { body: p('Photos') + pict(Buffer.from(await png(10)).toString('hex')) });
  assert.deepEqual(added.changes.map(brief), ['Added Image added @ Start of document']);
  assert.equal(added.changes[0]!.contentType, 'Image');
  const swapped = await pair(
    { body: p('Photos') + pict(Buffer.from(await shape(10)).toString('hex')) },
    { body: p('Photos') + pict(Buffer.from(await shape(60)).toString('hex')) },
  );
  assert.deepEqual(swapped.changes.map(brief), ['Modified Image changed @ Start of document']);
  assert.equal(swapped.changes[0]!.contentType, 'Image');
});

test('the title and the author changed are two Document property changed cards at Whole file', async () => {
  const info = (title: string, author: string) => `{\\info{\\title ${title}}{\\author ${author}}}`;
  const outcome = await pair({ body: info('Visitor centre plan', 'Ann Lee') + p('Same words') }, { body: info('Visitor centre plan, second draft', 'Bo Chan') + p('Same words') });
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
  const a4 = '\\ansi\\ansicpg1252\\deff0\\paperw11906\\paperh16838\\margl1440';
  const landscape = '\\ansi\\ansicpg1252\\deff0\\paperw16838\\paperh11906\\margl1440\\landscape';
  const outcome = await pair({ head: a4, body: p('Same words') }, { head: landscape, body: p('Same words') });
  assert.deepEqual(outcome.changes.map(brief), ['Modified Page layout changed @ Section 1']);
  assert.equal(outcome.changes[0]!.contentType, 'Page');
  // The card names only what changed: the orientation, not the size.
  assert.equal(outcome.changes[0]!.oldValue, 'Portrait');
  assert.equal(outcome.changes[0]!.newValue, 'Landscape');
  // A different paper is a change of size.
  const letter = '\\ansi\\ansicpg1252\\deff0\\paperw12240\\paperh15840\\margl1440';
  const sized = await pair({ head: a4, body: p('Same words') }, { head: letter, body: p('Same words') });
  assert.deepEqual(sized.changes.map((c) => [c.label, c.oldValue, c.newValue]), [['Page layout changed', 'A4', 'US Letter']]);
});

test('the same document written with different but equal control words is no change', async () => {
  // \'e9 in the file's code page against \u233 with its skip character: the same word.
  const outcome = await pair(
    { body: "\\pard\\plain caf\\'e9 and \\'93quoted\\'94\\par" },
    { body: '\\pard\\plain caf\\u233? and \\u8220?quoted\\u8221?\\par' },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('the same document with other line breaks inside the RTF source is no change', async () => {
  const words = [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0',
    '{\\fonttbl{\\f0\\fnil Arial;}}',
    '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
    '\\pard\\plain\\s1\\b\\fs32 Heading one\\par',
    '\\pard\\plain Hello \\b bold\\b0  and \\i italic\\i0  words.\\par',
    '}',
  ];
  const outcome = await pair(
    { source: latin1Bytes(words.join('\r\n')) },
    { source: latin1Bytes(words.join('\n')) },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});

test('the same document with another font table order is no change', async () => {
  const body = `${heading('1. Introduction')}${p('First')}\\pard\\plain\\f1 Times\\f0  and Arial\\par`;
  const outcome = await pair(
    {
      declarations: '{\\fonttbl{\\f0\\fnil Arial;}{\\f1\\fnil Times New Roman;}}{\\colortbl ;\\red0\\green0\\blue0;}'
        + '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
      body,
    },
    {
      declarations: '{\\fonttbl{\\f1\\fnil Times New Roman;}{\\f0\\fnil Arial;}}{\\colortbl ;\\red0\\green0\\blue0;}'
        + '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
      body,
    },
  );
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences]);
});
