import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdownNestingDepth } from './nesting.ts';
import { LIMITS } from '../../model/limits.ts';

/** Blockquotes nested `levels` deep, one line each. */
const quotes = (levels: number) =>
  `${Array.from({ length: levels }, (_, i) => '>'.repeat(i + 1) + ' deep line').join('\n')}\n`;

/** Lists nested `levels` deep, indented two spaces a level. */
const lists = (levels: number) =>
  `${Array.from({ length: levels }, (_, i) => ' '.repeat(i * 2) + '- item').join('\n')}\n`;

test('ordinary text nests nothing', () => {
  assert.equal(markdownNestingDepth('Hello.\n\nWorld.\n'), 0);
  assert.equal(markdownNestingDepth('# Title\n\nA paragraph.\n'), 0);
});

test('a blockquote is one level, and a list is one level', () => {
  assert.equal(markdownNestingDepth('> quoted\n'), 1);
  assert.equal(markdownNestingDepth('- one\n- two\n'), 1);
  assert.equal(markdownNestingDepth('- one\n  - nested\n'), 2);
});

test('nested blockquotes and nested lists are counted to their depth', () => {
  assert.equal(markdownNestingDepth(quotes(10)), 10);
  assert.equal(markdownNestingDepth(lists(10)), 10);
  assert.equal(markdownNestingDepth('> > > three deep\n'), 3);
});

test('the depth of the limit is allowed and one more is not', () => {
  assert.equal(markdownNestingDepth(quotes(LIMITS.mdMaxDepth)), LIMITS.mdMaxDepth);
  assert.equal(markdownNestingDepth(quotes(LIMITS.mdMaxDepth + 1)), LIMITS.mdMaxDepth + 1);
});

test('a list nested on one line is counted too', () => {
  assert.equal(markdownNestingDepth('- - - three deep\n'), 3);
  assert.equal(markdownNestingDepth(`${'- '.repeat(5000)}x\n`), 5000);
});

test('the lines of a code block are plain text and nest nothing', () => {
  assert.equal(markdownNestingDepth('```\n' + '>'.repeat(300) + ' quoted\n```\n'), 0);
  assert.equal(markdownNestingDepth('    ' + '>'.repeat(300) + ' quoted\n'), 0);
});

test('the count stops as soon as the depth is over the limit', () => {
  // The whole file is not counted: the count is over the limit at the 257th line.
  assert.equal(markdownNestingDepth(quotes(1000)), LIMITS.mdMaxDepth + 1);
});
