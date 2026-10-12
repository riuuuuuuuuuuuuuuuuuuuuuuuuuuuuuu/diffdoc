// Headers, footers and page fields in Word files (SPEC 3.6, DOC-8; Stage 4 decision 56).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { formatLocation } from '../../model/location.ts';
import type { ChangeCard } from '../../model/change.ts';
import type { HeaderFooter } from '../../model/document.ts';

const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const HARD = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const ref = (kind: 'header' | 'footer', id: string, type = 'default') => `<w:${kind}Reference w:type="${type}" r:id="${id}"/>`;
const sect = (refs: string, extra = '') => `<w:sectPr>${refs}${extra}</w:sectPr>`;
const midSect = (refs: string, extra = '') => `<w:p><w:pPr>${sect(refs, extra)}</w:pPr></w:p>`;
const hdr = (id: string, text: string, kind: 'header' | 'footer' = 'header') => ({ id, kind, body: para(text) });
const field = (instr: string, shown: string) => '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
  + `<w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
  + `<w:r><w:t>${shown}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;

const shown = (h: HeaderFooter) => h.inlines.map((i) => (i.kind === 'text' ? i.text : `[${i.field}=${i.shown}]`)).join('');
const list = (parts: DocxParts) => {
  const doc = readDocx(buildDocx(parts), 'a.docx');
  return [...doc.headers, ...doc.footers].map((h) => `${h.kind} s${h.section} ${h.variant}${h.page !== undefined ? ` p${h.page}` : ''}: ${shown(h)}`);
};
const compare = async (a: DocxParts, b: DocxParts) => {
  const outcome = await compareWithUnfinishedReaders({ name: 'a.docx', bytes: buildDocx(a) }, { name: 'b.docx', bytes: buildDocx(b) });
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return outcome.changes;
};
const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}`;

test('headers and footers come from the section references; unused parts are never read', () => {
  assert.deepEqual(list({
    body: para('Body') + sect(ref('header', 'h1') + ref('footer', 'f1')),
    headers: [hdr('h1', 'Acme'), hdr('f1', 'Confidential', 'footer'), hdr('h9', 'Unused')],
  }), ['header s1 default: Acme', 'footer s1 default: Confidential']);
});

test('"first" counts only with w:titlePg, "even" only with w:evenAndOddHeaders', () => {
  const parts = (titlePg: string, even: boolean): DocxParts => ({
    body: para('Body') + sect(ref('header', 'h1') + ref('header', 'h2', 'first') + ref('header', 'h3', 'even'), titlePg),
    headers: [hdr('h1', 'Default'), hdr('h2', 'First'), hdr('h3', 'Even')],
    evenAndOddHeaders: even,
  });
  assert.deepEqual(list(parts('', false)), ['header s1 default: Default']);
  assert.deepEqual(list(parts('<w:titlePg/>', false)), ['header s1 default: Default', 'header s1 first: First']);
  assert.deepEqual(list(parts('<w:titlePg/>', true)), ['header s1 default: Default', 'header s1 first: First', 'header s1 even: Even']);
});

test('a section without its own reference inherits the previous one, so it is never "added"', async () => {
  const one = { body: para('A') + midSect(ref('header', 'h1')) + para('B') + sect(''), headers: [hdr('h1', 'Acme')] };
  assert.deepEqual(list(one), ['header s1 default p1: Acme', 'header s2 default p2: Acme']);
  // The same document with the reference repeated on the second section: no change.
  const two = { body: para('A') + midSect(ref('header', 'h1')) + para('B') + sect(ref('header', 'h1')), headers: [hdr('h1', 'Acme')] };
  assert.deepEqual(await compare(one, two), []);
});

test('a repeated edit is one change at the first page it appears on, running throughout', async () => {
  const doc = (text: string): DocxParts => ({
    body: para('A') + midSect(ref('header', 'h1')) + para('B') + sect(ref('header', 'h2')),
    headers: [hdr('h1', text), hdr('h2', text)],
  });
  const changes = await compare(doc('Acme | Draft'), doc('Acme | Final'));
  assert.deepEqual(changes.map(brief), ['Header changed @ Header, page 1']);
  const card = changes[0]!;
  assert.equal(card.contentType, 'Text');
  assert.deepEqual(card.label === 'Header changed' && [card.detail.runsThroughout, card.oldValue, card.newValue],
    [true, 'Acme | Draft', 'Acme | Final']);
});

test('headers that differ by section are separate changes; pages unknown means plain "Header"', async () => {
  const doc = (x: string, y: string): DocxParts => ({
    body: para('A') + `<w:p><w:pPr>${sect(ref('header', 'h1'), '<w:type w:val="continuous"/>')}</w:pPr></w:p>` + para('B') + sect(ref('header', 'h2'), '<w:type w:val="continuous"/>'),
    headers: [hdr('h1', x), hdr('h2', y)],
  });
  assert.deepEqual((await compare(doc('Chapter one', 'Chapter two'), doc('Part one', 'Part two'))).map(brief),
    ['Header changed @ Header', 'Header changed @ Header']);
});

test('an extra section brings its headers in as added', async () => {
  const one: DocxParts = { body: para('A') + para('B') + sect(ref('footer', 'f1')), headers: [hdr('f1', 'Page', 'footer')] };
  const two: DocxParts = {
    body: para('A') + midSect(ref('footer', 'f1')) + para('B') + sect(ref('footer', 'f2')),
    headers: [hdr('f1', 'Page', 'footer'), hdr('f2', 'Appendix', 'footer')],
  };
  assert.deepEqual((await compare(one, two)).map(brief), ['Footer added @ Footer, page 2']);
  assert.deepEqual((await compare(two, one)).map(brief), ['Footer removed @ Footer, page 2']);
});

test('page numbers counting up are no change; a changed total is (3.6)', async () => {
  const doc = (page: string, total: string, totalField = true): DocxParts => ({
    body: para('A') + HARD + para('B') + sect(ref('footer', 'f1')),
    headers: [{ id: 'f1', kind: 'footer', body: `<w:p><w:r><w:t xml:space="preserve">Page </w:t></w:r>${field('PAGE', page)}<w:r><w:t xml:space="preserve"> of </w:t></w:r>${totalField ? field('NUMPAGES', total) : `<w:r><w:t>${total}</w:t></w:r>`}</w:p>` }],
  });
  assert.deepEqual(await compare(doc('1', '2'), doc('2', '2')), []);
  assert.deepEqual(await compare(doc('1', '2'), doc('1', '5')), []);
  // A total typed as text is text: 2 to 5 is a change.
  assert.deepEqual((await compare(doc('1', '2', false), doc('1', '5', false))).map(brief), ['Footer changed @ Footer, page 1']);
});

test('page fields in the body are compared as fields too', async () => {
  const doc = (n: string): DocxParts => ({ body: `<w:p><w:r><w:t xml:space="preserve">This is page </w:t></w:r>${field('PAGE', n)}</w:p>` });
  assert.deepEqual(await compare(doc('3'), doc('7')), []);
});

test('the answer-key footer has real page fields', () => {
  const pairs = new URL('../../../../../answer-key/pairs/docx-07-footer-page-numbers/', import.meta.url);
  const footer = (side: string) => readDocx(new Uint8Array(readFileSync(new URL(`${side}.docx`, pairs))), 'x.docx').footers.map(shown);
  assert.deepEqual(footer('old'), ['Page [page=1] of [pageCount=3]']);
  assert.deepEqual(footer('new'), ['Page [page=3] of [pageCount=3]']);
});

test('a page field compares equal whatever its number, and never shows in the word list (decision 57)', async () => {
  const doc = (page: string, total: string, tail: string): DocxParts => ({
    body: para('Body') + sect(ref('footer', 'f1')),
    headers: [{ id: 'f1', kind: 'footer', body: `<w:p><w:r><w:t xml:space="preserve">Page </w:t></w:r>${field('PAGE', page)}`
      + `<w:r><w:t xml:space="preserve"> of </w:t></w:r>${field('NUMPAGES', total)}<w:r><w:t xml:space="preserve"> · ${tail}</w:t></w:r></w:p>` }],
  });
  const changes = await compare(doc('3', '10', 'Confidential'), doc('4', '12', 'Internal'));
  assert.equal(changes.length, 1);
  const card = changes[0]!;
  assert.equal(card.label, 'Footer changed');
  assert.equal(card.oldValue, 'Page 4 of 12 · Confidential');
  assert.equal(card.newValue, 'Page 4 of 12 · Internal');
  if (card.label !== 'Footer changed') return;
  const changed = (op: string) => card.detail.words.filter((w) => w.op === op).map((w) => w.text.trim());
  assert.deepEqual(changed('removed'), ['Confidential']);
  assert.deepEqual(changed('added'), ['Internal']);
});

test('the same holds for an edited body paragraph with a page field', async () => {
  const doc = (n: string, word: string): DocxParts => ({ body: `<w:p><w:r><w:t xml:space="preserve">See page </w:t></w:r>${field('PAGE', n)}<w:r><w:t xml:space="preserve"> for the ${word} figures.</w:t></w:r></w:p>` });
  const [card, ...rest] = await compare(doc('3', 'old'), doc('7', 'new'));
  assert.equal(rest.length, 0);
  assert.equal(card?.oldValue, 'See page 7 for the old figures.');
  assert.deepEqual(card?.label === 'Text changed' && card.detail.words.filter((w) => w.op !== 'same').map((w) => w.text.trim()), ['old', 'new']);
});

test('when only one file knows its pages, a card uses the location of the side it is about (decision 58)', async () => {
  const unpaged: DocxParts = { body: para('Keep this') + para('Gone soon') + para('Edit me now') };
  const paged: DocxParts = { body: para('Keep this') + HARD + para('Edit me later') };
  const changes = await compare(unpaged, paged);
  assert.deepEqual(changes.map(brief), ['Paragraph removed @ Start of document', 'Text changed @ Page 2']);
});
