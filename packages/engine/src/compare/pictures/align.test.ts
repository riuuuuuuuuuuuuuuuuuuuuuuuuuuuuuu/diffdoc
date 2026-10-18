// The alignment (plan 3.8): estimate, refine, accept or reject.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align } from './align.ts';
import { cornerError, moved, render, shapes } from './drawn.test.ts';
import { cutoffByte } from './measure.ts';
import { SENSITIVITY } from './settings.ts';

const W = 480, H = 360;
const SCENE = shapes(W, H);
const OLD = render(W, H, SCENE);
const options = { cut: cutoffByte(SENSITIVITY) };

test('a shifted picture: the move is found, within half a pixel at every corner', () => {
  const { picture, truth } = moved(W, H, SCENE, { dx: 23, dy: -11 });
  const found = align(OLD, picture, options);
  assert.ok(found);
  assert.equal(found.frame, 'canvas');
  assert.ok(cornerError(found.toNew, truth, W, H) < 0.5);
  assert.deepEqual([found.dx, found.dy, found.scale * 100, found.degrees].map((v) => Math.round(v) + 0), [23, -11, 100, 0]);
});

test('the same picture, or one with only a local edit, is no move', () => {
  assert.equal(align(OLD, { ...OLD, data: OLD.data.slice() }, options), undefined);
  const edited = render(W, H, [...SCENE, { kind: 'box', x: 100, y: 100, w: 30, h: 20, colour: [0, 200, 200] }]);
  assert.equal(align(OLD, edited, options), undefined);
});

test('a move that does not halve the changed pixels is rejected: a different picture is no move', () => {
  const other = render(W, H, shapes(W, H, 99));
  assert.equal(align(OLD, other, options), undefined);
});

test('plain pictures and pictures under 32 pixels a side are not aligned', () => {
  const plain = render(W, H, []);
  assert.equal(align(plain, render(W, H, [{ kind: 'box', x: 50, y: 50, w: 10, h: 10, colour: [0, 0, 0] }]), options), undefined);
  const small = render(31, 40, shapes(31, 40));
  assert.equal(align(small, render(31, 40, shapes(31, 40), (x, y) => [x - 2, y]), options), undefined);
});

