// The front desk (ROADMAP desk 1): checks the real type of both files (IN-3),
// their sizes (IN-5, SPEC section 7) and whether they can be paired (IN-4,
// locked decision 6). Page and megapixel limits need the file opened, so the
// readers check those in their own stages.

import { LIMITS } from '../model/limits.ts';
import { MESSAGES, type RefusalMessage } from '../model/messages.ts';
import type { FileFormat } from '../model/file.ts';
import type { Refusal } from '../model/result.ts';
import { HEAD_BYTES, detectFormat, extensionOf, isZip, looksBinary, type Detection } from './detect.ts';
import { entryForFile, FORMAT_OF_READER, isPlainTxt, pairReader, type CodeFormat } from './codeFormats.ts';
import { hasEncryptedPackage, isCompoundFile } from './cfb.ts';
import { ZIP_TAIL_BYTES, entryNames, findCentralDirectory, isWordListing } from './zip.ts';

export interface InputFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface Accepted {
  readonly kind: 'accepted';
  readonly old: FileFormat;
  readonly new: FileFormat;
}

const RASTER: readonly FileFormat[] = ['png', 'jpg', 'webp'];

/**
 * The extensions a name may carry for each format.
 *
 * The code family has no endings of its own here: every ending it knows is in
 * `codeFormats.ts`, and the table holds each ending in exactly one place.
 */
const EXTENSIONS: Record<FileFormat, readonly string[]> = {
  pdf: ['pdf'], docx: ['docx'], txt: ['txt'], md: ['md', 'markdown'],
  png: ['png'], jpg: ['jpg', 'jpeg'], webp: ['webp'], svg: ['svg'], code: [],
};

/** Locked decision 6. */
export function canPair(a: FileFormat, b: FileFormat): boolean {
  if (RASTER.includes(a) && RASTER.includes(b)) return true;
  return a === b;
}

/**
 * The limit of one file, read from LIMITS.
 *
 * Stage 12 Part H, the owner's answer of 2026-11-30, 12.18: **only a plain TXT file** is
 * compared up to LIMITS.textBytes (2 MB). Every other file of the Text & Code family is held
 * to LIMITS.codeBytes (1 MB): the other endings the TXT reader reads (.text, .rst, .adoc,
 * .asciidoc, .org, .tex, .bib, .mdx), the whole names (.cursorrules and CMakeLists.txt, which
 * is a project file that ends in .txt), the code files and the Markdown files. The reader does
 * not change: a .rst file is still read by the TXT reader.
 */
function formatLimit(format: FileFormat, name: string): number {
  if (format === 'txt') return isPlainTxt(name, extensionOf(name)) ? LIMITS.textBytes : LIMITS.codeBytes;
  // The code family (the line reader) has its own limit, 1 MB (Stage 12 Part E4, the owner's
  // answer of 2026-11-27, decision 12.15). It is the same number as the Markdown limit, and
  // the same byte rule (MB means 1,000,000 bytes).
  if (format === 'code') return LIMITS.codeBytes;
  // Markdown has its own limit, smaller than the text one (SPEC Stage 10 decision 188).
  if (format === 'md') return LIMITS.mdBytes;
  if (format === 'svg') return LIMITS.svgBytes;
  return LIMITS.anyFileBytes;
}

/**
 * Why a file of no supported type is refused (SPEC "Stage 3 decisions" 27). A
 * name that claims one of the eight formats on bytes that are not that format
 * is a damaged file. A name with no extension never gets a dot before it.
 *
 * One exception comes first (Stage 4 decision 47): a .docx that is a Compound
 * File container holding an EncryptedPackage stream is a password-protected
 * Word file. `whole` must then be the whole file; without it, or for a
 * container without that stream (an old .doc renamed), the usual rules apply.
 *
 * Stage 12 Part D: a name of the Text & Code family whose bytes are not text is a
 * damaged file as well (the rule of probe 8b), and now for the class (3) files
 * too: a binary .py file is damaged (probe 8), not "unsupported".
 */
function unsupported(name: string, whole?: Uint8Array, head?: Uint8Array): RefusalMessage {
  const extension = extensionOf(name);
  if (whole && extension === 'docx' && isCompoundFile(whole) && hasEncryptedPackage(whole)) return MESSAGES.passwordProtectedWord;
  const entry = entryForFile(name, extension);
  if (entry && head && looksBinary(head)) return MESSAGES.damaged;
  if (Object.values(EXTENSIONS).some((list) => list.includes(extension))) return MESSAGES.damaged;
  return extension ? MESSAGES.unsupportedFormat(extension) : MESSAGES.unsupportedKind;
}

type Started = { ok: true; detected: Detection } | { ok: false; refusal: Refusal };

/**
 * The checks one file's size and first bytes already decide (IN-3, IN-5).
 * `bytes` may be only the start of a file of `size` bytes.
 */
function checkStart(name: string, size: number, bytes: Uint8Array, side: 'old' | 'new'): Started {
  const refuse = (message: RefusalMessage): Started => ({ ok: false, refusal: { kind: 'refused', file: side, message } });
  // The size check needs no parsing, so it runs first.
  if (size > LIMITS.anyFileBytes) return refuse(MESSAGES.fileTooLarge(size, LIMITS.anyFileBytes));
  const detected = detectFormat(bytes, name);
  if (detected.supported) {
    const limit = formatLimit(detected.format, name);
    if (size > limit) return refuse(MESSAGES.fileTooLarge(size, limit));
  } else if (bytes.length < size && waitsForMore(name, bytes)) {
    // Decided by readFile, which reads what it needs.
  } else {
    return refuse(unsupported(name, bytes.length === size ? bytes : undefined, bytes));
  }
  return { ok: true, detected };
}

/**
 * Files the first bytes cannot decide: a zip, told apart from its end, and a
 * Compound File container named .docx, which may be a password-protected Word
 * file (decision 47).
 */
const waitsForMore = (name: string, head: Uint8Array) =>
  isZip(head) || (isCompoundFile(head) && extensionOf(name) === 'docx');

type Checked = { ok: true; format: FileFormat; code?: CodeFormat } | { ok: false; refusal: Refusal };

function checkOne(file: InputFile, side: 'old' | 'new'): Checked {
  const start = checkStart(file.name, file.bytes.length, file.bytes, side);
  if (!start.ok) return start;
  // The whole file is here, so checkStart refused anything unsupported.
  if (!start.detected.supported) return { ok: false, refusal: { kind: 'refused', file: side, message: unsupported(file.name, file.bytes, file.bytes) } };
  const format = start.detected.format;
  // The entry of the Text & Code family counts only when the reader it names is the
  // reader the file was read by: a file whose bytes are a PDF is a PDF, whatever its
  // name says.
  const entry = entryForFile(file.name, extensionOf(file.name));
  const code = entry && FORMAT_OF_READER[entry.reader] === format ? entry : undefined;
  return { ok: true, format, ...(code ? { code } : {}) };
}

/** A file not read yet: a browser File, or anything shaped like one. */
export interface FileSource {
  readonly name: string;
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface ReadFile {
  readonly kind: 'read';
  readonly file: InputFile;
}

const bytesOf = async (file: FileSource, start: number, end: number) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer());

/**
 * Whether a zip holds a Word document, from its file list alone. The list sits
 * at the end of the zip, so only the end is read: first the last
 * ZIP_TAIL_BYTES, then the list itself if the tail did not reach all of it.
 */
async function isWordZip(file: FileSource): Promise<boolean> {
  const tailStart = Math.max(0, file.size - ZIP_TAIL_BYTES);
  const tail = await bytesOf(file, tailStart, file.size);
  const directory = findCentralDirectory(tail, file.size);
  if (!directory) return false;
  const listing = directory.offset >= tailStart
    ? tail.subarray(directory.offset - tailStart, directory.offset - tailStart + directory.size)
    : await bytesOf(file, directory.offset, directory.offset + directory.size);
  const names = entryNames(listing);
  return names !== undefined && isWordListing(names);
}

/**
 * Reads one file, but only once it is known to be within its limits (IN-5,
 * SPEC "Stage 3 decisions" 25). The size comes from file.size, so a file over
 * 50 MB is refused before any of its bytes are read. The text and SVG limits
 * need the type, which needs only the first HEAD_BYTES, so a file over those
 * is refused before the rest is read. A zip that is not a Word file is refused
 * from the file list at its end. A refused file is never loaded.
 */
export async function readFile(file: FileSource, side: 'old' | 'new'): Promise<ReadFile | Refusal> {
  if (file.size > LIMITS.anyFileBytes) {
    return { kind: 'refused', file: side, message: MESSAGES.fileTooLarge(file.size, LIMITS.anyFileBytes) };
  }
  const head = await bytesOf(file, 0, HEAD_BYTES);
  const start = checkStart(file.name, file.size, head, side);
  if (!start.ok) return start.refusal;
  // Only a file longer than its head that waitsForMore gets here unrecognised (checkStart).
  if (!start.detected.supported && isZip(head)) {
    if (!(await isWordZip(file))) return { kind: 'refused', file: side, message: unsupported(file.name, undefined, head) };
  } else if (!start.detected.supported) {
    // A Compound File named .docx: its directory can sit anywhere, so it is read whole (50 MB at most).
    return { kind: 'refused', file: side, message: unsupported(file.name, new Uint8Array(await file.arrayBuffer()), head) };
  }
  return { kind: 'read', file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } };
}

/**
 * A pair the line reader reads is compared up to LIMITS.codeBytes on both sides (Stage 12 Part
 * E4, decision 12.15). The refusal names the file that is over the limit, and its wording is the
 * one every other size refusal uses (MESSAGES.fileTooLarge), with the number read from LIMITS.
 */
function pairTooBig(oldBytes: number, newBytes: number): Refusal | undefined {
  if (oldBytes > LIMITS.codeBytes) {
    return { kind: 'refused', file: 'old', message: MESSAGES.fileTooLarge(oldBytes, LIMITS.codeBytes) };
  }
  if (newBytes > LIMITS.codeBytes) {
    return { kind: 'refused', file: 'new', message: MESSAGES.fileTooLarge(newBytes, LIMITS.codeBytes) };
  }
  return undefined;
}

/**
 * Whether both files of a pair are plain TXT files (Stage 12 Part H, the owner's answer of
 * 2026-11-30, 12.18, and the owner's answer of 2026-12-02, 12.35). Only such a pair is compared
 * up to LIMITS.textBytes (2 MB); every
 * other text or code pair is held to LIMITS.codeBytes (1 MB) on both sides.
 */
function bothPlainTxt(a: InputFile, b: InputFile): boolean {
  return isPlainTxt(a.name, extensionOf(a.name)) && isPlainTxt(b.name, extensionOf(b.name));
}

/** Run every check that can be made before reading the files. */
export function checkFiles(oldFile: InputFile, newFile: InputFile): Accepted | Refusal {
  const o = checkOne(oldFile, 'old');
  if (!o.ok) return o.refusal;
  const n = checkOne(newFile, 'new');
  if (!n.ok) return n.refusal;
  // Stage 12 Part C: the pairing rule of the owner's answer of 2026-11-24, question
  // 12.1 (the plan's section 5). When both files use the same reader, that reader is
  // used; when they would use different readers, both are read by the line reader.
  if (o.code && n.code) {
    // Stage 12 Part D: the line reader exists, so the pair is read instead of refused.
    const reader = pairReader(o.code.reader, n.code.reader);
    // Stage 12 Part H, the owner's answer of 2026-11-30, 12.18: only two plain TXT files are
    // compared up to LIMITS.textBytes (2 MB). Every other text or code pair is held to
    // LIMITS.codeBytes (1 MB) on BOTH sides, whatever the two files' own endings are: a .txt of
    // 2 MB is refused against a .md, a .rst or a .py, even though a .txt of 2 MB against a .txt
    // is compared. The refusal names the file that is over the limit.
    if (!bothPlainTxt(oldFile, newFile)) {
      const tooBig = pairTooBig(oldFile.bytes.length, newFile.bytes.length);
      if (tooBig) return tooBig;
    }
    const format = FORMAT_OF_READER[reader];
    return { kind: 'accepted', old: format, new: format };
  }
  if (!canPair(o.format, n.format)) {
    // Blame the file whose contents do not match its name, if only one does not.
    const misnamed = (file: InputFile, format: FileFormat, code?: CodeFormat) =>
      code ? false : !EXTENSIONS[format].includes(extensionOf(file.name));
    const oldBad = misnamed(oldFile, o.format, o.code);
    const newBad = misnamed(newFile, n.format, n.code);
    const file = oldBad === newBad ? 'both' : oldBad ? 'old' : 'new';
    return { kind: 'refused', file, message: MESSAGES.cannotPair };
  }
  return { kind: 'accepted', old: o.format, new: n.format };
}
