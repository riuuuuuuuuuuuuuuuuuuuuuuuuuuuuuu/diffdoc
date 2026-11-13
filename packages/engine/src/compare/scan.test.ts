// The reading's rules in the comparer (Stage 7 Part D, step D1): the "Unsure" marker on a
// change that touches a word the reader was not sure of (decision 16), and the look-alike list
// (decision 19).
//
// The documents here are built by hand: a paragraph read from a scan, one word per run, with
// the confidence the reader gave.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { changedWords } from './words.ts';
import type { ChangeCard } from '../model/change.ts';
import type { DocumentModel, Paragraph } from '../model/document.ts';

/** One word of a paragraph: its text, its confidence and where it sits. */
interface Word {
  readonly text: string;
  /** 0 to 1. */
  readonly confidence?: number;
  /** The word was dropped from the text (under 40 %): it keeps its place, but no text. */
  readonly dropped?: boolean;
  /** Where the word sits on the page, in points. */
  readonly x?: number;
}

/** A document read from a scan: its paragraphs, one word each. */
const scanDoc = (paragraphs: readonly (readonly Word[])[]): DocumentModel => ({
  kind: 'document', format: 'pdf',
  details: { name: 'scan.pdf', sizeBytes: 1, format: 'pdf', pageCount: 1 },
  properties: {},
  story: paragraphs.map((words) => ({
    kind: 'paragraph' as const,
    inlines: words.map((word, at) => ({
      kind: 'text' as const,
      text: word.dropped ? '' : at === 0 ? word.text : ` ${word.text}`,
      format: { bold: false, italic: false, underline: false },
      ...(word.confidence === undefined ? {} : { confidence: word.confidence }),
      ...(word.dropped ? { dropped: true as const } : {}),
      ...(word.x === undefined ? {} : { box: { x: word.x, y: 700, width: 30, height: 10 } }),
    })),
    placement: { page: 1, readFromScan: true },
  })),
  headers: [], footers: [], pages: [{ number: 1, size: { width: 595, height: 842 }, scanned: true }],
});

/** The same words, but a digital document: no confidence and no reading. */
const digitalDoc = (paragraphs: readonly (readonly string[])[]): DocumentModel => ({
  kind: 'document', format: 'txt',
  details: { name: 'x.txt', sizeBytes: 1, format: 'txt' },
  properties: {},
  story: paragraphs.map((words) => ({
    kind: 'paragraph' as const,
    inlines: [{ kind: 'text' as const, text: words.join(' '), format: { bold: false, italic: false, underline: false } }],
    placement: { line: 1 },
  })),
  headers: [], footers: [], pages: [],
});

const compare = (oldDoc: DocumentModel, newDoc: DocumentModel): ChangeCard[] => compareText(oldDoc, newDoc);
const markers = (card: ChangeCard | undefined): readonly string[] => card?.markers ?? [];
/** The words a card marks as changed. */
const wordsOf = (card: ChangeCard | undefined) => card?.label === 'Text changed' ? card.detail.words : [];

// ---------------------------------------------------------------- the "Unsure" marker (decision 16)

test('a change that touches a word read with 60 % confidence is marked "Unsure"', () => {
  const cards = compare(
    scanDoc([[{ text: 'Tuesday', confidence: 0.6, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
    scanDoc([[{ text: 'Thursday', confidence: 0.96, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.equal(cards[0]!.label, 'Text changed');
  assert.deepEqual(markers(cards[0]), ['Read from a scan', 'Unsure'], 'the change is marked "Unsure"');
});

test('a change that touches a word read with 96 % confidence is not marked "Unsure"', () => {
  const cards = compare(
    scanDoc([[{ text: 'Tuesday', confidence: 0.96, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
    scanDoc([[{ text: 'Thursday', confidence: 0.96, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
  );
  assert.equal(cards.length, 1);
  assert.deepEqual(markers(cards[0]), ['Read from a scan'], 'the change is only "Read from a scan"');
});

test('a word one side read and the other did not is a change marked "Unsure"', () => {
  // The old side read the word but was not sure of it, so it is dropped from the text; the new
  // side read it. The word is in one text and not in the other: that is a change, and it is
  // marked "Unsure" (decision 16).
  const cards = compare(
    scanDoc([[{ text: 'main', confidence: 0.3, dropped: true, x: 100 }, { text: 'is', confidence: 0.96, x: 140 }]]),
    scanDoc([[{ text: 'main', confidence: 0.96, x: 100 }, { text: 'is', confidence: 0.96, x: 140 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.equal(cards[0]!.label, 'Text changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'added'), ['main'], 'the word is the change');
  assert.deepEqual(markers(cards[0]), ['Read from a scan', 'Unsure'], 'the change is marked "Unsure"');
});

test('a change in a paragraph with no unsure word is not marked "Unsure"', () => {
  const cards = compare(
    scanDoc([[{ text: 'Tuesday', confidence: 0.96, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
    scanDoc([[{ text: 'Thursday', confidence: 0.96, x: 100 }, { text: 'morning', confidence: 0.96, x: 140 }]]),
  );
  assert.equal(cards.length, 1);
  assert.deepEqual(markers(cards[0]), ['Read from a scan']);
});

// ---------------------------------------------------------------- the look-alike list (decision 19)

test('O against 0 in two scans is no change', () => {
  const cards = compare(
    scanDoc([[{ text: 'O', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: '0', confidence: 0.96, x: 100 }]]),
  );
  assert.deepEqual(cards, [], 'a letter read as the digit it looks like is not a change');
});

test('1.50 against 150 is a change: a dot between two digits is never a look-alike', () => {
  const cards = compare(
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'total', confidence: 0.96, x: 140 }, { text: 'is', confidence: 0.96, x: 180 }, { text: '1.50', confidence: 0.96, x: 220 }, { text: 'due', confidence: 0.96, x: 260 }]]),
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'total', confidence: 0.96, x: 140 }, { text: 'is', confidence: 0.96, x: 180 }, { text: '150', confidence: 0.96, x: 220 }, { text: 'due', confidence: 0.96, x: 260 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.equal(cards[0]!.label, 'Text changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'removed'), ['1', '.', '50'], 'the dot is the change');
});

test('5 against 6 is a change: one digit against another is never hidden', () => {
  const cards = compare(
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'total', confidence: 0.96, x: 140 }, { text: 'is', confidence: 0.96, x: 180 }, { text: '5', confidence: 0.96, x: 220 }, { text: 'due', confidence: 0.96, x: 260 }]]),
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'total', confidence: 0.96, x: 140 }, { text: 'is', confidence: 0.96, x: 180 }, { text: '6', confidence: 0.96, x: 220 }, { text: 'due', confidence: 0.96, x: 260 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'removed'), ['5']);
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'added'), ['6']);
});

test('O against 0 in two scans, in a paragraph with other words, is no change either', () => {
  const cards = compare(
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'letter', confidence: 0.96, x: 140 }, { text: 'O', confidence: 0.96, x: 180 }]]),
    scanDoc([[{ text: 'The', confidence: 0.96, x: 100 }, { text: 'letter', confidence: 0.96, x: 140 }, { text: '0', confidence: 0.96, x: 180 }]]),
  );
  assert.deepEqual(cards, [], 'the look-alike difference is not reported');
});

// ---------------------------------------------------------------- digital text is untouched

test('digital text is untouched by the look-alike rule and by the "Unsure" marker', () => {
  const cards = compare(
    digitalDoc([['The letter O']]),
    digitalDoc([['The letter 0']]),
  );
  assert.equal(cards.length, 1, 'digital text compares exactly as it always did');
  assert.equal(cards[0]!.label, 'Text changed');
  assert.deepEqual(markers(cards[0]), [], 'a digital change has no marker');
});

test('digital text is untouched by the look-alike rule for the digits too', () => {
  assert.equal(compare(digitalDoc([['The total is 1.50 due']]), digitalDoc([['The total is 150 due']])).length, 1);
  assert.equal(compare(digitalDoc([['The total is 5 due']]), digitalDoc([['The total is 6 due']])).length, 1);
});

// ---------------------------------------------------------------- the letters rule (decision 17)

test('whilea against while a in two scans is no change', () => {
  const cards = compare(
    scanDoc([[{ text: 'whilea', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'while', confidence: 0.96, x: 100 }, { text: 'a', confidence: 0.96, x: 140 }]]),
  );
  assert.deepEqual(cards, [], 'the same letters with the spaces in another place are the same text');
});

test('note book against notebook in two digital documents is still a change', () => {
  const cards = compare(digitalDoc([['note book']]), digitalDoc([['notebook']]));
  assert.deepEqual(cards.map((card) => card.label), ['Paragraph removed', 'Paragraph added'],
    'digital text compares exactly as it always did: the spaces are a change');
  assert.deepEqual(markers(cards[0]), [], 'and it carries no marker');
});

test('a scan against a digital document with only the spaces different is no change', () => {
  const cards = compare(
    digitalDoc([['note book']]),
    scanDoc([[{ text: 'notebook', confidence: 0.96, x: 100 }]]),
  );
  assert.deepEqual(cards, [], 'one side was read from a scan, so the letters rule applies');
});

// ---------------------------------------------------------------- the split rule (decision 18)

test('a paragraph split on one side and kept whole on the other is one paragraph, and no change', () => {
  const cards = compare(
    scanDoc([[{ text: 'checked for', confidence: 0.96, x: 100 }], [{ text: 'cracks.', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'checked for cracks.', confidence: 0.96, x: 100 }]]),
  );
  assert.deepEqual(cards, [], 'the two paragraphs joined are the paragraph on the other side');
});

test('a paragraph split on the other side and kept whole on this one is one paragraph, and no change', () => {
  const cards = compare(
    scanDoc([[{ text: 'checked for cracks.', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'checked for', confidence: 0.96, x: 100 }], [{ text: 'cracks.', confidence: 0.96, x: 100 }]]),
  );
  assert.deepEqual(cards, [], 'the rule works in both directions');
});

test('a paragraph split on one side with a word changed inside it is one Text changed', () => {
  const cards = compare(
    scanDoc([[{ text: 'The deck was checked for', confidence: 0.96, x: 100 }], [{ text: 'cracks.', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'The deck was looked for cracks.', confidence: 0.96, x: 100 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.equal(cards[0]!.label, 'Text changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'removed'), ['checked'], 'the word that changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'added'), ['looked']);
  assert.equal(cards[0]!.oldValue, 'The deck was checked for cracks.', 'the two paragraphs are one');
  assert.equal(cards[0]!.newValue, 'The deck was looked for cracks.');
});

test('a paragraph split on the other side with a word changed inside it is one Text changed', () => {
  const cards = compare(
    scanDoc([[{ text: 'The deck was looked for cracks.', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'The deck was checked for', confidence: 0.96, x: 100 }], [{ text: 'cracks.', confidence: 0.96, x: 100 }]]),
  );
  assert.equal(cards.length, 1, 'one Text changed');
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'removed'), ['looked']);
  assert.deepEqual(changedWords(wordsOf(cards[0]), 'added'), ['checked']);
  assert.equal(cards[0]!.oldValue, 'The deck was looked for cracks.');
  assert.equal(cards[0]!.newValue, 'The deck was checked for cracks.');
});

test('two paragraphs that share words are not joined: the split rule needs the other side', () => {
  const cards = compare(
    scanDoc([[{ text: 'Notice to residents', confidence: 0.96, x: 100 }], [{ text: 'Water to the east side', confidence: 0.96, x: 100 }]]),
    scanDoc([[{ text: 'Water to the east side', confidence: 0.96, x: 100 }]]),
  );
  assert.deepEqual(cards.map((card) => card.label), ['Paragraph removed'],
    'the two paragraphs stay two: only the second has a partner');
});
