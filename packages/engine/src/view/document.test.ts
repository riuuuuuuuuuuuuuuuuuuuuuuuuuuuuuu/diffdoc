import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTxt } from '../readers/txt/read.ts';
import { compareText } from '../compare/text.ts';
import { buildDocumentView, type DocumentView, type ViewParagraph } from './document.ts';

const doc = (text: string) => readTxt(new TextEncoder().encode(text), 'x.txt');

function view(oldText: string, newText: string): { view: DocumentView; labels: string[] } {
  const a = doc(oldText);
  const b = doc(newText);
  const changes = compareText(a, b);
  return { view: buildDocumentView(a, b, changes), labels: changes.map((c) => c.label) };
}

const marks = (ps: readonly ViewParagraph[]) => ps.map((p) => `${p.line}:${p.mark}:${p.changes.join(',')}`);

test('an unchanged file is one same row per paragraph', () => {
  const { view: v } = view('a b\n\nc d', 'a b\n\nc d');
  assert.deepEqual(v.rows.map((r) => r.kind), ['same', 'same']);
});

test('an edited paragraph is changed on both sides, with the words', () => {
  const { view: v } = view('Intro here.\n\nHello world', 'Intro here.\n\nHello everyone');
  const row = v.rows[1];
  assert.equal(row?.kind, 'gap');
  if (row?.kind !== 'gap') return;
  assert.deepEqual(marks(row.old), ['3:changed:0']);
  assert.deepEqual(marks(row.new), ['3:changed:0']);
  assert.ok(row.new[0]?.words?.some((w) => w.op === 'added' && w.text.includes('everyone')));
});

test('removed and added paragraphs sit in their gap', () => {
  const { view: v, labels } = view('one one\n\ngone gone gone\n\nthree three', 'one one\n\nthree three\n\nfresh new words');
  assert.deepEqual(labels, ['Paragraph removed', 'Paragraph added']);
  const gaps = v.rows.filter((r) => r.kind === 'gap');
  assert.deepEqual(gaps.flatMap((g) => marks(g.old)), ['3:removed:0']);
  assert.deepEqual(gaps.flatMap((g) => marks(g.new)), ['5:added:1']);
});

test('a moved paragraph is marked at both places, linked by line', () => {
  const { view: v, labels } = view('alpha one\n\nbeta two\n\ngamma three', 'beta two\n\ngamma three\n\nalpha one');
  assert.deepEqual(labels, ['Paragraph moved']);
  const all = v.rows.flatMap((r) => (r.kind === 'gap' ? [...r.old, ...r.new] : []));
  const from = all.find((p) => p.mark === 'movedFrom');
  const to = all.find((p) => p.mark === 'movedTo');
  assert.equal(from?.otherLine, 5);
  assert.equal(to?.otherLine, 1);
});

test('a moved and edited paragraph carries both cards and the words at both places', () => {
  const oldText = 'the quick brown fox jumps over the lazy dog\n\nmiddle part stays\n\nend part stays too';
  const newText = 'middle part stays\n\nend part stays too\n\nthe quick brown fox leaps over the lazy dog';
  const { view: v, labels } = view(oldText, newText);
  assert.deepEqual(labels, ['Paragraph moved', 'Text changed']);
  const all = v.rows.flatMap((r) => (r.kind === 'gap' ? [...r.old, ...r.new] : []));
  for (const mark of ['movedFrom', 'movedTo'] as const) {
    const p = all.find((x) => x.mark === mark);
    assert.deepEqual(p?.changes, [0, 1]);
    assert.ok(p?.words?.some((w) => w.op !== 'same'));
  }
});

test('every card is drawn somewhere', () => {
  const oldText = 'p1 a b c\n\np2 d e f\n\np3 g h i\n\np4 j k l\n\np5 m n o';
  const newText = 'p3 g h i\n\np1 a b X\n\np9 new new\n\np4 j k l\n\np5 m n o changed';
  const a = doc(oldText);
  const b = doc(newText);
  const changes = compareText(a, b);
  const v = buildDocumentView(a, b, changes);
  const drawn = new Set(v.rows.flatMap((r) => (r.kind === 'gap' ? [...r.old, ...r.new] : [r.old, r.new])).flatMap((p) => p.changes));
  assert.deepEqual([...drawn].sort(), changes.map((_, i) => i));
});
