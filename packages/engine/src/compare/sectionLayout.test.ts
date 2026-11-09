// Word structural layout (Stage 6 Part H, SPEC decision 150): portrait to
// landscape, A4 to US Letter, breaks and added/removed sections, the same
// layout written two ways, and bounded reading of missing, negative and absurd
// values.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFiles } from '../compare.ts';
import { buildWordView } from '../view/word.ts';
import { compareSectionLayout } from './sectionLayout.ts';
import { readDocx } from '../readers/docx/read.ts';
import { buildDocx } from '../readers/docx/fixture.ts';
import { formatLocation } from '../model/location.ts';
import type { ComparisonOutcome } from '../model/result.ts';
import type { DocumentModel } from '../model/document.ts';
import { useDecoder } from '../readers/raster/browser.ts';
import { sharpDecoder } from '../readers/raster/sharp-decoder.node.ts';

useDecoder(sharpDecoder);

const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const sect = (inner: string) => `<w:sectPr>${inner}</w:sectPr>`;
const inlineSect = (inner: string) => `<w:p><w:pPr><w:sectPr>${inner}</w:sectPr></w:pPr></w:p>`;
const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

const MARGINS = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>';
const A4_PORTRAIT = `<w:pgSz w:w="11906" w:h="16838"/>${MARGINS}`;
const A4_LANDSCAPE = `<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>${MARGINS}`;
const US_LETTER = `<w:pgSz w:w="12240" w:h="15840"/>${MARGINS}`;
const US_LETTER_LANDSCAPE = `<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/>${MARGINS}`;

const doc = (body: string): DocumentModel => readDocx(buildDocx({ body }), 'a.docx');
const file = (body: string) => ({ name: 'a.docx', bytes: buildDocx({ body }) });
const single = (sectXml: string) => para('Quarterly report') + sect(sectXml);
const compareBodies = (oldBody: string, newBody: string) => compareSectionLayout(doc(oldBody), doc(newBody));
const result = (outcome: ComparisonOutcome) => {
  assert.equal(outcome.kind, 'result', outcome.kind === 'refused' ? outcome.message : '');
  return outcome.kind === 'result' ? outcome : (undefined as never);
};

test('portrait to landscape is one Page layout changed card at Section 1, "Portrait -> Landscape"', () => {
  const cards = compareBodies(single(A4_PORTRAIT), single(A4_LANDSCAPE));
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0], {
    type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major',
    location: { kind: 'section', section: 1 }, oldValue: 'Portrait', newValue: 'Landscape',
  });
  assert.equal(formatLocation(cards[0]!.location), 'Section 1');
});

test('A4 to US Letter is one card, "A4 -> US Letter"', () => {
  const cards = compareBodies(single(A4_PORTRAIT), single(US_LETTER));
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.oldValue, 'A4');
  assert.equal(cards[0]!.newValue, 'US Letter');
  assert.equal(formatLocation(cards[0]!.location), 'Section 1');
});

test('a size and orientation change together is one card, "A4 Portrait -> US Letter Landscape"', () => {
  const cards = compareBodies(single(A4_PORTRAIT), single(US_LETTER_LANDSCAPE));
  assert.equal(cards.length, 1, 'the same change is never reported twice (decision 45)');
  assert.equal(cards[0]!.oldValue, 'A4 Portrait');
  assert.equal(cards[0]!.newValue, 'US Letter Landscape');
});

test('a change in the second section is located at Section 2', () => {
  const body = (second: string) => inlineSect(A4_PORTRAIT) + para('Chapter one') + sect(second);
  const cards = compareBodies(body(A4_PORTRAIT), body(A4_LANDSCAPE));
  assert.equal(cards.length, 1);
  assert.equal(formatLocation(cards[0]!.location), 'Section 2');
  assert.equal(cards[0]!.oldValue, 'Portrait');
  assert.equal(cards[0]!.newValue, 'Landscape');
});

test('a page break added or removed gives no layout card (Stage 4 covers it)', () => {
  const withBreak = (extra: string) => para('Quarterly report') + extra + sect(A4_PORTRAIT);
  assert.deepEqual(compareBodies(withBreak(''), withBreak(PAGE_BREAK + para('Next page'))), []);
  assert.deepEqual(compareBodies(withBreak(PAGE_BREAK + para('Next page')), withBreak('')), []);
});

test('a section added or removed is paired by order and gives no layout card', () => {
  const one = para('Quarterly report') + sect(A4_PORTRAIT);
  const two = inlineSect(A4_PORTRAIT) + para('Quarterly report') + sect(A4_PORTRAIT);
  assert.deepEqual(compareBodies(one, two), []);
  assert.deepEqual(compareBodies(two, one), []);
});

test('the same layout with the section XML and attributes in a different order gives no card', () => {
  const reordered = `<w:pgMar w:left="1440" w:bottom="1440" w:right="1440" w:top="1440"/><w:pgSz w:h="16838" w:w="11906"/>`;
  assert.deepEqual(compareBodies(single(A4_PORTRAIT), single(reordered)), []);
  assert.deepEqual(compareBodies(single(reordered), single(A4_PORTRAIT)), []);
});

test('orientation written two ways (w:orient absent but width > height, or present) gives no card', () => {
  const absent = '<w:pgSz w:w="16838" w:h="11906"/>';
  const present = '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>';
  assert.deepEqual(compareBodies(single(absent), single(present)), []);
  assert.deepEqual(compareBodies(single(present), single(absent)), []);
  const portraitAbsent = '<w:pgSz w:w="11906" w:h="16838"/>';
  const portraitPresent = '<w:pgSz w:w="11906" w:h="16838" w:orient="portrait"/>';
  assert.deepEqual(compareBodies(single(portraitAbsent), single(portraitPresent)), []);
  // The value of w:orient is read and kept, but it never changes the answer.
  assert.equal(doc(single(present)).sections![0]!.orient, 'landscape');
  assert.equal(doc(single(absent)).sections![0]!.orient, undefined);
});

test('missing, negative, absurd and non-numeric values never crash; no valid size in either file gives no card', () => {
  const bad = [
    '<w:pgSz/>',
    '<w:pgSz w:h="16838"/>',
    '<w:pgSz w:w="0" w:h="16838"/>',
    '<w:pgSz w:w="-5" w:h="16838"/>',
    '<w:pgSz w:w="999999999" w:h="16838"/>',
    '<w:pgSz w:w="1e400" w:h="16838"/>',
    '<w:pgSz w:w="x" w:h="16838"/>',
    '<w:pgSz w:w="11906" w:h="-16838"/>',
  ];
  for (const b of bad) {
    assert.doesNotThrow(() => doc(single(b)), b);
    assert.deepEqual(compareBodies(single(b), single(b)), [], b);
  }
  // Two different invalid sizes are still "no valid size in either file": no card.
  assert.deepEqual(compareBodies(single(bad[0]!), single(bad[3]!)), []);
  assert.deepEqual(compareBodies(single(''), single('')), []);
  // Absurd margins are bounded too, and margins are never compared.
  const badMargins = '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="-9" w:right="999999999" w:bottom="x" w:left="0"/>';
  const layout = doc(single(badMargins)).sections![0]!;
  assert.equal(layout.width, 11906);
  assert.equal(layout.height, 16838);
  assert.equal(layout.marginTop, undefined);
  assert.equal(layout.marginRight, undefined);
  assert.equal(layout.marginBottom, undefined);
  assert.equal(layout.marginLeft, 0);
  assert.deepEqual(compareBodies(single(A4_PORTRAIT), single(badMargins)), []);
});

test('only one file has a valid page size: one card with "not set" for the missing side (decision 150 follow-up)', () => {
  const missing = [
    '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>', // no w:pgSz at all
    '',
    '<w:pgSz/>',
    '<w:pgSz w:w="-5" w:h="16838"/>',
    '<w:pgSz w:w="999999999" w:h="16838"/>',
    '<w:pgSz w:w="x" w:h="16838"/>',
  ];
  for (const b of missing) {
    const oldValid = compareBodies(single(A4_PORTRAIT), single(b));
    assert.equal(oldValid.length, 1, b);
    assert.deepEqual(oldValid[0], {
      type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major',
      location: { kind: 'section', section: 1 }, oldValue: 'A4 Portrait', newValue: 'not set',
    });
    const newValid = compareBodies(single(b), single(A4_PORTRAIT));
    assert.equal(newValid.length, 1, b);
    assert.equal(newValid[0]!.oldValue, 'not set');
    assert.equal(newValid[0]!.newValue, 'A4 Portrait');
    assert.equal(formatLocation(newValid[0]!.location), 'Section 1');
  }
});

test('the full comparison reports the "not set" card (wired into the Word result)', async () => {
  const noSize = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>';
  const changes = result(await compareFiles(file(single(A4_PORTRAIT)), file(single(noSize)))).changes;
  assert.deepEqual(changes.map((c) => `${c.label} @ ${formatLocation(c.location)}: ${c.oldValue} -> ${c.newValue}`),
    ['Page layout changed @ Section 1: A4 Portrait -> not set']);
});

test('the card has no view ref, so the Word view draws no mark and it jumps nowhere (NAV-1)', () => {
  const oldDoc = doc(single(A4_PORTRAIT));
  const newDoc = doc(single(A4_LANDSCAPE));
  const cards = compareSectionLayout(oldDoc, newDoc);
  assert.equal(cards.length, 1);
  const view = buildWordView(oldDoc, newDoc, cards);
  assert.equal(view.targets[0], undefined);
  assert.ok(view.rows.every((r) => r.kind !== 'pair' || (r.old.mark === 'same' && r.new.mark === 'same')));
});

test('the full comparison lists the card (wired into the Word result)', async () => {
  const changes = result(await compareFiles(file(single(A4_PORTRAIT)), file(single(A4_LANDSCAPE)))).changes;
  assert.deepEqual(changes.map((c) => `${c.label} @ ${formatLocation(c.location)}: ${c.oldValue} -> ${c.newValue}`),
    ['Page layout changed @ Section 1: Portrait -> Landscape']);
});
