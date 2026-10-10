import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, summaryLine } from './result.ts';
import type { ChangeCard, GroupId } from './change.ts';

const header = (page: number): ChangeCard => ({
  type: 'Modified', label: 'Header changed', contentType: 'Text', significance: 'Major',
  location: { kind: 'header', page }, detail: { runsThroughout: false }, group: 'g' as GroupId,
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
