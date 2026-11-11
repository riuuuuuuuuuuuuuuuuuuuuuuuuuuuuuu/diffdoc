// The built site must not carry any Node code (Stage 6 Part K1, SPEC decision 153).
//
// The SVG is drawn in the browser by the page (apps/web/src/svgDrawing.ts: an <img>
// and a canvas). The Node drawing (readers/svg/draw.node.ts, sharp) belongs to the
// answer key and the engine's tests only. If it ever reached the site, the bundle
// would carry a native module that cannot run in a browser.
//
// The reading engine of a scanned page is the same in this way (Stage 7 Part C): the
// Node one (readers/pdf/ocr.node.ts, tesseract.js) belongs to the answer key and the
// engine's tests only, and the site's own reading engine comes later (Part E).
//
// Run after the build: node scripts/check-build.mjs
// Exits with code 1 if the site carries Node code, or if the engine's browser
// surface reaches the Node drawer.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps', 'web', 'dist');
const engine = join(root, 'packages', 'engine', 'src');

/** Every file under a folder, as paths relative to it. */
function filesUnder(folder, extension) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(extension)) out.push(path);
    }
  };
  walk(folder);
  return out;
}

const problems = [];

// 1. The engine's browser surface: nothing but a test may reach the Node drawer,
//    and only a Node-only module (the repo's ".node.ts" convention) may import sharp.
for (const file of filesUnder(engine, '.ts')) {
  const name = file.slice(engine.length + 1);
  if (name.endsWith('.test.ts')) continue; // the tests may draw with sharp
  const text = readFileSync(file, 'utf8');
  if (/from\s+'[^']*\.node\.ts'/.test(text)) problems.push(`${name} imports a Node-only module`);
  if (/from\s+'sharp'/.test(text) && !name.endsWith('.node.ts')) problems.push(`${name} imports sharp`);
}

// 2. The built site: no sharp, no Node drawing, no Node built-in, nothing externalised.
if (!existsSync(dist)) {
  console.log('The site is not built; nothing to check.');
  process.exit(0);
}
for (const file of filesUnder(dist, '.js')) {
  const name = file.slice(dist.length + 1);
  const text = readFileSync(file, 'utf8');
  if (/"sharp"/.test(text)) problems.push(`${name} carries the sharp library`);
  if (/draw\.node/.test(text)) problems.push(`${name} carries the Node drawing`);
  if (/ocr\.node/.test(text)) problems.push(`${name} carries the Node reading engine`);
  if (/["'`]node:[a-z_]/.test(text)) problems.push(`${name} carries a Node built-in`);
  if (/__vite-browser-external/.test(text)) problems.push(`${name} carries a module Vite could not bundle`);
}

if (problems.length) {
  console.log(`${problems.length} problem(s) in the site:`);
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
console.log('The site carries no Node code: no sharp, no Node drawing, no Node reading engine, no Node built-in.');
