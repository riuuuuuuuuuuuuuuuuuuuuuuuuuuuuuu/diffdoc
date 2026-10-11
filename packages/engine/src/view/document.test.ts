import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTxt } from '../readers/txt/read.ts';
import { compareText } from '../compare/text.ts';
import { buildDocumentView, type DocumentView, type ViewRow } from './document.ts';

const doc = (text: string) => readTxt(new TextEncoder().encode(text), 'x.txt');

function view(oldText: string, newText: string): { view: DocumentView; labels: string[] } {
  const a = doc(oldText);
  const b = doc(newText);
  const changes = compareText(a, b);
  const v = buildDocumentView(a, b, changes);
  wellFormed(v, a.story.length, b.story.length);
  return { view: v, labels: changes.map((c) => c.label) };
}

/** Every paragraph appears exactly once on its own side, in its own file's order. */
function wellFormed(v: DocumentView, oldCount: number, newCount: number): void {
  const olds = v.rows.flatMap((r) => (r.kind === 'new' ? [] : [r.old.line]));
  const news = v.rows.flatMap((r) => (r.kind === 'old' ? [] : [r.new.line]));
  assert.equal(olds.length, oldCount);
  assert.equal(news.length, newCount);
  assert.deepEqual(olds, [...olds].sort((x, y) => x - y));
  assert.deepEqual(news, [...news].sort((x, y) => x - y));
}

/** One row as "old line:mark | new line:mark", with "-" for an empty side. */
const shape = (r: ViewRow) =>
  `${r.kind === 'new' ? '-' : `${r.old.line}:${r.old.mark}`} | ${r.kind === 'old' ? '-' : `${r.new.line}:${r.new.mark}`}`;

test('an unchanged file is one pair per paragraph', () => {
  assert.deepEqual(view('a b\n\nc d', 'a b\n\nc d').view.rows.map(shape), ['1:same | 1:same', '3:same | 3:same']);
});

test('an edited paragraph is old and new on the same row, with the words', () => {
  const { view: v } = view('Intro here.\n\nHello world', 'Intro here.\n\nHello everyone');
  assert.deepEqual(v.rows.map(shape), ['1:same | 1:same', '3:changed | 3:changed']);
  const row = v.rows[1];
  assert.ok(row?.kind === 'pair' && row.new.words?.some((w) => w.op === 'added' && w.text.includes('everyone')));
  assert.deepEqual(row?.kind === 'pair' && [row.old.changes, row.new.changes], [[0], [0]]);
});

test('several edited paragraphs in a row each get their own row', () => {
  const oldText = 'alpha one two three\n\nbravo four five six\n\ncharlie seven eight nine\n\nend stays';
  const newText = 'alpha one two THREE\n\nbravo four five SIX\n\ncharlie seven eight NINE\n\nend stays';
  const { view: v, labels } = view(oldText, newText);
  assert.deepEqual(labels, ['Text changed', 'Text changed', 'Text changed']);
  assert.deepEqual(v.rows.map(shape), [
    '1:changed | 1:changed', '3:changed | 3:changed', '5:changed | 5:changed', '7:same | 7:same',
  ]);
});

test('edits, a removal and an addition in one stretch line up by change', () => {
  const oldText = 'top\n\nalpha one two three\n\ngone gone gone\n\nbravo four five six\n\nbottom';
  const newText = 'top\n\nalpha one two THREE\n\nbravo four five SIX\n\nfresh new words here\n\nbottom';
  const { view: v, labels } = view(oldText, newText);
  assert.deepEqual(labels, ['Paragraph removed', 'Text changed', 'Text changed', 'Paragraph added']);
  assert.deepEqual(v.rows.map(shape), [
    '1:same | 1:same',
    '3:changed | 3:changed',
    '5:removed | -',
    '7:changed | 5:changed',
    '- | 7:added',
    '9:same | 9:same',
  ]);
});

test('a removed paragraph has an empty new side, an added one an empty old side', () => {
  const { view: v, labels } = view('one one\n\ngone gone gone\n\nthree three', 'one one\n\nthree three\n\nfresh new words');
  assert.deepEqual(labels, ['Paragraph removed', 'Paragraph added']);
  assert.deepEqual(v.rows.map(shape), ['1:same | 1:same', '3:removed | -', '5:same | 3:same', '- | 5:added']);
});

test('a moved paragraph is drawn at both places, linked by line', () => {
  const { view: v, labels } = view('alpha one\n\nbeta two\n\ngamma three', 'beta two\n\ngamma three\n\nalpha one');
  assert.deepEqual(labels, ['Paragraph moved']);
  assert.deepEqual(v.rows.map(shape), ['1:movedFrom | -', '3:same | 1:same', '5:same | 3:same', '- | 5:movedTo']);
  const from = v.rows[0];
  const to = v.rows[3];
  assert.equal(from?.kind === 'old' && from.old.otherLine, 5);
  assert.equal(to?.kind === 'new' && to.new.otherLine, 1);
});

test('a moved and edited paragraph carries both cards and the words at both places', () => {
  const oldText = 'the quick brown fox jumps over the lazy dog\n\nmiddle part stays\n\nend part stays too';
  const newText = 'middle part stays\n\nend part stays too\n\nthe quick brown fox leaps over the lazy dog';
  const { view: v, labels } = view(oldText, newText);
  assert.deepEqual(labels, ['Paragraph moved', 'Text changed']);
  const halves = v.rows.flatMap((r) => (r.kind === 'old' ? [r.old] : r.kind === 'new' ? [r.new] : []));
  assert.deepEqual(halves.map((p) => p.mark), ['movedFrom', 'movedTo']);
  for (const p of halves) {
    assert.deepEqual(p.changes, [0, 1]);
    assert.ok(p.words?.some((w) => w.op !== 'same'));
  }
});

test('edits that cross keep each side in order', () => {
  // Each old paragraph is most like the new paragraph on the other side of the swap.
  const oldText = 'top\n\nred green blue yellow X1\n\none two three four Y1\n\nbottom';
  const newText = 'top\n\none two three four Y2\n\nred green blue yellow X2\n\nbottom';
  const { view: v } = view(oldText, newText);
  assert.ok(v.rows.some((r) => r.kind === 'pair' && r.old.mark === 'changed'));
});

test('every card is drawn somewhere', () => {
  const oldText = 'p1 a b c\n\np2 d e f\n\np3 g h i\n\np4 j k l\n\np5 m n o';
  const newText = 'p3 g h i\n\np1 a b X\n\np9 new new\n\np4 j k l\n\np5 m n o changed';
  const a = doc(oldText);
  const b = doc(newText);
  const changes = compareText(a, b);
  const v = buildDocumentView(a, b, changes);
  wellFormed(v, 5, 5);
  const drawn = new Set(v.rows.flatMap((r) => (r.kind === 'old' ? [r.old] : r.kind === 'new' ? [r.new] : [r.old, r.new])).flatMap((p) => p.changes));
  assert.deepEqual([...drawn].sort(), changes.map((_, i) => i));
});
