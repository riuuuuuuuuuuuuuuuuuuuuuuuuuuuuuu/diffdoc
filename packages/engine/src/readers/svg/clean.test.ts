// The SVG cleaner (SPEC SVG-1, Stage 6 decision 137): one test for each thing
// the plan says is stripped (docs/STAGE6_PLAN.md section 3.4), and the limits
// that stop a file before it is read.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanSvg } from './clean.ts';
import { readSvg } from './read.ts';
import { LIMITS } from '../../model/limits.ts';

const svg = (body: string, root = 'xmlns="http://www.w3.org/2000/svg"') => `<svg ${root}>${body}</svg>`;
const cleaned = (body: string, root?: string) => cleanSvg(svg(body, root)).text;
const has = (text: string, what: string) => assert.ok(text.includes(what), `${what} should be in:\n${text}`);
const hasNot = (text: string, what: string) => assert.ok(!text.includes(what), `${what} should not be in:\n${text}`);

// ---- The elements that are stripped ----

test('a script element is dropped', () => {
  hasNot(cleaned('<script>alert(1)</script><rect id="r"/>'), 'script');
  has(cleaned('<script>alert(1)</script><rect id="r"/>'), '<rect id="r">');
});

test('a foreignObject is dropped, with the HTML inside it', () => {
  const text = cleaned('<foreignObject width="10" height="10"><b xmlns="http://www.w3.org/1999/xhtml">hi</b></foreignObject><rect/>');
  hasNot(text, 'foreignObject');
  hasNot(text, 'hi');
  has(text, '<rect>');
});

test('an iframe is dropped', () => {
  hasNot(cleaned('<iframe src="https://example.com/"/>'), 'iframe');
});

test('an object is dropped', () => {
  hasNot(cleaned('<object data="thing.swf"/>'), 'object');
});

test('an embed is dropped', () => {
  hasNot(cleaned('<embed src="thing.swf"/>'), 'embed');
});

test('an audio element is dropped', () => {
  hasNot(cleaned('<audio src="a.mp3"/>'), 'audio');
});

test('a video element is dropped', () => {
  hasNot(cleaned('<video src="a.mp4"/>'), 'video');
});

test('the animation elements are dropped', () => {
  const text = cleaned('<animate attributeName="x" to="10"/><animateTransform attributeName="transform"/><animateMotion path="M0,0"/><set attributeName="x" to="1"/>');
  hasNot(text, 'animate');
  hasNot(text, 'set');
});

test('a handler element is dropped', () => {
  hasNot(cleaned('<handler type="text/javascript">x</handler><rect/>'), 'handler');
});

test('a listener element is dropped', () => {
  hasNot(cleaned('<listener event="click"/>'), 'listener');
});

test('every "on..." attribute is dropped, whatever it is called', () => {
  const text = cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect onclick="x()" onmouseover="y()"/></svg>').text;
  hasNot(text, 'onload');
  hasNot(text, 'onclick');
  hasNot(text, 'onmouseover');
});

// ---- The references that are stripped ----

test('a href outside the file is dropped', () => {
  const text = cleaned('<image href="https://example.com/x.png"/><use href="other.svg#a"/>');
  hasNot(text, 'example.com');
  hasNot(text, 'other.svg');
});

test('an element that can only draw what it references is dropped whole (decision 153)', () => {
  // Without its reference an image, a use and a filter's image draw nothing, so the
  // element goes and the drawing is the same as without it.
  const text = cleaned('<image href="https://example.com/x.png"/><use href="other.svg#a"/><feImage href="https://example.com/y.png"/>');
  hasNot(text, '<image');
  hasNot(text, '<use');
  hasNot(text, '<feImage');
});

test('an element that holds other elements keeps them when its reference points outside the file', () => {
  const text = cleaned('<a href="https://example.com/"><rect id="r"/></a>');
  hasNot(text, 'example.com');
  has(text, '<a>');
  has(text, '<rect id="r">');
});

test('a file with an outside reference draws the same as the file without it', () => {
  const withReference = cleaned('<image href="https://example.com/x.png" width="40" height="40"/><rect id="r"/>');
  const without = cleaned('<rect id="r"/>');
  assert.equal(withReference.replace(/\s+/g, ' '), without.replace(/\s+/g, ' '));
});

test('an xlink:href outside the file is dropped', () => {
  const text = cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">'
    + '<use xlink:href="https://example.com/x.svg#a"/></svg>').text;
  hasNot(text, 'example.com');
});

test('a reference to something in the same file stays', () => {
  has(cleaned('<use href="#shape"/>'), 'href="#shape"');
});

test('a data: image that is a PNG, a JPEG or a WebP stays', () => {
  has(cleaned('<image href="data:image/png;base64,AAAA"/>'), 'data:image/png');
  has(cleaned('<image href="data:image/jpeg;base64,AAAA"/>'), 'data:image/jpeg');
  has(cleaned('<image href="data:image/webp;base64,AAAA"/>'), 'data:image/webp');
});

test('a data: SVG is dropped, because it can carry a script', () => {
  hasNot(cleaned('<image href="data:image/svg+xml;base64,AAAA"/>'), 'data:image/svg');
});

test('a value that runs code is dropped', () => {
  hasNot(cleaned('<rect fill="javascript:alert(1)"/>'), 'javascript');
});

// ---- The styles that are stripped ----

test('a style declaration that points outside the file is dropped, and the others stay', () => {
  const text = cleaned('<rect style="fill:red;background:url(https://example.com/x.png);stroke:url(#g)"/>');
  hasNot(text, 'example.com');
  has(text, 'fill:red');
  has(text, 'url(#g)');
});

test('a style element keeps its CSS, without the @import and without the outside url()', () => {
  const text = cleaned('<style>@import url(other.css); .a{fill:red;background:url(https://example.com/x.png)} .b{fill:blue}</style>');
  hasNot(text, '@import');
  hasNot(text, 'example.com');
  has(text, 'fill:red');
  has(text, 'fill:blue');
});

test('an expression() in a style is dropped', () => {
  hasNot(cleaned('<rect style="width:expression(alert(1))"/>'), 'expression');
});

// ---- The other things that are stripped ----

test('a processing instruction is dropped', () => {
  hasNot(cleanSvg('<?xml-stylesheet href="other.css"?><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>').text, 'xml-stylesheet');
});

test('a comment is dropped', () => {
  hasNot(cleaned('<!-- a note --><rect/>'), 'a note');
});

test('a metadata element is dropped, and title and desc stay', () => {
  const text = cleaned('<metadata><x/></metadata><title>The title</title><desc>The description</desc><rect/>');
  hasNot(text, 'metadata');
  has(text, 'The title');
  has(text, 'The description');
});

test('a DOCTYPE is refused as unsafe, so no entity can be defined', () => {
  assert.throws(
    () => cleanSvg('<!DOCTYPE svg [<!ENTITY a "aa"><!ENTITY b "&a;&a;">]><svg xmlns="http://www.w3.org/2000/svg"><text>&b;</text></svg>'),
    /couldn't be opened safely/,
  );
});

// ---- The limits ----

test('nesting deeper than the limit is refused as unsafe', () => {
  const deep = `<svg xmlns="http://www.w3.org/2000/svg">${'<g>'.repeat(LIMITS.xmlMaxDepth + 1)}${'</g>'.repeat(LIMITS.xmlMaxDepth + 1)}</svg>`;
  assert.throws(() => cleanSvg(deep), /couldn't be opened safely/);
});

test('more elements than the limit is refused as unsafe', () => {
  const many = `<svg xmlns="http://www.w3.org/2000/svg">${'<rect/>'.repeat(LIMITS.svgMaxElements + 1)}</svg>`;
  assert.throws(() => cleanSvg(many), /couldn't be opened safely/);
});

test('an element that is not on the list is dropped with everything inside it', () => {
  const text = cleaned('<unknown><rect id="inside"/></unknown><rect id="outside"/>');
  hasNot(text, 'unknown');
  hasNot(text, 'inside');
  has(text, 'outside');
});

// ---- The answer key ----

test('the answer key file with a script in it has no script and no handler left (unsafe-04)', () => {
  const file = new URL('../../../../../answer-key/pairs/unsafe-04-svg-with-script/new.svg', import.meta.url);
  const model = readSvg(new Uint8Array(readFileSync(file)), 'new.svg');
  hasNot(model.cleaned, 'script');
  hasNot(model.cleaned, 'onload');
  hasNot(model.cleaned, 'alert');
  assert.equal(model.root.tag, 'svg');
  assert.equal(model.root.children.length, 3);
});

test('the cleaned text is an SVG our own reader can read again, and cleaning it again changes nothing', () => {
  const first = cleanSvg(svg('<g id="a"><rect style="fill:red;stroke:url(#b)" fill="blue"/></g><style>.x{fill:red}</style>'));
  const second = cleanSvg(first.text);
  assert.equal(second.text, first.text);
  assert.deepEqual(second.root, first.root);
});
