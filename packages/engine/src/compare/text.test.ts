import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { changedWords } from './words.ts';
import { readTxt } from '../readers/txt/read.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { CompareOptions } from './options.ts';

const doc = (...paragraphs: string[]) => readTxt(new TextEncoder().encode(paragraphs.join('\n\n') + '\n'), 'x.txt');
const run = (a: string[], b: string[], options: CompareOptions = {}) => compareText(doc(...a), doc(...b), options);
const brief = (c: ChangeCard) =>
  `${c.label} @ ${formatLocation(c.location)}${'oldLocation' in c && c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;

test('the reader splits paragraphs on blank lines and keeps their first line', () => {
  const d = readTxt(new TextEncoder().encode('one\ntwo\n\n  \nthree\r\n'), 'x.txt');
  assert.deepEqual(d.story.map((b) => b.placement.line), [1, 5]);
});

test('identical text has no changes', () => {
  assert.deepEqual(run(['a b', 'c d'], ['a b', 'c d']), []);
});

test('an edited paragraph is one Text changed with the exact words', () => {
  const [card, ...rest] = run(['Hello world', 'Same.'], ['Hello everyone', 'Same.']);
  assert.equal(rest.length, 0);
  assert.equal(card?.label, 'Text changed');
  if (card?.label !== 'Text changed') return;
  assert.deepEqual(changedWords(card.detail.words, 'removed'), ['world']);
  assert.deepEqual(changedWords(card.detail.words, 'added'), ['everyone']);
  assert.equal(card.significance, 'Major');
});

test('a paragraph that moved is one Paragraph moved with both lines', () => {
  assert.deepEqual(run(['A one', 'B two', 'C three', 'D four'], ['D four', 'A one', 'B two', 'C three']).map(brief),
    ['Paragraph moved @ Line 1 from Line 7']);
});

test('unrelated paragraphs are a removal and an addition', () => {
  assert.deepEqual(run(['keep one', 'gone entirely here', 'keep two'], ['keep one', 'keep two', 'brand new words']).map(brief),
    ['Paragraph removed @ Line 3', 'Paragraph added @ Line 5']);
});

test('spacing-only edits are Minor, and vanish with the switch on (NAV-7)', () => {
  const [card] = run(['a  b c'], ['a b c']);
  assert.equal(card?.significance, 'Minor');
  assert.deepEqual(run(['a  b c'], ['a b c '], { ignoreSpacing: true }), []);
  assert.deepEqual(run(['Hello World'], ['hello world'], { ignoreCapitals: true }), []);
  assert.deepEqual(run(['Hello, world.'], ['Hello world'], { ignorePunctuation: true }), []);
});
