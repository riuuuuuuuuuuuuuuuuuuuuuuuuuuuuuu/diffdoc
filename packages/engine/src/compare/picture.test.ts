import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePictureFacts } from './picture.ts';
import type { ImageModel } from '../model/picture.ts';
import type { RasterFormat } from '../model/file.ts';

const picture = (over: { format?: RasterFormat; size?: [number, number]; dpi?: [number, number]; metadata?: Record<string, string> } = {}): ImageModel => {
  const [width, height] = over.size ?? [800, 600];
  return {
    kind: 'image', format: over.format ?? 'png', metadata: over.metadata ?? {},
    pixels: { width: 1, height: 1, data: new Uint8ClampedArray(4) },
    details: {
      name: 'a', sizeBytes: 1, format: over.format ?? 'png', dimensions: { width, height },
      ...(over.dpi ? { resolution: { x: over.dpi[0], y: over.dpi[1] } } : {}),
    },
  };
};

test('the same facts give no cards', () => {
  const same = () => picture({ dpi: [72, 72], metadata: { Model: 'A' } });
  assert.deepEqual(comparePictureFacts(same(), same()), []);
});

test('Format, Dimensions, Resolution, then Metadata by property name', () => {
  const cards = comparePictureFacts(
    picture({ format: 'png', size: [800, 600], dpi: [72, 72], metadata: { Model: 'A', Make: 'X' } }),
    picture({ format: 'webp', size: [400, 300], dpi: [300, 300], metadata: { Model: 'B', Make: 'Y' } }));
  assert.deepEqual(cards.map((c) => [c.label, 'detail' in c ? (c.detail as { property: string }).property : '', c.oldValue, c.newValue]), [
    ['Format changed', '', 'PNG', 'WEBP'],
    ['Dimensions changed', '', '800 × 600', '400 × 300'],
    ['Resolution changed', '', '72 DPI', '300 DPI'],
    ['Metadata changed', 'Make', 'X', 'Y'],
    ['Metadata changed', 'Model', 'A', 'B'],
  ]);
  for (const c of cards) assert.deepEqual([c.type, c.contentType, c.location], ['Modified', 'Metadata', { kind: 'wholeFile' }]);
});

test('JPG is written JPG', () => {
  const [card] = comparePictureFacts(picture({ format: 'jpg' }), picture({ format: 'png' }));
  assert.deepEqual([card!.oldValue, card!.newValue], ['JPG', 'PNG']);
});

test('a swap of width and height is a change; the canvas is compared as the upright picture', () => {
  assert.equal(comparePictureFacts(picture({ size: [800, 600] }), picture({ size: [600, 800] }))[0]!.label, 'Dimensions changed');
});

test('resolution that differs by direction reads "300 × 150 DPI"', () => {
  const [card] = comparePictureFacts(picture({ dpi: [72, 72] }), picture({ dpi: [300, 150] }));
  assert.equal(card!.newValue, '300 × 150 DPI');
  assert.equal(comparePictureFacts(picture({ dpi: [300, 150] }), picture({ dpi: [300, 150] })).length, 0);
});

test('DPI stored on one side only is not a change (decision 93)', () => {
  assert.deepEqual(comparePictureFacts(picture({ dpi: [72, 72] }), picture()), []);
  assert.deepEqual(comparePictureFacts(picture(), picture({ dpi: [300, 300] })), []);
});

test('a metadata field on one side only is a change with only that side filled', () => {
  const cards = comparePictureFacts(picture({ metadata: { Make: 'Acme' } }), picture({ metadata: { Artist: 'Ann' } }));
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map((c) => [c.oldValue, c.newValue]), [[undefined, 'Ann'], ['Acme', undefined]]);
  assert.equal('oldValue' in cards[0]!, false);
  assert.equal('newValue' in cards[1]!, false);
});

test('every Metadata changed card is Minor and they share one group; the others are Major with none', () => {
  const cards = comparePictureFacts(
    picture({ format: 'png', metadata: { Make: 'X', Model: 'A' } }), picture({ format: 'jpg', metadata: { Make: 'Y', Model: 'B' } }));
  const metadata = cards.filter((c) => c.label === 'Metadata changed');
  assert.equal(metadata.length, 2);
  assert.ok(metadata.every((c) => c.significance === 'Minor'));
  assert.equal(new Set(metadata.map((c) => c.group)).size, 1);
  assert.ok(metadata[0]!.group);
  const others = cards.filter((c) => c.label !== 'Metadata changed');
  assert.ok(others.every((c) => c.significance === 'Major' && c.group === undefined));
});
