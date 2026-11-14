// The repeated-replacement group (Stage 8 Part C, plan decision 2, SPEC decision 167):
// two or more Modified text-bearing cards whose whole change is the same words
// removed and the same words added share one group. The summary still counts
// every card.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFiles } from '../compare.ts';
import { summarize } from '../model/result.ts';
import type { ChangeCard } from '../model/change.ts';

const file = (name: string, paragraphs: readonly string[]) =>
  ({ name, bytes: new TextEncoder().encode(paragraphs.join('\n\n') + '\n') });

async function compare(oldParas: readonly string[], newParas: readonly string[]): Promise<ChangeCard[]> {
  const outcome = await compareFiles(file('old.txt', oldParas), file('new.txt', newParas));
  assert.equal(outcome.kind, 'result');
  return outcome.kind === 'result' ? [...outcome.changes] : [];
}

/** Twelve paragraphs with the same swap in each. */
const twelve = (word: string) =>
  Array.from({ length: 12 }, (_, k) => `The ${word} budget for cost ${k} is set by the board.`);

test('the same swap in twelve places is one group (decision 167)', async () => {
  const cards = await compare(twelve('Q4'), twelve('Q1'));
  assert.equal(cards.length, 12);
  const groups = new Set(cards.map((c) => c.group));
  assert.equal(groups.size, 1, 'the twelve cards share one group');
  assert.ok([...groups][0], 'the group has a name');
  assert.ok(cards.every((c) => c.label === 'Text changed'));
});

test('a swap that happens once is not a group (decision 167)', async () => {
  const cards = await compare(['The Q4 budget for sales is set by the board.'], ['The Q1 budget for sales is set by the board.']);
  assert.equal(cards.length, 1);
  assert.equal(cards[0]?.group, undefined);
});

test('"Q4" to "Q1" and "q4" to "Q1" are two different swaps (decision 167)', async () => {
  const cards = await compare(
    ['The Q4 plan for rent is ready.', 'The Q4 plan for sales is ready.', 'The q4 plan for travel is ready.', 'The q4 plan for staff is ready.'],
    ['The Q1 plan for rent is ready.', 'The Q1 plan for sales is ready.', 'The Q1 plan for travel is ready.', 'The Q1 plan for staff is ready.'],
  );
  assert.equal(cards.length, 4);
  const groups = new Set(cards.map((c) => c.group));
  assert.equal(groups.size, 2, 'the two swaps are two groups');
  assert.ok(cards[0]?.group && cards[1]?.group);
  assert.equal(cards[0]?.group, cards[1]?.group, 'the two Q4 cards share a group');
  assert.equal(cards[2]?.group, cards[3]?.group, 'the two q4 cards share a group');
  assert.notEqual(cards[0]?.group, cards[2]?.group, 'and the two groups are different');
});

test('a card already in a move group keeps it (decision 167)', async () => {
  const cards = await compare(
    ['A one', 'B two', 'C three', 'D four five six', 'E five six seven'],
    ['D four five seven', 'A one', 'B two', 'C three', 'E five seven seven'],
  );
  const [move, edit, other] = cards;
  assert.equal(move?.label, 'Paragraph moved');
  assert.equal(edit?.label, 'Text changed');
  assert.ok(move?.group, 'the move and its edit share a group');
  assert.equal(edit?.group, move.group, 'the edited card keeps the move group');
  assert.equal(other?.group, undefined, 'the other card, whose swap happens once, is in no group');
});

test('a card with the swap and another edit is not grouped (decision 167)', async () => {
  const cards = await compare(
    ['Sales: the Q4 figure is set by the board.', 'Rent: the Q4 figure is set by the board.', 'Travel: the Q4 figure is set by the board.'],
    ['Sales: the Q1 figure is set by the board today.', 'Rent: the Q1 figure is set by the board.', 'Travel: the Q1 figure is set by the board.'],
  );
  assert.equal(cards.length, 3);
  const withExtra = cards.find((c) => c.newValue?.includes('today'));
  const plain = cards.filter((c) => !c.newValue?.includes('today'));
  assert.ok(withExtra && plain.length === 2);
  assert.equal(plain[0]?.group, plain[1]?.group, 'the two plain swaps share a group');
  assert.notEqual(withExtra.group, plain[0]?.group, 'the card with another edit is not in that group');
});

test('the summary still counts every card (decision 167)', async () => {
  const cards = await compare(twelve('Q4'), twelve('Q1'));
  assert.deepEqual(summarize(cards), { total: 12, added: 0, removed: 0, modified: 12 });
});
