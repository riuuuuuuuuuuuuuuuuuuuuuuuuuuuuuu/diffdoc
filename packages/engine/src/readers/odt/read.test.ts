// The ODT reader (Stage 13 Part C): the shared language it gives, what it never reads, and the
// limits it enforces. Every file is built by the test itself (fixture.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readOdt } from './read.ts';
import { buildOdt, ODT_TYPE } from './fixture.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { isTextBlock } from '../../compare/text.ts';

const png = async (r: number, w = 60, h = 40) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 90, b: 30 } } }).png().toBuffer());
const textOf = (inlines: readonly { kind: string; text?: string; shown?: string }[]) => inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
const storyText = (doc: ReturnType<typeof readOdt>) => doc.story.filter(isTextBlock).map((b) => textOf(b.inlines));
const outcome = (run: () => unknown) => {
  try { run(); return 'read'; } catch (error) { return error instanceof Error ? error.message : String(error); }
};

test('headings, paragraphs, runs with formats, lists and tables are read into the Word reader\'s shared language', () => {
  const doc = readOdt(buildOdt({
    contentStyles: '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold" fo:color="#FF0000" fo:font-size="14pt" style:font-name="Arial"/></style:style>'
      + '<style:style style:name="T2" style:family="text"><style:text-properties fo:font-style="italic" style:text-underline-style="solid"/></style:style>'
      + '<style:style style:name="L1" style:family="list"><text:list-style style:name="L1"/></style:style>',
    body: '<text:h text:outline-level="1">Heading one</text:h>'
      + '<text:h text:outline-level="3">Heading three</text:h>'
      + '<text:p>Hello <text:span text:style-name="T1">bold</text:span> and <text:span text:style-name="T2">italic</text:span> words.</text:p>'
      + '<text:list text:style-name="L1"><text:list-item><text:p>Item one</text:p>'
      + '<text:list><text:list-item><text:p>Nested item</text:p></text:list-item></text:list></text:list-item></text:list>'
      + '<table:table table:name="Table1"><table:table-column/>'
      + '<table:table-row><table:table-cell><text:p>Q1</text:p></table:table-cell><table:table-cell><text:p>1,100</text:p></table:table-cell></table:table-row>'
      + '<table:table-row><table:table-cell><text:p>Q2</text:p></table:table-cell><table:covered-table-cell/></table:table-row>'
      + '</table:table>'
      + '<text:p>A tab<text:tab/>a break<text:line-break/>two<text:s text:c="2"/>spaces</text:p>',
  }), 'a.odt');
  assert.deepEqual(doc.story.map((b) => b.kind), ['heading', 'heading', 'paragraph', 'listItem', 'listItem', 'table', 'paragraph']);
  const one = doc.story[0]!;
  const three = doc.story[1]!;
  const para = doc.story[2]!;
  const item = doc.story[3]!;
  const nested = doc.story[4]!;
  const table = doc.story[5]!;
  const last = doc.story[6]!;
  assert.equal(one.kind === 'heading' ? one.level : 0, 1);
  assert.equal(three.kind === 'heading' ? three.level : 0, 3);
  // A heading without an outline level is level 1, as ODF says.
  const plain = readOdt(buildOdt({ body: '<text:h>Title</text:h>' }), 'a.odt').story[0]!;
  assert.equal(plain.kind === 'heading' ? plain.level : 0, 1);
  assert.deepEqual(para.kind === 'paragraph' ? para.inlines.map((i) => (i.kind === 'text' ? [i.text, i.format] : i)) : [], [
    ['Hello ', { bold: false, italic: false, underline: false }],
    ['bold', { bold: true, italic: false, underline: false, colour: '#FF0000', size: 14, font: 'Arial' }],
    [' and ', { bold: false, italic: false, underline: false }],
    ['italic', { bold: false, italic: true, underline: true }],
    [' words.', { bold: false, italic: false, underline: false }],
  ]);
  assert.equal(item.kind === 'listItem' ? item.level : -1, 0);
  assert.equal(nested.kind === 'listItem' ? nested.level : -1, 1);
  assert.deepEqual(table.kind === 'table' ? table.rows.map((r) => r.cells.map((c) => textOf(c.inlines))) : [], [['Q1', '1,100'], ['Q2', '']]);
  assert.equal(textOf(last.kind === 'paragraph' ? last.inlines : []), 'A tab\ta break\ntwo  spaces');
  // No page boundary in this file, so every block sits under the nearest heading above it.
  assert.deepEqual(doc.story.map((b) => b.placement), [
    {}, { underHeading: 'Heading one' }, { underHeading: 'Heading three' }, { underHeading: 'Heading three' },
    { underHeading: 'Heading three' }, { underHeading: 'Heading three' }, { underHeading: 'Heading three' },
  ]);
  assert.equal(doc.details.format, 'odt');
  assert.equal(doc.details.pageCount, undefined);
});

test('a list level that is numbered is ordered, and a bullet is not', () => {
  const styles = '<text:list-style style:name="N"><text:list-level-style-number text:level="1"/></text:list-style>'
    + '<text:list-style style:name="B"><text:list-level-style-bullet text:level="1" text:bullet-char="•"/></text:list-style>';
  const doc = readOdt(buildOdt({
    contentStyles: styles,
    body: '<text:list text:style-name="N"><text:list-item><text:p>One</text:p></text:list-item></text:list>'
      + '<text:list text:style-name="B"><text:list-item><text:p>Two</text:p></text:list-item></text:list>'
      + '<text:list><text:list-item><text:p>Three</text:p></text:list-item></text:list>',
  }), 'a.odt');
  assert.deepEqual(doc.story.map((b) => (b.kind === 'listItem' ? b.ordered : undefined)), [true, false, false]);
});

test('headers and footers are read apart from the body, with their variant and their section', () => {
  const doc = readOdt(buildOdt({
    masterStyles: '<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm"/></style:page-layout>'
      + '<style:master-page style:name="Standard" style:page-layout-name="pm1">'
      + '<style:header><text:p>Acme Corp | Draft</text:p></style:header>'
      + '<style:header-left><text:p>Acme Corp | Left</text:p></style:header-left>'
      + '<style:footer><text:p>Page <text:page-number>1</text:page-number> of <text:page-count>3</text:page-count></text:p></style:footer>'
      + '</style:master-page>',
    body: '<text:p>Body text</text:p>',
  }), 'a.odt');
  assert.deepEqual(storyText(doc), ['Body text']);
  assert.deepEqual(doc.headers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [
    ['header', 1, 'default', 'Acme Corp | Draft'],
    ['header', 1, 'even', 'Acme Corp | Left'],
  ]);
  assert.deepEqual(doc.footers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [['footer', 1, 'default', 'Page 1 of 3']]);
  // A page field is a field, so its shown number is never compared.
  const field = doc.footers[0]!.inlines.find((i) => i.kind === 'field');
  assert.deepEqual(field, { kind: 'field', field: 'page', shown: '1' });
  assert.equal(doc.footers[0]!.inlines.filter((i) => i.kind === 'field').length, 2);
});

test('every master page the body uses is a section, with its page layout in twips', () => {
  const doc = readOdt(buildOdt({
    styleAutomatic: '<style:style style:name="P2" style:family="paragraph" style:master-page-name="Landscape">'
      + '<style:paragraph-properties fo:break-before="page"/></style:style>',
    masterStyles: '<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="2cm"/></style:page-layout>'
      + '<style:page-layout style:name="pm2"><style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21cm" style:print-orientation="landscape"/></style:page-layout>'
      + '<style:master-page style:name="Standard" style:page-layout-name="pm1"/>'
      + '<style:master-page style:name="Landscape" style:page-layout-name="pm2"/>',
    body: '<text:p>First page</text:p><text:p text:style-name="P2">Second page</text:p>',
  }), 'a.odt');
  assert.equal(doc.sections?.length, 2);
  assert.deepEqual(doc.sections?.[0], { width: 11906, height: 16838, orient: 'portrait', marginTop: 1134, marginRight: undefined, marginBottom: undefined, marginLeft: undefined });
  assert.deepEqual(doc.sections?.[1], { width: 16838, height: 11906, orient: 'landscape', marginTop: undefined, marginRight: undefined, marginBottom: undefined, marginLeft: undefined });
  // A new master page starts a page, so the pages are known and the blocks are placed on them.
  assert.equal(doc.details.pageCount, 2);
  assert.deepEqual(doc.story.map((b) => b.placement.page), [1, 2]);
});

test('page breaks make the pages known, and a file with none has no page count', () => {
  const withBreaks = readOdt(buildOdt({
    contentStyles: '<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>'
      + '<style:style style:name="P2" style:family="paragraph"><style:paragraph-properties fo:break-after="page"/></style:style>',
    body: '<text:p>One</text:p><text:p text:style-name="P1">Two</text:p><text:p text:style-name="P2">Three</text:p><text:p>Four</text:p>',
  }), 'a.odt');
  // One starts page 1; Two breaks before it; Three stays with Two and breaks after it; Four is alone.
  assert.equal(withBreaks.details.pageCount, 3);
  assert.deepEqual(withBreaks.story.map((b) => b.placement.page), [1, 2, 2, 3]);
  // A soft page break the producer laid out is a boundary too.
  const soft = readOdt(buildOdt({ body: '<text:p>One<text:soft-page-break/>Two</text:p>' }), 'a.odt');
  assert.equal(soft.details.pageCount, 2);
  const none = readOdt(buildOdt({ body: '<text:p>One</text:p><text:p>Two</text:p>' }), 'a.odt');
  assert.equal(none.details.pageCount, undefined);
  assert.deepEqual(none.story.map((b) => b.placement), [{}, {}]);
});

test('the properties come from meta.xml, and the dates are never read', () => {
  const doc = readOdt(buildOdt({
    meta: '<dc:title>Visitor centre plan</dc:title><dc:subject>Plan</dc:subject><dc:creator>Ann Lee</dc:creator>'
      + '<dc:description>A plan</dc:description><meta:keyword>visitor</meta:keyword><meta:keyword>centre</meta:keyword>'
      + '<meta:creation-date>2026-12-08T00:00:00Z</meta:creation-date><meta:generator>probe</meta:generator>'
      + '<dc:date>2026-12-08T00:00:00Z</dc:date>',
  }), 'a.odt');
  assert.deepEqual(doc.properties, {
    title: 'Visitor centre plan', subject: 'Plan', author: 'Ann Lee', description: 'A plan', keywords: 'visitor, centre',
  });
});

test('the stored page count is meta:document-statistic\'s meta:page-count, and the limit takes the larger of it and the counted pages', () => {
  const statistic = (pages: number) => `<meta:document-statistic meta:page-count="${pages}" meta:paragraph-count="2"/>`;
  // The file's own count is kept when the document has no boundary to count.
  assert.equal(readOdt(buildOdt({ meta: statistic(5) }), 'a.odt').details.pageCount, 5);
  // A count that is only in the file is not a page boundary: the blocks still sit under a heading.
  const stored = readOdt(buildOdt({ meta: statistic(5), body: '<text:h>Title</text:h><text:p>Body</text:p>' }), 'a.odt');
  assert.deepEqual(stored.story[1]!.placement, { underHeading: 'Title' });
  // The larger of the two: the file says 2, the document's own breaks say 3.
  const larger = readOdt(buildOdt({
    meta: statistic(2),
    contentStyles: '<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>',
    body: '<text:p>One</text:p><text:p text:style-name="P1">Two</text:p><text:p text:style-name="P1">Three</text:p>',
  }), 'a.odt');
  assert.equal(larger.details.pageCount, 3);
  // Over the limit, by either count, the file is refused with the ODT message (the owner's
  // answer of 2026-12-12, 13.20).
  assert.equal(outcome(() => readOdt(buildOdt({ meta: statistic(LIMITS.documentPages + 1) }), 'a.odt')), MESSAGES.tooManyPagesOdt(LIMITS.documentPages + 1));
  // 301 paragraphs that each break before themselves are 301 pages.
  const page = '<text:p text:style-name="P1">Page</text:p>';
  const breaks = (pages: number) => buildOdt({
    contentStyles: '<style:style style:name="P1" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>',
    body: page.repeat(pages),
  });
  assert.equal(outcome(() => readOdt(breaks(LIMITS.documentPages + 1), 'a.odt')), MESSAGES.tooManyPagesOdt(LIMITS.documentPages + 1));
  // Exactly at the limit is read, by either count.
  assert.equal(outcome(() => readOdt(buildOdt({ meta: statistic(LIMITS.documentPages) }), 'a.odt')), 'read');
  assert.equal(readOdt(breaks(LIMITS.documentPages), 'a.odt').details.pageCount, LIMITS.documentPages);
});

test('a picture is read as a picture with its display size, and its bytes are never text', async () => {
  const data = await png(10);
  const doc = readOdt(buildOdt({
    pictures: [{ name: 'pic.png', data }],
    body: '<text:p>Before</text:p>'
      + '<text:p><draw:frame draw:name="Picture 1" text:anchor-type="as-char" svg:width="4cm" svg:height="2cm">'
      + '<draw:image xlink:href="Pictures/pic.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>'
      + '<text:p>After</text:p>',
  }), 'a.odt');
  assert.deepEqual(storyText(doc), ['Before', 'After']);
  const image = doc.story.find((b) => b.kind === 'image');
  assert.ok(image && image.kind === 'image');
  assert.equal(image.mediaType, 'image/png');
  assert.equal(image.formatName, 'PNG');
  assert.equal(image.bytes.length, data.length);
  assert.deepEqual(image.displaySize, { width: 4 * 72 / 2.54, height: 2 * 72 / 2.54 });
  // A picture in a table cell is located at its row, as in a Word file.
  const inTable = readOdt(buildOdt({
    pictures: [{ name: 'pic.png', data }],
    body: '<table:table><table:table-row><table:table-cell><text:p><draw:frame svg:width="1cm" svg:height="1cm">'
      + '<draw:image xlink:href="Pictures/pic.png"/></draw:frame></text:p></table:table-cell></table:table-row></table:table>',
  }), 'a.odt');
  const cellImage = inTable.story.find((b) => b.kind === 'image');
  assert.deepEqual(cellImage?.kind === 'image' && cellImage.placement, { tableRow: { table: 1, row: 1 } });
});

test('a picture\'s own bytes inside the XML, a text box, an embedded object, a note and an annotation are never text', async () => {
  const data = await png(10);
  const base64 = Buffer.from(data).toString('base64');
  const doc = readOdt(buildOdt({
    pictures: [{ name: 'pic.png', data }],
    body: '<text:p>Kept</text:p>'
      + '<text:p><draw:frame svg:width="2cm" svg:height="1cm"><draw:image xlink:href="Pictures/pic.png"/>'
      + '<draw:text-box><text:p>Text box words</text:p></draw:text-box></draw:frame></text:p>'
      + '<text:p><draw:frame svg:width="2cm" svg:height="1cm">Words written straight into a frame</draw:frame></text:p>'
      + '<text:p><draw:frame><draw:image><office:binary-data>' + base64 + '</office:binary-data></draw:image></draw:frame></text:p>'
      + '<text:p><draw:frame><draw:object xlink:href="Object 1/content.xml"/><draw:text-box><text:p>Object words</text:p></draw:text-box></draw:frame></text:p>'
      + '<text:p>A note<text:note text:note-class="footnote"><text:note-citation>1</text:note-citation><text:note-body><text:p>Note words</text:p></text:note-body></text:note></text:p>'
      + '<text:p>A comment<office:annotation><text:p>Comment words</text:p></office:annotation></text:p>',
    extra: [{ name: 'Object 1/content.xml', data: '<office:document-content/>' }],
  }), 'a.odt');
  const text = storyText(doc).join(' | ');
  assert.deepEqual(storyText(doc), ['Kept', 'A note', 'A comment']);
  assert.ok(!text.includes('Text box words') && !text.includes('Object words') && !text.includes('Note words') && !text.includes('Comment words'));
  assert.ok(!text.includes(base64.slice(0, 40)));
  // One picture (the part), no picture for the object and none for the inline bytes.
  assert.equal(doc.story.filter((b) => b.kind === 'image').length, 1);
  // A note or an annotation with text is what the file has that is not compared.
  assert.deepEqual(doc.notCompared, ['notes']);
});

test('the reader reads only the parts it names: a script part and an object\'s sub-document are never unpacked', async () => {
  const data = await png(10);
  const parts: string[] = [];
  const doc = readOdt(buildOdt({
    pictures: [{ name: 'pic.png', data }],
    body: '<text:p>Hello</text:p><text:p><draw:frame svg:width="1cm" svg:height="1cm"><draw:image xlink:href="Pictures/pic.png"/></draw:frame></text:p>'
      + '<text:p><draw:frame><draw:object xlink:href="Object 1/content.xml"/></draw:frame></text:p>',
    extra: [
      { name: 'Scripts/macro.py', data: 'import os\nos.makedirs("/tmp/diffdoc-odt-marker", exist_ok=True)\n' },
      { name: 'Basic/Standard/Module1.xml', data: '<script:module xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0"/>' },
      { name: 'Object 1/content.xml', data: '<office:document-content/>' },
    ],
  }), 'a.odt', (part) => parts.push(part));
  // The manifest is the package's index, so it is read first (Stage 13 Part F: it says whether
  // any part is encrypted); no script part and no object's sub-document is ever unpacked.
  assert.deepEqual(parts, ['META-INF/manifest.xml', 'mimetype', 'styles.xml', 'content.xml', 'meta.xml', 'Pictures/pic.png']);
  assert.deepEqual(storyText(doc), ['Hello']);
  // A picture part is read once, however many frames point at it.
  const twice: string[] = [];
  readOdt(buildOdt({
    pictures: [{ name: 'pic.png', data }],
    body: '<text:p><draw:frame><draw:image xlink:href="Pictures/pic.png"/></draw:frame></text:p>'
      + '<text:p><draw:frame><draw:image xlink:href="Pictures/pic.png"/></draw:frame></text:p>',
  }), 'a.odt', (part) => twice.push(part));
  assert.deepEqual(twice, ['META-INF/manifest.xml', 'mimetype', 'styles.xml', 'content.xml', 'meta.xml', 'Pictures/pic.png']);
});

test('a link outside the file is never fetched: its text stands in for its bytes', () => {
  const doc = readOdt(buildOdt({
    body: '<text:p><draw:frame svg:width="1cm" svg:height="1cm"><draw:image xlink:href="https://example.com/pic.png" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>',
  }), 'a.odt');
  const image = doc.story.find((b) => b.kind === 'image');
  assert.ok(image && image.kind === 'image');
  assert.equal(image.mediaType, 'text/uri-list');
  assert.equal(image.formatName, 'link');
  assert.equal(new TextDecoder().decode(image.bytes), 'https://example.com/pic.png');
});

test('a package that is not an OpenDocument Text file is damaged', () => {
  assert.equal(outcome(() => readOdt(buildOdt({ mimetype: 'application/vnd.oasis.opendocument.spreadsheet' }), 'a.odt')), MESSAGES.damaged);
  // Bytes that are not a zip at all.
  assert.equal(outcome(() => readOdt(new Uint8Array([1, 2, 3]), 'a.odt')), MESSAGES.damaged);
  // A content.xml with no body is an empty document, as a Word file with an empty body is.
  const empty = readOdt(buildOdt({
    contentXml: '<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>',
  }), 'a.odt');
  assert.deepEqual(empty.story, []);
});

test('the zip limits refuse a zip bomb and a zip with too many entries', () => {
  // A part that declares far more unpacked bytes than the limit.
  assert.equal(outcome(() => readOdt(buildOdt({ declaredSize: LIMITS.zipUnpackedBytes + 1 }), 'a.odt')), MESSAGES.unsafe);
  // More entries than the limit: every extra part is one byte long, and the five usual parts
  // are the mimetype, the manifest, content.xml, styles.xml and meta.xml.
  const many = Array.from({ length: LIMITS.zipEntries }, (_, k) => ({ name: `e${k}.txt`, data: 'x' }));
  assert.equal(outcome(() => readOdt(buildOdt({ extra: many }), 'a.odt')), MESSAGES.unsafe);
  // At the limit it is read.
  const atLimit = Array.from({ length: LIMITS.zipEntries - 5 }, (_, k) => ({ name: `e${k}.txt`, data: 'x' }));
  assert.equal(outcome(() => readOdt(buildOdt({ extra: atLimit }), 'a.odt')), 'read');
});

test('a DOCTYPE in content.xml and XML nested deeper than the limit are refused as unsafe', () => {
  const doctype = '<?xml version="1.0"?><!DOCTYPE office:document-content [<!ENTITY a "aa">]>'
    + `<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">`
    + '<office:body><office:text><text:p>&a;</text:p></office:text></office:body></office:document-content>';
  assert.equal(outcome(() => readOdt(buildOdt({ contentXml: doctype }), 'a.odt')), MESSAGES.unsafe);
  const deep = (levels: number) => '<text:p>' + '<text:span>'.repeat(levels) + 'deep' + '</text:span>'.repeat(levels) + '</text:p>';
  assert.equal(outcome(() => readOdt(buildOdt({ body: deep(LIMITS.xmlMaxDepth) }), 'a.odt')), MESSAGES.unsafe);
  assert.equal(outcome(() => readOdt(buildOdt({ body: deep(LIMITS.xmlMaxDepth - 8) }), 'a.odt')), 'read');
});

test('a file with no styles part is read: no headers, no footers and no section', () => {
  const doc = readOdt(buildOdt({ noStyles: true, body: '<text:p>Hello</text:p>' }), 'a.odt');
  assert.deepEqual(storyText(doc), ['Hello']);
  assert.deepEqual(doc.headers, []);
  assert.deepEqual(doc.footers, []);
  assert.deepEqual(doc.sections, []);
});

test('the mimetype part of the package this reader opens is the OpenDocument Text type', () => {
  assert.equal(readOdt(buildOdt(), 'a.odt').details.format, 'odt');
  assert.equal(ODT_TYPE, 'application/vnd.oasis.opendocument.text');
});

test('an encrypted package is refused with the ODT password message, before any part but the manifest is read (Stage 13 Part F, 13.20)', () => {
  const manifest = (entry: string) => '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
    + entry + '</manifest:manifest>';
  const encrypted = manifest('<manifest:file-entry manifest:full-path="content.xml">'
    + '<manifest:encryption-data manifest:checksum-type="SHA1" manifest:checksum="0c9b2e5f" manifest:algorithm-name="http://www.w3.org/2001/04/xmlenc#aes256-cbc"/>'
    + '<manifest:key-derivation manifest:key-derivation-name="PBKDF2" manifest:iteration-count="100000" manifest:salt="c2FsdA=="/></manifest:file-entry>');
  const parts: string[] = [];
  // The manifest is the only part unpacked: the mimetype part, the styles, the content, the
  // properties and the pictures are never read.
  assert.equal(outcome(() => readOdt(buildOdt({ manifestXml: encrypted }), 'a.odt', (part) => parts.push(part))), MESSAGES.passwordProtectedOdt);
  assert.deepEqual(parts, ['META-INF/manifest.xml']);
  // A manifest that marks any other part as encrypted refuses the file the same way.
  for (const path of ['styles.xml', 'meta.xml', 'Pictures/pic.png', '/']) {
    const other = manifest(`<manifest:file-entry manifest:full-path="${path}"><manifest:encryption-data manifest:checksum="x"/></manifest:file-entry>`);
    assert.equal(outcome(() => readOdt(buildOdt({ manifestXml: other }), 'a.odt')), MESSAGES.passwordProtectedOdt, path);
  }
  // A manifest with no encryption-data is an ordinary package: it is read.
  const plain = manifest('<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>');
  assert.equal(outcome(() => readOdt(buildOdt({ manifestXml: plain }), 'a.odt')), 'read');
  // An element of another namespace that happens to be called encryption-data is not the ODF one.
  const foreign = manifest('<manifest:file-entry manifest:full-path="content.xml"><other:encryption-data xmlns:other="urn:example"/></manifest:file-entry>');
  assert.equal(outcome(() => readOdt(buildOdt({ manifestXml: foreign }), 'a.odt')), 'read');
});
