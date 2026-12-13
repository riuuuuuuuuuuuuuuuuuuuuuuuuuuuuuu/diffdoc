// The release check (Stage 11 Part A, plan section 2.2 and section 10 item 2).
//
// A release needs two files that are **not** in the repository, because they are
// fetched on demand and served from our own origin:
// - the English reading model of the scanned pages (`eng.traineddata.gz`, about 11 MB)
//   with the licence that comes with it (`LICENSE.tessdata`),
// - the font of the PDF report (Noto Sans Regular, one TTF file) with the SIL Open Font
//   License beside it (`OFL-NotoSans.txt`).
//
// It needs one more file that **is** in the repository: the licence of the syntax colours
// (`licences/refractor-LICENSE.txt`, Stage 12 Part E2), which the build copies into the
// built site and the Privacy section names. Stage 13 Part F adds the licence of `cfb`
// (`licences/cfb-LICENSE.txt`, the Apache-2.0 licence of the package that opens DOC files),
// which the Privacy section names the same way.
//
// The build only **warns** when one of them is missing (apps/web/vite.config.ts), so a
// site without them can be built and would ship a **broken reading of scanned pages and a
// broken PDF report** with nothing saying so. This check is the gate: it **fails** (exit 1)
// with a plain message naming what is missing, so a site without the files is never
// deployed. A developer's local build may still only warn; this check is run by hand and by
// the deploy build (Stage 11 Part H).
//
// Run after the build:  node scripts/check-release.mjs [dir of the built site]
// Exits with code 1 when the site is not built, or when one of the files is missing,
// empty, or not the bytes the fetch script checked.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDF_FONT_FILES } from './fetch-pdf-font.mjs';
import { OCR_MODEL_FILES } from './fetch-ocr-model.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = process.argv[2] ? join(process.cwd(), process.argv[2]) : join(root, 'apps', 'web', 'dist');

/** The file the fetch script checks, by its name in the fetch script's own list. */
const fetched = (files, name) => {
  const file = files.find((f) => f.name === name);
  if (!file) throw new Error(`The fetch script's own list has no file called ${name}.`);
  return file;
};

/**
 * The four files the built site must hold, each with the bytes the fetch script checked
 * (the SHA-256 is the fetch script's own, so the check cannot drift from it).
 */
const REQUIRED = [
  {
    path: 'tesseract/eng.traineddata.gz',
    what: 'the English reading model of the scanned pages',
    source: fetched(OCR_MODEL_FILES, 'eng.traineddata.gz'),
  },
  {
    path: 'tesseract/LICENSE.tessdata',
    what: "the licence of the reading model (the Tesseract project's COPYING file)",
    source: fetched(OCR_MODEL_FILES, 'COPYING'),
  },
  {
    path: 'fonts/NotoSans-Regular.ttf',
    what: "the font of the PDF report (Noto Sans Regular)",
    source: fetched(PDF_FONT_FILES, 'NotoSans-Regular.ttf'),
  },
  {
    path: 'fonts/OFL-NotoSans.txt',
    what: 'the licence of the report\'s font (the SIL Open Font License, in full)',
    source: fetched(PDF_FONT_FILES, 'OFL.txt'),
  },
];

/**
 * The files the built site must hold that are IN the repository: the licence of the syntax
 * colours (Stage 12 Part E2) and the licence of `cfb` (Stage 13 Part F). The check compares the
 * built site's copy with the repository's own, byte for byte, so the two cannot drift apart.
 */
const LICENCE_FILES = [
  {
    path: 'licences/refractor-LICENSE.txt',
    what: "the licence of the syntax colours (refractor's and Prism's, MIT)",
    source: join(root, 'apps', 'web', 'public', 'licences', 'refractor-LICENSE.txt'),
  },
  {
    path: 'licences/cfb-LICENSE.txt',
    what: "the licence of cfb, which opens DOC files (Apache-2.0)",
    source: join(root, 'apps', 'web', 'public', 'licences', 'cfb-LICENSE.txt'),
  },
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

if (!existsSync(join(dist, 'index.html'))) {
  console.log(`The site is not built in ${dist}. Run "npm run build" first.`);
  process.exit(1);
}

const problems = [];
for (const { path, what, source } of REQUIRED) {
  const full = join(dist, path);
  if (!existsSync(full)) {
    problems.push(`${path} is missing (${what})`);
    continue;
  }
  const bytes = readFileSync(full);
  if (bytes.length === 0) {
    problems.push(`${path} is empty (${what})`);
    continue;
  }
  if (bytes.length !== source.bytes) {
    problems.push(`${path} has ${bytes.length.toLocaleString('en')} bytes, expected ${source.bytes.toLocaleString('en')} (${what})`);
    continue;
  }
  const hash = sha256(bytes);
  if (hash !== source.sha256) {
    problems.push(`${path} has the SHA-256 ${hash}, expected ${source.sha256} (${what})`);
  }
}

for (const { path, what, source } of LICENCE_FILES) {
  const full = join(dist, path);
  if (!existsSync(full)) {
    problems.push(`${path} is missing (${what})`);
    continue;
  }
  const bytes = readFileSync(full);
  if (bytes.length === 0) {
    problems.push(`${path} is empty (${what})`);
    continue;
  }
  if (!existsSync(source)) {
    problems.push(`the repository's own copy of ${what} is missing (${source})`);
    continue;
  }
  const own = readFileSync(source);
  if (bytes.length !== own.length || sha256(bytes) !== sha256(own)) {
    problems.push(`${path} is not the repository's own copy of ${what} (${source})`);
  }
}

if (problems.length) {
  console.log(`The release check failed: ${problems.length} problem(s) in the built site.`);
  for (const problem of problems) console.log(`  - ${problem}`);
  console.log('These files were looked for:');
  for (const { path, what } of REQUIRED) console.log(`  - ${path} (${what})`);
  for (const { path, what } of LICENCE_FILES) console.log(`  - ${path} (${what})`);
  console.log('Fetch them with "node scripts/fetch-ocr-model.mjs" and "node scripts/fetch-pdf-font.mjs", then build again.');
  process.exit(1);
}

console.log('The built site holds all four fetched files, with the bytes the fetch scripts checked:');
for (const { path, what, source } of REQUIRED) {
  const bytes = statSync(join(dist, path)).size;
  console.log(`  - ${path}: ${bytes.toLocaleString('en')} bytes (${what})`);
}
console.log('And the licences the Privacy section names, byte for byte the repository\'s own copies:');
for (const { path, what } of LICENCE_FILES) {
  const bytes = statSync(join(dist, path)).size;
  console.log(`  - ${path}: ${bytes.toLocaleString('en')} bytes (${what})`);
}
