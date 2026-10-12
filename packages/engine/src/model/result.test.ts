import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, summaryLine } from './result.ts';
import type { ChangeCard, GroupId } from './change.ts';

const header = (page: number): ChangeCard => ({
  type: 'Modified', label: 'Header changed', contentType: 'Text', significance: 'Major',
  location: { kind: 'header', page }, detail: { runsThroughout: false, words: [] }, group: 'g' as GroupId,
});

test('the summary counts individual changes; groups do not merge them (SPEC section 4)', () => {
  const changes: ChangeCard[] = [
    header(1), header(2),
    { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: { kind: 'line', line: 3 } },
  ];
  const s = summarize(changes);
  assert.deepEqual(s, { total: 3, added: 1, removed: 0, modified: 2 });
  assert.equal(summaryLine(s), '3 changes detected · 1 added · 0 removed · 2 modified');
});

test('one change is singular; every other count keeps the RES-1 wording', () => {
  const s = (total: number) => summaryLine({ total, added: total, removed: 0, modified: 0 });
  assert.equal(s(1), '1 change detected · 1 added · 0 removed · 0 modified');
  assert.equal(s(0), '0 changes detected · 0 added · 0 removed · 0 modified');
  assert.equal(s(2), '2 changes detected · 2 added · 0 removed · 0 modified');
});
