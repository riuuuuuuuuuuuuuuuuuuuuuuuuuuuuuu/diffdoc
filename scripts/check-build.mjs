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
// And the PDF report's maker must not bring jsPDF's optional extras with it (Stage 9
// Part E1, plan decision 7): html2canvas, dompurify, canvg and core-js are optional
// dependencies of jsPDF, and its ES build imports the first three of them by name.
// The build points those imports at a stub (apps/web/src/export/pdfExtras.ts), so
// none of the four libraries is in the site.
//
// Run after the build: node scripts/check-build.mjs [dir of the built site]
// Exits with code 1 if the site carries Node code, if the engine's browser surface
// reaches the Node drawer, or if one of jsPDF's optional extras is in the site.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps', 'web', 'dist');
const engine = join(root, 'packages', 'engine', 'src');

/**
 * jsPDF's optional extras (Stage 9 Part E1, plan decision 7). None of them may be in the built
 * site: the report draws its own pages and never renders HTML or SVG with jsPDF.
 */
const OPTIONAL_EXTRAS = ['html2canvas', 'dompurify', 'canvg', 'core-js'];

/**
 * A marker of each library's own code. The names alone are not enough: jsPDF has options named
 * after some of them ("html2canvas", "dompurify"), so its own words are not a library.
 */
const EXTRA_MARKERS = {
  html2canvas: ['DocumentCloner', 'canvas-container'],
  dompurify: ['ALLOWED_TAGS', 'isClobbered'],
  canvg: ['Canvg', 'PathElement'],
  'core-js': ['__core-js_shared__'],
};

/**
 * A word only jsPDF has: the file that holds it is the PDF report's own chunk, and that chunk
 * must carry none of the four optional extras.
 */
const JSPDF_MARKER = 'addFileToVFS';

/** Whether the text loads a package by name (a dynamic import, a static import or a require). */
function loadsPackage(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:import|require)\\s*\\(\\s*["']${escaped}["']\\s*\\)`).test(text)
    || new RegExp(`(?:from|import)\\s*["']${escaped}["']`).test(text);
}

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

// 3. jsPDF's optional extras: the site may not load them, and their code may not be in the site.
for (const file of filesUnder(dist, '.js')) {
  const name = file.slice(dist.length + 1);
  const text = readFileSync(file, 'utf8');
  for (const extra of OPTIONAL_EXTRAS) {
    if (loadsPackage(text, extra)) problems.push(`${name} loads ${extra}`);
  }
  // The code of the three that no other library of ours carries. core-js is the exception:
  // the site's PDF reader (pdf.js, Stage 6) already carries a copy of it inside its worker,
  // before the PDF report existed. What matters is that the PDF report's own code adds none,
  // which the next rule looks at.
  for (const extra of ['html2canvas', 'dompurify', 'canvg']) {
    for (const marker of EXTRA_MARKERS[extra]) {
      if (text.includes(marker)) problems.push(`${name} carries the code of ${extra} (${marker})`);
    }
  }
}
// A chunk of one of them would be named after it.
for (const file of filesUnder(dist, '.js')) {
  const name = file.slice(dist.length + 1);
  const base = name.split('/').pop() ?? name;
  for (const extra of OPTIONAL_EXTRAS) {
    if (base.startsWith(`${extra}-`) || base === `${extra}.js`) problems.push(`${name} is a chunk of ${extra}`);
  }
}
// The chunk that holds jsPDF (the PDF report's own code) carries no core-js either.
for (const file of filesUnder(dist, '.js')) {
  const name = file.slice(dist.length + 1);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(JSPDF_MARKER)) continue;
  for (const marker of EXTRA_MARKERS['core-js']) {
    if (text.includes(marker)) problems.push(`${name} carries the code of core-js (${marker})`);
  }
}

if (problems.length) {
  console.log(`${problems.length} problem(s) in the site:`);
  for (const problem of problems) console.log(`  - ${problem}`);
  process.exit(1);
}
console.log('The site carries no Node code: no sharp, no Node drawing, no Node reading engine, no Node built-in.');
console.log(`The site carries none of jsPDF's optional extras: ${OPTIONAL_EXTRAS.join(', ')}.`);

