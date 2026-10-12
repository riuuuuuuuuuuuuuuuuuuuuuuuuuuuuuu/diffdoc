// Document properties and the page limit in Word files (SPEC 3.7; Stage 4 decisions 38, 41, 50, 59).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { formatLocation } from '../../model/location.ts';

const BODY = '<w:p><w:r><w:t>Body</w:t></w:r></w:p>';
const HARD = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const read = (parts: Partial<DocxParts>) => readDocx(buildDocx({ body: BODY, ...parts }), 'a.docx');
const refusal = (parts: Partial<DocxParts>) => {
  try { read(parts); return 'read'; } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
};

test('the six core properties are read, trimmed; empty ones and everything else are left out', () => {
  const core = '<dc:title>  Plan  </dc:title><dc:subject></dc:subject><dc:creator>Ann</dc:creator><cp:keywords> </cp:keywords>'
    + '<dc:description>About</dc:description><cp:category>Report</cp:category><cp:lastModifiedBy>Bo</cp:lastModifiedBy>'
    + '<cp:revision>4</cp:revision><dcterms:modified>2026-01-01T00:00:00Z</dcterms:modified>';
  assert.deepEqual(read({ core }).properties, { title: 'Plan', author: 'Ann', description: 'About', category: 'Report' });
});

test('one Document property changed per differing property, at Whole file, before the story', async () => {
  const file = (core: string, body = BODY) => ({ name: 'a.docx', bytes: buildDocx({ body, core }) });
  const outcome = await compareWithUnfinishedReaders(
    file('<dc:title>Plan</dc:title><dc:creator>Ann</dc:creator>', BODY),
    file('<dc:title>Plan 2</dc:title><dc:creator>Ann</dc:creator><cp:category>Draft</cp:category>', '<w:p><w:r><w:t>Body text</w:t></w:r></w:p>'));
  if (outcome.kind !== 'result') return assert.fail(outcome.message);
  assert.deepEqual(outcome.changes.map((c) => `${c.label} @ ${formatLocation(c.location)}: ${c.label === 'Document property changed' ? c.detail.property : ''}`),
    ['Document property changed @ Whole file: category', 'Document property changed @ Whole file: title', 'Text changed @ Start of document: ']);
});

test('an empty value counts the same as no value (decision 59)', async () => {
  const file = (core: string) => ({ name: 'a.docx', bytes: buildDocx({ body: BODY, core }) });
  const outcome = await compareWithUnfinishedReaders(file('<dc:title>Plan</dc:title>'), file('<dc:title> Plan </dc:title><dc:subject>  </dc:subject><cp:keywords/>'));
  assert.deepEqual(outcome.kind === 'result' && outcome.changes, []);
});

test("app.xml claiming more than 300 pages is refused before the body is read, with its number", () => {
  assert.equal(refusal({ app: '<Pages>412</Pages>', body: '<w:p><w:r><w:t>broken' }), MESSAGES.tooManyPagesWord(412));
  assert.equal(MESSAGES.tooManyPagesWord(412), 'This Word file has 412 pages. DiffDoc compares up to 300 pages.');
});

test('the larger of the claim and the counted pages decides (decision 50)', () => {
  const pages = (n: number) => Array.from({ length: n }, () => BODY).join(HARD);
  assert.equal(refusal({ app: '<Pages>5</Pages>', body: pages(301) }), MESSAGES.tooManyPagesWord(301));
  assert.equal(refusal({ app: '<Pages>300</Pages>', body: pages(300) }), 'read');
  assert.equal(refusal({ app: '<Pages>300</Pages>', body: BODY }), 'read');
  assert.equal(read({ app: '<Pages>7</Pages>', body: pages(3) }).details.pageCount, 7);
  // Neither a claim nor any page boundary: no page check, no page count.
  assert.equal(read({}).details.pageCount, undefined);
});
