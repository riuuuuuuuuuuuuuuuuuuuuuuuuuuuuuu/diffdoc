// Headings and list items in Word files (Part B1 step 3).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import { styleOf, textOf, isTextBlock } from '../../compare/text.ts';

const kinds = (parts: DocxParts) => readDocx(buildDocx(parts), 'a.docx').story.filter(isTextBlock).map((b) =>
  `${styleOf(b)}${b.kind === 'listItem' ? ` ${b.ordered ? 'numbered' : 'bullet'} L${b.level}` : ''}: ${textOf(b)}`);
const para = (text: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const STYLES = '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="MyTitle"><w:name w:val="My title"/><w:basedOn w:val="Heading1"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="BodyOutline"><w:name w:val="Body"/><w:pPr><w:outlineLvl w:val="9"/></w:pPr></w:style>'
  + '<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>';
const NUMBERING = '<w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>'
  + '<w:abstractNum w:abstractNumId="20"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>'
  + '<w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="20"/></w:num>'
  + '<w:num w:numId="3"><w:abstractNumId w:val="10"/><w:lvlOverride w:ilvl="0"><w:lvl w:ilvl="0"><w:numFmt w:val="upperRoman"/></w:lvl></w:lvlOverride></w:num>';
const num = (id: string, level?: number) => `<w:numPr>${level !== undefined ? `<w:ilvl w:val="${level}"/>` : ''}<w:numId w:val="${id}"/></w:numPr>`;

test('headings come from the outline level or the built-in heading styles, through basedOn', () => {
  assert.deepEqual(kinds({ styles: STYLES, body: [
    para('A', '<w:pStyle w:val="Heading1"/>'), para('B', '<w:pStyle w:val="Heading2"/>'), para('C', '<w:pStyle w:val="MyTitle"/>'),
    para('D', '<w:outlineLvl w:val="3"/>'), para('E', '<w:pStyle w:val="BodyOutline"/>'), para('F'),
    para('G', '<w:pStyle w:val="Heading1"/><w:outlineLvl w:val="9"/>'),
  ].join('') }), ['Heading 1: A', 'Heading 2: B', 'Heading 1: C', 'Heading 4: D', 'Paragraph: E', 'Paragraph: F', 'Paragraph: G']);
});

test('list items come from w:numPr, their own or their style, with level and kind of list', () => {
  assert.deepEqual(kinds({ styles: STYLES, numbering: NUMBERING, body: [
    para('one', num('1')), para('nested', num('1', 1)), para('first', num('2')), para('roman', num('3')),
    para('styled', '<w:pStyle w:val="ListBullet"/>'), para('not a list', `<w:pStyle w:val="ListBullet"/>${num('0')}`),
    para('unknown list', num('99')),
  ].join('') }), ['List item bullet L0: one', 'List item bullet L1: nested', 'List item numbered L0: first', 'List item numbered L0: roman',
    'List item bullet L0: styled', 'Paragraph: not a list', 'List item bullet L0: unknown list']);
});

test('a numbered heading is a heading', () => {
  assert.deepEqual(kinds({ styles: STYLES, numbering: NUMBERING, body: para('1. Scope', `<w:pStyle w:val="Heading1"/>${num('2')}`) }),
    ['Heading 1: 1. Scope']);
});

test('Word headings and list items give their own cards, located under the heading above', async () => {
  const file = (body: string) => ({ name: 'a.docx', bytes: buildDocx({ styles: STYLES, numbering: NUMBERING, body }) });
  const h = (t: string) => para(t, '<w:pStyle w:val="Heading1"/>');
  const items = (...xs: string[]) => xs.map((x) => para(x, num('1'))).join('');
  const old = file(h('Plan') + items('Apples', 'Bread', 'Cheese') + h('Delivery') + para('Soon.'));
  const neu = file(h('Plan') + items('Bread', 'Cheese', 'Apples') + para('Delivery') + para('Soon.'));
  const outcome = await compareWithUnfinishedReaders(old, neu);
  if (outcome.kind !== 'result') return assert.fail(outcome.message);
  assert.deepEqual(outcome.changes.map((c) => `${c.label} @ ${formatLocation(c.location)}`),
    ['List item moved @ Under "Plan"', 'Style changed @ Under "Plan"']);
  const style = outcome.changes[1];
  assert.deepEqual(style?.label === 'Style changed' && style.detail, { oldStyle: 'Heading 1', newStyle: 'Paragraph' });
});
