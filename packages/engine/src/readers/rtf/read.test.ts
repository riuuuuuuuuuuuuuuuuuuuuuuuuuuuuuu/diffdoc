// The RTF reader (Stage 13 Part D): the shared language it gives, what it never reads, the code
// pages, and the limits it enforces. Every file is built by the test itself (fixture.ts).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readRtf } from './read.ts';
import { buildRtf, binRtf, deepRtf, latin1Bytes, probeRtf, DEFAULT_DECLARATIONS, PROBE_PNG_HEX } from './fixture.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { isTextBlock } from '../../compare/text.ts';
import { detectFormat, rtfDepthWithinLimit } from '../../intake/detect.ts';
import { CODE_PAGE_LABELS, decoderFor } from './codePages.ts';

const png = async (r: number, w = 60, h = 40) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 90, b: 30 } } }).png().toBuffer());
const textOf = (inlines: readonly { kind: string; text?: string; shown?: string }[]) => inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
const storyText = (doc: ReturnType<typeof readRtf>) => doc.story.filter(isTextBlock).map((b) => textOf(b.inlines));
const outcome = (run: () => unknown) => {
  try { run(); return 'read'; } catch (error) { return error instanceof Error ? error.message : String(error); }
};
const ms = (run: () => unknown) => {
  const started = performance.now();
  const answer = outcome(run);
  return { answer, time: performance.now() - started };
};

test('headings, paragraphs, runs with formats, lists and tables are read into the Word reader\'s shared language', () => {
  const doc = readRtf(buildRtf({
    declarations: DEFAULT_DECLARATIONS
      + '\r\n{\\*\\listtable{\\list\\listtemplateid1\\listid100{\\listlevel\\levelnfc23\\leveljc0}{\\listlevel\\levelnfc0\\leveljc0}}}'
      + '\r\n{\\*\\listoverridetable{\\listoverride\\listid100\\ls1}}',
    body: [
      '\\pard\\plain\\s1\\b\\fs32 Heading one\\par',
      '\\pard\\plain\\outlinelevel2 Heading three\\par',
      '\\pard\\plain Hello \\b bold\\b0  and \\i italic\\i0  words.\\par',
      '\\pard\\plain{\\pntext\\bullet}Item one\\par',
      '\\pard\\plain\\ls1\\ilvl0 One\\par',
      '\\pard\\plain\\ls1\\ilvl1 Nested\\par',
      '\\pard\\plain\\trowd\\cellx2000\\cellx4000\\intbl Q1\\cell 1,100\\cell\\row',
      '\\pard\\plain\\trowd\\cellx2000\\cellx4000\\intbl Q2\\cell\\cell\\row',
      '\\pard\\plain A tab\\tab a break\\line two  spaces\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(doc.story.map((b) => b.kind), ['heading', 'heading', 'paragraph', 'listItem', 'listItem', 'listItem', 'table', 'paragraph']);
  const one = doc.story[0]!;
  const three = doc.story[1]!;
  const para = doc.story[2]!;
  const item = doc.story[3]!;
  const first = doc.story[4]!;
  const nested = doc.story[5]!;
  const table = doc.story[6]!;
  const last = doc.story[7]!;
  assert.equal(one.kind === 'heading' ? one.level : 0, 1);
  assert.equal(three.kind === 'heading' ? three.level : 0, 3);
  // A style named "Heading N" is a heading of that level, as a Word file's built-in style is.
  const named = readRtf(buildRtf({
    declarations: '{\\stylesheet{\\s0\\ql Normal;}{\\s2\\ql Heading 2;}}',
    body: '\\pard\\plain\\s2 Title\\par',
  }), 'a.rtf').story[0]!;
  assert.equal(named.kind === 'heading' ? named.level : 0, 2);
  assert.deepEqual(para.kind === 'paragraph' ? para.inlines.map((i) => (i.kind === 'text' ? [i.text, i.format] : i)) : [], [
    ['Hello ', { bold: false, italic: false, underline: false, font: 'Arial' }],
    ['bold', { bold: true, italic: false, underline: false, font: 'Arial' }],
    [' and ', { bold: false, italic: false, underline: false, font: 'Arial' }],
    ['italic', { bold: false, italic: true, underline: false, font: 'Arial' }],
    [' words.', { bold: false, italic: false, underline: false, font: 'Arial' }],
  ]);
  // The old bullet is a list item that is not numbered; the list table says which levels are.
  assert.deepEqual([item, first, nested].map((b) => (b.kind === 'listItem' ? [b.level, b.ordered] : undefined)), [[0, false], [0, false], [1, true]]);
  assert.deepEqual(table.kind === 'table' ? table.rows.map((r) => r.cells.map((c) => textOf(c.inlines))) : [], [['Q1', '1,100'], ['Q2', '']]);
  assert.equal(textOf(last.kind === 'paragraph' ? last.inlines : []), 'A tab\ta break\ntwo  spaces');
  // No page boundary in this file, so every block sits under the nearest heading above it.
  assert.deepEqual(doc.story.map((b) => b.placement), [
    {}, { underHeading: 'Heading one' }, { underHeading: 'Heading three' }, { underHeading: 'Heading three' },
    { underHeading: 'Heading three' }, { underHeading: 'Heading three' }, { underHeading: 'Heading three' }, { underHeading: 'Heading three' },
  ]);
  assert.equal(doc.details.format, 'rtf');
  assert.equal(doc.details.pageCount, undefined);
});

test('a character format is a run: colour, size, font and underline come from the font and colour tables', () => {
  const doc = readRtf(buildRtf({
    body: [
      '\\pard\\plain\\f1\\fs28\\cf2\\ul Coloured and underlined\\ulnone\\par',
      '\\pard\\plain\\plain Plain again\\par',
      '\\pard\\plain{\\b Group bold} outside\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  const [first, second, third] = doc.story;
  assert.deepEqual(first?.kind === 'paragraph' ? first.inlines.map((i) => (i.kind === 'text' ? i.format : i)) : [], [
    { bold: false, italic: false, underline: true, font: 'Times New Roman', size: 14, colour: '#FF0000' },
  ]);
  assert.deepEqual(second?.kind === 'paragraph' ? second.inlines.map((i) => (i.kind === 'text' ? i.format : i)) : [], [
    { bold: false, italic: false, underline: false, font: 'Arial' },
  ]);
  assert.deepEqual(third?.kind === 'paragraph' ? third.inlines.map((i) => (i.kind === 'text' ? i.text : i)) : [], ['Group bold', ' outside']);
  assert.equal(third?.kind === 'paragraph' && third.inlines[0]?.kind === 'text' ? third.inlines[0].format.bold : false, true);
});

test('headers and footers are read apart from the body, with their variant and their section', () => {
  const doc = readRtf(buildRtf({
    head: '\\ansi\\ansicpg1252\\deff0\\facingp',
    body: [
      '\\sectd\\titlepg',
      '{\\header \\pard\\plain Acme Corp | Draft\\par}',
      '{\\headerl \\pard\\plain Acme Corp | Left\\par}',
      '{\\headerf \\pard\\plain Acme Corp | First\\par}',
      '{\\footer \\pard\\plain Page {\\field{\\*\\fldinst { PAGE }}{\\fldrslt {1}}}\\par}',
      '\\pard\\plain Body text\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(storyText(doc), ['Body text']);
  assert.deepEqual(doc.headers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [
    ['header', 1, 'default', 'Acme Corp | Draft'],
    ['header', 1, 'first', 'Acme Corp | First'],
    ['header', 1, 'even', 'Acme Corp | Left'],
  ]);
  assert.deepEqual(doc.footers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [['footer', 1, 'default', 'Page 1']]);
  // A page field is a field, so its shown number is never compared.
  const field = doc.footers[0]!.inlines.find((i) => i.kind === 'field');
  assert.deepEqual(field, { kind: 'field', field: 'page', shown: '1' });
  // A band of a kind the section does not use is not read: no \titlepg, no first page header.
  const noTitle = readRtf(buildRtf({ body: '{\\headerf \\pard\\plain First\\par}\\pard\\plain Body\\par' }), 'a.rtf');
  assert.deepEqual(noTitle.headers, []);
  // A section with no band of its own uses the previous section's (the Word reader's rule).
  const second = readRtf(buildRtf({
    body: [
      '{\\header \\pard\\plain Acme\\par}',
      '\\pard\\plain One\\par',
      '\\sect\\sectd',
      '\\pard\\plain Two\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(second.headers.map((h) => [h.section, textOf(h.inlines)]), [[1, 'Acme'], [2, 'Acme']]);
});

test('every section is a section, with its page layout in twips', () => {
  const doc = readRtf(buildRtf({
    head: '\\ansi\\ansicpg1252\\deff0\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440',
    body: [
      '\\pard\\plain First page\\par',
      '\\sect\\sectd\\pgwsxn15840\\pghsxn12240\\lndscpsxn1\\marglsxn1800',
      '\\pard\\plain Second page\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.equal(doc.sections?.length, 2);
  assert.deepEqual(doc.sections?.[0], { width: 11906, height: 16838, orient: undefined, marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440 });
  // The second section says its own size and orientation; the margins it does not say are the document's.
  assert.deepEqual(doc.sections?.[1], { width: 15840, height: 12240, orient: 'landscape', marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1800 });
  // A section break starts a page, so the pages are known and the blocks are placed on them.
  assert.equal(doc.details.pageCount, 2);
  assert.deepEqual(doc.story.map((b) => b.placement.page), [1, 2]);
  // A section that says \sbknone continues on the same page.
  const continuous = readRtf(buildRtf({
    body: '\\pard\\plain One\\par\\sect\\sectd\\sbknone\\pard\\plain Two\\par',
  }), 'a.rtf');
  assert.equal(continuous.details.pageCount, undefined);
  assert.deepEqual(continuous.story.map((b) => b.placement), [{}, {}]);
});

test('page breaks make the pages known, and a file with none has no page count', () => {
  const withBreaks = readRtf(buildRtf({
    body: [
      '\\pard\\plain One\\par',
      '\\pard\\plain\\pagebb Two\\par',
      '\\pard\\plain Three\\page\\par',
      '\\pard\\plain Four\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  // One starts page 1; Two breaks before it; Three stays with Two and breaks after it; Four is alone.
  assert.equal(withBreaks.details.pageCount, 3);
  assert.deepEqual(withBreaks.story.map((b) => b.placement.page), [1, 2, 2, 3]);
  const none = readRtf(buildRtf({ body: '\\pard\\plain One\\par\\pard\\plain Two\\par' }), 'a.rtf');
  assert.equal(none.details.pageCount, undefined);
  assert.deepEqual(none.story.map((b) => b.placement), [{}, {}]);
});

test('the properties come from \\info, and the dates are never read', () => {
  const doc = readRtf(buildRtf({
    body: [
      '{\\info{\\title Visitor centre plan}{\\subject Plan}{\\author Ann Lee}{\\keywords visitor, centre}'
        + '{\\doccomm A plan}{\\category Reports}{\\company Acme}{\\creatim\\yr2026\\mo12\\dy8\\hr0\\min0}{\\nofpages3}}',
      '\\pard\\plain Hello\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(doc.properties, {
    title: 'Visitor centre plan', subject: 'Plan', author: 'Ann Lee', keywords: 'visitor, centre',
    description: 'A plan', category: 'Reports',
  });
});

test('the stored page count is \\info\'s \\nofpages, and the limit takes the larger of it and the counted pages', () => {
  const info = (pages: number) => `{\\info{\\nofpages${pages}}}`;
  // The file's own count is kept when the document has no boundary to count.
  assert.equal(readRtf(buildRtf({ body: `${info(5)}\\pard\\plain Hello\\par` }), 'a.rtf').details.pageCount, 5);
  // A count that is only in the file is not a page boundary: the blocks still sit under a heading.
  const stored = readRtf(buildRtf({ body: `${info(5)}\\pard\\plain\\s1 Title\\par\\pard\\plain Body\\par` }), 'a.rtf');
  assert.deepEqual(stored.story[1]!.placement, { underHeading: 'Title' });
  // The larger of the two: the file says 2, the document's own breaks say 3.
  const larger = readRtf(buildRtf({
    body: `${info(2)}\\pard\\plain One\\par\\pard\\plain\\pagebb Two\\par\\pard\\plain\\pagebb Three\\par`,
  }), 'a.rtf');
  assert.equal(larger.details.pageCount, 3);
  // Over the limit, by either count, the file is refused with the RTF message (the owner's
  // answer of 2026-12-12, 13.20).
  assert.equal(outcome(() => readRtf(buildRtf({ body: `${info(LIMITS.documentPages + 1)}\\pard\\plain Hello\\par` }), 'a.rtf')), MESSAGES.tooManyPagesRtf(LIMITS.documentPages + 1));
  // 301 paragraphs that each break before themselves are 301 pages.
  const page = '\\pard\\plain\\pagebb Page\\par';
  const breaks = (pages: number) => buildRtf({ body: page.repeat(pages) });
  assert.equal(outcome(() => readRtf(breaks(LIMITS.documentPages + 1), 'a.rtf')), MESSAGES.tooManyPagesRtf(LIMITS.documentPages + 1));
  // Exactly at the limit is read, by either count.
  assert.equal(outcome(() => readRtf(buildRtf({ body: `${info(LIMITS.documentPages)}\\pard\\plain Hello\\par` }), 'a.rtf')), 'read');
  assert.equal(readRtf(breaks(LIMITS.documentPages), 'a.rtf').details.pageCount, LIMITS.documentPages);
});

test('a picture is read as a picture with its display size, and its bytes are never text', async () => {
  const data = await png(10);
  const hex = Buffer.from(data).toString('hex');
  const doc = readRtf(buildRtf({
    body: [
      '\\pard\\plain Before\\par',
      `\\pard\\plain{\\pict\\pngblip\\picw100\\pich100\\picwgoal1440\\pichgoal720 ${hex}}\\par`,
      '\\pard\\plain After\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(storyText(doc), ['Before', 'After']);
  const image = doc.story.find((b) => b.kind === 'image');
  assert.ok(image && image.kind === 'image');
  assert.equal(image.mediaType, 'image/png');
  assert.equal(image.formatName, 'PNG');
  assert.equal(image.bytes.length, data.length);
  assert.deepEqual(image.displaySize, { width: 72, height: 36 });
  assert.ok(!storyText(doc).join(' ').includes(hex.slice(0, 40)));
  // A picture in a table cell is located at its row, as in a Word file.
  const inTable = readRtf(buildRtf({
    body: `\\pard\\plain\\trowd\\cellx2000\\intbl{\\pict\\pngblip\\picwgoal720\\pichgoal720 ${hex}}\\cell\\row`,
  }), 'a.rtf');
  const cellImage = inTable.story.find((b) => b.kind === 'image');
  assert.deepEqual(cellImage?.kind === 'image' && cellImage.placement, { tableRow: { table: 1, row: 1 } });
  // A picture whose bytes are not a PNG, a JPEG or a WebP is compared by its bytes only.
  const other = readRtf(buildRtf({
    body: '\\pard\\plain{\\pict\\wmetafile8\\picwgoal720\\pichgoal720 0102030405}\\par',
  }), 'a.rtf');
  const emf = other.story.find((b) => b.kind === 'image');
  assert.equal(emf?.kind === 'image' ? emf.mediaType : '', 'application/octet-stream');
  assert.equal(emf?.kind === 'image' ? emf.formatName : '', 'WMF');
  assert.deepEqual(emf?.kind === 'image' ? [...emf.bytes] : [], [1, 2, 3, 4, 5]);
  // A picture over the ceiling refuses the whole file, as it does in a Word file.
  const huge = await sharp({ create: { width: 12000, height: 12000, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
  assert.equal(outcome(() => readRtf(buildRtf({
    body: `\\pard\\plain{\\pict\\pngblip ${Buffer.from(huge).toString('hex')}}\\par`,
  }), 'a.rtf')), MESSAGES.pictureTooLarge(12000 * 12000));
});

test('\\binN data with NUL bytes is read as data, and \\binN outside a picture is never text', async () => {
  const data = await png(10);
  assert.ok(data.includes(0), 'the picture holds NUL bytes');
  const doc = readRtf(binRtf(data), 'bin.rtf');
  assert.deepEqual(storyText(doc), []);
  const image = doc.story.find((b) => b.kind === 'image');
  assert.ok(image && image.kind === 'image');
  assert.equal(image.bytes.length, data.length);
  assert.equal(image.formatName, 'PNG');
  // Raw bytes written straight into the body are dropped: they are data, not words.
  const raw = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0x00]);
  const inBody = readRtf(buildRtf({
    source: (() => {
      const head = latin1Bytes('{\\rtf1\\ansi\\deff0\\pard\\plain Kept\\par\\pard\\plain{\\bin7 ');
      const tail = latin1Bytes('}\\par}');
      const out = new Uint8Array(head.length + raw.length + tail.length);
      out.set(head, 0); out.set(raw, head.length); out.set(tail, head.length + raw.length);
      return out;
    })(),
  }), 'a.rtf');
  assert.deepEqual(storyText(inBody), ['Kept']);
});

test('\\object, \\objdata and a field\'s code never reach the text, and the reader counts what it keeps', () => {
  const seen: string[] = [];
  const doc = readRtf(buildRtf({
    body: [
      '\\pard\\plain Kept\\par',
      '\\pard\\plain{\\object\\objemb{\\*\\objdata 0102030405}}{\\*\\objclass Word.Document.8}{\\*\\objname evil}{\\*\\result Nothing}\\par',
      '\\pard\\plain{\\field{\\*\\fldinst { HYPERLINK "http://example.com/" }}{\\fldrslt {link text}}}\\par',
      '\\pard\\plain{\\*\\madeupdestination words that are never read}\\par',
      '\\pard\\plain{\\bkmkstart bkmk}Bookmarked{\\bkmkend bkmk}\\par',
    ].join('\r\n'),
  }), 'a.rtf', (destination, action) => seen.push(`${destination}:${action}`));
  assert.deepEqual(storyText(doc), ['Kept', 'link text', 'Bookmarked']);
  const text = storyText(doc).join(' | ');
  for (const never of ['http://example.com', 'evil', 'Nothing', '0102030405', 'words that are never read', 'bkmk']) {
    assert.ok(!text.includes(never), never);
  }
  assert.deepEqual(seen, [
    'fonttbl:read', 'colortbl:read', 'stylesheet:read',
    'object:skipped', 'objdata:skipped', 'objclass:skipped', 'objname:skipped', 'result:skipped',
    'field:kept', 'fldinst:skipped', 'fldrslt:kept',
    'madeupdestination:skipped', 'bkmkstart:skipped', 'bkmkend:skipped',
  ]);
  // A footnote, a comment and a text box are never compared, and the result says the file has one.
  const noted = readRtf(buildRtf({
    body: [
      '\\pard\\plain A note{\\footnote\\pard\\plain Note words}\\par',
      '\\pard\\plain A comment{\\*\\annotation\\pard\\plain Comment words}\\par',
      '\\pard\\plain A box{\\shp{\\*\\shpinst{\\shptxt Box words}}}\\par',
    ].join('\r\n'),
  }), 'a.rtf');
  assert.deepEqual(storyText(noted), ['A note', 'A comment', 'A box']);
  assert.deepEqual(noted.notCompared, ['notes']);
});

test('an unbalanced file is damaged, in a measured time', () => {
  const missing = buildRtf({ source: '{\\rtf1\\ansi\\deff0\\pard\\plain Hello\\par' });
  const extra = buildRtf({ source: '{\\rtf1\\ansi\\deff0\\pard\\plain Hello\\par}}' });
  const cut = buildRtf({ source: '{\\rtf1\\ansi\\deff0\\pard\\plain{\\pict\\pngblip\\bin100 ' });
  for (const [label, bytes] of [['a closing brace missing', missing], ['one brace too many', extra], ['a \\binN cut short', cut]] as const) {
    const measured = ms(() => readRtf(bytes, 'a.rtf'));
    assert.equal(measured.answer, MESSAGES.damaged, label);
    assert.ok(measured.time < 5000, `${label}: ${measured.time.toFixed(1)} ms`);
    console.log(`unbalanced (${label}): ${measured.answer} in ${measured.time.toFixed(1)} ms`);
  }
});

test('the nesting limit refuses a 10,000-deep file: the front desk\'s scan first, and the reader\'s own stack', () => {
  const deep = deepRtf(10000);
  assert.equal(deep.length, 40011);
  assert.equal(rtfDepthWithinLimit(deep), false);
  const scanStarted = performance.now();
  const detection = detectFormat(deep, 'deep.rtf');
  const scanTime = performance.now() - scanStarted;
  assert.deepEqual(detection, { supported: false });
  assert.ok(scanTime < 5000);
  console.log(`the front desk's scan of the 10,000-deep file: ${scanTime.toFixed(2)} ms`);
  // The reader never recurses: it keeps its own stack and refuses the same file as unsafe.
  const read = ms(() => readRtf(deep, 'deep.rtf'));
  assert.equal(read.answer, MESSAGES.unsafe);
  assert.ok(read.time < 5000);
  console.log(`the reader's own stack on the 10,000-deep file: ${read.time.toFixed(2)} ms`);
  // A file at the limit is read; one group deeper is refused.
  assert.equal(rtfDepthWithinLimit(deepRtf(LIMITS.rtfMaxDepth - 1)), true);
  assert.equal(rtfDepthWithinLimit(deepRtf(LIMITS.rtfMaxDepth)), false);
  assert.equal(outcome(() => readRtf(deepRtf(LIMITS.rtfMaxDepth - 1), 'a.rtf')), 'read');
  assert.equal(outcome(() => readRtf(deepRtf(LIMITS.rtfMaxDepth), 'a.rtf')), MESSAGES.unsafe);
});

test('the code page the file declares decodes its bytes, and \\uN gives the same text', () => {
  // Windows 1252: \'e9 is e-acute. Written as \u233 with its \uc1 skip character, it is the same word.
  const cp1252 = readRtf(buildRtf({ head: '\\ansi\\ansicpg1252\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf');
  const unicode = readRtf(buildRtf({ head: '\\ansi\\ansicpg1252\\deff0', body: '\\pard\\plain caf\\u233?\\par' }), 'a.rtf');
  assert.deepEqual(storyText(cp1252), ['caf\u00e9']);
  assert.deepEqual(storyText(unicode), ['caf\u00e9']);
  // The skip count is the file's own: \uc2 skips two characters, \uc0 skips none.
  const two = readRtf(buildRtf({ body: '\\pard\\plain\\uc2\\u233\\\'e9\\\'e9\\par' }), 'a.rtf');
  assert.deepEqual(storyText(two), ['\u00e9']);
  const none = readRtf(buildRtf({ body: '\\pard\\plain\\uc0\\u233?\\par' }), 'a.rtf');
  assert.deepEqual(storyText(none), ['\u00e9?']);
  // Windows 1251 is another code page: the same byte is another letter.
  const cp1251 = readRtf(buildRtf({ head: '\\ansi\\ansicpg1251\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf');
  assert.deepEqual(storyText(cp1251), ['caf\u0439']);
  // \ansicpg866 is the DOS Cyrillic code page, whose label in the Encoding Standard is ibm866.
  const cp866 = readRtf(buildRtf({ head: '\\ansi\\ansicpg866\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf');
  assert.deepEqual(storyText(cp866), ['caf\u0449']);
  assert.equal(decoderFor(866, undefined).label, 'ibm866');
  // \mac is Macintosh Roman, \ansi without a code page is Windows 1252.
  assert.deepEqual(storyText(readRtf(buildRtf({ head: '\\mac\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf')), ['caf\u00c8']);
  assert.deepEqual(storyText(readRtf(buildRtf({ head: '\\ansi\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf')), ['caf\u00e9']);
  // A character outside the basic plane is a pair of \uN values.
  const emoji = readRtf(buildRtf({ body: '\\pard\\plain\\u-10179?\\u-8704?\\par' }), 'a.rtf');
  assert.deepEqual(storyText(emoji), ['\u{1f600}']);
  // A code page with neither a TextDecoder label nor one of our two tables is read one byte per
  // character: it is never refused.
  const unknown = readRtf(buildRtf({ head: '\\ansi\\ansicpg855\\deff0', body: '\\pard\\plain caf\\\'e9\\par' }), 'a.rtf');
  assert.deepEqual(storyText(unknown), ['caf\u00e9']);
  assert.equal(decoderFor(855, undefined).supported, false);
  assert.equal(decoderFor(855, undefined).source, 'fallback');
  assert.equal(decoderFor(1252, undefined).label, 'windows-1252');
  assert.equal(decoderFor(1252, undefined).source, 'TextDecoder');
  // Every label the reader asks TextDecoder for is one it knows (Node and the browsers, measured).
  for (const [codePage, label] of Object.entries(CODE_PAGE_LABELS)) {
    assert.equal(decoderFor(Number(codePage), undefined).supported, true, `${codePage} -> ${label}`);
  }
});

test('code pages 437 and 850 are decoded by our own tables, byte for byte', () => {
  // The two expected strings are Python's own codecs, which follow the Unicode Consortium's
  // mapping tables: bytes(range(128, 256)).decode('cp437') and bytes(range(128, 256)).decode('cp850')
  // (the raw output is in review-shots/s13-d-r2/python-code-page-tables.txt). TextDecoder has no
  // label for either code page, so reading them one byte per character gave the wrong text.
  const CP437 =
    'Çüéâäàåç'
    + 'êëèïîìÄÅ'
    + 'ÉæÆôöòûù'
    + 'ÿÖÜ¢£¥₧ƒ'
    + 'áíóúñÑªº'
    + '¿⌐¬½¼¡«»'
    + '░▒▓│┤╡╢╖'
    + '╕╣║╗╝╜╛┐'
    + '└┴┬├─┼╞╟'
    + '╚╔╩╦╠═╬╧'
    + '╨╤╥╙╘╒╓╫'
    + '╪┘┌█▄▌▐▀'
    + 'αßΓπΣσµτ'
    + 'ΦΘΩδ∞φε∩'
    + '≡±≥≤⌠⌡÷≈'
    + '°∙·√ⁿ²■ ';
  const CP850 =
    'Çüéâäàåç'
    + 'êëèïîìÄÅ'
    + 'ÉæÆôöòûù'
    + 'ÿÖÜø£Ø×ƒ'
    + 'áíóúñÑªº'
    + '¿®¬½¼¡«»'
    + '░▒▓│┤ÁÂÀ'
    + '©╣║╗╝¢¥┐'
    + '└┴┬├─┼ãÃ'
    + '╚╔╩╦╠═╬¤'
    + 'ðÐÊËÈıÍÎ'
    + 'Ï┘┌█▄¦Ì▀'
    + 'ÓßÔÒõÕµþ'
    + 'ÞÚÛÙýÝ¯´'
    + '­±‗¾¶§÷¸'
    + '°¨·¹³²■ ';

  assert.equal(CP437.length, 128);
  assert.equal(CP850.length, 128);
  // Every high byte, written as \'hh in the file, and read back through the reader.
  const everyHighByte = Array.from({ length: 128 }, (_, k) => `\\'${(k + 128).toString(16).padStart(2, '0')}`).join('');
  const readAll = (head: string) => storyText(readRtf(buildRtf({ head, body: `\\pard\\plain ${everyHighByte}\\par` }), 'a.rtf'))[0]!;
  assert.equal(readAll('\\pc\\deff0'), CP437);
  assert.equal(readAll('\\ansi\\ansicpg437\\deff0'), CP437);
  assert.equal(readAll('\\pca\\deff0'), CP850);
  assert.equal(readAll('\\ansi\\ansicpg850\\deff0'), CP850);
  assert.equal(decoderFor(undefined, 'pc').source, 'table');
  assert.equal(decoderFor(850, undefined).source, 'table');
  // The two bytes the reviewer's check names: 0xE9 is a Greek theta in 437 and U-acute in 850.
  assert.equal(CP437[0xe9 - 0x80], '\u0398');
  assert.equal(CP850[0xe9 - 0x80], '\u00da');
  assert.deepEqual(storyText(readRtf(buildRtf({ head: '\\pc\\deff0', body: "\\pard\\plain caf\\'e9\\par" }), 'a.rtf')), ['caf\u0398']);
  assert.deepEqual(storyText(readRtf(buildRtf({ head: '\\pca\\deff0', body: "\\pard\\plain caf\\'e9\\par" }), 'a.rtf')), ['caf\u00da']);
  // The same word in Windows 1252 is a different letter again: the code page decides.
  assert.deepEqual(storyText(readRtf(buildRtf({ head: '\\ansi\\ansicpg1252\\deff0', body: "\\pard\\plain caf\\'e9\\par" }), 'a.rtf')), ['caf\u00e9']);
  // Bytes below 0x80 are ASCII in both tables.
  const ascii = storyText(readRtf(buildRtf({ head: '\\pc\\deff0', body: '\\pard\\plain Ab3~\\par' }), 'a.rtf'))[0]!;
  assert.equal(ascii, 'Ab3~');
});

test('the plan\'s own probe file gives the plan\'s measured answers', () => {
  const bytes = probeRtf();
  assert.equal(bytes.length, 1141);
  const doc = readRtf(bytes, 'probe.rtf');
  // The text, block by block, as the plan's probes read it (appendix A.5 and A.8): a heading with
  // its style and level, the bold and italic runs, the old bullet, the table, the picture and the
  // field's result. The header and the footer are apart from the body (13.6, Option A).
  assert.deepEqual(doc.story.map((b) => b.kind), ['heading', 'paragraph', 'listItem', 'table', 'image', 'paragraph']);
  assert.deepEqual(storyText(doc), ['Heading one', 'Hello bold and italic words.', 'List item one', 'link text']);
  const heading = doc.story[0]!;
  assert.equal(heading.kind === 'heading' ? heading.level : 0, 1);
  assert.deepEqual(heading.kind === 'heading' ? heading.inlines.map((i) => (i.kind === 'text' ? i.format : i)) : [], [
    { bold: true, italic: false, underline: false, font: 'Arial', size: 16 },
  ]);
  const paragraph = doc.story[1]!;
  assert.deepEqual(paragraph.kind === 'paragraph' ? paragraph.inlines.map((i) => (i.kind === 'text' ? [i.text, i.format.bold, i.format.italic] : i)) : [], [
    ['Hello ', false, false], ['bold', true, false], [' and ', false, false], ['italic', false, true], [' words.', false, false],
  ]);
  const table = doc.story[3]!;
  assert.deepEqual(table.kind === 'table' ? table.rows.map((r) => r.cells.map((c) => textOf(c.inlines))) : [], [['Cell one', 'Cell two']]);
  const image = doc.story[4]!;
  assert.equal(image.kind === 'image' ? image.formatName : '', 'PNG');
  assert.equal(image.kind === 'image' ? image.bytes.length : 0, PROBE_PNG_HEX.length / 2);
  assert.deepEqual(image.kind === 'image' ? image.displaySize : undefined, { width: 50, height: 50 });
  assert.deepEqual(doc.headers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [['header', 1, 'default', 'Header text']]);
  assert.deepEqual(doc.footers.map((h) => [h.kind, h.section, h.variant, textOf(h.inlines)]), [['footer', 1, 'default', 'Footer text']]);
  // The properties and the page size the plan measured: title, author and subject, and A4 with
  // 72 pt margins (595.3 x 841.9 pt is 11906 x 16838 twips).
  assert.deepEqual(doc.properties, { title: 'Probe', author: 'DiffDoc', subject: 'Probe subject' });
  assert.deepEqual(doc.sections, [{ width: 11906, height: 16838, orient: undefined, marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440 }]);
  // Nothing the plan's probes found in the file that must not be text is in the text: the picture's
  // hex, the object's data and name, the field's address and the generator's words.
  const text = storyText(doc).join(' | ');
  for (const never of [PROBE_PNG_HEX.slice(0, 40), '0102030405', 'evil', 'Nothing', 'http://example.com', 'probe 1.0']) {
    assert.ok(!text.includes(never), never);
  }
  // The file has no page boundary, so no page count and no "Page N" location.
  assert.equal(doc.details.pageCount, undefined);
  assert.deepEqual(doc.story.map((b) => b.placement), [{}, { underHeading: 'Heading one' }, { underHeading: 'Heading one' }, { underHeading: 'Heading one' }, { underHeading: 'Heading one' }, { underHeading: 'Heading one' }]);
});

test('a file that is not an RTF at all is damaged, and an empty one is an empty document', () => {
  assert.equal(outcome(() => readRtf(buildRtf({ source: 'not an rtf file' }), 'a.rtf')), MESSAGES.damaged);
  const empty = readRtf(buildRtf({ source: '{\\rtf1\\ansi\\deff0}' }), 'a.rtf');
  assert.deepEqual(empty.story, []);
  assert.deepEqual(empty.headers, []);
  assert.deepEqual(empty.footers, []);
  assert.deepEqual(empty.sections, [{ width: undefined, height: undefined, orient: undefined, marginTop: undefined, marginRight: undefined, marginBottom: undefined, marginLeft: undefined }]);
});

test('RTF has no password feature of its own: what the reader does with a file that claims one (Stage 13 Part F, 13.20; round 2)', () => {
  // The owner asked for the behaviour to be written down, and for no message to be added. A
  // `\password` group holds a password hash: it is skipped like `\object`, with or without the
  // star (Stage 13 Parts F and G, round 2), so nothing in it is ever text.
  const opened: string[] = [];
  // `{\*\password ...}` is an ignorable destination: it is skipped whole, and the file is read.
  const ignorable = readRtf(buildRtf({ body: '{\\*\\password 12345}\\pard\\plain Hello\\par' }), 'a.rtf', (destination, action) => opened.push(`${destination}:${action}`));
  assert.deepEqual(storyText(ignorable), ['Hello']);
  assert.ok(opened.includes('password:skipped'), 'the starred group is reported as skipped');
  // `{\password ...}` without the star is skipped as well: it is a destination the reader knows.
  const plain = readRtf(buildRtf({ body: '{\\password 12345}\\pard\\plain Hello\\par' }), 'a.rtf', (destination, action) => opened.push(`${destination}:${action}`));
  assert.deepEqual(storyText(plain), ['Hello']);
  assert.equal(opened.filter((entry) => entry === 'password:skipped').length, 2, 'the group without the star is reported as skipped too');
  // `\passwordN` as a control word in the text is an unknown control word: it is ignored.
  const control = readRtf(buildRtf({ body: '\\password12345\\pard\\plain Hello\\par' }), 'a.rtf');
  assert.deepEqual(storyText(control), ['Hello']);
  // No property is set by any of them, and no refusal: the file is read like any other.
  assert.deepEqual(plain.properties, {});
});

test('the content of a password group never reaches the text, with or without the star, and the reader says nothing about it (Stage 13 Parts F and G, round 2)', () => {
  // The reviewer of round 1 found that `{\password ...}` without the star was read as text. A
  // password group holds a hash, never words of the document: both forms are skipped whole, what
  // is nested inside them included, and no message is added for them.
  const HASH = '9f2c7a41e6b0';
  for (const group of [`{\\password ${HASH}}`, `{\\*\\password ${HASH}}`, `{\\password{\\fs20 ${HASH}}{\\*\\passwordhash ${HASH}}}`]) {
    const seen: string[] = [];
    const body = `\\pard\\plain Before ${group} after\\par\\pard\\plain{\\password ${HASH}}Second\\par`;
    const answer = outcome(() => readRtf(buildRtf({ body }), 'a.rtf', (destination, action) => seen.push(`${destination}:${action}`)));
    assert.equal(answer, 'read', group);
    const doc = readRtf(buildRtf({ body }), 'a.rtf');
    // The two spaces around the group are the file's own: only the group is gone.
    assert.deepEqual(storyText(doc), ['Before  after', 'Second'], group);
    const everything = JSON.stringify(doc);
    assert.ok(!everything.includes(HASH), `the hash is nowhere in the document: ${group}`);
    assert.ok(seen.includes('password:skipped'), `the group is reported as skipped: ${group}`);
    // No notice of any kind: the file is read like any other, and nothing says it has a password.
    assert.equal(doc.notCompared, undefined, group);
    assert.deepEqual(doc.properties, {}, group);
  }
});
