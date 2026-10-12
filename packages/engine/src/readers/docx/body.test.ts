// Reading the body of a Word file: SPEC Stage 4 decisions 39, 42, 45, 46 and 52.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { openPackage } from './package.ts';
import { parsePart } from './xml.ts';
import { MC, isW } from './names.ts';
import { textOf, isTextBlock } from '../../compare/text.ts';
import { tableText } from '../../compare/tables.ts';
import type { Block } from '../../model/document.ts';
import { formatLocation } from '../../model/location.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import type { Placement } from '../../model/document.ts';

const where = (p: Placement) => (p.page !== undefined ? `p${p.page}` : p.underHeading !== undefined ? `under ${p.underHeading}` : 'start');
const read = (parts: DocxParts) => readDocx(buildDocx(parts), 'a.docx').story.filter(isTextBlock);
const lines = (parts: DocxParts) => read(parts).map((b) => `${where(b.placement)}: ${textOf(b)}`);
const para = (text: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const HARD = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const RENDERED = (text: string) => `<w:p><w:r><w:lastRenderedPageBreak/><w:t>${text}</w:t></w:r></w:p>`;

// ---- Page boundaries (decision 45) ----

test('a hard page break starts a page', () => {
  assert.deepEqual(lines({ body: para('one') + HARD + para('two') }), ['p1: one', 'p2: two']);
});

test("Word's last-laid-out marker after a hard break is the same boundary, not two", () => {
  assert.deepEqual(lines({ body: para('one') + HARD + RENDERED('two') }), ['p1: one', 'p2: two']);
  // In the same run, right after the break.
  assert.deepEqual(lines({ body: '<w:p><w:r><w:t>one</w:t><w:br w:type="page"/><w:lastRenderedPageBreak/><w:t>two</w:t></w:r></w:p>' + para('three') }),
    ['p1: onetwo', 'p2: three']);
});

test('two hard breaks in a row are two boundaries: a blank page is real', () => {
  assert.deepEqual(lines({ body: para('one') + HARD + HARD + para('two') }), ['p1: one', 'p3: two']);
});

test("a last-laid-out marker on its own is a boundary (Word's layout)", () => {
  assert.deepEqual(lines({ body: para('one') + RENDERED('two') + RENDERED('three') }), ['p1: one', 'p2: two', 'p3: three']);
});

test('page-break-before starts a page, and its last-laid-out marker is the same boundary', () => {
  assert.deepEqual(lines({ body: para('one') + para('two', '<w:pageBreakBefore/>') }), ['p1: one', 'p2: two']);
  assert.deepEqual(lines({ body: para('one') + '<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:lastRenderedPageBreak/><w:t>two</w:t></w:r></w:p>' }),
    ['p1: one', 'p2: two']);
  assert.deepEqual(lines({ body: para('one') + para('two', '<w:pageBreakBefore w:val="0"/>') }), ['start: one', 'start: two']);
});

test('page-break-before from a style counts', () => {
  const styles = '<w:style w:type="paragraph" w:styleId="Chapter"><w:name w:val="Chapter"/><w:pPr><w:pageBreakBefore/></w:pPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Sub"><w:basedOn w:val="Chapter"/></w:style>';
  assert.deepEqual(lines({ styles, body: para('one') + para('two', '<w:pStyle w:val="Sub"/>') }), ['p1: one', 'p2: two']);
});

test('page-break-before adds nothing only with no paragraph at all since the last boundary (decision 45)', () => {
  const before = (t: string) => para(t, '<w:pageBreakBefore/>');
  // On the first paragraph of the document, and right after a section break: already at the top.
  assert.deepEqual(lines({ body: before('one') + HARD + para('two') }), ['p1: one', 'p2: two']);
  assert.deepEqual(lines({ body: para('one') + SECTION() + before('two') + FINAL() }), ['p1: one', 'p2: two']);
  // Page-break-before and then a hard break inside the same paragraph: two boundaries, the text after the break is on page 3.
  assert.deepEqual(lines({ body: para('one') + '<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:br w:type="page"/><w:t>two</w:t></w:r></w:p>' }),
    ['p1: one', 'p3: two']);
  // An empty paragraph after the boundary sits at the top of the page, so the next page-break-before starts a new page.
  assert.deepEqual(lines({ body: para('one') + HARD + '<w:p/>' + before('two') }), ['p1: one', 'p3: two']);
  // The rest of the paragraph that holds a hard break is such a paragraph too.
  assert.deepEqual(lines({ body: para('one') + HARD + before('two') }), ['p1: one', 'p3: two']);
});

const SECTION = (type?: string) => `<w:p><w:pPr><w:sectPr>${type ? `<w:type w:val="${type}"/>` : ''}</w:sectPr></w:pPr></w:p>`;
const FINAL = (type?: string) => `<w:sectPr>${type ? `<w:type w:val="${type}"/>` : ''}<w:pgSz w:w="11906" w:h="16838"/></w:sectPr>`;

test('a section break starts a page when the next section starts on a new page; a continuous one does not', () => {
  assert.deepEqual(lines({ body: para('one') + SECTION() + para('two') + FINAL() }), ['p1: one', 'p2: two']);
  assert.deepEqual(lines({ body: para('one') + SECTION() + para('two') + FINAL('oddPage') }), ['p1: one', 'p2: two']);
  assert.deepEqual(lines({ body: para('one') + SECTION() + para('two') + FINAL('continuous') }), ['start: one', 'start: two']);
  // With Word's marker after the section break: still one boundary.
  assert.deepEqual(lines({ body: para('one') + SECTION() + RENDERED('two') + FINAL() }), ['p1: one', 'p2: two']);
});

test("the last section's own properties at the end of the body are not a break", () => {
  assert.deepEqual(lines({ body: para('one') + para('two') + FINAL('nextPage') }), ['start: one', 'start: two']);
});

test('breaks in headers, footers, text boxes and deleted text do not count', () => {
  const header = '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:br w:type="page"/><w:t>H</w:t></w:r></w:p></w:hdr>';
  assert.deepEqual(lines({ body: para('one') + para('two'), extra: [{ name: 'word/header1.xml', data: header }] }), ['start: one', 'start: two']);
  const deleted = '<w:p><w:del w:id="1" w:author="a"><w:r><w:br w:type="page"/></w:r></w:del></w:p>';
  assert.deepEqual(lines({ body: para('one') + deleted + para('two') }), ['start: one', 'start: two']);
  const box = '<w:p><w:r><w:drawing><wp:inline xmlns:wp="x"><w:txbxContent><w:p><w:r><w:br w:type="page"/><w:t>boxed</w:t></w:r></w:p></w:txbxContent></wp:inline></w:drawing></w:r></w:p>';
  assert.deepEqual(lines({ body: para('one') + box + para('two') }), ['start: one', 'start: two']);
});

test('without any boundary, blocks are under the nearest heading above, or at the start of the document (decision 39)', () => {
  const h = (t: string) => para(t, '<w:outlineLvl w:val="0"/>');
  assert.deepEqual(lines({ body: para('intro') + h('One') + para('a') + h('Two') + para('b') }),
    ['start: intro', 'start: One', 'under One: a', 'under One: Two', 'under Two: b']);
});

test('an edit above the first heading is located at "Start of document"', async () => {
  const file = (t: string) => ({ name: 'a.docx', bytes: buildDocx({ body: para(t) + para('Heading', '<w:outlineLvl w:val="0"/>') }) });
  const outcome = await compareWithUnfinishedReaders(file('The cat sat'), file('The dog sat'));
  assert.equal(outcome.kind === 'result' && formatLocation(outcome.changes[0]!.location), 'Start of document');
});

// ---- Every piece of text is read (decision 46) ----

const W_P = (inner: string) => `<w:p>${inner}</w:p>`;
const R = (t: string) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`;

test('text inside wrappers is read', () => {
  const body = [
    W_P(`<w:hyperlink r:id="x">${R('link')}</w:hyperlink>`),
    `<w:sdt><w:sdtPr><w:alias w:val="hidden"/></w:sdtPr><w:sdtContent>${W_P(R('control'))}</w:sdtContent></w:sdt>`,
    W_P(`<w:smartTag w:element="date">${R('tagged')}</w:smartTag>`),
    W_P(`<w:fldSimple w:instr=" REF x ">${R('result')}</w:fldSimple>`),
    W_P(`<w:ins w:id="1" w:author="a">${R('inserted')}</w:ins>`),
    W_P(`<w:moveTo w:id="2" w:author="a">${R('movedHere')}</w:moveTo>`),
    `<w:customXml w:element="x">${W_P(R('custom'))}</w:customXml>`,
    W_P(`<w:r><mc:AlternateContent><mc:Choice Requires="w14"><w:t>choice</w:t></mc:Choice><mc:Fallback><w:t>fallback</w:t></mc:Fallback></mc:AlternateContent></w:r>`),
    W_P(`<w:futureWrapper>${R('unknown')}</w:futureWrapper>`),
  ].join('');
  assert.deepEqual(read({ body }).map(textOf), ['link', 'control', 'tagged', 'result', 'inserted', 'movedHere', 'custom', 'choice', 'unknown']);
});

test('tracked changes read as accepted: deleted and moved-from text is left out', () => {
  const body = W_P(R('keep ') + '<w:del w:id="1" w:author="a"><w:r><w:delText>gone </w:delText></w:r></w:del>'
    + '<w:moveFrom w:id="2" w:author="a">' + R('movedAway ') + '</w:moveFrom>' + '<w:ins w:id="3" w:author="a">' + R('new') + '</w:ins>');
  assert.deepEqual(read({ body }).map(textOf), ['keep new']);
});

test('only the first mc:Choice is read, never a second one or the fallback', () => {
  const body = W_P('<w:r><mc:AlternateContent><mc:Choice Requires="w14"><w:t>first</w:t></mc:Choice><mc:Choice Requires="w15"><w:t>second</w:t></mc:Choice><mc:Fallback><w:t>old</w:t></mc:Fallback></mc:AlternateContent></w:r>');
  assert.deepEqual(read({ body }).map(textOf), ['first']);
});

test('field codes are never text; results are; PAGE, NUMPAGES and SECTIONPAGES become page fields (decision 56)', () => {
  const complex = (instr: string, result: string) => '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
    + `<w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
    + `${R(result)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  assert.deepEqual(read({ body: W_P(R('See ') + complex('REF _Ref1 \\h', 'Table 2') + R('.')) }).map(textOf), ['See Table 2.']);
  const fields = (body: string) => read({ body }).flatMap((b) => b.inlines.map((i) => (i.kind === 'field' ? `[${i.field}=${i.shown}]` : i.text)).join(''));
  assert.deepEqual(fields(W_P(R('Page ') + complex('PAGE', '3') + R(' of ') + complex('NUMPAGES', '9'))), ['Page [page=3] of [pageCount=9]']);
  assert.deepEqual(fields(W_P(R('Page ') + `<w:fldSimple w:instr=" PAGE ">${R('3')}</w:fldSimple>`)), ['Page [page=3]']);
  assert.deepEqual(fields(W_P(complex('SECTIONPAGES \\* MERGEFORMAT', '4'))), ['[pageCount=4]']);
  // A field nested inside another field's code is part of that code.
  const nested = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> IF </w:instrText></w:r>'
    + complex('DATE', '2026') + '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' + R('yes') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
  assert.deepEqual(read({ body: W_P(nested) }).map(textOf), ['yes']);
});

test('tabs, line breaks and hyphens', () => {
  const body = W_P('<w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t><w:br w:type="textWrapping"/><w:t>d</w:t>'
    + '<w:noBreakHyphen/><w:t>e</w:t><w:softHyphen/><w:t>f</w:t></w:r>');
  assert.deepEqual(read({ body }).map(textOf), ['a\tb\nc\nd-ef']);
});

test('text boxes are not read (decision 52)', () => {
  const body = W_P(R('body ') + '<w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent>'
    + W_P(R('in a box')) + '</w:txbxContent></v:textbox></v:shape></w:pict></w:r>');
  assert.deepEqual(read({ body }).map(textOf), ['body ']);
});

// ---- Proof: no text vanishes ----

/**
 * Every character of every w:t in a main document that should be read, found
 * independently of the reader: all w:t except inside deleted or moved-from
 * text, mc:Fallback, a second mc:Choice, and text boxes (decision 52).
 */
function expectedText(bytes: Uint8Array): string {
  const pkg = openPackage(bytes);
  const out: string[] = [];
  const stack: string[] = [];
  const drops: boolean[] = [];
  const choices: number[] = [];
  let excluded = 0;
  let inT = false;
  const EXCLUDE = new Set(['del', 'moveFrom', 'txbxContent', 'mc:Fallback']);
  parsePart(pkg, 'word/document.xml', {
    open(tag) {
      const name = tag.uri === MC ? `mc:${tag.local}` : isW(tag) ? tag.local : `?${tag.local}`;
      let drop = EXCLUDE.has(name);
      if (name === 'mc:AlternateContent') choices.push(0);
      if (name === 'mc:Choice') {
        const n = choices.length - 1;
        choices[n] = (choices[n] ?? 0) + 1;
        drop = choices[n]! > 1;
      }
      stack.push(name);
      drops.push(drop);
      if (drop) excluded++;
      inT = name === 't';
    },
    close() {
      const name = stack.pop();
      if (drops.pop()) excluded--;
      if (name === 'mc:AlternateContent') choices.pop();
      inT = false;
    },
    text(t) { if (inT && !excluded) out.push(t); },
  });
  return out.join('');
}

/** Everything the reader read: block text and table cells. */
const allText = (story: readonly Block[]) => story.map((b) => (b.kind === 'table' ? tableText(b) : isTextBlock(b) ? textOf(b) : '')).join('\n');

/** How many characters of `expected` (whitespace aside) cannot be found, in order, in `got`. */
export function missingCharacters(expected: string, got: string): number {
  const want = [...expected.replace(/\s+/g, '')];
  const have = [...got.replace(/\s+/g, '')];
  let j = 0;
  let missing = 0;
  for (const ch of want) {
    const k = have.indexOf(ch, j);
    if (k < 0) missing++;
    else j = k + 1;
  }
  return missing;
}

test('the proof check itself catches a reader that drops text', () => {
  assert.equal(missingCharacters('The cat sat. On the mat.', 'The cat sat. On the mat.'), 0);
  assert.ok(missingCharacters('The cat sat. On the mat.', 'The cat sat.') > 0);
  assert.ok(missingCharacters('linked words', 'words') > 0);
});

test('every character of every answer-key Word file is in what the reader reads', () => {
  const pairs = new URL('../../../../../answer-key/pairs/', import.meta.url);
  let files = 0;
  for (const id of readdirSync(pairs).filter((d) => d.startsWith('docx-')).sort()) {
    for (const side of ['old', 'new']) {
      const bytes = new Uint8Array(readFileSync(new URL(`${id}/${side}.docx`, pairs)));
      const got = allText(readDocx(bytes, 'x.docx').story);
      const want = expectedText(bytes);
      assert.ok(want.length > 0);
      assert.equal(missingCharacters(want, got), 0, `${id}/${side}.docx lost text`);
      files++;
    }
  }
  assert.ok(files >= 20, `only ${files} files checked`);
});

test('every character survives every wrapper Word uses', () => {
  const body = [
    W_P(`<w:hyperlink r:id="x"><w:smartTag w:element="y">${R('deep link')}</w:smartTag></w:hyperlink>`),
    `<w:sdt><w:sdtContent><w:customXml w:element="z">${W_P(`<w:ins w:id="1" w:author="a">${R('inside everything')}</w:ins>`)}</w:customXml></w:sdtContent></w:sdt>`,
    W_P(`<w:moveTo w:id="2" w:author="a"><w:fldSimple w:instr=" REF a ">${R('moved field')}</w:fldSimple></w:moveTo>`),
    `<w:tbl><w:tr><w:tc>${W_P(R('cell text'))}</w:tc></w:tr></w:tbl>`,
    W_P(`<w:r><mc:AlternateContent><mc:Choice Requires="w14"><w:t>chosen</w:t></mc:Choice><mc:Fallback><w:t>fallen</w:t></mc:Fallback></mc:AlternateContent></w:r>`),
  ].join('');
  const bytes = buildDocx({ body });
  const got = allText(readDocx(bytes, 'x.docx').story);
  assert.equal(missingCharacters(expectedText(bytes), got), 0);
  assert.ok(!got.includes('fallen'));
});
