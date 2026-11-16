// Fetches the font of the PDF report (Noto Sans Regular, one TTF file) and the licence that
// comes with it, into a gitignored folder. The font is about 431 KB, so it is not in the
// repository (Stage 9 Part E1, plan decision 7 and the owner's answer of 2026-11-16): the site
// serves it from our own origin, never from a CDN.
//
// The font comes from the official Noto fonts release on GitHub (the notofonts organisation,
// the latin-greek-cyrillic repository, the NotoSans-v2.015 release). The release is one zip;
// the script takes two files out of it: the static TrueType file (NotoSans/unhinted/ttf/
// NotoSans-Regular.ttf) and the OFL licence (OFL.txt). The zip and both files are checked
// against a SHA-256 recorded here, so a wrong or truncated download is never used.
//
//   node scripts/fetch-pdf-font.mjs
//
// The folder (answer-key/.cache/pdf-font/) is used by two things:
// - the web build, whose font plugin copies the font and its licence into dist/fonts/ so the
//   site serves them from our own origin (apps/web/vite.config.ts),
// - the tests that check the font against the scripts the PDF maker draws as text.
//
// The font's licence (the SIL Open Font License, in full) is fetched next to it and is served
// next to it, as the owner approved.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Where the fetched files live. Gitignored (see .gitignore). */
export const PDF_FONT_DIR = join(root, 'answer-key', '.cache', 'pdf-font');

/** The official Noto fonts release the font comes from. */
export const NOTO_SANS_RELEASE = {
  url: 'https://github.com/notofonts/latin-greek-cyrillic/releases/download/NotoSans-v2.015/NotoSans-v2.015.zip',
  bytes: 117_491_253,
  sha256: '0c34df072a3fa7efbb7cbf34950e1f971a4447cffe365d3a359e2d4089b958f5',
};

/** The files to fetch: the font and the licence that comes with it, and where they are in the zip. */
export const PDF_FONT_FILES = [
  {
    name: 'NotoSans-Regular.ttf',
    inZip: 'NotoSans/unhinted/ttf/NotoSans-Regular.ttf',
    bytes: 431_364,
    sha256: 'f3961a9cde016d41a4879aecda1474d3a36d6bf54fa0e4643de029cc2248b0e8',
  },
  {
    name: 'OFL.txt',
    inZip: 'OFL.txt',
    bytes: 4_396,
    sha256: 'cee9892f9f0cc8fe882c9e9537ee6a89621d86ee7ceaf70b02e2b2b1c25c061a',
  },
];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The file's path in the cache folder. */
export function pdfFontPath(name) {
  return join(PDF_FONT_DIR, name);
}

/** True when the file is in the cache and its bytes are the ones we expect. */
function isGood(file) {
  const path = pdfFontPath(file.name);
  if (!existsSync(path)) return false;
  if (statSync(path).size !== file.bytes) return false;
  return sha256(readFileSync(path)) === file.sha256;
}

/**
 * The file `name` out of a zip, as bytes. A small zip reader: the end-of-central-directory
 * record, the central directory, and the file's own local header. Stored (0) and deflated (8)
 * entries, which is what the Noto release has.
 */
export function fileFromZip(zip, name) {
  // The end of the central directory: it is at the end, before a comment of up to 64 KB.
  let end = -1;
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 65_557); at--) {
    if (zip.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw new Error('The file is not a zip: no end-of-central-directory record.');
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let k = 0; k < count; k++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('The zip is broken: no central directory entry.');
    const method = zip.readUInt16LE(at + 10);
    const compressed = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extraLength = zip.readUInt16LE(at + 30);
    const commentLength = zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const entryName = zip.toString('utf8', at + 46, at + 46 + nameLength);
    if (entryName === name) {
      if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error(`${name}: the zip is broken: no local header.`);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + compressed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`${name}: the zip uses an unknown compression method (${method}).`);
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`${name} is not in the zip.`);
}

/**
 * Fetches every file that is not in the cache yet, or whose bytes are not the expected ones.
 * Returns the paths of the files.
 */
export async function ensurePdfFont() {
  mkdirSync(PDF_FONT_DIR, { recursive: true });
  const missing = PDF_FONT_FILES.filter((file) => !isGood(file));
  if (missing.length) {
    const response = await fetch(NOTO_SANS_RELEASE.url, { redirect: 'follow' });
    if (!response.ok) throw new Error(`${NOTO_SANS_RELEASE.url}: HTTP ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    if (zip.length !== NOTO_SANS_RELEASE.bytes) {
      throw new Error(`The release: got ${zip.length} bytes, expected ${NOTO_SANS_RELEASE.bytes}`);
    }
    const hash = sha256(zip);
    if (hash !== NOTO_SANS_RELEASE.sha256) {
      throw new Error(`The release: SHA-256 ${hash}, expected ${NOTO_SANS_RELEASE.sha256}`);
    }
    for (const file of missing) {
      const bytes = fileFromZip(zip, file.inZip);
      if (bytes.length !== file.bytes) {
        throw new Error(`${file.name}: got ${bytes.length} bytes, expected ${file.bytes}`);
      }
      const fileHash = sha256(bytes);
      if (fileHash !== file.sha256) {
        throw new Error(`${file.name}: SHA-256 ${fileHash}, expected ${file.sha256}`);
      }
      writeFileSync(pdfFontPath(file.name), bytes);
    }
  }
  return PDF_FONT_FILES.map((file) => pdfFontPath(file.name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = await ensurePdfFont();
  for (const path of paths) {
    const bytes = statSync(path).size;
    console.log(`${path}: ${bytes.toLocaleString('en')} bytes`);
  }
}
