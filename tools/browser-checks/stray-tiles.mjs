// The stray tiles of the ROADMAP's Stage 11: "1 to 2 stray tiles at some fractional ratios
// between two pictures' sizes" (not traced until now).
//
// This script takes a real photo, makes copies of it at several fractional sizes (the
// photo itself is not changed), and compares each copy with the photo. A copy of the
// same picture must give no changes at all; a stray tile is a small area that appears
// all the same.
//
// Usage: node tools/browser-checks/stray-tiles.mjs [--out <dir>] [--ratio 1.5] ...
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { compareFiles } from '../../packages/engine/src/compare.ts';
import { useDecoder } from '../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../packages/engine/src/readers/raster/sharp-decoder.node.ts';

useDecoder(sharpDecoder);
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = resolve(option('--out', join(ROOT, 'review-shots/s11-g2/stray-tiles')));
const source = resolve(option('--source', join(ROOT, 'answer-key/pairs/img-34-real-market/old.jpg')));
const ratios = (option('--ratios', '1.25,1.5,1.75,2,0.75,0.8,0.9,1.1,1.2,1.333,1.6') ?? '').split(',').map(Number);
mkdirSync(out, { recursive: true });

const sourceWidth = Number(option('--width', '960'));
const photo = await sharp(source).removeAlpha()
  .resize(sourceWidth, undefined, { fit: 'inside' })
  .raw().toBuffer({ resolveWithObject: true });
const W = photo.info.width, H = photo.info.height;
console.log(`the photo: ${source.replace(`${ROOT}/`, '')} (${W} x ${H})`);

const compare = async (oldBytes, newBytes, oldName, newName) => {
  const outcome = await compareFiles({ name: oldName, bytes: new Uint8Array(oldBytes) }, { name: newName, bytes: new Uint8Array(newBytes) }, {});
  if (outcome.kind !== 'result') return { kind: outcome.kind, message: outcome.message, changes: [] };
  return {
    kind: outcome.kind,
    changes: outcome.changes.map((c) => ({ label: c.label, type: c.type, position: c.position, box: c.detail?.box })),
  };
};

const oldPng = await sharp(photo.data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
writeFileSync(join(out, 'original.png'), oldPng);

for (const ratio of ratios) {
  const w = Math.round(W * ratio), h = Math.round(H * ratio);
  const png = await sharp(photo.data, { raw: { width: W, height: H, channels: 3 } })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .png().toBuffer();
  const name = `ratio-${ratio}-${w}x${h}.png`;
  writeFileSync(join(out, name), png);
  const result = await compare(oldPng, png, 'original.png', name);
  const areas = result.changes.filter((c) => c.label.startsWith('Area'));
  console.log(`ratio ${ratio} (${w} x ${h}): ${areas.length} area(s)` +
    (areas.length ? ` · ${areas.map((a) => JSON.stringify(a)).join(' ; ')}` : '') +
    (result.changes.length && !areas.length ? ` · other: ${result.changes.map((c) => c.label).join(', ')}` : ''));
}
