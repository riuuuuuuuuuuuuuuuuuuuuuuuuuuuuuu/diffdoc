import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from './limits.ts';
import { MESSAGES } from './messages.ts';

test('messages show the section 8 wording at the V1 limits', () => {
  assert.equal(MESSAGES.tooManyPages(412), 'This PDF has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.reducedSize,
    'This image is larger than 50 megapixels, so it was compared at reduced size. Very small changes may not show.');
});

test('the animated-image notice is the section 8 wording', () => {
  assert.equal(MESSAGES.animatedFirstFrame, 'Only the first frame of an animated image is compared.');
});

test('changing a limit changes the message (locked decision 5)', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    limits.documentPages = 500;
    limits.imageMegapixels = 80;
    assert.equal(MESSAGES.tooManyPages(612), 'This PDF has 612 pages. DiffDoc compares up to 500 pages.');
    assert.equal(MESSAGES.reducedSize,
      'This image is larger than 80 megapixels, so it was compared at reduced size. Very small changes may not show.');
  } finally {
    Object.assign(limits, saved);
  }
});
