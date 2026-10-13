// The change-list location line says "(runs throughout)" exactly when the card's data does (decision 86).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../compare.ts';
import { cardWhere } from './where.ts';
import { buildDocx, type DocxParts } from '../readers/docx/fixture.ts';

const PAIRS = new URL('../../../../answer-key/pairs/', import.meta.url);
const file = (name: string) => new Uint8Array(readFileSync(new URL(name, PAIRS)));
async function cards(oldName: string, newName: string, oldBytes: Uint8Array, newBytes: Uint8Array) {
  const outcome = await compareFiles({ name: oldName, bytes: oldBytes }, { name: newName, bytes: newBytes }, {});
  if (outcome.kind !== 'result') throw new Error('no result');
  return outcome.changes;
}

test('Word: a default header card says "(runs throughout)" after its location; the label and counts are unchanged', async () => {
  const changes = await cards('old.docx', 'new.docx', file('docx-06-header-edited/old.docx'), file('docx-06-header-edited/new.docx'));
  assert.equal(changes.length, 1);
  assert.equal(changes[0]!.label, 'Header changed');
  assert.equal(cardWhere(changes[0]!), 'Header (runs throughout)');
});

test('Word: added and removed headers and footers say it too; a first-page header card does not', async () => {
  const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const sect = (refs: string) => `<w:sectPr>${refs}</w:sectPr>`;
  const body = para('A');
  const none: DocxParts = { body: body + sect('') };
  const both: DocxParts = {
    body: body + sect('<w:headerReference w:type="default" r:id="h1"/><w:footerReference w:type="default" r:id="f1"/>'),
    headers: [{ id: 'h1', kind: 'header', body: para('Top') }, { id: 'f1', kind: 'footer', body: para('Bottom') }],
  };
  const added = await cards('old.docx', 'new.docx', buildDocx(none), buildDocx(both));
  assert.deepEqual(added.map((c) => [c.label, cardWhere(c).endsWith('(runs throughout)')]), [['Header added', true], ['Footer added', true]]);
  const removed = await cards('old.docx', 'new.docx', buildDocx(both), buildDocx(none));
  assert.deepEqual(removed.map((c) => [c.label, cardWhere(c).endsWith('(runs throughout)')]), [['Header removed', true], ['Footer removed', true]]);

  const first = (t: string): DocxParts => ({
    body: body + '<w:sectPr><w:headerReference w:type="first" r:id="h2"/><w:titlePg/></w:sectPr>',
    headers: [{ id: 'h2', kind: 'header', body: para(t) }],
  });
  const changed = await cards('old.docx', 'new.docx', buildDocx(first('Cover')), buildDocx(first('Front')));
  assert.equal(changed.length, 1);
  assert.equal(cardWhere(changed[0]!).includes('runs throughout'), false);
});

test('PDF: header and footer cards say "(runs throughout)" after their location', async () => {
  const changes = await cards('old.pdf', 'new.pdf', file('pdf-08-header-footer-edited/old.pdf'), file('pdf-08-header-footer-edited/new.pdf'));
  assert.deepEqual(changes.map((c) => [c.label, cardWhere(c)]),
    [['Header changed', 'Header, page 1 (runs throughout)'], ['Footer changed', 'Footer, page 1 (runs throughout)']]);
});

test('other cards are written as before', async () => {
  const changes = await cards('old.docx', 'new.docx', file('docx-01-text-edited/old.docx'), file('docx-01-text-edited/new.docx'));
  assert.ok(changes.every((c) => !cardWhere(c).includes('runs throughout')));
});
