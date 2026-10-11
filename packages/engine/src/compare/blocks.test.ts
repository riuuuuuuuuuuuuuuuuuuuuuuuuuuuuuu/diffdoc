// The Stage 4 rules of the shared language, on hand-built documents: headings
// and list items (3.1), Style changed and Formatting changed (3.2), document
// properties (3.7) and section 5 locations for paged and unpaged documents.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { compareProperties } from './properties.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { Block, DocumentModel, Inline, Placement, RunFormat } from '../model/document.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };
const run = (text: string, format: Partial<RunFormat> = {}): Inline => ({ kind: 'text', text, format: { ...PLAIN, ...format } });
const at = (line: number): Placement => ({ line });
const p = (line: number, ...inlines: Inline[]): Block => ({ kind: 'paragraph', inlines, placement: at(line) });
const h = (line: number, level: number, text: string): Block => ({ kind: 'heading', level, inlines: [run(text)], placement: at(line) });
const li = (line: number, text: string): Block => ({ kind: 'listItem', ordered: false, level: 0, inlines: [run(text)], placement: at(line) });

function doc(story: Block[], properties: Record<string, string> = {}): DocumentModel {
  return {
    kind: 'document', format: 'md', details: { name: 'x.md', sizeBytes: 0, format: 'md' },
    properties, story, headers: [], footers: [], pages: [],
  };
}

const brief = (c: ChangeCard) =>
  `${c.label} @ ${formatLocation(c.location)}${c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;

test('headings and list items get their own labels (3.1)', () => {
  const old = doc([h(1, 1, 'Title'), li(3, 'Apples'), li(4, 'Bread'), p(6, run('Gone for good now'))]);
  const neu = doc([h(1, 1, 'New title'), li(3, 'Apples'), li(4, 'Butter'), h(6, 2, 'Fresh section')]);
  assert.deepEqual(compareText(old, neu).map(brief), [
    'Heading changed @ Line 1', 'List item removed @ Line 4', 'Paragraph removed @ Line 6',
    'List item added @ Line 4', 'Heading added @ Line 6',
  ]);
});

test('a reordered list is one List item moved per item that moved (3.1)', () => {
  const old = doc([li(1, 'A'), li(2, 'B'), li(3, 'C'), li(4, 'D')]);
  const neu = doc([li(1, 'D'), li(2, 'A'), li(3, 'B'), li(4, 'C')]);
  assert.deepEqual(compareText(old, neu).map(brief), ['List item moved @ Line 1 from Line 4']);
});

test('a heading that moved is a Heading moved', () => {
  const old = doc([h(1, 2, 'Budget'), p(2, run('one two')), p(3, run('three four'))]);
  const neu = doc([p(1, run('one two')), p(2, run('three four')), h(3, 2, 'Budget')]);
  assert.deepEqual(compareText(old, neu).map(brief), ['Heading moved @ Line 3 from Line 1']);
});

test('a heading that became a paragraph is one Style changed (3.2)', () => {
  const cards = compareText(doc([h(1, 2, 'Delivery'), p(3, run('Body.'))]), doc([p(1, run('Delivery')), p(3, run('Body.'))]));
  assert.equal(cards.length, 1);
  const [card] = cards;
  assert.equal(card?.label, 'Style changed');
  if (card?.label !== 'Style changed') return;
  assert.deepEqual(card.detail, { oldStyle: 'Heading 2', newStyle: 'Paragraph' });
  assert.equal(card.contentType, 'Formatting');
  assert.equal(card.oldValue, 'Delivery');
  assert.equal(card.newValue, 'Delivery');
});

test('a heading level change is a Style changed naming both levels', () => {
  const [card] = compareText(doc([h(1, 2, 'Plan')]), doc([h(1, 3, 'Plan')]));
  assert.equal(card?.label === 'Style changed' && `${card.detail.oldStyle} > ${card.detail.newStyle}`, 'Heading 2 > Heading 3');
});

test('an edited heading that also became a paragraph is Text changed plus Style changed', () => {
  assert.deepEqual(compareText(doc([h(1, 2, 'The plan for May')]), doc([p(1, run('The plan for June'))])).map(brief),
    ['Text changed @ Line 1', 'Style changed @ Line 1']);
});

test('bold added to one word is one Formatting changed naming bold and the word (3.2)', () => {
  const old = doc([p(1, run('Please note that the deadline is firm.'))]);
  const neu = doc([p(1, run('Please note that the '), run('deadline', { bold: true }), run(' is firm.'))]);
  const cards = compareText(old, neu);
  assert.equal(cards.length, 1);
  const [card] = cards;
  if (card?.label !== 'Formatting changed') return assert.fail(card?.label);
  assert.deepEqual(card.detail, { property: 'bold', text: 'deadline' });
  assert.equal(card.significance, 'Minor');
  assert.equal(card.oldValue, 'Please note that the deadline is firm.');
});

test('each property and each stretch is its own Formatting changed', () => {
  const old = doc([p(1, run('one two three four'))]);
  const neu = doc([p(1, run('one', { bold: true, italic: true }), run(' two '), run('three', { colour: '#FF0000' }), run(' four'))]);
  assert.deepEqual(compareText(old, neu).map((c) => c.label === 'Formatting changed' && `${c.detail.property}:${c.detail.text}`),
    ['bold:one', 'italic:one', 'colour:three']);
});

test('formatting is compared on the words both versions share; an edit stays a Text changed', () => {
  const old = doc([p(1, run('the quick brown fox'))]);
  const neu = doc([p(1, run('the quick '), run('red', { bold: true }), run(' fox'))]);
  assert.deepEqual(compareText(old, neu).map(brief), ['Text changed @ Line 1']);
});

test('locations: page when known, else line, else the nearest heading (section 5)', () => {
  const paged = (placement: Placement, text: string): Block => ({ kind: 'paragraph', inlines: [run(text)], placement });
  const pdfLike = compareText(doc([paged({ page: 4 }, 'old words here')]), doc([paged({ page: 4 }, 'new words here')]));
  assert.equal(formatLocation(pdfLike[0]!.location), 'Page 4');
  const word = compareText(doc([paged({ underHeading: '2. Timeline' }, 'old words here')]),
    doc([paged({ underHeading: '2. Timeline' }, 'new words here')]));
  assert.equal(formatLocation(word[0]!.location), 'Under "2. Timeline"');
});

test('document properties: one card per property that differs, at Whole file (3.7)', () => {
  const cards = compareProperties(doc([], { title: 'Plan', author: 'Ann', subject: 'Q1' }), doc([], { title: 'Plan', author: 'Bea', keywords: 'x' }));
  assert.deepEqual(cards.map((c) => [c.label, formatLocation(c.location), c.label === 'Document property changed' && c.detail.property, c.oldValue, c.newValue]), [
    ['Document property changed', 'Whole file', 'author', 'Ann', 'Bea'],
    ['Document property changed', 'Whole file', 'keywords', undefined, 'x'],
    ['Document property changed', 'Whole file', 'subject', 'Q1', undefined],
  ]);
  assert.deepEqual(compareProperties(doc([], { title: 'A' }), doc([], { title: 'A' })), []);
});
