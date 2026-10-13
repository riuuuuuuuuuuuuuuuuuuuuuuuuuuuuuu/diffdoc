// The document views for PDF (Part C3 step 3, decision 82): pages on every row, bands, jump targets.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../compare.ts';
import { buildWordView } from './word.ts';
import { buildPdf } from '../readers/pdf/fixture.ts';
import type { DocumentModel } from '../model/document.ts';
import type { ViewBand, WordView } from './document.ts';

async function view(oldBytes: Uint8Array, newBytes: Uint8Array) {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles({ name: 'old.pdf', bytes: oldBytes }, { name: 'new.pdf', bytes: newBytes }, {}, { onDocuments: (o, n) => { docs = [o, n]; } });
  if (outcome.kind !== 'result' || !docs) throw new Error('no result');
  return { changes: outcome.changes, view: buildWordView(docs[0], docs[1], outcome.changes) };
}
const PAIRS = new URL('../../../../answer-key/pairs/', import.meta.url);
const pair = (id: string) => [`${id}/old.pdf`, `${id}/new.pdf`].map((f) => new Uint8Array(readFileSync(new URL(f, PAIRS)))) as [Uint8Array, Uint8Array];
const ids = (v: WordView) => new Set(v.rows.flatMap((r) => r.kind === 'band' ? [r.old?.id ?? '', r.new?.id ?? '']
  : r.kind === 'table' ? [] : [r.kind !== 'new' ? r.old.id ?? '' : '', r.kind !== 'old' ? r.new.id ?? '' : '']));

test('pdf-01: every row shows its page; the card jumps to its paragraph on page 2', async () => {
  const { changes, view: v } = await view(...pair('pdf-01-text-edited'));
  const rows = v.rows.filter((r) => r.kind === 'pair');
  assert.ok(rows.length > 5);
  assert.ok(rows.every((r) => r.kind === 'pair' && r.new.page !== undefined && r.old.page !== undefined));
  assert.equal(changes.length, 1);
  const target = v.rows.find((r) => r.kind === 'pair' && r.new.id === v.targets[0]);
  assert.equal(target?.kind === 'pair' && target.new.page, 2);
});

test('pdf-08: header and footer are bands labelled with their location, running throughout; their cards jump to them', async () => {
  const { changes, view: v } = await view(...pair('pdf-08-header-footer-edited'));
  const bands = v.rows.filter((r): r is ViewBand => r.kind === 'band');
  assert.deepEqual(bands.map((b) => [b.band, b.label, b.new?.mark]),
    [['header', 'Header, page 1 (runs throughout)', 'changed'], ['footer', 'Footer, page 1 (runs throughout)', 'changed']]);
  assert.equal(v.rows[0]!.kind, 'band');
  assert.equal(v.rows.at(-1)!.kind, 'band');
  assert.deepEqual(changes.map((c) => c.label), ['Header changed', 'Footer changed']);
  for (const t of v.targets) assert.ok(t && ids(v).has(t));
});

test('a paragraph only the old file has keeps its page; property cards jump nowhere', async () => {
  const page = (lines: string[]) => ({ texts: lines.map((t, k) => ({ text: t, x: 72, y: 742 - 30 * k })) });
  const a = buildPdf({ info: '/Title (A)', pages: [page(['Keep this.']), page(['Gone from page two now.', 'Stays here.'])] });
  const b = buildPdf({ info: '/Title (B)', pages: [page(['Keep this.']), page(['Stays here.'])] });
  const { changes, view: v } = await view(a, b);
  assert.deepEqual(changes.map((c) => c.label), ['Document property changed', 'Paragraph removed']);
  assert.equal(v.targets[0], undefined);
  const removed = v.rows.find((r) => r.kind === 'old');
  assert.equal(removed?.kind === 'old' && removed.old.page, 2);
  assert.equal(v.targets[1], removed?.kind === 'old' ? removed.old.id : 'missing');
});
