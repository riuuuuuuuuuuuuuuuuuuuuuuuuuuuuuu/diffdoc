import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { diffWords } from './words.ts';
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
