// The document views for Word (Stage 4 Part B3): tables, bands, page gutters and click-to-jump targets.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../compare.ts';
import { buildWordView } from './word.ts';
import { handleRequest } from '../worker/handler.ts';
import { buildDocx, type DocxParts } from '../readers/docx/fixture.ts';
import type { DocumentModel } from '../model/document.ts';
import type { FromWorker } from '../worker/protocol.ts';
import type { ViewBand, ViewTable, WordView } from './document.ts';

async function view(oldBytes: Uint8Array, newBytes: Uint8Array) {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles({ name: 'old.docx', bytes: oldBytes }, { name: 'new.docx', bytes: newBytes }, {}, {
    onDocuments: (o, n) => { docs = [o, n]; },
  });
  if (outcome.kind !== 'result' || !docs) throw new Error('no result');
  return { changes: outcome.changes, view: buildWordView(docs[0], docs[1], outcome.changes) };
}
const PAIRS = new URL('../../../../answer-key/pairs/', import.meta.url);
const pair = (id: string) => [`${id}/old.docx`, `${id}/new.docx`].map((f) => new Uint8Array(readFileSync(new URL(f, PAIRS)))) as [Uint8Array, Uint8Array];
const ids = (v: WordView) => new Set(v.rows.flatMap((r) => r.kind === 'table' ? [r.id, ...r.rows.flatMap((x) => [x.kind !== 'new' ? x.old.id : '', x.kind !== 'old' ? x.new.id : ''])]
  : r.kind === 'band' ? [r.old?.id ?? '', r.new?.id ?? ''] : [r.kind !== 'new' ? r.old.id ?? '' : '', r.kind !== 'old' ? r.new.id ?? '' : '']));

test('docx-03: the table is one grid; the changed row is marked cell by cell; its card jumps to that row', async () => {
  const { changes, view: v } = await view(...pair('docx-03-table-row-edited'));
  const table = v.rows.find((r): r is ViewTable => r.kind === 'table')!;
  assert.equal(table.newNumber, 1);
  const changed = table.rows.find((r) => r.kind === 'pair' && r.new.mark === 'changed');
  assert.ok(changed && changed.kind === 'pair');
  assert.equal(changed.new.number, 3);
  assert.deepEqual(changed.new.cells.map((c) => (c.words ? 'words' : c.text)), ['Q2', '1,100', 'words']);
  assert.equal(changes.length, 1);
  assert.equal(v.targets[0], changed.new.id);
  assert.ok(ids(v).has(v.targets[0]!));
});

test('docx-06: the header is a band labelled "Header (runs throughout)", as its card says; its card jumps to it; the body is untouched', async () => {
  const { changes, view: v } = await view(...pair('docx-06-header-edited'));
  const band = v.rows[0] as ViewBand;
  assert.equal(band.kind, 'band');
  assert.equal(band.label, 'Header (runs throughout)');
  assert.equal(changes[0]!.label === 'Header changed' && changes[0]!.detail.runsThroughout, true);
  assert.equal(band.new?.mark, 'changed');
  assert.equal(v.targets[0], band.new?.id);
  assert.ok(v.rows.filter((r) => r.kind === 'pair').every((r) => r.kind === 'pair' && r.new.mark === 'same'));
});

test('docx-07: rows show their page; the footer band reads "Footer, page 1 (runs throughout)" and nothing is marked', async () => {
  const { changes, view: v } = await view(...pair('docx-07-footer-page-numbers'));
  assert.equal(changes.length, 0);
  const pages = v.rows.flatMap((r) => (r.kind === 'pair' ? [r.new.page] : []));
  assert.deepEqual(pages, [1, 1, 2, 2, 3, 3]);
  const band = v.rows.at(-1) as ViewBand;
  assert.deepEqual([band.kind, band.label, band.new?.mark], ['band', 'Footer, page 1 (runs throughout)', 'same']);
});

test('every card that has a place in the document jumps to an element that exists', async () => {
  for (const id of ['docx-01-text-edited', 'docx-02-formatting-only', 'docx-03-table-row-edited', 'docx-04-table-row-added', 'docx-06-header-edited', 'docx-08-section-added', 'docx-09-properties']) {
    const { changes, view: v } = await view(...pair(id));
    const known = ids(v);
    changes.forEach((c, k) => {
      if (c.location.kind === 'wholeFile') assert.equal(v.targets[k], undefined, id);
      else assert.ok(v.targets[k] && known.has(v.targets[k]!), `${id}: ${c.label} has no target`);
    });
  }
});

test('"(section N)" appears only when the file has more than one section whose headers differ', async () => {
  const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const sect = (id: string) => `<w:sectPr><w:headerReference w:type="default" r:id="${id}"/></w:sectPr>`;
  const doc = (x: string, y: string): DocxParts => ({
    body: para('A') + `<w:p><w:pPr>${sect('h1')}</w:pPr></w:p>` + para('B') + sect('h2'),
    headers: [{ id: 'h1', kind: 'header', body: para(x) }, { id: 'h2', kind: 'header', body: para(y) }],
  });
  const labels = async (a: DocxParts, b: DocxParts) => (await view(buildDocx(a), buildDocx(b))).view.rows.filter((r): r is ViewBand => r.kind === 'band').map((r) => r.label);
  assert.deepEqual(await labels(doc('Same', 'Same'), doc('Same', 'Same')), ['Header, page 1 (runs throughout)', 'Header, page 2 (runs throughout)']);
  assert.deepEqual(await labels(doc('One', 'Two'), doc('One', 'Two')), ['Header, page 1 (section 1) (runs throughout)', 'Header, page 2 (section 2) (runs throughout)']);
});

test('one section with a different first-page header: no "(section N)"; only the default band runs throughout, and its card says the same', async () => {
  const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const doc = (first: string): DocxParts => ({
    body: para('A') + '<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:headerReference w:type="first" r:id="h2"/><w:titlePg/></w:sectPr>',
    headers: [{ id: 'h1', kind: 'header', body: para('Every page') }, { id: 'h2', kind: 'header', body: para(first) }],
  });
  const { changes, view: v } = await view(buildDocx(doc('Cover')), buildDocx(doc('Front')));
  assert.deepEqual(v.rows.filter((r): r is ViewBand => r.kind === 'band').map((r) => r.label),
    ['Header (runs throughout)', 'Header (first page)']);
  assert.deepEqual(changes.map((c) => c.label === 'Header changed' && c.detail.runsThroughout), [false]);
});

test('two sections whose headers differ keep "(section N)", first-page variants included', async () => {
  const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const sect = (d: string, f: string) => `<w:sectPr><w:headerReference w:type="default" r:id="${d}"/><w:headerReference w:type="first" r:id="${f}"/><w:titlePg/></w:sectPr>`;
  const doc: DocxParts = {
    body: para('A') + `<w:p><w:pPr>${sect('h1', 'h2')}</w:pPr></w:p>` + para('B') + sect('h3', 'h4'),
    headers: [['h1', 'One'], ['h2', 'Cover'], ['h3', 'Two'], ['h4', 'Cover']].map(([id, t]) => ({ id: id!, kind: 'header' as const, body: para(t!) })),
  };
  const labels = (await view(buildDocx(doc), buildDocx(doc))).view.rows.filter((r): r is ViewBand => r.kind === 'band').map((r) => r.label);
  assert.ok(labels.length > 0 && labels.every((l) => l.includes('(section ')), labels.join(' | '));
});

test('the worker lays out Word files from the documents it already read', async () => {
  const [a, b] = pair('docx-03-table-row-edited');
  const messages: FromWorker[] = [];
  await handleRequest({ type: 'compare', id: 1, old: { name: 'old.docx', bytes: a.slice().buffer }, new: { name: 'new.docx', bytes: b.slice().buffer }, options: {} },
    (m) => messages.push(m));
  const done = messages.at(-1)!;
  assert.equal(done.type, 'done');
  assert.ok(done.type === 'done' && done.view && 'kind' in done.view && done.view.kind === 'word');
});
