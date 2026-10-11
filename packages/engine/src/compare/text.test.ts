import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { changedWords } from './words.ts';
import { readTxt } from '../readers/txt/read.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { CompareOptions } from './options.ts';
import { summarize } from '../model/result.ts';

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

test('the same paragraph needs half the words of the longer one in common (SAME_PARAGRAPH)', () => {
  assert.deepEqual(run(['keep', 'a b c d'], ['keep', 'a b c d e f g h']).map(brief), ['Text changed @ Line 3']);
  assert.deepEqual(run(['keep', 'a b c d'], ['keep', 'a b c d e f g h i']).map(brief),
    ['Paragraph removed @ Line 3', 'Paragraph added @ Line 3']);
});

test('a paragraph that moved and was edited is one Paragraph moved plus one Text changed', () => {
  const cards = run(['A one', 'B two', 'C three', 'D four five six'], ['D four five seven', 'A one', 'B two', 'C three']);
  assert.deepEqual(cards.map(brief), ['Paragraph moved @ Line 1 from Line 7', 'Text changed @ Line 1']);
  const [move, edit] = cards;
  assert.equal(move?.oldValue, 'D four five six');
  assert.equal(move?.newValue, 'D four five seven');
  if (edit?.label !== 'Text changed') return assert.fail('expected Text changed');
  assert.deepEqual(changedWords(edit.detail.words, 'removed'), ['six']);
  assert.deepEqual(changedWords(edit.detail.words, 'added'), ['seven']);
  assert.deepEqual(summarize(cards), { total: 2, added: 0, removed: 0, modified: 2 });
});

test('a moved paragraph whose edit a switch ignores is only a Paragraph moved', () => {
  const old = ['A one', 'B two', 'C three', 'D four five six'];
  const moved = ['d FOUR five six', 'A one', 'B two', 'C three'];
  assert.deepEqual(run(old, moved).map(brief), ['Paragraph moved @ Line 1 from Line 7', 'Text changed @ Line 1']);
  assert.equal(run(old, moved)[1]?.significance, 'Minor');
  assert.deepEqual(run(old, moved, { ignoreCapitals: true }).map(brief), ['Paragraph moved @ Line 1 from Line 7']);
});

test('an empty file against a non-empty one: every paragraph is added, or removed', () => {
  const empty = readTxt(new Uint8Array(0), 'x.txt');
  assert.deepEqual(compareText(empty, doc('one', 'two')).map(brief), ['Paragraph added @ Line 1', 'Paragraph added @ Line 3']);
  assert.deepEqual(compareText(doc('one', 'two'), empty).map(brief), ['Paragraph removed @ Line 1', 'Paragraph removed @ Line 3']);
});

test('one of two identical paragraphs removed is one Paragraph removed', () => {
  const cards = run(['Same words here', 'Middle', 'Same words here'], ['Same words here', 'Middle']);
  assert.deepEqual(cards.map((c) => c.label), ['Paragraph removed']);
});
