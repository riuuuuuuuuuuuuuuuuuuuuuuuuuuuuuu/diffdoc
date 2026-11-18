// The element count of an SVG file, before the cleaner builds its tree
// (SPEC Stage 10 decision 189).
//
// The count is one pass over the text, and it must never say more than the parser finds:
// a valid SVG file with at most LIMITS.svgMaxElements elements is never refused by it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countSvgElements } from './count.ts';
import { LIMITS } from '../../model/limits.ts';
import { readSvg } from './read.ts';
import { MESSAGES } from '../../model/messages.ts';

const file = (text: string) => new TextEncoder().encode(text);

/** An SVG with `count` elements in it (the root counts as one). */
function withElements(count: number): string {
  const rect = '<rect x="1" y="1" width="2" height="2"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">${rect.repeat(count - 1)}</svg>`;
}

test('the count is the number of elements of the file', () => {
  assert.equal(countSvgElements(withElements(1)), 1);
  assert.equal(countSvgElements(withElements(10)), 10);
  assert.equal(countSvgElements('<svg xmlns="http://www.w3.org/2000/svg"><g><rect/></g></svg>'), 3);
});

test('the count never says more than the parser finds', () => {
  // A file with comments, a CDATA section, a processing instruction and a DOCTYPE around it.
  const source = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">',
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">',
    '<!-- a comment with <rect/> in it -->',
    '<style><![CDATA[ .a { fill: red } ]]></style>',
    '<rect x="1" y="1" width="2" height="2"/>',
    '</svg>',
  ].join('\n');
  assert.equal(countSvgElements(source), 3);
  // The parser finds the same: the style element and the two others.
  const model = readSvg(file(source), 'a.svg');
  assert.equal(model.root.children.length, 2);
});

test('a "<" inside a comment or a CDATA section opens no element', () => {
  assert.equal(countSvgElements('<svg><!-- <g><g><g/> --></svg>'), 1);
  assert.equal(countSvgElements('<svg><![CDATA[ <g><g/> ]]></svg>'), 1);
  assert.equal(countSvgElements('<svg><?pi <g> ?></svg>'), 1);
  assert.equal(countSvgElements('<svg><!DOCTYPE x [ <!ENTITY a "<g>"> ]></svg>'), 1);
});

test('a file with exactly the limit of elements is not refused', () => {
  const model = readSvg(file(withElements(LIMITS.svgMaxElements)), 'a.svg');
  assert.equal(model.root.children.length, LIMITS.svgMaxElements - 1);
});

test('a file with one element too many is refused as unsafe', () => {
  assert.throws(() => readSvg(file(withElements(LIMITS.svgMaxElements + 1)), 'a.svg'), (error: Error) => {
    assert.equal((error as { refusal?: string }).refusal, MESSAGES.unsafe);
    return true;
  });
});

test('the count stops as soon as it is over the limit', () => {
  // A file with far more elements than the limit is counted only up to the limit.
  assert.equal(countSvgElements(withElements(LIMITS.svgMaxElements + 5_000), LIMITS.svgMaxElements), LIMITS.svgMaxElements + 1);
});
