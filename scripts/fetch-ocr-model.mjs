// Fetches the English OCR model (the "standard" eng.traineddata.gz of the Tesseract
// project's tessdata, version 4.0.0) and the licence file that comes with it, into a
// gitignored folder. The model is about 10.9 MB, so it is not in the repository
// (Stage 7 Part B: the model is served from our own site, never from a CDN).
//
// The file is checked against a SHA-256 recorded here, so a wrong or truncated
// download is never used.
//
//   node scripts/fetch-ocr-model.mjs
//
// The folder (answer-key/.cache/ocr/) is used by two things:
// - scripts/eval.mjs, which reads the model from disk in Node (Stage 7 Part C),
// - the web build, whose tesseractFiles plugin copies the model into dist/tesseract/
//   so the site serves it from our own origin (apps/web/vite.config.ts).
//
// The licence of the model (the Tesseract project's COPYING file, which states that
// the data is licensed under the Apache License, Version 2.0) is fetched next to it
// and is served next to the model, as the owner approved on 2026-11-10.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Where the fetched files live. Gitignored (see .gitignore). */
export const OCR_MODEL_DIR = join(root, 'answer-key', '.cache', 'ocr');

/** The files to fetch: the model and the licence that comes with it. */
export const OCR_MODEL_FILES = [
  {
    name: 'eng.traineddata.gz',
    url: 'https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz',
    bytes: 10_923_060,
    sha256: 'ed350f3752f81ee8f38769edc14d92d997dababe23b565c59879372cc46a2468',
  },
  {
    name: 'COPYING',
    url: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata/4.0.0/COPYING',
    bytes: 691,
    sha256: '85c31da65107d18490666cc8e3af6373b5303fb57f82b97119d47ad219896800',
  },
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The file's path in the cache folder. */
export function ocrModelPath(name) {
  return join(OCR_MODEL_DIR, name);
}

/** True when the file is in the cache and its bytes are the ones we expect. */
function isGood(file) {
  const path = ocrModelPath(file.name);
  if (!existsSync(path)) return false;
  if (statSync(path).size !== file.bytes) return false;
  return sha256(readFileSync(path)) === file.sha256;
}

/**
 * Fetches every file that is not in the cache yet, or whose bytes are not the
 * expected ones. Returns the paths of the files.
 */
export async function ensureOcrModel() {
  mkdirSync(OCR_MODEL_DIR, { recursive: true });
  for (const file of OCR_MODEL_FILES) {
    const path = ocrModelPath(file.name);
    if (isGood(file)) continue;
    const response = await fetch(file.url, { redirect: 'follow' });
    if (!response.ok) throw new Error(`${file.url}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== file.bytes) {
      throw new Error(`${file.name}: got ${bytes.length} bytes, expected ${file.bytes}`);
    }
    const hash = sha256(bytes);
    if (hash !== file.sha256) {
      throw new Error(`${file.name}: SHA-256 ${hash}, expected ${file.sha256}`);
    }
    writeFileSync(path, bytes);
  }
  return OCR_MODEL_FILES.map((file) => ocrModelPath(file.name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = await ensureOcrModel();
  for (const path of paths) {
    const bytes = statSync(path).size;
    console.log(`${path}: ${bytes.toLocaleString('en')} bytes`);
  }
}
