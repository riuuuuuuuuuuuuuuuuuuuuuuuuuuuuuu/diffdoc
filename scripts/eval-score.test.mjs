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

/** A small picture pair outcome, made by hand: one Area changed in the top right. */
function areaPair(box) {
  const crops = { old: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, new: { width: 1, height: 1, data: new Uint8ClampedArray(4) } };
  const exp = {
    outcome: 'compare', ordered: false, notices: [],
    changes: [{ type: 'Modified', label: 'Area changed', contentType: 'Image', location: 'Area 1 · top right', box: { x: 560, y: 70, w: 160, h: 110 }, shape: 'rect' }],
    summary: { total: 1, added: 0, removed: 0, modified: 1 },
  };
  const card = { type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major', location: { kind: 'area', area: 1, position: 'top right' }, detail: { box, crops } };
  return { exp, outcome: { kind: 'result', changes: [card], fileDetails: {}, notices: [] } };
}

test('(e) an area matches when its box overlaps the expected box; one elsewhere is a miss and a false alarm', () => {
  const near = areaPair({ x: 562, y: 72, width: 150, height: 100 });
  assert.deepEqual(score(near.exp, near.outcome), { missed: 0, falseAlarms: 0, notes: [] });
  const apart = areaPair({ x: 300, y: 70, width: 100, height: 100 });
  const result = score(apart.exp, apart.outcome);
  assert.deepEqual([result.missed, result.falseAlarms], [1, 1]);
  assert.ok(result.notes.some((n) => n.startsWith('WRONG Area changed @ Area 1 · top right: box')));
});

test('(f) an expected notice that is not shown is a miss', () => {
  const { exp, outcome } = areaPair({ x: 560, y: 70, width: 160, height: 110 });
  const notice = 'Only the first frame of an animated image is compared.';
  const result = score({ ...exp, notices: [notice] }, outcome);
  assert.deepEqual([result.missed, result.falseAlarms], [1, 0]);
  assert.deepEqual(score({ ...exp, notices: [notice] }, { ...outcome, notices: [notice] }), { missed: 0, falseAlarms: 0, notes: [] });
});

test('(e) Image shifted, scaled and rotated: dx, dy, percent, degrees and direction must all match', () => {
  const whole = { kind: 'wholeFile' };
  const card = (label, detail) => ({ type: 'Modified', label, contentType: 'Image', significance: 'Major', location: whole, detail });
  const exp = {
    outcome: 'compare', summary: { total: 3, added: 0, removed: 0, modified: 3 },
    changes: [
      { type: 'Modified', label: 'Image shifted', contentType: 'Image', location: 'Whole file', dx: -30, dy: 20, direction: 'left and down' },
      { type: 'Modified', label: 'Image scaled', contentType: 'Image', location: 'Whole file', percent: 125 },
      { type: 'Modified', label: 'Image rotated', contentType: 'Image', location: 'Whole file', degrees: 15, direction: 'clockwise' },
    ],
  };
  const right = [card('Image shifted', { dx: -30, dy: 20 }), card('Image scaled', { percent: 125 }), card('Image rotated', { degrees: 15, direction: 'clockwise' })];
  assert.deepEqual(score(exp, { kind: 'result', changes: right, notices: [] }), { missed: 0, falseAlarms: 0, notes: [] });
  const wrong = [card('Image shifted', { dx: -30, dy: 21 }), card('Image scaled', { percent: 124 }), card('Image rotated', { degrees: 15, direction: 'anticlockwise' })];
  const r = score(exp, { kind: 'result', changes: wrong, notices: [] });
  assert.deepEqual([r.missed, r.falseAlarms], [3, 3]);
});

test('(g) the optional group field (Stage 8 Part B): cards of one name must be one group, and nothing else', async () => {
  // text-08 and text-11 are real pairs of the answer key; the engine groups the repeated
  // swaps now (Stage 8 Part C1), so the groups are put on (and taken off) in-memory copies
  // of its cards here.
  const { exp, outcome } = await run('text-08-repeated-swap');
  const withGroup = (changes, id) => changes.map((c) => ({ ...c, group: id }));
  assert.deepEqual(score(exp, { ...outcome, changes: withGroup(outcome.changes, 'g1') }), { missed: 0, falseAlarms: 0, notes: [] });
  // No group at all: one miss, and no false alarm (the cards themselves are right).
  const none = score(exp, { ...outcome, changes: outcome.changes.map(({ group, ...c }) => c) });
  assert.deepEqual([none.missed, none.falseAlarms], [1, 0]);
  assert.ok(none.notes.some((n) => n.startsWith('GROUP "Q4 to Q1"')));
  // One card left out of the group.
  const split = withGroup(outcome.changes, 'g1').map((c, k) => (k === 0 ? { ...c, group: 'g2' } : c));
  assert.equal(score(exp, { ...outcome, changes: split }).missed, 1);
  // The group holds a card that is not one of the twelve.
  const extra = { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: { kind: 'line', line: 99 }, newValue: 'x', group: 'g1' };
  const more = score(exp, { ...outcome, changes: [...withGroup(outcome.changes, 'g1'), extra] });
  assert.ok(more.notes.some((n) => n.includes('the group holds 13 cards, want 12')));
  // A pair with no group field is scored exactly as before, whatever groups the engine gives.
  const plain = { ...exp, changes: exp.changes.map(({ group, ...c }) => c) };
  assert.deepEqual(score(plain, outcome), { missed: 0, falseAlarms: 0, notes: [] });
  assert.deepEqual(score(plain, { ...outcome, changes: withGroup(outcome.changes, 'g1') }), { missed: 0, falseAlarms: 0, notes: [] });
});

test('(g) text-11: only the exact swaps share the group; a look-alike in it is a miss', async () => {
  const { exp, outcome } = await run('text-11-lookalike-swaps');
  const exact = new Set(exp.changes.flatMap((c) => (c.group ? [c.location] : [])));
  const right = outcome.changes.map((c) => (exact.has(`Line ${c.location.line}`) ? { ...c, group: 'g1' } : c));
  assert.equal(right.filter((c) => c.group).length, 4);
  assert.deepEqual(score(exp, { ...outcome, changes: right }), { missed: 0, falseAlarms: 0, notes: [] });
  const all = score(exp, { ...outcome, changes: outcome.changes.map((c) => ({ ...c, group: 'g1' })) });
  assert.equal(all.missed, 3); // the two look-alikes are in a group, and the group holds 6 cards, not 4
});
