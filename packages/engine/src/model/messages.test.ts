import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS } from './limits.ts';
import { MESSAGES } from './messages.ts';

test('messages show the section 8 wording at the V1 limits', () => {
  assert.equal(MESSAGES.tooManyPages(412), 'This PDF has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.reducedSize,
    'This image is larger than 50 megapixels, so it was compared at reduced size. Very small changes may not show.');
});

test('the page views of a PDF result keep their wording (Stage 6 decision 148)', () => {
  assert.equal(MESSAGES.pageNotDrawn, 'This page couldn’t be drawn.');
  assert.equal(MESSAGES.pagesWaiting, 'The pages can be viewed when the pictures and page layout are checked.');
  assert.equal(MESSAGES.drawingPage, 'Drawing the page…');
  assert.deepEqual([MESSAGES.noOldPage, MESSAGES.noNewPage, MESSAGES.onlyInNewFile, MESSAGES.onlyInOldFile],
    ['No old page: this page was added.', 'No new page: this page was removed.', 'This page is only in the new file.', 'This page is only in the old file.']);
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
