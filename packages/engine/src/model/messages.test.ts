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

test('the refusal of a file with too many scanned pages (Stage 7 Part F)', () => {
  assert.equal(MESSAGES.tooManyScannedPages(51), 'This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages.');
  assert.equal(MESSAGES.tooManyScannedPages(82), 'This PDF has 82 scanned pages. DiffDoc reads up to 50 scanned pages.');
});

test('the known limits of reading scanned pages are one line each, and name the limit (Stage 7 Part F)', () => {
  const limits = MESSAGES.knownLimits;
  assert.equal(limits.length, 14);
  assert.ok(limits.every((line) => line.length > 0 && line.endsWith('.')));
  assert.ok(limits.some((line) => line.includes(`${LIMITS.scannedPages} scanned pages`)));
  // The plain words of the plan's section 7, in its order.
  assert.ok(limits[0]!.includes('English only'));
  assert.ok(limits[11]!.includes('refused'));
});

test('the Ignore row and the hidden line keep their wording (Stage 8 Part D, decision 171)', () => {
  // The name of every switch, and the words of the line under the row.
  assert.deepEqual(MESSAGES.switchName, {
    ignoreSpacing: 'Ignore spacing',
    ignoreCapitals: 'Ignore capitals',
    ignorePunctuation: 'Ignore punctuation',
    ignoreFormatting: 'Ignore formatting',
  });
  assert.equal(MESSAGES.hiddenChanges(9, MESSAGES.switchName.ignoreSpacing), '9 changes hidden by Ignore spacing');
  assert.equal(MESSAGES.hiddenChanges(1, MESSAGES.switchName.ignorePunctuation), '1 change hidden by Ignore punctuation');
  assert.equal(MESSAGES.switchHidesNothing(MESSAGES.switchName.ignoreCapitals), 'Ignore capitals hides nothing here.');
});

test('the progress line of a comparison again names what was asked (Stage 8 Part D2, decision 172)', () => {
  assert.equal(MESSAGES.comparingAgain(['Ignore spacing on']), 'Comparing again with Ignore spacing on…');
  assert.equal(MESSAGES.comparingAgain(['Ignore spacing off', 'Ignore capitals on']), 'Comparing again with Ignore spacing off and Ignore capitals on…');
  assert.equal(MESSAGES.resultNotUpdated, 'The result is not updated yet.');
  assert.equal(MESSAGES.hiddenAtSensitivity(2), '2 changes hidden at this sensitivity');
  assert.equal(MESSAGES.hiddenAtSensitivity(1), '1 change hidden at this sensitivity');
  // An empty list with something hidden is not "no differences" (decision 172 (i)).
  assert.equal(MESSAGES.noChangesAtSensitivity, 'No changes shown at this sensitivity.');
  assert.equal(MESSAGES.noChangesWithSwitches, 'No changes shown with these switches on.');
});

test('the filters keep their wording (Stage 8 Part E1, decision 173)', () => {
  assert.equal(MESSAGES.contentFilter, 'Content');
  assert.equal(MESSAGES.contentCount('Text', 100), 'Text (100)');
  assert.equal(MESSAGES.showingChanges(12, 40), 'Showing 12 of 40 changes');
  assert.equal(MESSAGES.showingChanges(0, 1), 'Showing 0 of 1 change');
  assert.equal(MESSAGES.showAll, 'Show all');
  assert.equal(MESSAGES.noChangesMatchFilters, 'No changes match the filters');
});

test('the row of a repeated swap keeps its wording (Stage 8 Part E2, decision 174)', () => {
  assert.equal(MESSAGES.groupPlaces(['Text changed'], 12), 'Text changed · 12 places');
  assert.equal(MESSAGES.groupPlaces(['Header changed', 'Text changed', 'Table row changed'], 3),
    'Header changed, Text changed, Table row changed · 3 places');
  assert.equal(MESSAGES.swapWords(['Q4'], ['Q1']), '“Q4” → “Q1”');
  assert.equal(MESSAGES.swapWords(['end', 'of', 'Q4'], ['start']), '“end of Q4” → “start”');
});

test('Text View keeps its wording (Stage 8 Part F, decision 176)', () => {
  assert.equal(MESSAGES.textViewRemoved('old line 12', 'The silver tower behind the square…'), '− removed (old line 12): The silver tower behind the square…');
  assert.equal(MESSAGES.textViewRemoved('', 'A Word paragraph'), '− removed: A Word paragraph');
  assert.equal(MESSAGES.textViewMovedTo('line 30', 'The patient orchard…'), 'moved to line 30: The patient orchard…');
  assert.equal(MESSAGES.textViewMovedFrom('Line 12'), 'Moved from Line 12');
  assert.equal(MESSAGES.textViewAbsent, 'This change is not in Text View.');
});

test('the search keeps its wording (Stage 8 Part F, decision 177)', () => {
  assert.equal(MESSAGES.searchFound(3, 7), '3 changes · 7 places in the text');
  assert.equal(MESSAGES.searchFound(1, 1), '1 change · 1 place in the text');
  assert.equal(MESSAGES.searchFound(2, undefined), '2 changes');
  assert.equal(MESSAGES.searchNothing('xyz'), 'Nothing matches “xyz”');
  assert.equal(MESSAGES.searchOnlyText('xyz', 7), 'No change matches “xyz”. It is in 7 places in the text: Enter goes to them.');
  assert.equal(MESSAGES.searchClear, 'Clear');
});

test('a change of spacing keeps its wording (Stage 8 Part G, decision 178)', () => {
  assert.equal(MESSAGES.spacingChanged, 'Spacing changed');
  assert.equal(MESSAGES.spacingWords(2, 0, 0, true), '2 spaces added');
  assert.equal(MESSAGES.spacingWords(1, 0, 0, false), '1 space removed');
  assert.equal(MESSAGES.spacingWords(1, 1, 0, true), '1 space and 1 tab added');
  assert.equal(MESSAGES.spacingWords(0, 0, 2, false), '2 line breaks removed');
});

test('the exports keep their wording (Stage 9 Part B, plan decisions 1, 2, 9 and 14)', () => {
  assert.equal(MESSAGES.exportReport, 'Export Report');
  assert.equal(MESSAGES.exportPrivacy, 'Exports hold the words and pictures of your files. They are made on your device.');
  assert.equal(MESSAGES.exportGps, 'This export includes location data from your pictures.');
  assert.equal(MESSAGES.leftOutTitle, 'Left out of this export');
  assert.equal(MESSAGES.everyChangeIncluded, 'Every change is included.');
  assert.equal(MESSAGES.leftOutType('Modified'), 'Modified changes are left out by a filter.');
  assert.equal(MESSAGES.leftOutContent('Formatting'), 'Formatting changes are left out by the Content filter.');
  assert.equal(MESSAGES.leftOutSearch('Q1'), 'Only the changes that match the search “Q1” are included.');
  assert.equal(MESSAGES.leftOutSwitch('Ignore spacing', 9), '9 changes hidden by Ignore spacing.');
  assert.equal(MESSAGES.leftOutSwitch('Ignore spacing', 1), '1 change hidden by Ignore spacing.');
  assert.equal(MESSAGES.leftOutSwitch('Ignore capitals', 0), 'Ignore capitals hides nothing here.');
  assert.equal(MESSAGES.leftOutSensitivity(30, 2), 'Sensitivity set to ignore colour differences under 30%: 2 changes hidden at this sensitivity.');
  assert.equal(MESSAGES.leftOutSensitivity(5, 0), 'Sensitivity set to ignore colour differences under 5%.');
});

test('the PNG export keeps its wording (Stage 9 Part D, plan decision 6)', () => {
  assert.equal(MESSAGES.exportPng, 'PNG');
  assert.equal(MESSAGES.pngMoreChanges(37), 'and 37 more changes: see the PDF or HTML export');
  assert.equal(MESSAGES.pngMoreChanges(1), 'and 1 more change: see the PDF or HTML export');
});
