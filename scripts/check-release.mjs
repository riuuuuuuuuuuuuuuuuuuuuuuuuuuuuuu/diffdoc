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
// It also enforces the 13.3 rule (Stage 13 Part I2, the owner's answer 13.34): the built site
// is searched for `new Function`, `Function(`, `eval(` and `innerHTML`, and the check fails on
// anything new (a match outside the allow-list below, or a file whose count grew).
//
// Run after the build:  node scripts/check-release.mjs [dir of the built site]
// Exits with code 1 when the site is not built, when one of the files is missing,
// empty, or not the bytes the fetch script checked, or when one of the four strings is new.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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

/**
 * The 13.3 rule, enforced as "fail on anything new" (Stage 13 Part I2, the owner's answer 13.34).
 *
 * The built site is searched for the four strings of 13.3. On 2026-12-14 the built site held 26
 * of them, all inside the libraries the site ships, and they are written down here: each file by
 * its stable name (the name Vite gives it, without the hash, so a new build of the same code has
 * the same name) with its exact count of each string. The check FAILS when one of the strings is
 * found in any other file (above all in DiffDoc's own code), or when a file's count of a string is
 * higher than the count written here. A count that goes down is not a failure. The site's
 * security policy (no 'unsafe-eval') stays as it is: a library that tries `eval` or `new Function`
 * is refused by the browser anyway.
 *
 * Each string is counted on its own, so "new Function(" counts once as "new Function" and once
 * as "Function(".
 */
const FORBIDDEN_STRINGS = ['new Function', 'Function(', 'eval(', 'innerHTML'];

const ALLOWED_MATCHES = {
  // The syntax colours (refractor and Prism): "eval(" twice and "Function(" once are words inside
  // the grammars' own regular expressions; "innerHTML" once is Prism's own helper for a page that
  // loads it as a script, which DiffDoc never calls.
  'assets/codeHighlight.js': { 'Function(': 1, 'eval(': 2, innerHTML: 1 },
  // The comparison worker: regenerator-runtime, bundled with a library of the worker
  // ("isGeneratorFunction(" and its fallback `Function("r", "regeneratorRuntime = r")`).
  'assets/compare.worker.js': { 'Function(': 2 },
  // jsPDF: "headerFunction(" (a method name), and the html() path that hands markup to DOMPurify,
  // which DiffDoc never calls (the build check proves DOMPurify is not in the site).
  'assets/jspdf.es.min.js': { 'Function(': 1, innerHTML: 4 },
  // The site's main chunk: DiffDoc's own code and React DOM. The five are React DOM's own
  // (`dangerouslySetInnerHTML` support and its list of property names); DiffDoc's own code has
  // none, so ONE more match here is a failure.
  'assets/main.js': { innerHTML: 5 },
  // pdf.js: its global-object fallback `Function("return this")()`.
  'assets/pdf.js': { 'Function(': 1 },
  // pdf.js's worker: the same fallback, and "handleTransferFunction(" twice (a method name).
  'assets/pdf.worker.js': { 'Function(': 3 },
  // tesseract.js's worker: regenerator-runtime (as above) and its global-object fallback
  // `new Function("return this")()`.
  'tesseract/worker.min.js': { 'new Function': 1, 'Function(': 5 },
};

/** The stable name of a built file: a file in assets/ loses the hash Vite gives it. */
const stableName = (path) => (path.startsWith('assets/') ? path.replace(/-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/, '$1') : path);

/** Files read as text whatever their bytes; any other file is read when it holds no NUL byte (as grep -I does). */
const TEXT_ENDINGS = /\.(m?js|cjs|html?|css|json|map|svg|xml|txt|webmanifest)$/i;

/** Every file of the built site, as paths relative to it with forward slashes. */
const listFiles = (dir, base = '') =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) => {
    const rel = base ? `${base}/${e.name}` : e.name;
    return e.isDirectory() ? listFiles(dir, rel) : [rel];
  });

const countOf = (text, needle) => {
  let n = 0;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) n++;
  return n;
};

/**
 * The four strings in the built site, by stable name: `{ found, problems }`. `found` maps a stable
 * name to its counts (files that share a stable name are added together); `problems` says, in
 * plain words, every match that is new.
 */
function checkForbiddenStrings(dir) {
  const found = {};
  for (const path of listFiles(dir)) {
    const bytes = readFileSync(join(dir, path));
    if (!TEXT_ENDINGS.test(path) && bytes.includes(0)) continue;
    const text = bytes.toString('latin1');
    for (const needle of FORBIDDEN_STRINGS) {
      const n = countOf(text, needle);
      if (!n) continue;
      const name = stableName(path);
      found[name] ??= { files: [], counts: {} };
      if (!found[name].files.includes(path)) found[name].files.push(path);
      found[name].counts[needle] = (found[name].counts[needle] ?? 0) + n;
    }
  }
  const problems = [];
  for (const [name, { files, counts }] of Object.entries(found)) {
    const allowed = ALLOWED_MATCHES[name];
    for (const [needle, n] of Object.entries(counts)) {
      const may = allowed?.[needle] ?? 0;
      if (n <= may) continue;
      problems.push(allowed
        ? `${files.join(', ')} holds "${needle}" ${n} time(s), and the allow-list allows ${may} for ${name}`
        : `${files.join(', ')} holds "${needle}" ${n} time(s), and ${name} is not on the allow-list`);
    }
  }
  return { found, problems };
}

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

const strings = checkForbiddenStrings(dist);

if (problems.length || strings.problems.length) {
  console.log(`The release check failed: ${problems.length + strings.problems.length} problem(s) in the built site.`);
  for (const problem of problems) console.log(`  - ${problem}`);
  for (const problem of strings.problems) console.log(`  - ${problem}`);
  if (problems.length) {
    console.log('These files were looked for:');
    for (const { path, what } of REQUIRED) console.log(`  - ${path} (${what})`);
    for (const { path, what } of LICENCE_FILES) console.log(`  - ${path} (${what})`);
    console.log('Fetch them with "node scripts/fetch-ocr-model.mjs" and "node scripts/fetch-pdf-font.mjs", then build again.');
  }
  if (strings.problems.length) {
    console.log(`The 13.3 rule (the owner's answer 13.34): the built site may hold ${FORBIDDEN_STRINGS.map((s) => `"${s}"`).join(', ')} only in the files of the allow-list in scripts/check-release.mjs, and never more often than it says.`);
  }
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
const total = Object.values(strings.found).reduce((sum, { counts }) => sum + Object.values(counts).reduce((a, b) => a + b, 0), 0);
console.log(`And no new ${FORBIDDEN_STRINGS.map((s) => `"${s}"`).join(', ')} (the 13.3 rule, 13.34): ${total} in all, each in a file of the allow-list and within its count:`);
for (const [name, { files, counts }] of Object.entries(strings.found)) {
  const allowed = ALLOWED_MATCHES[name] ?? {};
  console.log(`  - ${name} (${files.join(', ')}): ${Object.entries(counts).map(([s, n]) => `"${s}" ${n} of ${allowed[s] ?? 0}`).join(', ')}`);
}
