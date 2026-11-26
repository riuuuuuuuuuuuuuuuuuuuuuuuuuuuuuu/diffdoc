// Stage 12 Part D: the line reader.
//
// A file of the code family is read one line at a time, so a change names the line it
// is on. The tests here hold that down: the reader's own shape, the three labels the
// owner named (question 12.3), the place of a change (the finding of probe 7: a word
// changed on line 12 said "Line 11"), and the empty line of the owner's decision of
// 2026-11-26 (question 12.9).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../../compare.ts';
import { readCode } from './read.ts';
import { formatLocation } from '../../model/location.ts';
import type { ChangeCard } from '../../model/change.ts';

const enc = (s: string) => new TextEncoder().encode(s);

/** The 15 lines of probe 7, a real JavaScript file. The changed word is on line 12. */
const P7_LINES = [
  "'use strict';",
  'const DEFAULTS = {',
  "  locale: 'en',",
  "  fallback: 'Hello',",
  '};',
  '',
  'export function greet(name) {',
  '  return `Hello, ${name}!`;',
  '}',
  '',
  '// The default greeting.',
  "export const greeting = 'Hello';",
  '',
  'export default greeting;',
  '// The end of the module.',
];

interface Card {
  readonly type: string;
  readonly label: string;
  readonly significance: string;
  readonly location: string;
  readonly oldLocation?: string;
  readonly oldValue?: string;
  readonly newValue?: string;
  readonly words?: readonly string[];
}

/** The cards of a comparison, in the way the report writes them. */
function cardsOf(outcome: Awaited<ReturnType<typeof compareFiles>>): readonly Card[] {
  assert.equal(outcome.kind, 'result', 'the pair was refused');
  if (outcome.kind !== 'result') return [];
  return outcome.changes.map((card: ChangeCard) => ({
    type: card.type,
    label: card.label,
    significance: card.significance,
    location: formatLocation(card.location),
    ...('oldLocation' in card && card.oldLocation ? { oldLocation: formatLocation(card.oldLocation) } : {}),
    ...('oldValue' in card && card.oldValue !== undefined ? { oldValue: card.oldValue } : {}),
    ...('newValue' in card && card.newValue !== undefined ? { newValue: card.newValue } : {}),
    ...('detail' in card && card.detail && 'words' in card.detail
      ? { words: card.detail.words.map((w) => `${w.op}:${JSON.stringify(w.text)}`) }
      : {}),
  }));
}

/** Compares two files and gives the cards. */
async function compare(oldName: string, oldText: string, newName: string, newText: string, options = {}) {
  const outcome = await compareFiles(
    { name: oldName, bytes: enc(oldText) },
    { name: newName, bytes: enc(newText) },
    options,
  );
  return { outcome, cards: cardsOf(outcome) };
}

// ------------------------------------------------------------------ the reader's shape

test('the reader makes one block per line, and every line is kept', () => {
  const doc = readCode(enc('const a = 1;\n\nconst b = 2;\n'), 'a.js');
  assert.equal(doc.format, 'code');
  assert.equal(doc.story.length, 3);
  assert.deepEqual(doc.story.map((b) => b.placement.line), [1, 2, 3]);
  assert.deepEqual(doc.story.map((b) => (b.kind === 'paragraph' ? b.inlines[0]?.kind === 'text' && b.inlines[0].text : '')),
    ['const a = 1;', '', 'const b = 2;']);
});

test('the reader drops the byte order mark and turns CRLF and CR into a newline', () => {
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc('one\r\ntwo\rthree\n')]);
  const doc = readCode(bom, 'a.js');
  assert.deepEqual(doc.story.map((b) => (b.kind === 'paragraph' ? b.inlines[0]?.kind === 'text' && b.inlines[0].text : '')),
    ['one', 'two', 'three']);
});

test('a file that ends with a newline has no line after it', () => {
  const withNewline = readCode(enc('one\ntwo\n'), 'a.js');
  const without = readCode(enc('one\ntwo'), 'a.js');
  assert.equal(withNewline.story.length, 2);
  assert.equal(without.story.length, 2);
});

test('the reader runs nothing: it decodes and splits, and that is all', () => {
  const source = new URL('./read.ts', import.meta.url);
  const text = readFileSync(source, 'utf8');
  for (const forbidden of ['eval(', 'new Function', 'innerHTML', 'child_process', 'execSync', 'require(']) {
    assert.ok(!text.includes(forbidden), `the reader holds ${forbidden}`);
  }
});

// ------------------------------------------------------------------ the cards

test('a .js pair gives one card, a Line changed, at the changed line (probe 7)', async () => {
  const oldText = P7_LINES.join('\n') + '\n';
  const newText = P7_LINES.map((line) => (line === "export const greeting = 'Hello';" ? "export const greeting = 'Goodbye';" : line)).join('\n') + '\n';
  const { cards } = await compare('p7-old.js', oldText, 'p7-new.js', newText);
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0], {
    type: 'Modified',
    label: 'Line changed',
    significance: 'Major',
    location: 'Line 12',
    oldValue: "export const greeting = 'Hello';",
    newValue: "export const greeting = 'Goodbye';",
    words: ['same:"export const greeting = \'"', 'removed:"Hello"', 'added:"Goodbye"', 'same:"\';"'],
  });
});

test('two changed lines give two cards, one for each line', async () => {
  const { cards } = await compare('a.js', 'const a = 1;\nconst b = 2;\n', 'b.js', 'const a = 9;\nconst b = 8;\n');
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map((c) => c.label), ['Line changed', 'Line changed']);
  assert.deepEqual(cards.map((c) => c.location), ['Line 1', 'Line 2']);
});

test('a line added is a Line added, and a line removed is a Line removed', async () => {
  const added = await compare('a.js', 'const a = 1;\nconst b = 2;\n', 'b.js', 'const a = 1;\nconst c = 3;\nconst b = 2;\n');
  assert.equal(added.cards.length, 1);
  assert.deepEqual(added.cards[0], {
    type: 'Added', label: 'Line added', significance: 'Major', location: 'Line 2', newValue: 'const c = 3;',
  });
  const removed = await compare('a.js', 'const a = 1;\nconst b = 2;\nconst c = 3;\n', 'b.js', 'const a = 1;\nconst c = 3;\n');
  assert.equal(removed.cards.length, 1);
  assert.deepEqual(removed.cards[0], {
    type: 'Removed', label: 'Line removed', significance: 'Major', location: 'Line 2', oldValue: 'const b = 2;',
  });
});

test('an empty line added and an empty line removed are reported, and they are Minor', async () => {
  const added = await compare('a.js', 'const a = 1;\nconst b = 2;\n', 'b.js', 'const a = 1;\n\nconst b = 2;\n');
  assert.equal(added.cards.length, 1);
  assert.deepEqual(added.cards[0], {
    type: 'Added', label: 'Line added', significance: 'Minor', location: 'Line 2', newValue: '',
  });
  const removed = await compare('a.js', 'const a = 1;\n\nconst b = 2;\n', 'b.js', 'const a = 1;\nconst b = 2;\n');
  assert.equal(removed.cards.length, 1);
  assert.deepEqual(removed.cards[0], {
    type: 'Removed', label: 'Line removed', significance: 'Minor', location: 'Line 2', oldValue: '',
  });
});

test('Ignore spacing hides an empty line that is added or removed (decision 12.9)', async () => {
  const added = await compare('a.js', 'const a = 1;\nconst b = 2;\n', 'b.js', 'const a = 1;\n\nconst b = 2;\n', { ignoreSpacing: true });
  assert.equal(added.cards.length, 0);
  const removed = await compare('a.js', 'const a = 1;\n\nconst b = 2;\n', 'b.js', 'const a = 1;\nconst b = 2;\n', { ignoreSpacing: true });
  assert.equal(removed.cards.length, 0);
});

test('a change of indentation is one Minor card, and Ignore spacing hides it', async () => {
  const { cards } = await compare('a.js', '  alpha first\n', 'b.js', '    alpha first\n');
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0], {
    type: 'Modified', label: 'Line changed', significance: 'Minor', location: 'Line 1',
    oldValue: '  alpha first', newValue: '    alpha first',
    words: ['removed:"  "', 'added:"    "', 'same:"alpha first"'],
  });
  const hidden = await compare('a.js', '  alpha first\n', 'b.js', '    alpha first\n', { ignoreSpacing: true });
  assert.equal(hidden.cards.length, 0);
});

test('a tab against four spaces is no change when Ignore spacing is on', async () => {
  const hidden = await compare('a.js', '\talpha first\n', 'b.js', '    alpha first\n', { ignoreSpacing: true });
  assert.equal(hidden.cards.length, 0);
});

test('a block of five lines moved is a Line moved, and never an add plus a remove', async () => {
  const a = ['a1', 'a2', 'a3', 'a4', 'a5'];
  const b = ['b1', 'b2', 'b3', 'b4', 'b5'];
  const c = ['c1', 'c2', 'c3', 'c4', 'c5'];
  const { cards } = await compare('a.js', [...a, ...b, ...c].join('\n') + '\n', 'b.js', [...b, ...a, ...c].join('\n') + '\n');
  assert.equal(cards.length, 5);
  assert.deepEqual(cards.map((card) => card.type), ['Modified', 'Modified', 'Modified', 'Modified', 'Modified']);
  // The owner's answer of 2026-11-26, question 12.11: a moved line is a Line moved, with the
  // old and the new place linked (locked decision 1).
  assert.deepEqual(cards.map((card) => card.label), ['Line moved', 'Line moved', 'Line moved', 'Line moved', 'Line moved']);
  assert.deepEqual(cards.map((card) => card.significance), ['Major', 'Major', 'Major', 'Major', 'Major']);
  assert.deepEqual(cards.map((card) => card.location), ['Line 1', 'Line 2', 'Line 3', 'Line 4', 'Line 5']);
  assert.deepEqual(cards.map((card) => card.oldLocation), ['Line 6', 'Line 7', 'Line 8', 'Line 9', 'Line 10']);
  assert.ok(cards.every((card) => card.type !== 'Added' && card.type !== 'Removed'), 'no add and no remove');
});

test('CRLF against LF with the same text is no change', async () => {
  const { cards } = await compare('a.js', 'const a = 1;\nconst b = 2;\n', 'b.js', 'const a = 1;\r\nconst b = 2;\r\n');
  assert.equal(cards.length, 0);
});

test('Ignore capitals and Ignore punctuation work on a code line as they do on prose', async () => {
  const capitals = await compare('a.js', 'const Value = 1;\n', 'b.js', 'const value = 1;\n', { ignoreCapitals: true });
  assert.equal(capitals.cards.length, 0);
  const punctuation = await compare('a.js', 'call(a, b);\n', 'b.js', 'call(a, b)\n', { ignorePunctuation: true });
  assert.equal(punctuation.cards.length, 0);
});
