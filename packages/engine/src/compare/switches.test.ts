// The switches in the engine (Stage 8 Part C): the formatting-only switch
// (plan decision 5), the punctuation between digits (plan decision 6), and the
// proof that the spacing, capitals and punctuation switches reach every
// text-bearing comparer: the body of a document, the headers and footers, the
// cells of a table, the text of an SVG and the text of a scanned page.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText } from './text.ts';
import { compareSvg } from './svg.ts';
import { compareHeadersFooters } from './headers.ts';
import { readSvg } from '../readers/svg/read.ts';
import { normalizeText, onlyMinorDifferences } from './options.ts';
import { changedWords } from './words.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { Block, DocumentModel, HeaderFooter, Inline, RunFormat, Table } from '../model/document.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };
const run = (text: string, format: Partial<RunFormat> = {}): Inline => ({ kind: 'text', text, format: { ...PLAIN, ...format } });
const p = (line: number, ...inlines: Inline[]): Block => ({ kind: 'paragraph', inlines, placement: { line } });
const h = (line: number, level: number, text: string): Block => ({ kind: 'heading', level, inlines: [run(text)], placement: { line } });
const table = (line: number, ...rows: (readonly string[])[]): Table => ({
  kind: 'table', placement: { line },
  rows: rows.map((cells) => ({ cells: cells.map((text) => ({ inlines: [run(text)] })) })),
});
const band = (kind: 'header' | 'footer', text: string): HeaderFooter => ({ kind, section: 1, variant: 'default', inlines: [run(text)] });

function doc(story: Block[], headers: HeaderFooter[] = [], footers: HeaderFooter[] = []): DocumentModel {
  return {
    kind: 'document', format: 'md', details: { name: 'x.md', sizeBytes: 0, format: 'md' },
    properties: {}, story, headers, footers, pages: [],
  };
}

const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}`;

/** A document read from a scan: its paragraphs, one word each (as the reader gave them). */
const scanDoc = (words: readonly string[]): DocumentModel => ({
  kind: 'document', format: 'pdf',
  details: { name: 'scan.pdf', sizeBytes: 1, format: 'pdf', pageCount: 1 },
  properties: {},
  story: [{
    kind: 'paragraph' as const,
    inlines: words.map((word, at) => ({
      kind: 'text' as const, text: at === 0 ? word : ` ${word}`,
      format: { bold: false, italic: false, underline: false },
    })),
    placement: { page: 1, readFromScan: true },
  }],
  headers: [], footers: [], pages: [{ number: 1, size: { width: 595, height: 842 }, scanned: true }],
});

/** The SVG the comparer sees. */
const svg = (body: string) => readSvg(new TextEncoder().encode(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">${body}</svg>`), 'a.svg');

// ---- the body of a document ----

test('the formatting-only switch drops a Formatting changed card and keeps a Style changed card', () => {
  const old = doc([h(1, 2, 'Delivery'), p(3, run('Please note that the deadline is firm.'))]);
  const neu = doc([p(1, run('Delivery')), p(3, run('Please note that the '), run('deadline', { bold: true }), run(' is firm.'))]);
  assert.deepEqual(compareText(old, neu).map(brief), ['Style changed @ Line 1', 'Formatting changed @ Line 3']);
  // The switch hides the formatting only. The Style changed card stays: it is Major.
  const cards = compareText(old, neu, { ignoreFormatting: true });
  assert.deepEqual(cards.map(brief), ['Style changed @ Line 1']);
  assert.equal(cards[0]?.significance, 'Major');
});

test('a dot or a comma between two digits is never ignored, and the change is Major', () => {
  assert.equal(normalizeText('1.5', { ignorePunctuation: true }), '1.5');
  assert.equal(normalizeText('1,000', { ignorePunctuation: true }), '1,000');
  assert.equal(normalizeText('end.', { ignorePunctuation: true }), 'end');
  assert.equal(normalizeText('a.b', { ignorePunctuation: true }), 'ab');
  const cards = compareText(
    doc([p(1, run('The rate rose to 1.5 per cent last year.'))]),
    doc([p(1, run('The rate rose to 15 per cent last year.'))]),
    { ignorePunctuation: true },
  );
  assert.deepEqual(cards.map(brief), ['Text changed @ Line 1']);
  assert.equal(cards[0]?.significance, 'Major');
  const words = cards[0]?.label === 'Text changed' ? cards[0].detail.words : [];
  assert.deepEqual(changedWords(words, 'removed'), ['1', '.', '5']);
  assert.deepEqual(changedWords(words, 'added'), ['15']);
  // The same number with a comma: still a change, still Major.
  const thousands = compareText(
    doc([p(1, run('The hall seats 1,000 people.'))]),
    doc([p(1, run('The hall seats 1000 people.'))]),
    { ignorePunctuation: true },
  );
  assert.deepEqual(thousands.map(brief), ['Text changed @ Line 1']);
  assert.equal(thousands[0]?.significance, 'Major');
  // A change of punctuation alone is still Minor, and still hidden by the switch.
  assert.equal(onlyMinorDifferences('1.5', '15'), false);
  assert.equal(onlyMinorDifferences('Hello, world.', 'Hello world'), true);
});

// ---- headers and footers ----

test('the spacing, capitals and punctuation switches reach the headers and the footers', () => {
  const old = doc([p(1, run('The body of the letter.'))], [band('header', 'Hello, world.')], [band('footer', 'Page 1')]);
  const neu = doc([p(1, run('The body of the letter.'))], [band('header', 'hello world')], [band('footer', 'Page  1')]);
  assert.deepEqual(compareHeadersFooters(old, neu).map(brief), ['Header changed @ Header', 'Footer changed @ Footer']);
  const cards = compareHeadersFooters(old, neu, { ignoreCapitals: true, ignorePunctuation: true });
  assert.deepEqual(cards.map(brief), ['Footer changed @ Footer']);
  assert.deepEqual(compareHeadersFooters(old, neu, { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true }), []);
});

// ---- the cells of a table ----

test('the switches reach the cells of a table, and the digit rule reaches them too', () => {
  const old = doc([table(1, ['Item', 'Cost'], ['Boots', 'Free'])]);
  const neu = doc([table(1, ['Item', 'Cost'], ['Boots', 'Free.'])]);
  assert.deepEqual(compareText(old, neu).map(brief), ['Table row changed @ Table 1, row 2']);
  assert.deepEqual(compareText(old, neu, { ignorePunctuation: true }), []);
  // A mark between two digits is part of the number: the cell still differs.
  const digits = compareText(
    doc([table(1, ['Item', 'Cost'], ['Boots', '1.5'])]),
    doc([table(1, ['Item', 'Cost'], ['Boots', '15'])]),
    { ignorePunctuation: true },
  );
  assert.deepEqual(digits.map(brief), ['Table row changed @ Table 1, row 2']);
});

// ---- the text of an SVG ----

test('the switches reach the text of an SVG element', () => {
  const old = svg('<text id="caption" x="10" y="200">Version 1</text>');
  const neu = svg('<text id="caption" x="10" y="200">version 1</text>');
  assert.deepEqual(compareSvg(old, neu).cards.map((c) => c.label), ['Text changed']);
  assert.deepEqual(compareSvg(old, neu, { ignoreCapitals: true }).cards, []);
  // The digit rule reaches the SVG text too.
  const digits = compareSvg(
    svg('<text id="caption" x="10" y="200">Rate 1.5</text>'),
    svg('<text id="caption" x="10" y="200">Rate 15</text>'),
    { ignorePunctuation: true },
  );
  assert.deepEqual(digits.cards.map((c) => c.label), ['Text changed']);
});

// ---- the text of a scanned page ----

test('the switches reach the text of a scanned page', () => {
  const old = scanDoc(['The', 'meeting', 'is', 'on', 'Monday']);
  const neu = scanDoc(['The', 'meeting', 'is', 'on', 'MONDAY']);
  assert.deepEqual(compareText(old, neu).map(brief), ['Text changed @ Page 1']);
  assert.deepEqual(compareText(old, neu, { ignoreCapitals: true }), []);
});

// ---- a mark between two digits, at the token level ----

/** The three marks that change, and the words of the card they make. */
const MARK_CASES: readonly (readonly [string, string, string, string])[] = [
  // The mark before, the mark after, the words that went, the words that came.
  ['1.5', '1,5', '.', ','],
  ['1,000', '1.000', ',', '.'],
  ['2.50', '2,50', '.', ','],
];

test('a mark between two digits is a change in the body, and the card marks it', () => {
  for (const [before, after, gone, came] of MARK_CASES) {
    const cards = compareText(
      doc([p(1, run(`The rate rose to ${before} per cent.`))]),
      doc([p(1, run(`The rate rose to ${after} per cent.`))]),
      { ignorePunctuation: true },
    );
    assert.equal(cards.length, 1, `${before} against ${after}: one card`);
    const [card] = cards;
    assert.equal(card?.label, 'Text changed', `${before} against ${after}`);
    assert.equal(card?.significance, 'Major', `${before} against ${after}: Major`);
    const words = card?.label === 'Text changed' ? card.detail.words : [];
    assert.deepEqual(changedWords(words, 'removed'), [gone], `${before} against ${after}: the mark that went`);
    assert.deepEqual(changedWords(words, 'added'), [came], `${before} against ${after}: the mark that came`);
  }
});

test('a mark between two digits is a change in a table cell, and the card marks it', () => {
  for (const [before, after, , ] of MARK_CASES) {
    const cards = compareText(
      doc([table(1, ['Item', 'Cost'], ['Boots', before])]),
      doc([table(1, ['Item', 'Cost'], ['Boots', after])]),
      { ignorePunctuation: true },
    );
    assert.equal(cards.length, 1, `${before} against ${after}: one card`);
    const [card] = cards;
    assert.equal(card?.label, 'Table row changed', `${before} against ${after}`);
    assert.equal(card?.significance, 'Major', `${before} against ${after}: Major`);
    const detail = card?.label === 'Table row changed' ? card.detail : undefined;
    assert.deepEqual(detail?.cells, [{
      column: 2, header: 'Cost', oldValue: before, newValue: after,
    }], `${before} against ${after}: the cell that changed`);
  }
});
