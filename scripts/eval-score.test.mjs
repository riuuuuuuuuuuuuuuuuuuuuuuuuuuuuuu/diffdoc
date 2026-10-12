// Proof that npm run eval still catches mistakes (SPEC section 11). Works on
// in-memory copies of the real outcome and expected.json; never edits an
// answer-key file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { score } from './eval-score.mjs';
import { compareFiles } from '../packages/engine/src/compare.ts';

const PAIRS = new URL('../answer-key/pairs/', import.meta.url);
async function run(id) {
  const exp = JSON.parse(readFileSync(new URL(`${id}/expected.json`, PAIRS), 'utf8'));
  const file = (side) => ({ name: exp.files[side].name, bytes: new Uint8Array(readFileSync(new URL(`${id}/${exp.files[side].name}`, PAIRS))) });
  const outcome = await compareFiles(file('old'), file('new'), exp.options);
  assert.equal(outcome.kind, 'result');
  return { exp, outcome };
}

test('the real outcome scores clean (the baseline for the tests below)', async () => {
  for (const id of ['docx-03-table-row-edited', 'docx-09-properties']) {
    const { exp, outcome } = await run(id);
    assert.deepEqual(score(exp, outcome), { missed: 0, falseAlarms: 0, notes: [] }, id);
  }
});

test('(a) an expected card that is absent is a MISSED change', async () => {
  const { exp, outcome } = await run('docx-03-table-row-edited');
  const result = score(exp, { ...outcome, changes: [] });
  assert.equal(result.missed, 1);
  assert.equal(result.falseAlarms, 0);
  assert.ok(result.notes.some((n) => n.startsWith('MISSED Table row changed @ Table 1, row 3')));
});

test('(b) an extra card is a FALSE ALARM', async () => {
  const { exp, outcome } = await run('docx-03-table-row-edited');
  const extra = { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: { kind: 'underHeading', heading: 'Sales figures' }, newValue: 'Invented.' };
  const result = score(exp, { ...outcome, changes: [...outcome.changes, extra] });
  assert.equal(result.missed, 0);
  assert.equal(result.falseAlarms, 1);
  assert.ok(result.notes.some((n) => n === 'FALSE ALARM Paragraph added @ Under "Sales figures"'));
});

test('(c) a card with a wrong old or new value is a miss AND a false alarm', async () => {
  const { exp, outcome } = await run('docx-03-table-row-edited');
  for (const field of ['oldValue', 'newValue']) {
    const wrong = { ...outcome.changes[0], [field]: 'Q2 | 1,100 | 99,999' };
    const result = score(exp, { ...outcome, changes: [wrong] });
    assert.equal(result.missed, 1, field);
    assert.equal(result.falseAlarms, 1, field);
    assert.ok(result.notes.some((n) => n.startsWith(`WRONG Table row changed @ Table 1, row 3: ${field}`)), field);
  }
});

test('(d) the two "Whole file" cards of docx-09 are paired correctly, in either order', async () => {
  const { exp, outcome } = await run('docx-09-properties');
  assert.equal(outcome.changes.length, 2);
  for (const changes of [outcome.changes, [...outcome.changes].reverse()]) {
    assert.deepEqual(score(exp, { ...outcome, changes }), { missed: 0, falseAlarms: 0, notes: [] });
  }
  // Swapping one card's values onto the other property still fails.
  const [x, y] = outcome.changes;
  const crossed = [{ ...x, oldValue: y.oldValue }, y];
  const result = score(exp, { ...outcome, changes: crossed });
  assert.equal(result.missed, 1);
  assert.equal(result.falseAlarms, 1);
});
