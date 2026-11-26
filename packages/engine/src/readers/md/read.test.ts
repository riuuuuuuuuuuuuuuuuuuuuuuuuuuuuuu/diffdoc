import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMd } from './read.ts';
import { compareFiles } from '../../compare.ts';
import { buildDocumentView } from '../../view/document.ts';
import { formatLocation } from '../../model/location.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal } from '../refusal.ts';
import { textOf, styleOf, type TextBlock } from '../../compare/text.ts';
import type { ChangeCard } from '../../model/change.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const read = (s: string) => readMd(bytes(s), 'x.md');
const blocks = (s: string) => read(s).story.map((b) => `${styleOf(b as TextBlock)} @${b.placement.line}: ${textOf(b as TextBlock)}`);
const compare = (a: string, b: string) => compareFiles({ name: 'old.md', bytes: bytes(a) }, { name: 'new.md', bytes: bytes(b) });
const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}`;

test('headings, paragraphs and list items, each with the line it starts on', () => {
  assert.deepEqual(blocks('# Title\n\nSome text\nmore text.\n\n- one\n- two\n  - nested\n\n1. first\n\nSetext\n------\n'), [
    'Heading 1 @1: Title', 'Paragraph @3: Some text\nmore text.', 'List item @6: one', 'List item @7: two',
    'List item @8: nested', 'List item @10: first', 'Heading 2 @12: Setext',
  ]);
  const items = read('- a\n  - b\n\n1. c\n').story;
  assert.deepEqual(items.map((b) => b.kind === 'listItem' && [b.level, b.ordered]), [[0, false], [1, false], [0, true]]);
});

test('bold and italic are formatting; their markers are not words', () => {
  const [p] = read('Plain **bold** and *italic* and ***both***.').story;
  assert.equal(p && textOf(p as TextBlock), 'Plain bold and italic and both.');
  assert.deepEqual(p?.kind === 'paragraph' && p.inlines.map((i) => i.kind === 'text' && [i.text, i.format.bold, i.format.italic]), [
    ['Plain ', false, false], ['bold', true, false], [' and ', false, false], ['italic', false, true],
    [' and ', false, false], ['both', true, true], ['.', false, false],
  ]);
});

test('code, links and other syntax keep their source text, so no edit goes unseen', () => {
  assert.deepEqual(blocks('See `x` and [docs](https://a.example).\n\n```\ncode\n```\n\n> quoted\n\n---\n'), [
    'Paragraph @1: See `x` and [docs](https://a.example).', 'Paragraph @3: ```\ncode\n```', 'Paragraph @7: > quoted', 'Paragraph @9: ---',
  ]);
});

test('raw HTML is plain text, never markup (PRV-7)', () => {
  assert.deepEqual(blocks('<script>alert(1)</script>\n\nHi <b onclick="x()">there</b>\n'), [
    'Paragraph @1: <script>alert(1)</script>', 'Paragraph @3: Hi <b onclick="x()">there</b>',
  ]);
});

test('a table is one ordinary paragraph of its lines', () => {
  assert.deepEqual(blocks('| a | b |\n| - | - |\n| 1 | 2 |\n'), ['Paragraph @1: | a | b |\n| - | - |\n| 1 | 2 |']);
});

test('line endings and a byte order mark change nothing (Stage 3 decisions 10 and 11)', async () => {
  const outcome = await compare('# A\n\n- b\n', '﻿# A\r\n\r\n- b\r\n');
  assert.equal(outcome.kind === 'result' && outcome.changes.length, 0);
});

test('deep emphasis is read without exhausting the stack', () => {
  const deep = `${'*'.repeat(5000)}y${'*'.repeat(5000)}\n`;
  assert.ok(read(deep).story.length > 0);
});

test('nesting deeper than the limit is refused as unsafe, before the parser runs (Stage 10 decision 187)', async () => {
  // A list nested 5,000 levels deep on one line, and blockquotes nested 1,000 levels deep.
  const deepList = `${'- '.repeat(5000)}x\n`;
  const deepQuotes = `${Array.from({ length: 1000 }, (_, i) => '>'.repeat(i + 1) + ' deep line').join('\n')}\n`;
  for (const source of [deepList, deepQuotes]) {
    assert.throws(() => read(source), (error: unknown) =>
      error instanceof ReadRefusal && error.refusal === MESSAGES.unsafe);
    const outcome = await compare('# A\n', source);
    assert.deepEqual(outcome, { kind: 'refused', file: 'new', message: MESSAGES.unsafe });
  }
});

test('nesting at the limit is still read (Stage 10 decision 187)', () => {
  const atLimit = `${Array.from({ length: LIMITS.mdMaxDepth }, (_, i) => '>'.repeat(i + 1) + ' deep line').join('\n')}\n`;
  assert.ok(read(atLimit).story.length > 0);
});

test('a TXT against an MD is compared: both are read by the line reader (the owner\'s answer of 2026-11-24, question 12.1)', async () => {
  // The two files would use different readers, so both are read by the line reader
  // (Stage 12 Part D). The rule changed locked decision 6; the SPEC decision is Part L.
  const outcome = await compareFiles({ name: 'a.txt', bytes: bytes('a') }, { name: 'b.md', bytes: bytes('a') });
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.equal(outcome.fileDetails.old.format, 'code');
  assert.equal(outcome.fileDetails.new.format, 'code');
});

test('two Markdown files compare, with Line N locations', async () => {
  const outcome = await compare('# Plan\n\n- Apples\n- Bread\n\nShip in May.\n', '# Plan\n\n- Bread\n- Apples\n\nShip in **June**.\n');
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.deepEqual(outcome.changes.map(brief), ['List item moved @ Line 3', 'Text changed @ Line 6']);
  assert.equal(outcome.fileDetails.new.format, 'md');
});

test('the document view draws Markdown as plain wording, listing style and formatting cards on their row', async () => {
  const a = '## Delivery\n\nThe deadline is firm.\n';
  const b = 'Delivery\n\nThe **deadline** is firm.\n';
  const outcome = await compare(a, b);
  if (outcome.kind !== 'result') return assert.fail();
  assert.deepEqual(outcome.changes.map(brief), ['Style changed @ Line 1', 'Formatting changed @ Line 3']);
  const view = buildDocumentView(read(a), read(b), outcome.changes);
  assert.deepEqual(view.rows.map((r) => r.kind === 'pair' && [r.new.text, r.new.mark, r.new.changes]), [
    ['Delivery', 'same', [0]], ['The deadline is firm.', 'same', [1]],
  ]);
});
