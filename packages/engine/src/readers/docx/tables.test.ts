// Tables in Word files: reading (decision 54) and comparing (decisions 54 and 55).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDocx } from './read.ts';
import { buildDocx } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { cellText } from '../../compare/tables.ts';
import { formatLocation } from '../../model/location.ts';
import { isTextBlock, textOf } from '../../compare/text.ts';
import type { ChangeCard } from '../../model/change.ts';

const para = (t: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const tc = (inner: string, tcPr = '') => `<w:tc>${tcPr ? `<w:tcPr>${tcPr}</w:tcPr>` : ''}${inner}</w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.join('')}</w:tr>`;
const row = (...texts: string[]) => tr(...texts.map((t) => tc(para(t))));
const tbl = (...rows: string[]) => `<w:tbl><w:tblPr/><w:tblGrid/>${rows.join('')}</w:tbl>`;

const story = (body: string) => readDocx(buildDocx({ body }), 'a.docx').story;
const grid = (body: string) => story(body).map((b) => (b.kind === 'table' ? b.rows.map((r) => r.cells.map(cellText)) : isTextBlock(b) ? textOf(b) : b.kind));

test('a table is rows of cells; a cell is its paragraphs joined by line breaks; table paragraphs are not body paragraphs', () => {
  assert.deepEqual(grid(para('before') + tbl(row('a', 'b'), tr(tc(para('c1') + para('c2')), tc(para('d')))) + para('after')),
    ['before', [['a', 'b'], ['c1\nc2', 'd']], 'after']);
});

test('decision 46 rules hold inside cells', () => {
  const cell = tc(`<w:p><w:hyperlink r:id="x"><w:r><w:t>link</w:t></w:r></w:hyperlink><w:del w:id="1" w:author="a"><w:r><w:delText>gone</w:delText></w:r></w:del><w:ins w:id="2" w:author="a"><w:r><w:t> new</w:t></w:r></w:ins></w:p>`);
  assert.deepEqual(grid(tbl(tr(cell))), [[['link new']]]);
});

test('merged cells: a gridSpan cell is one cell, a vertical-merge continuation is empty', () => {
  assert.deepEqual(grid(tbl(
    tr(tc(para('wide'), '<w:gridSpan w:val="2"/>'), tc(para('x'), '<w:vMerge w:val="restart"/>')),
    tr(tc(para('p')), tc(para('q')), tc(para('stale'), '<w:vMerge/>')),
  )), [[['wide', 'x'], ['p', 'q', '']]]);
});

test('a nested table is read into its cell, in order', () => {
  assert.deepEqual(grid(tbl(tr(tc(para('top') + tbl(row('n1', 'n2'), row('n3')) + para('bottom'))))), [[['top\nn1\nn2\nn3\nbottom']]]);
});

test('tracked rows read as accepted: a deleted row is dropped, an inserted row counts', () => {
  const deleted = '<w:tr><w:trPr><w:del w:id="1" w:author="a"/></w:trPr>' + tc(para('old row')) + '</w:tr>';
  const inserted = '<w:tr><w:trPr><w:ins w:id="2" w:author="a"/></w:trPr>' + tc(para('new row')) + '</w:tr>';
  assert.deepEqual(grid(tbl(row('keep'), deleted, inserted)), [[['keep'], ['new row']]]);
});

const SALES = [['Quarter', 'Units', 'Revenue'], ['Q1', '10', '100'], ['Q2', '11', '110'], ['Q3', '12', '120']];
const sales = (rows: string[][], extra = '') => para('Sales') + tbl(...rows.map((r) => row(...r))) + extra;
const compare = async (oldBody: string, newBody: string) => {
  const file = (body: string) => ({ name: 'a.docx', bytes: buildDocx({ body }) });
  const outcome = await compareWithUnfinishedReaders(file(oldBody), file(newBody));
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return outcome.changes;
};
const brief = (c: ChangeCard) => `${c.label} @ ${formatLocation(c.location)}${c.oldLocation ? ` from ${formatLocation(c.oldLocation)}` : ''}`;

test('an edited row is one Table row changed, naming each cell by its column', async () => {
  const wide = [['Quarter', 'Units', 'Revenue', 'Note'], ['Q1', '10', '100', 'ok'], ['Q2', '11', '110', 'ok'], ['Q3', '12', '120', 'ok']];
  const edited = wide.map((r) => [...r]);
  edited[2]![1] = '15';
  edited[2]![2] = '150';
  const [card, ...rest] = await compare(sales(wide), sales(edited));
  assert.equal(rest.length, 0);
  assert.equal(brief(card!), 'Table row changed @ Table 1, row 3');
  assert.equal(card!.contentType, 'Table');
  assert.deepEqual(card!.label === 'Table row changed' && card!.detail.cells, [
    { column: 2, header: 'Units', oldValue: '11', newValue: '15' },
    { column: 3, header: 'Revenue', oldValue: '110', newValue: '150' },
  ]);
  assert.equal(card!.oldValue, 'Q2 | 11 | 110 | ok');
});

test('a row with less than half its cells equal is Table row removed plus Table row added', async () => {
  const edited = SALES.map((r) => [...r]);
  edited[2]![1] = '15';
  edited[2]![2] = '150';
  assert.deepEqual((await compare(sales(SALES), sales(edited))).map(brief), ['Table row removed @ Table 1, row 3', 'Table row added @ Table 1, row 3']);
});

test('an empty first-row cell names its column "Column N"', async () => {
  const rows = [['', 'Units'], ['Q1', '10'], ['Q2', '11']];
  const edited = [['', 'Units'], ['Q9', '10'], ['Q2', '11']];
  const [card] = await compare(sales(rows), sales(edited));
  assert.deepEqual(card!.label === 'Table row changed' && card!.detail.cells, [{ column: 1, header: 'Column 1', oldValue: 'Q1', newValue: 'Q9' }]);
});

test('rows added and removed use the new and the old numbers', async () => {
  const changes = await compare(sales(SALES), sales([SALES[0]!, SALES[2]!, SALES[3]!, ['Q4', '13', '130']]));
  assert.deepEqual(changes.map(brief), ['Table row removed @ Table 1, row 2', 'Table row added @ Table 1, row 4']);
});

test('a row in another place is Table row moved, both positions linked; moved and edited adds a Table row changed', async () => {
  const moved = await compare(sales(SALES), sales([SALES[0]!, SALES[2]!, SALES[3]!, SALES[1]!]));
  assert.deepEqual(moved.map(brief), ['Table row moved @ Table 1, row 4 from Table 1, row 2']);
  const both = await compare(sales(SALES), sales([SALES[0]!, SALES[2]!, SALES[3]!, ['Q1', '10', '999']]));
  assert.deepEqual(both.map(brief), ['Table row moved @ Table 1, row 4 from Table 1, row 2', 'Table row changed @ Table 1, row 4']);
  assert.ok(both[0]!.group && both[0]!.group === both[1]!.group);
});

test('a table sharing less than half its cells is Table removed plus Table added', async () => {
  const other = [['Name', 'Role'], ['Ann', 'Chair'], ['Bo', 'Clerk']];
  assert.deepEqual((await compare(sales(SALES), sales(other))).map(brief), ['Table removed @ Start of document', 'Table added @ Start of document']);
});

test('a table that moved is Table removed plus Table added (decision 55)', async () => {
  const t = tbl(...SALES.map((r) => row(...r)));
  const changes = await compare(para('One') + t + para('Two') + para('Three'), para('One') + para('Two') + para('Three') + t);
  assert.deepEqual(changes.map((c) => c.label), ['Table removed', 'Table added']);
});

test('tables are numbered in document order, top level only', async () => {
  const t1 = tbl(row('a', 'b'), row('c', 'd'));
  const nested = tbl(tr(tc(para('outer') + tbl(row('inner')))), row('x'));
  const t3 = (last: string) => tbl(row('k', 'v'), row('1', last));
  const changes = await compare(t1 + nested + t3('2'), t1 + nested + t3('3'));
  assert.deepEqual(changes.map(brief), ['Table row changed @ Table 3, row 2']);
});

test('formatting inside cells is not reported, and a table never matches a paragraph (decision 55)', async () => {
  const bold = tbl(tr(tc('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>a</w:t></w:r></w:p>'), tc(para('b'))));
  assert.deepEqual(await compare(tbl(row('a', 'b')), bold), []);
  assert.deepEqual((await compare(para('a | b'), tbl(row('a', 'b')))).map((c) => c.label), ['Paragraph removed', 'Table added']);
});
