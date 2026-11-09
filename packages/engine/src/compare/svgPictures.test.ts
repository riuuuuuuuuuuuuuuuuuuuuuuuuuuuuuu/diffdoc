// The SVG drawing and the picture comparison of two drawings (Stage 6 Part K,
// SPEC SVG-3, decision 153): the size decision 8 sets, the drawing text, the
// mapping from the drawn pixels back to the file's own units, the areas of the
// answer key's SVG pairs and the plain-words line.
//
// The drawing in Node is sharp (readers/svg/draw-node.ts), the way the page draws
// the same text in an <img> (decision 137).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareWithUnfinishedReaders } from '../compare.ts';
import { readSvg } from '../readers/svg/read.ts';
import { drawSvgNode } from '../readers/svg/draw-node.ts';
import { compareSvgDrawings, svgCanvasSize, svgDrawingSize, svgDrawingText, svgMapping } from './svgPictures.ts';
import { formatLocation } from '../model/location.ts';
import { MESSAGES } from '../model/messages.ts';
import type { SvgModel } from '../model/picture.ts';
import type { Raster } from '../model/file.ts';

const wrap = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">${body}</svg>`;
const model = (body: string): SvgModel => readSvg(new TextEncoder().encode(wrap(body)), 'a.svg');

/** The answer key's file, read as the model the comparer sees. */
const key = (id: string, name: 'old.svg' | 'new.svg'): SvgModel => {
  const file = new URL(`../../../../answer-key/pairs/${id}/${name}`, import.meta.url);
  return readSvg(new Uint8Array(readFileSync(file)), name);
};

const bytes = (name: string, id: string) => new Uint8Array(readFileSync(new URL(`../../../../answer-key/pairs/${id}/${name}`, import.meta.url)));

/** Draw both sides of an SVG pair and compare them, the way the page does after the source comparison. */
async function comparePictures(id: string) {
  const outcome = await compareWithUnfinishedReaders(
    { name: 'old.svg', bytes: bytes('old.svg', id) },
    { name: 'new.svg', bytes: bytes('new.svg', id) },
    {},
  );
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') throw new Error('no result');
  const draw = outcome.pictureDraw;
  assert.ok(draw, 'the result carries the drawing the page has to make');
  const [oldPicture, newPicture] = await Promise.all([drawSvgNode(draw!.old, draw!.size), drawSvgNode(draw!.new, draw!.size)]);
  const compared = compareSvgDrawings(oldPicture, newPicture, { old: draw!.oldMapping, new: draw!.newMapping });
  return { outcome, draw: draw!, compared, oldPicture, newPicture };
}

// ---- The size decision 8 sets ----

test('a small SVG is drawn bigger, so the longer side is at least 512 pixels', () => {
  assert.deepEqual(svgDrawingSize({ width: 400, height: 300 }), { width: 512, height: 384 });
  assert.deepEqual(svgDrawingSize({ width: 100, height: 50 }), { width: 512, height: 256 });
});

test('a canvas between the two limits is drawn at its own size', () => {
  assert.deepEqual(svgDrawingSize({ width: 800, height: 600 }), { width: 800, height: 600 });
  assert.deepEqual(svgDrawingSize({ width: 512, height: 384 }), { width: 512, height: 384 });
});

test('a huge canvas is drawn at most 4,000 pixels on its longer side', () => {
  assert.deepEqual(svgDrawingSize({ width: 100_000, height: 100_000 }), { width: 4000, height: 4000 });
  assert.deepEqual(svgDrawingSize({ width: 10_000, height: 5_000 }), { width: 4000, height: 2000 });
});

// ---- The canvas of a file ----

test('the canvas is the size the file asks for', () => {
  assert.deepEqual(svgCanvasSize(model('<rect/>').root), { width: 400, height: 300 });
});

test('a file with no size of its own is drawn at its viewBox', () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect/></svg>'), 'a.svg');
  assert.deepEqual(svgCanvasSize(svg.root), { width: 640, height: 480 });
});

test('a size in percent is not a size, so the viewBox is used', () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 640 480"><rect/></svg>'), 'a.svg');
  assert.deepEqual(svgCanvasSize(svg.root), { width: 640, height: 480 });
});

test('a file with no size at all is drawn at the default size', () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'), 'a.svg');
  assert.deepEqual(svgCanvasSize(svg.root), { width: 300, height: 150 });
});

// ---- The drawing text ----

test('the drawing text has the root at the size the drawing is made at', () => {
  const text = svgDrawingText(model('<rect/>').cleaned, { width: 512, height: 384 });
  assert.match(text, /^<svg[^>]*width="512"[^>]*height="384"/);
  assert.doesNotMatch(text, /width="400"/, 'the old size is gone');
});

test('the drawing text of a file with no size of its own gets one', () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect/></svg>'), 'a.svg');
  const text = svgDrawingText(svg.cleaned, { width: 512, height: 384 });
  assert.match(text, /width="512"/);
  assert.match(text, /height="384"/);
  assert.match(text, /viewBox="0 0 640 480"/, 'the viewBox stays');
});

// ---- The mapping back to the file's units ----

test('the mapping is the viewBox mapping: the file is 400 units wide, the drawing 512 pixels', () => {
  const mapping = svgMapping(model('<rect/>').root, { width: 512, height: 384 });
  assert.equal(mapping.scaleX, 1.28);
  assert.equal(mapping.scaleY, 1.28);
  assert.equal(mapping.offsetX, 0);
  assert.equal(mapping.offsetY, 0);
});

test('a viewBox that does not fill the drawing is centred in it, as the browser draws it', () => {
  const mapping = svgMapping(model('<rect/>').root, { width: 512, height: 512 });
  assert.equal(mapping.scaleX, 1.28);
  assert.equal(mapping.offsetX, 0);
  assert.equal(mapping.offsetY, (512 - 384) / 2);
});

test('a file with no viewBox is in its own pixels', () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect/></svg>'), 'a.svg');
  assert.deepEqual(svgMapping(svg.root, { width: 512, height: 384 }), { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 });
});

// ---- The answer key ----

test('svg-01: the colour change is one area, in the file\'s own units', async () => {
  const { compared, draw } = await comparePictures('svg-01-colour-changed');
  assert.equal(compared.areas.length, 1);
  const area = compared.areas[0]!;
  assert.equal(area.label, 'Area changed');
  assert.equal(area.type, 'Modified');
  assert.equal(formatLocation(area.location), 'Area 1 · top left');
  assert.deepEqual(area.detail.box, { x: 40, y: 40, width: 120, height: 80 });
  assert.equal(compared.note, MESSAGES.svgAreasDiffer(1));
  assert.deepEqual(draw.size, { width: 512, height: 384 });
});

test('svg-02: the added shape is one added area', async () => {
  const { compared } = await comparePictures('svg-02-shape-added');
  assert.equal(compared.areas.length, 1);
  assert.equal(compared.areas[0]!.label, 'Area added');
  assert.equal(compared.areas[0]!.type, 'Added');
  assert.equal(formatLocation(compared.areas[0]!.location), 'Area 1 · middle right');
});

test('svg-03: a file written another way looks the same, so there are no areas', async () => {
  const { compared } = await comparePictures('svg-03-source-reordered');
  assert.equal(compared.areas.length, 0);
  assert.equal(compared.note, MESSAGES.svgLooksIdentical);
});

test('svg-04: the edited text is one changed area', async () => {
  const { compared } = await comparePictures('svg-04-text-edited');
  assert.equal(compared.areas.length, 1);
  assert.equal(compared.areas[0]!.label, 'Area changed');
  assert.equal(formatLocation(compared.areas[0]!.location), 'Area 1 · bottom right');
});

test('the areas are never counted: the source changes are the count', async () => {
  const { outcome } = await comparePictures('svg-01-colour-changed');
  assert.equal(outcome.changes.length, 1, 'one Element changed');
  assert.equal(outcome.pictureView, undefined, 'the areas are not in the changes');
});

test('unsafe-10: the outside references are gone, so the two files draw the same', async () => {
  const { outcome, compared } = await comparePictures('unsafe-10-svg-external-reference');
  assert.equal(outcome.changes.length, 0, 'the file with the outside references is the same file');
  assert.equal(compared.areas.length, 0);
  assert.equal(compared.note, MESSAGES.svgLooksIdentical);
});

test('unsafe-12: a huge canvas is drawn at the old file\'s size, so the two drawings are the same', async () => {
  const { outcome, compared, draw } = await comparePictures('unsafe-12-svg-huge-canvas');
  assert.deepEqual(draw.size, { width: 512, height: 384 });
  assert.equal(compared.areas.length, 0);
  assert.equal(outcome.changes.length, 2, 'the canvas size is a change in the file');
});

// ---- The drawing itself ----

test('the drawing is the size decision 8 sets, and white is behind the transparent parts', async () => {
  const svg = model('<rect x="10" y="10" width="50" height="50" fill="#1e6fd9"/>');
  const size = svgDrawingSize(svgCanvasSize(svg.root));
  const picture: Raster = await drawSvgNode(svgDrawingText(svg.cleaned, size), size);
  assert.equal(picture.width, 512);
  assert.equal(picture.height, 384);
  // A pixel in the shape is the shape's colour; a pixel outside it is white, not transparent.
  const at = (x: number, y: number) => Array.from(picture.data.slice((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 4));
  assert.deepEqual(at(20, 20), [30, 111, 217, 255]);
  assert.deepEqual(at(400, 300), [255, 255, 255, 255]);
});

test('a huge canvas is drawn at the capped size, not at the size the file asks for', async () => {
  const svg = readSvg(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="100000" height="100000" viewBox="0 0 400 300"><rect width="400" height="300" fill="#ffffff"/></svg>'), 'a.svg');
  const size = svgDrawingSize(svgCanvasSize(svg.root));
  assert.deepEqual(size, { width: 4000, height: 4000 });
});
