// What the DOC reader refuses, what it never turns into text, and the answers it gives on the
// plan's own probe file (Stage 13 Part E; docs/STAGE13_PLAN.md appendix A.1, A.9 and A.10).
//
// The files are built by the test's own byte writer (docFixture.ts): `cfb` never writes a file
// this reader is tested on (the owner's answer 13.17).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { DocumentModel } from '../../model/document.ts';
import { ReadRefusal } from '../refusal.ts';
import { buildDoc, type DocParagraph } from './docFixture.ts';
import { readDoc } from './read.ts';

const png = async (r: number) => new Uint8Array(await sharp({ create: { width: 60, height: 40, channels: 3 as const, background: { r, g: 90, b: 30 } } }).png().toBuffer());

const refuses = (bytes: Uint8Array, message: string, hooks?: Parameters<typeof readDoc>[2]) => {
  assert.throws(
    () => readDoc(bytes, 'probe.doc', hooks),
    (error: unknown) => error instanceof ReadRefusal && error.refusal === message,
  );
};

const textOf = (model: DocumentModel) => model.story.flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading'
  ? block.inlines.map((inline) => (inline.kind === 'text' ? inline.text : inline.shown))
  : [])).join('\n');

test('an encrypted file is refused before its text is read', () => {
  const bytes = buildDoc({ body: [{ text: 'Secret words' }], encrypted: true });
  const streams: string[] = [];
  refuses(bytes, MESSAGES.passwordProtectedWord, { onStream: (stream) => streams.push(stream) });
  // Only the WordDocument stream was taken out of the container, and only its FIB was read: the
  // table stream, which holds the piece table, is never asked for.
  assert.deepEqual(streams, ['WordDocument']);
});

test("a picture's bytes are never text", async () => {
  const picture = await png(10);
  const bytes = buildDoc({ body: [{ runs: [{ special: 'picture' }] }], pictures: [picture] });
  const model = readDoc(bytes, 'picture.doc');
  assert.equal(model.story.length, 1);
  const block = model.story[0]!;
  assert.equal(block.kind, 'image');
  if (block.kind !== 'image') return;
  assert.equal(block.mediaType, 'image/png');
  assert.deepEqual([...block.bytes], [...picture], 'the block holds the picture\'s own bytes');
  assert.equal(textOf(model), '', 'no word of the story comes from the picture');
});

test('a field\'s code is never text, and its result is', () => {
  const bytes = buildDoc({
    body: [{
      runs: [
        { special: 'fieldBegin' }, { text: ' HYPERLINK "http://example.com/" ' },
        { special: 'fieldSeparator' }, { text: 'link text' }, { special: 'fieldEnd' },
      ],
    }],
  });
  const model = readDoc(bytes, 'field.doc');
  assert.equal(textOf(model), 'link text');
  assert.ok(!textOf(model).includes('example.com'), 'the address is never text');
});

test('a file over the page limit is refused, from the count the file stores', () => {
  const bytes = buildDoc({ body: [{ text: 'One page' }], dopPages: LIMITS.documentPages + 100 });
  refuses(bytes, MESSAGES.tooManyPagesWord(LIMITS.documentPages + 100));
  const summary = buildDoc({ body: [{ text: 'One page' }], properties: { pageCount: LIMITS.documentPages + 1 } });
  refuses(summary, MESSAGES.tooManyPagesWord(LIMITS.documentPages + 1));
});

test('a file over the page limit is refused, from the pages the reader counts', () => {
  // Every paragraph ends with a manual page break, so 300 breaks make 301 pages.
  const body: DocParagraph[] = [];
  for (let k = 0; k < LIMITS.documentPages; k++) body.push({ runs: [{ text: `Page ${k}` }, { pageBreak: true }] });
  refuses(buildDoc({ body }), MESSAGES.tooManyPagesWord(LIMITS.documentPages + 1));
});

test('a file at the page limit is read', () => {
  const body: DocParagraph[] = [];
  for (let k = 0; k < LIMITS.documentPages - 1; k++) body.push({ runs: [{ text: `Page ${k}` }, { pageBreak: true }] });
  const model = readDoc(buildDoc({ body }), 'long.doc');
  assert.equal(model.details.pageCount, LIMITS.documentPages);
  assert.equal(model.story.length, LIMITS.documentPages - 1);
});

test("the plan's own probe file gives the plan's measured answers", () => {
  // docs/STAGE13_PLAN.md appendix A.1 and A.10: three paragraphs, a header and a footer.
  const bytes = buildDoc({
    body: [{ text: 'Heading one' }, { text: 'Hello bold and italic words.' }, { text: 'List item one' }],
    stories: [undefined, [{ text: 'Header text' }], undefined, [{ text: 'Footer text' }], undefined, undefined],
  });
  const model = readDoc(bytes, 'probe3.doc');
  assert.deepEqual(model.story.map((block) => (block.kind === 'paragraph' ? block.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join('') : block.kind)), [
    'Heading one', 'Hello bold and italic words.', 'List item one',
  ]);
  assert.deepEqual(model.headers.map((band) => [band.kind, band.variant, band.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join('')]), [
    ['header', 'default', 'Header text'],
  ]);
  assert.deepEqual(model.footers.map((band) => [band.kind, band.variant, band.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join('')]), [
    ['footer', 'default', 'Footer text'],
  ]);
  assert.equal(model.sections?.length, 1);
});

test('a file with a note, a comment or a text box says it is not compared', () => {
  const footnote = readDoc(buildDoc({ body: [{ runs: [{ text: 'Body' }, { special: 'footnote' }] }] }), 'note.doc');
  assert.deepEqual(footnote.notCompared, ['notes']);
  const comment = readDoc(buildDoc({ body: [{ runs: [{ text: 'Body' }, { special: 'comment' }] }] }), 'comment.doc');
  assert.deepEqual(comment.notCompared, ['notes']);
  const plain = readDoc(buildDoc({ body: [{ text: 'Body' }] }), 'plain.doc');
  assert.equal(plain.notCompared, undefined);
});

test('the headers and the footers are kept apart from the body', () => {
  const model = readDoc(buildDoc({
    body: [{ text: 'The body' }],
    stories: [undefined, [{ text: 'The header' }], undefined, [{ text: 'The footer' }], undefined, undefined],
  }), 'bands.doc');
  assert.equal(textOf(model), 'The body');
  assert.equal(model.headers.length, 1);
  assert.equal(model.footers.length, 1);
  assert.equal(model.headers[0]!.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join(''), 'The header');
  assert.equal(model.footers[0]!.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join(''), 'The footer');
});

test('a section with no header of its own uses the previous one, so an inherited header is never added', () => {
  const stories = [
    undefined, [{ text: 'H1' }], undefined, [{ text: 'F1' }], undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined,
  ];
  const model = readDoc(buildDoc({
    body: [{ text: 'One', sectionEnd: true }, { text: 'Two' }],
    sections: [{ breakKind: 2 }, {}],
    stories,
  }), 'inherit.doc');
  assert.deepEqual(model.headers.map((band) => [band.section, band.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join('')]), [
    [1, 'H1'], [2, 'H1'],
  ]);
  assert.deepEqual(model.footers.map((band) => [band.section, band.inlines.map((i) => (i.kind === 'text' ? i.text : '')).join('')]), [
    [1, 'F1'], [2, 'F1'],
  ]);
});
