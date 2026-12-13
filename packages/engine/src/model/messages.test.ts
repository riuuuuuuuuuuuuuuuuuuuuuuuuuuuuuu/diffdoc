import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
  // 26 lines since Stage 13 Part F (the owner's answer 13.23 added the DOC line, and the two
  // matching lines for what the ODT and RTF readers leave out).
  assert.equal(limits.length, 26);
  assert.ok(limits.every((line) => line.length > 0 && line.endsWith('.')));
  assert.ok(limits.some((line) => line.includes(`${LIMITS.scannedPages} scanned pages`)));
  // The plain words of the plan's section 7, in its order.
  assert.ok(limits[0]!.includes('English only'));
  assert.ok(limits[11]!.includes('refused'));
});

test('the Known limits are four groups of lines (Stage 11 Part B, decision 198)', () => {
  const groups = MESSAGES.knownLimitGroups;
  // The four headings of the owner's answer (plan section 10 item 8).
  assert.deepEqual(groups.map((group) => group.heading), ['Scanned pages', 'Pictures', 'Files and sizes', 'Word']);
  const lines = groups.flatMap((group) => group.lines);
  // 26 lines in 4 groups (15, 3, 4 and 4) since Stage 13 Part F (the three new lines are in the
  // "Word" group: the owner's DOC line of 13.23 and the two matching lines).
  assert.deepEqual(groups.map((group) => group.lines.length), [15, 3, 4, 4]);
  assert.equal(lines.length, 26);
  // No line is lost: the flat list is the one the section has always shown.
  assert.deepEqual(lines, [...MESSAGES.knownLimits]);
  // No line is written twice.
  assert.equal(new Set(lines).size, lines.length);
  // Every line is in exactly one group.
  for (const group of groups) {
    for (const line of group.lines) {
      assert.equal(groups.filter((other) => other.lines.includes(line)).length, 1, `one group only: ${line}`);
    }
  }
  // Every number comes from LIMITS, so raising a limit changes the line with it (locked decision 5).
  const limitsTable = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limitsTable };
  try {
    limitsTable.scannedPages = 60;
    limitsTable.anyFileBytes = 60_000_000;
    limitsTable.documentPages = 400;
    limitsTable.imageMegapixels = 60;
    limitsTable.textBytes = 20_000_000;
    limitsTable.svgBytes = 20_000_000;
    limitsTable.mdBytes = 2_000_000;
    limitsTable.codeBytes = 2_000_000;
    const after = MESSAGES.knownLimitGroups.flatMap((group) => group.lines);
    assert.ok(after.some((line) => line.includes('more than 60 scanned pages')));
    assert.ok(after.some((line) => line.includes('any file up to 60 MB')));
    assert.ok(after.some((line) => line.includes('up to 400 pages')));
    assert.ok(after.some((line) => line.includes('a picture up to 60 megapixels')));
    assert.ok(after.some((line) => line.includes('Two TXT files are compared up to 20 MB each')));
    assert.ok(after.some((line) => line.includes('an SVG file up to 20 MB')));
    assert.ok(after.some((line) => line.includes('every other text or code file is compared up to 2 MB.')));
    // Only the two lines that hold a number changed with the limits.
    assert.equal(after.filter((line, i) => line !== lines[i]).length, 2);
  } finally {
    Object.assign(limitsTable, saved);
  }
});

test('the Known limits lines of Stage 10 Part F2 (decision 195) are one line each, and no line is written twice', () => {
  const limits = MESSAGES.knownLimits;
  // No line is written twice.
  assert.equal(new Set(limits).size, limits.length);
  // The lines of Stage 10 Part F2 are there, each with its own words. The limits line is the one
  // of decision 198: one line that holds every limit, with the owner's Markdown sentence in it;
  // its page limit names the three formats of Stage 13 too (the owner's answer of 2026-12-13,
  // 13.27), and every other word of the line is as it was.
  const expected = [
    'A picture that was saved again can show areas that did not really change, for example where text was drawn again or a plain colour was saved in a new way.',
    'A small real change in a picture can be missed. Move the sensitivity slider to find it.',
    'When a picture was moved and is a different sharpness, the result can show many small areas instead of the change.',
    'DiffDoc does not show where the lines and pages fall in a Word file.',
    `Files over the limits are not compared: any file up to ${LIMITS.anyFileBytes / 1_000_000} MB, a PDF, Word (DOCX or DOC), ODT or RTF file up to ${LIMITS.documentPages} pages, a picture up to ${LIMITS.imageMegapixels} megapixels and an SVG file up to ${LIMITS.svgBytes / 1_000_000} MB. Two TXT files are compared up to ${LIMITS.textBytes / 1_000_000} MB each; every other text or code file is compared up to ${LIMITS.codeBytes / 1_000_000} MB.`,
    'Reading a scanned page on a phone is slow, and a scan of many pages can take a long time.',
    'Text and code files are read as UTF-8; in a file saved in another encoding, some letters may show as \uFFFD.',
    'Sizes use 1 KB = 1,000 bytes, as macOS, Android and iPhone do. Windows counts 1 KB as 1,024 bytes, so it shows a slightly smaller number for the same file.',
  ];
  for (const line of expected) assert.ok(limits.includes(line), `the line is there: ${line}`);
  // The numbers come from LIMITS, so raising a limit changes the line with it (locked decision 5).
  const limitsTable = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limitsTable };
  try {
    limitsTable.anyFileBytes = 60_000_000;
    limitsTable.documentPages = 400;
    limitsTable.imageMegapixels = 60;
    limitsTable.textBytes = 20_000_000;
    limitsTable.svgBytes = 20_000_000;
    limitsTable.mdBytes = 2_000_000;
    limitsTable.codeBytes = 2_000_000;
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('any file up to 60 MB')));
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('up to 400 pages')));
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('up to 60 megapixels')));
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('Two TXT files are compared up to 20 MB each')));
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('SVG file up to 20 MB')));
    assert.ok(MESSAGES.knownLimits.some((line) => line.includes('every other text or code file is compared up to 2 MB.')));
  } finally {
    Object.assign(limitsTable, saved);
  }
});

test('the limits line names the text files and the code family with their own numbers (decision 12.18)', () => {
  // The owner's sentence of 2026-11-30, question 12.18 (and the owner's answer of 2026-12-02,
  // 12.35, which made the text limit 2 MB): "Two TXT files are compared up to 2 MB
  // each; every other text or code file is compared up to 1 MB."
  const sentence = `Two TXT files are compared up to ${LIMITS.textBytes / 1_000_000} MB each; every other text or code file is compared up to ${LIMITS.codeBytes / 1_000_000} MB.`;
  const line = MESSAGES.knownLimits.find((l) => l.includes('Two TXT files are compared up to'))!;
  assert.ok(line.endsWith(sentence), `the limits line ends with the owner's sentence: ${line}`);
  // The sentences of the earlier decisions are gone: the line names the TXT files and the code
  // family, not "a plain text file" and not "Markdown and code files".
  assert.ok(!MESSAGES.knownLimits.some((l) => l.includes('Markdown and code files are compared up to')));
  assert.ok(!MESSAGES.knownLimits.some((l) => l.includes('a plain text file up to')));
  // The two numbers are the two limits, and the code limit is the Markdown limit too.
  assert.equal(LIMITS.codeBytes, LIMITS.mdBytes);
  assert.notEqual(LIMITS.codeBytes, LIMITS.textBytes);
  // The quiet line of the colours, word for word (decision 12.15).
  assert.equal(MESSAGES.coloursOff, 'Colours are off for files over 100 KB, so the view stays fast.');
});

test("the wording of Stage 12 Part H (the owner's answers of 2026-11-30, 12.19 to 12.22), as Stage 13 Part F changed it (13.18 to 13.22)", () => {
  // 13.19 (it replaces 12.19): the pairing refusal.
  assert.equal(MESSAGES.cannotPair,
    "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.");
  // 13.18 (it replaces 12.20): the sentence the two refusals carry.
  assert.equal(MESSAGES.unsupportedFormat('pptx'),
    "DiffDoc doesn't support .pptx files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.");
  assert.equal(MESSAGES.unsupportedKind,
    "DiffDoc doesn't support this kind of file. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.");
  // 13.21 (it replaces 12.21): the About section's sentence.
  assert.equal(MESSAGES.aboutFormats,
    'It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files.');
  // 12.22: a pasted text over its limit is a text and not a file.
  assert.equal(MESSAGES.pastedTextTooLarge(2_000_001, LIMITS.textBytes),
    'This text is 2.1 MB. DiffDoc compares pasted text up to 2 MB.');
  // A file over its limit keeps saying "file".
  assert.equal(MESSAGES.fileTooLarge(2_000_001, LIMITS.textBytes),
    'This file is 2.1 MB. DiffDoc compares files up to 2 MB.');
  // The old sentences are gone.
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('Choose two documents of the same type')));
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('It compares PDF and Word files')));
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('It compares PDF and Word (DOCX) files')));
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes("Choose two PDF files, two Word files")));
});

test("every sentence of the owner's answers of 2026-12-12 (13.18 to 13.23) is in the shared language, word for word", () => {
  // 13.20: the password messages and the page messages of the three new formats. The PDF and
  // Word (DOCX) messages do not change.
  assert.equal(MESSAGES.passwordProtectedOdt, "This ODT file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedDoc, "This DOC file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.tooManyPagesOdt(412), 'This ODT file has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.tooManyPagesRtf(412), 'This RTF file has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.tooManyPagesDoc(412), 'This DOC file has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.passwordProtected, "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.passwordProtectedWord, "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  assert.equal(MESSAGES.tooManyPages(412), 'This PDF has 412 pages. DiffDoc compares up to 300 pages.');
  assert.equal(MESSAGES.tooManyPagesWord(412), 'This Word file has 412 pages. DiffDoc compares up to 300 pages.');
  // 13.20: 300 is read from LIMITS, so raising the limit changes the messages with it.
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    limits.documentPages = 500;
    assert.equal(MESSAGES.tooManyPagesOdt(612), 'This ODT file has 612 pages. DiffDoc compares up to 500 pages.');
    assert.equal(MESSAGES.tooManyPagesRtf(612), 'This RTF file has 612 pages. DiffDoc compares up to 500 pages.');
    assert.equal(MESSAGES.tooManyPagesDoc(612), 'This DOC file has 612 pages. DiffDoc compares up to 500 pages.');
  } finally {
    Object.assign(limits, saved);
  }
  // 13.22: the notes notice, one sentence for every document format.
  assert.equal(MESSAGES.wordNotesNotCompared, "Notes, comments and text boxes inside document files aren't compared.");
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('inside Word files')));
  // 13.23: the DOC Known limits line, in the Word group.
  const word = MESSAGES.knownLimitGroups.find((group) => group.heading === 'Word')!;
  assert.ok(word.lines.includes('In a DOC file, list numbers, merged table cells, text boxes, floating objects, embedded objects and macros are not compared.'));
  // 13.23: the Privacy section's tools list names cfb and what it is for, with its licence.
  const cfb = MESSAGES.loadedTools.find((tool) => tool.name === 'cfb')!;
  assert.equal(`${cfb.name}, ${cfb.why} (${cfb.licences[0]!.label})`, 'cfb, which opens DOC files (Apache-2.0)');
  assert.equal(cfb.licences[0]!.path, 'licences/cfb-LICENSE.txt');
  // 13.23: the matching lines for what the ODT and RTF readers leave out, worded the same way;
  // the owner approved both, word for word, on 2026-12-13 (13.29).
  assert.ok(word.lines.includes('In an ODT file, embedded objects and macros are not compared.'));
  assert.ok(word.lines.includes('In an RTF file, list numbers and embedded objects are not compared.'));
});

test('a page drawn smaller than its full size says so (Stage 10 Part F2, decision 195)', () => {
  assert.equal(MESSAGES.pageDrawnSmaller, 'This page was drawn smaller, so very small changes may not show.');
});

test('no Known limits line is in developer words (Stage 11 Part C, decision 199)', () => {
  // The Scanned pages line said "the page workers take turns with it", which a user cannot act
  // on and does not know. It says the same thing in plain words now.
  assert.ok(!MESSAGES.knownLimits.some((line) => /page workers|reading engine runs at a time/.test(line)));
  // Stage 11 Part G1 (decision 202): the line said the same thing twice, so it is ONE sentence.
  assert.ok(MESSAGES.knownLimits.some((line) => line === 'Scanned pages are read one at a time, so reading is slower than it would be on a server.'));
  // The line is still one line, and still in the Scanned pages group.
  const scanned = MESSAGES.knownLimitGroups.find((group) => group.heading === 'Scanned pages');
  assert.ok(scanned);
  assert.equal(scanned!.lines.filter((line) => line.includes('Scanned pages are read one at a time')).length, 1);
  // Nothing says it twice any more.
  assert.ok(!MESSAGES.knownLimits.some((line) => /one scanned page is read at a time|The reading runs one page at a time/.test(line)));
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

test('the warning for a heavy job on a phone is gone (Stage 11 Part G3, decision 204)', () => {
  // The owner removed it on 2026-11-22: it was in the shared language and nothing ever showed it.
  assert.ok(!('heavyOnPhone' in MESSAGES));
  assert.ok(!Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('big comparison for a phone')));
  // The spec's section 8 has no row for it any more, and the note says when it went.
  const spec = readFileSync(resolve(import.meta.dirname, '../../../../docs/SPEC.md'), 'utf8');
  assert.ok(!spec.includes('big comparison for a phone'));
  assert.ok(spec.includes('Removed on 2026-11-22 (Stage 11 Part G3, decision 204)'));
});
