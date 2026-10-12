// Honest notices on Word results (decision 64): what a Word file has that is not compared.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { compareFiles } from '../../compare.ts';
import { MESSAGES } from '../../model/messages.ts';
import { summarize } from '../../model/result.ts';

const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const drawing = (embed = 'rIdImg') => '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
  + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
  + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="${embed}"/></pic:blipFill></pic:pic>`
  + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
const legacy = '<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:imagedata r:id="rIdImg"/></v:shape></w:pict></w:r></w:p>';
const textBox = (text: string) => `<w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent>${para(text)}</w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>`;
const notes = (kind: 'footnote' | 'endnote', body: string) => ({
  name: `${kind}s.xml`, type: `${kind}s`,
  xml: `<w:${kind}s NAMESPACES><w:${kind} w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:${kind}>`
    + `<w:${kind} w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:${kind}>${body}</w:${kind}s>`,
});
const comments = (body: string) => ({ name: 'comments.xml', type: 'comments', xml: `<w:comments NAMESPACES>${body}</w:comments>` });

const flags = (parts: DocxParts) => readDocx(buildDocx(parts), 'a.docx').notCompared ?? [];

test('pictures: in the body, only in a header, and legacy pictures', () => {
  assert.deepEqual(flags({ body: para('Text') + drawing() }), ['pictures']);
  assert.deepEqual(flags({ body: para('Text') + '<w:sectPr><w:headerReference w:type="default" r:id="h1"/></w:sectPr>', headers: [{ id: 'h1', kind: 'header', body: drawing() }] }), ['pictures']);
  assert.deepEqual(flags({ body: para('Text') + legacy }), ['pictures']);
});

test('notes, comments and text boxes: a footnote or endnote with text, a comment, a text box with text', () => {
  assert.deepEqual(flags({ body: para('Text'), related: [notes('footnote', `<w:footnote w:id="1">${para('A real note.')}</w:footnote>`)] }), ['notes']);
  assert.deepEqual(flags({ body: para('Text'), related: [notes('endnote', `<w:endnote w:id="1">${para('An end note.')}</w:endnote>`)] }), ['notes']);
  assert.deepEqual(flags({ body: para('Text'), related: [comments(`<w:comment w:id="0" w:author="Ann">${para('Check this')}</w:comment>`)] }), ['notes']);
  assert.deepEqual(flags({ body: para('Text') + textBox('Boxed words') }), ['notes']);
  assert.deepEqual(flags({ body: drawing() + textBox('Boxed') }), ['pictures', 'notes']);
});

test('none of these: no notice, even with empty separators, an empty comments part or an empty text box', () => {
  assert.deepEqual(flags({ body: para('Text') }), []);
  assert.deepEqual(flags({ body: para('Text'), related: [notes('footnote', ''), comments('')] }), []);
  assert.deepEqual(flags({ body: para('Text') + textBox(' ') }), []);
});

const compare = (a: DocxParts, b: DocxParts) => compareFiles({ name: 'a.docx', bytes: buildDocx(a) }, { name: 'b.docx', bytes: buildDocx(b) });

test('a pair that differs only in a picture says so, with "No differences found"', async () => {
  const outcome = await compare({ body: para('Chart') + drawing('rIdA') }, { body: para('Chart') + drawing('rIdB') });
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.deepEqual(outcome.changes, []);
  assert.deepEqual(outcome.notices, [MESSAGES.noDifferences, MESSAGES.wordPicturesNotCompared]);
});

test('the notices never change the count, show both lines when both apply, and never on identical files', async () => {
  const outcome = await compare({ body: para('The cat sat') + drawing() }, { body: para('The cat ran') + textBox('Note') });
  if (outcome.kind !== 'result') return assert.fail();
  assert.deepEqual(summarize(outcome.changes), { total: 1, added: 0, removed: 0, modified: 1 });
  assert.deepEqual(outcome.notices, [MESSAGES.wordPicturesNotCompared, MESSAGES.wordNotesNotCompared]);
  const same = buildDocx({ body: para('One') + drawing() });
  const identical = await compareFiles({ name: 'a.docx', bytes: same }, { name: 'b.docx', bytes: same });
  assert.deepEqual(identical.kind === 'result' && identical.notices, [MESSAGES.identical]);
});

test('the answer-key picture pair (docx-05) shows the picture notice', async () => {
  const pairs = new URL('../../../../../answer-key/pairs/docx-05-image-swapped/', import.meta.url);
  const file = (side: string) => ({ name: `${side}.docx`, bytes: new Uint8Array(readFileSync(new URL(`${side}.docx`, pairs))) });
  const outcome = await compareFiles(file('old'), file('new'));
  assert.deepEqual(outcome.kind === 'result' && outcome.notices, [MESSAGES.noDifferences, MESSAGES.wordPicturesNotCompared]);
});
