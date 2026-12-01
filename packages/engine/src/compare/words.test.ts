import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { changedWords, diffWords } from './words.ts';
import { readTxt } from '../readers/txt/read.ts';
import type { WordPart } from '../model/change.ts';

const doc = (text: string) => readTxt(new TextEncoder().encode(text), 'x.txt');
const side = (parts: readonly WordPart[], drop: WordPart['op']) => parts.filter((p) => p.op !== drop).map((p) => p.text).join('');

const OLD = 'Features:\n- Side-by-side comparison\n- Export as PDF\n- Dark mode';
const NEW = 'Features:\n- Side-by-side comparison\n- Redline view\n- Export as PDF\n- Dark mode\n- Image comparison';

test('an inserted line is marked as a whole line, and unchanged lines not at all', () => {
  const [card] = compareText(doc(OLD), doc(NEW));
  assert.equal(card?.label, 'Text changed');
  const words = card?.label === 'Text changed' ? card.detail.words : [];
  assert.deepEqual(words.filter((p) => p.op !== 'same').map((p) => p.text.trim()), ['- Redline view', '- Image comparison']);
  // Every unchanged line is whole inside the unchanged text, "-" included.
  const same = words.filter((p) => p.op === 'same').map((p) => p.text).join('\u0000');
  for (const line of ['Features:', '- Side-by-side comparison', '- Export as PDF', '- Dark mode']) {
    assert.ok(same.split(/\n|\u0000/).includes(line), `${line} is marked`);
  }
  assert.equal(side(words, 'added'), OLD);
  assert.equal(side(words, 'removed'), NEW);
});

test('a removed line is marked as a whole line too', () => {
  const words = diffWords(NEW, OLD, {});
  assert.deepEqual(words.filter((p) => p.op !== 'same').map((p) => p.text.trim()), ['- Redline view', '- Image comparison']);
  assert.equal(side(words, 'added'), NEW);
  assert.equal(side(words, 'removed'), OLD);
});

test('edits inside a line are left as they were', () => {
  assert.deepEqual(diffWords('Hello world', 'Hello everyone', {}), [
    { op: 'same', text: 'Hello ' }, { op: 'removed', text: 'world' }, { op: 'added', text: 'everyone' },
  ]);
});

// ---------------------------------------------------------------------------
// The trim (Stage 12 Part J, round 3, the owner's answer 12.31): the common start and the
// common end of two texts are taken off before the diff, cut back to a token boundary, and
// only the middle is diffed. The cards must be exactly the same as before the trim.
// ---------------------------------------------------------------------------

test('the trim: a change at the start of a line is found', () => {
  const words = diffWords('old word here', 'new word here', {});
  assert.deepEqual(changedWords(words, 'removed'), ['old']);
  assert.deepEqual(changedWords(words, 'added'), ['new']);
  assert.equal(side(words, 'added'), 'old word here');
  assert.equal(side(words, 'removed'), 'new word here');
});

test('the trim: a change in the middle of a line is found', () => {
  const words = diffWords('the old word here', 'the new word here', {});
  assert.deepEqual(changedWords(words, 'removed'), ['old']);
  assert.deepEqual(changedWords(words, 'added'), ['new']);
  assert.equal(side(words, 'added'), 'the old word here');
  assert.equal(side(words, 'removed'), 'the new word here');
});

test('the trim: a change at the end of a line is found', () => {
  const words = diffWords('here the old', 'here the new', {});
  assert.deepEqual(changedWords(words, 'removed'), ['old']);
  assert.deepEqual(changedWords(words, 'added'), ['new']);
  assert.equal(side(words, 'added'), 'here the old');
  assert.equal(side(words, 'removed'), 'here the new');
});

test('the trim: a mark between two digits at the edge of the trimmed part keeps its rule', () => {
  // The common part ends on the mark, so the mark is the first token of the part that is
  // diffed. Its rule (a dot or a comma between two digits is part of the number) needs the
  // digit before it, and that digit is the context the trim keeps on each side.
  const edge = diffWords('1.5', '1.6', { ignorePunctuation: true });
  assert.deepEqual(changedWords(edge, 'removed'), ['5']);
  assert.deepEqual(changedWords(edge, 'added'), ['6']);
  // The rule itself: "1.5" against "15" is a change, even with Ignore punctuation on
  // (Stage 8 plan decision 6): the number is one thing.
  const number = diffWords('1.5', '15', { ignorePunctuation: true });
  assert.deepEqual(changedWords(number, 'removed'), ['1', '.', '5']);
  assert.deepEqual(changedWords(number, 'added'), ['15']);
});

test('the trim: two identical lines are one same part and no change', () => {
  assert.deepEqual(diffWords('the same words', 'the same words', {}), [{ op: 'same', text: 'the same words' }]);
});

test('the trim: two lines with nothing in common are all changed', () => {
  const words = diffWords('alpha beta', 'gamma delta', {});
  assert.deepEqual(changedWords(words, 'removed'), ['alpha', 'beta']);
  assert.deepEqual(changedWords(words, 'added'), ['gamma', 'delta']);
  assert.equal(side(words, 'added'), 'alpha beta');
  assert.equal(side(words, 'removed'), 'gamma delta');
});

test('the trim: every switch is honoured', () => {
  // Ignore spacing: the change is the word, not the space.
  const spacing = diffWords('the old word', 'the new word', { ignoreSpacing: true });
  assert.deepEqual(changedWords(spacing, 'removed'), ['old']);
  assert.deepEqual(changedWords(spacing, 'added'), ['new']);
  // Ignore capitals: the two texts are the same, so there is no change at all.
  const capitals = diffWords('the Old word', 'the old word', { ignoreCapitals: true });
  assert.deepEqual(changedWords(capitals, 'removed'), []);
  assert.deepEqual(changedWords(capitals, 'added'), []);
  // Ignore punctuation: the mark is a change of its own, and it is a minor one.
  const punctuation = diffWords('hello, world', 'hello world', { ignorePunctuation: true });
  assert.deepEqual(changedWords(punctuation, 'removed'), [',']);
  assert.deepEqual(changedWords(punctuation, 'added'), []);
  // The switches together: nothing is left.
  const all = diffWords('The Old, Word', 'the old word', { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true });
  assert.deepEqual(changedWords(all, 'removed'), []);
  assert.deepEqual(changedWords(all, 'added'), []);
});
