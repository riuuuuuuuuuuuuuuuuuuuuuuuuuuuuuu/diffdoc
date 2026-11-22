// Which step makes the stray tiles? (Stage 11 Part G2)
//
// Three ways the two pictures can be compared when their sizes differ:
//   A. the canvas ratio (the new picture sampled into the old frame),
//   B. the canvas ratio and the sharpness matching (decision 124),
//   C. through an accepted move (the alignment, Part D).
// The script runs all three on the same pair and says which one leaves the tiles.
//
// Usage: node tools/browser-checks/stray-tiles-cause.mjs <old.png> <new.png>
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPng } from '../../packages/engine/src/readers/png/read.ts';
import { align } from '../../packages/engine/src/compare/pictures/align.ts';
import { comparisonFrame } from '../../packages/engine/src/compare/pictures/compare.ts';
import { groupAreas } from '../../packages/engine/src/compare/pictures/group.ts';
import {
  changedMask, comparedPixels, cutoffByte, differenceMap, frameFor, framedReader, reader,
} from '../../packages/engine/src/compare/pictures/measure.ts';
import { SENSITIVITY } from '../../packages/engine/src/compare/pictures/settings.ts';

const read = (path) => {
  const b = readFileSync(resolve(path));
  const opened = readPng(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
  return opened.pixels;
};

const oldPicture = read(process.argv[2]);
const newPicture = read(process.argv[3]);
console.log(`old ${oldPicture.width} x ${oldPicture.height}, new ${newPicture.width} x ${newPicture.height}`);

/** The areas of one frame and one difference map. */
const areasOf = (oldP, newP, frame, map) => {
  const cut = cutoffByte(SENSITIVITY);
  const mask = changedMask(oldP, newP, frame, map, cut, () => {});
  return groupAreas({
    mask, cut,
    covered: frame.covered, compared: comparedPixels(frame, newP), scale: frame.scale,
    oldAt: reader(oldP), newAt: framedReader(newP, frame), checkCancel: () => {},
  });
};

// The move, if any.
const move = align(oldPicture, newPicture, { cut: cutoffByte(SENSITIVITY), checkCancel: () => {} });
console.log(`the move: ${move ? `scale ${move.scale.toFixed(4)}, shift ${move.dx.toFixed(2)},${move.dy.toFixed(2)}, turn ${move.degrees.toFixed(2)}` : 'none'}`);

// A. the canvas ratio, no matching.
const frameA = frameFor(oldPicture, newPicture);
const mapA = differenceMap(oldPicture, newPicture, frameA, () => {});
const areasA = areasOf(oldPicture, newPicture, frameA, mapA);
console.log(`A. the canvas ratio only: ${areasA.length} area(s) ${JSON.stringify(areasA.map((a) => [a.kind, a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1, a.pixels]))}`);

// B. the canvas ratio and the sharpness matching.
const frameB = comparisonFrame(oldPicture, newPicture, undefined);
console.log(`   the fitted blur: ${frameB.matched ? `sigma ${frameB.matched.sigma.toFixed(3)} on the ${frameB.matched.side} side` : 'no blur fitted'}`);
const mapB = differenceMap(frameB.matched?.old ?? oldPicture, frameB.matched?.new ?? newPicture, frameB, () => {});
const areasB = areasOf(frameB.matched?.old ?? oldPicture, frameB.matched?.new ?? newPicture, frameB, mapB);
console.log(`B. with the sharpness matching: ${areasB.length} area(s) ${JSON.stringify(areasB.map((a) => [a.kind, a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1, a.pixels]))}`);

// C. through the move (what the comparison really does when a move is accepted).
if (move) {
  const frameC = comparisonFrame(oldPicture, newPicture, move);
  const mapC = differenceMap(oldPicture, newPicture, frameC, () => {});
  const areasC = areasOf(oldPicture, newPicture, frameC, mapC);
  console.log(`C. through the move: ${areasC.length} area(s) ${JSON.stringify(areasC.map((a) => [a.kind, a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1, a.pixels]))}`);
}
