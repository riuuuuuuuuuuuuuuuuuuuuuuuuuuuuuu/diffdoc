// What is at a stray tile? (Stage 11 Part G2)
//
// Prints the old frame and the new picture around one of the stray areas: the pixels
// of the old picture, the pixels of the new picture (in the old frame's place), and
// the difference map's bytes.
//
// Usage: node tools/browser-checks/stray-tiles-look.mjs <old.png> <new.png> <x> <y>
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readPng } from '../../packages/engine/src/readers/png/read.ts';
import { comparisonFrame } from '../../packages/engine/src/compare/pictures/compare.ts';
import { cutoffByte, differenceMap, framedReader, reader } from '../../packages/engine/src/compare/pictures/measure.ts';
import { SENSITIVITY } from '../../packages/engine/src/compare/pictures/settings.ts';

const read = (path) => {
  const b = readFileSync(resolve(path));
  const opened = readPng(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
  return opened.pixels;
};

const oldPicture = read(process.argv[2]);
const newPicture = read(process.argv[3]);
const at = Number(process.argv[4]);
const ay = Number(process.argv[5]);
const frame = comparisonFrame(oldPicture, newPicture, undefined);
const map = differenceMap(frame.matched?.old ?? oldPicture, frame.matched?.new ?? newPicture, frame, () => {});
const cut = cutoffByte(SENSITIVITY);
console.log(`the frame: scale ${frame.scale.toFixed(4)}, covered ${frame.covered.width} x ${frame.covered.height}; the fitted blur: ${frame.matched ? `sigma ${frame.matched.sigma} on the ${frame.matched.side}` : 'none'}`);

const oldAt = reader(frame.matched?.old ?? oldPicture);
const newAt = framedReader(frame.matched?.new ?? newPicture, frame);
const o = new Float64Array(4), n = new Float64Array(4);
console.log(`the difference map around (${at}, ${ay}) (the cut-off byte is ${cut}):`);
for (let y = ay - 3; y <= ay + 3; y++) {
  const row = [];
  for (let x = at - 6; x <= at + 8; x++) {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) { row.push('  . '); continue; }
    row.push(String(map.data[y * map.width + x]).padStart(3));
  }
  console.log(`  y=${y}: ${row.join(' ')}`);
}
console.log('the old picture (grey) and the new picture in the old frame (grey):');
for (let y = ay - 3; y <= ay + 3; y++) {
  const o1 = [], n1 = [];
  for (let x = at - 6; x <= at + 8; x++) {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) { o1.push(' . '); n1.push(' . '); continue; }
    oldAt(x, y, o); newAt(x, y, n);
    o1.push(String(Math.round(o[0])).padStart(3));
    n1.push(String(Math.round(n[0])).padStart(3));
  }
  console.log(`  y=${y}: old ${o1.join(' ')}   new ${n1.join(' ')}`);
}
