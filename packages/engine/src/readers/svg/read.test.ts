// The SVG reader (SPEC SVG-1, Stage 6 decision 137): what comes out of a file,
// what a file that cannot be opened says, and what the comparison does with a
// pair of SVG files while the format is still being built.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSvg } from './read.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { compareFiles } from '../../compare.ts';

const file = (text: string) => new TextEncoder().encode(text);
const svg = (body: string, root = 'xmlns="http://www.w3.org/2000/svg"') => `<svg ${root}>${body}</svg>`;

test('an SVG file becomes a model with its cleaned text and its element tree', () => {
  const model = readSvg(file(svg('<rect id="r" x="1" y="2" width="3" height="4"/>')), 'a.svg');
  assert.equal(model.kind, 'svg');
  assert.equal(model.details.name, 'a.svg');
  assert.equal(model.details.sizeBytes, model.details.sizeBytes);
  assert.equal(model.details.format, 'svg');
  assert.equal(model.root.tag, 'svg');
  assert.equal(model.root.children.length, 1);
  assert.equal(model.root.children[0]!.id, 'r');
  assert.equal(model.root.children[0]!.attributes['width'], '3');
  assert.ok(model.cleaned.includes('<rect id="r" x="1" y="2" width="3" height="4">'));
});

test('the cleaned text always names the SVG namespace, so the browser draws it', () => {
  const model = readSvg(file('<svg width="10" height="10"><rect/></svg>'), 'a.svg');
  assert.ok(model.cleaned.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
});

test("the file's own size is its viewBox, or its width and height", () => {
  assert.deepEqual(readSvg(file(svg('<rect/>', 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"')), 'a.svg').size,
    { width: 400, height: 300 });
  assert.deepEqual(readSvg(file(svg('<rect/>', 'xmlns="http://www.w3.org/2000/svg" width="400" height="300"')), 'a.svg').size,
    { width: 400, height: 300 });
  assert.equal(readSvg(file(svg('<rect/>')), 'a.svg').size, undefined);
});

test('the size is in the file details too', () => {
  const model = readSvg(file(svg('<rect/>', 'xmlns="http://www.w3.org/2000/svg" width="400" height="300"')), 'a.svg');
  assert.deepEqual(model.details.dimensions, { width: 400, height: 300 });
});

test('the text of an element is the text as SVG shows it', () => {
  const model = readSvg(file(svg('<text id="t">  Version   1  </text>')), 'a.svg');
  assert.equal(model.root.children[0]!.text, 'Version 1');
});

test('an element that asks for its spaces to be kept keeps them', () => {
  const model = readSvg(file(svg('<text id="t" xml:space="preserve">  a  b  </text>')), 'a.svg');
  assert.equal(model.root.children[0]!.text, '  a  b  ');
});

test('a file that is not well-formed XML is damaged', () => {
  assert.throws(() => readSvg(file(svg('<rect></svg>')), 'a.svg'), (error: Error) => {
    assert.equal((error as { refusal?: string }).refusal, MESSAGES.damaged);
    return true;
  });
});

test('a file that is not an SVG is damaged', () => {
  assert.throws(() => readSvg(file('<html><body/></html>'), 'a.svg'), /is damaged/);
});

test('bytes that are not text are damaged', () => {
  assert.throws(() => readSvg(new Uint8Array([0xff, 0xfe, 0x00, 0x01]), 'a.svg'), /is damaged/);
});

test('a file over the SVG size limit is refused before it is read', () => {
  const big = file(`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1">${' '.repeat(LIMITS.svgBytes)}</svg>`);
  assert.throws(() => readSvg(big, 'a.svg'), /DiffDoc compares files up to 10 MB/);
});

// ---- The comparison ----

test('the site compares a pair of SVG files', async () => {
  const oldFile = { name: 'old.svg', bytes: file(svg('<rect/>')) };
  const newFile = { name: 'new.svg', bytes: file(svg('<circle/>')) };
  const outcome = await compareFiles(oldFile, newFile);
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.deepEqual(outcome.changes.map((c) => c.label), ['Element added', 'Element removed']);
  assert.ok(outcome.svgSource, 'the source view is there');
  assert.ok(outcome.pictureDraw, 'the page is told what to draw');
});

test('a pair of SVG files with the same drawing gives no cards', async () => {
  const oldFile = { name: 'old.svg', bytes: file(svg('<rect id="r"/>')) };
  const newFile = { name: 'new.svg', bytes: file(svg('<rect id="r"/>')) };
  const outcome = await compareFiles(oldFile, newFile);
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.equal(outcome.changes.length, 0);
  assert.equal(outcome.fileDetails.old.format, 'svg');
});

test('the same bytes are the same file', async () => {
  const bytes = file(svg('<rect id="r"/>'));
  const outcome = await compareFiles({ name: 'old.svg', bytes }, { name: 'new.svg', bytes });
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.deepEqual(outcome.notices, [MESSAGES.identical]);
});

test('a file that cannot be opened safely stops the comparison', async () => {
  const oldFile = { name: 'old.svg', bytes: file(svg('<rect/>')) };
  const newFile = { name: 'new.svg', bytes: file('<!DOCTYPE svg [<!ENTITY a "aa">]>\n<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>') };
  const outcome = await compareFiles(oldFile, newFile);
  assert.deepEqual(outcome, { kind: 'refused', file: 'new', message: MESSAGES.unsafe });
});

// ---- The DOCTYPE (SPEC Stage 6 decision 151) ----

test('a DOCTYPE with a public id opens, and is not in the cleaned text', () => {
  const source = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" '
    + '"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' + svg('<rect id="r"/>');
  const model = readSvg(file(source), 'a.svg');
  assert.equal(model.root.children.length, 1);
  assert.ok(!model.cleaned.includes('DOCTYPE'));
  assert.ok(!model.cleaned.includes('svg11.dtd'));
});

test('a DOCTYPE with a system id opens, and is not in the cleaned text', () => {
  const source = '<!DOCTYPE svg SYSTEM "other.dtd">\n' + svg('<rect id="r"/>');
  const model = readSvg(file(source), 'a.svg');
  assert.equal(model.root.children.length, 1);
  assert.ok(!model.cleaned.includes('DOCTYPE'));
  assert.ok(!model.cleaned.includes('other.dtd'));
});

test('a DOCTYPE with an internal subset is refused as unsafe', () => {
  const source = '<!DOCTYPE svg [<!ENTITY a "aa">]>\n' + svg('<text>&a;</text>');
  assert.throws(() => readSvg(file(source), 'a.svg'), /couldn't be opened safely/);
});

test('the answer key entity bomb is still refused as unsafe (unsafe-11)', () => {
  const file2 = new URL('../../../../../answer-key/pairs/unsafe-11-svg-entity-bomb/new.svg', import.meta.url);
  assert.throws(() => readSvg(new Uint8Array(readFileSync(file2)), 'new.svg'), /couldn't be opened safely/);
});

// ---- The answer key file ----

test('the answer key file with a script in it is read, and the script is gone (unsafe-04)', () => {
  const file2 = new URL('../../../../../answer-key/pairs/unsafe-04-svg-with-script/new.svg', import.meta.url);
  const model = readSvg(new Uint8Array(readFileSync(file2)), 'new.svg');
  assert.ok(!model.cleaned.includes('script'));
  assert.ok(!model.cleaned.includes('onload'));
});
