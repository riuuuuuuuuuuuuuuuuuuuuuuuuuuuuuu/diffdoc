// IN-3: the real file type comes from the bytes, not the name.

import { NEW_FORMAT_ENDINGS, type FileFormat } from '../model/file.ts';
import { LIMITS } from '../model/limits.ts';
import { entryForFile, FORMAT_OF_READER } from './codeFormats.ts';
import { inspectContainer, isCompoundFile } from './cfb.ts';
import { isWordListing, zipKind, zipNames } from './zip.ts';

export type Detection =
  | { readonly supported: true; readonly format: FileFormat }
  | { readonly supported: false };

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((b, i) => bytes[offset + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The lowercase extension of a file name, without the dot, or "" if it has none. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

/** How many leading bytes are looked at to decide whether a file is text. */
const TEXT_SAMPLE = 8192;

/**
 * Whether the first bytes of a file say it is not text: a NUL byte in the first 8 KB
 * (the rule of SPEC "Stage 3 decisions" 27, measured by probe 8b).
 */
export function looksBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, TEXT_SAMPLE).includes(0);
}

/**
 * Every format but Word is told apart from this many leading bytes. A zip is
 * told apart (Word or not) from its end, where it lists its files (zip.ts).
 */
export const HEAD_BYTES = TEXT_SAMPLE;

export const isZip = (bytes: Uint8Array) => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);

/** Every RTF file starts with these five bytes (Stage 13, the plan's section 3.2). */
const RTF_SIGNATURE = ascii('{\\rtf');

/**
 * Whether an RTF's groups nest no deeper than `LIMITS.rtfMaxDepth` (Stage 13 Part B, the owner's
 * answer of 2026-12-08, 13.5). It is a scan of the bytes, so it runs before anything parses the
 * body: a 10,000-deep file is refused without a parser ever seeing it.
 *
 * A brace that follows a backslash is text (`\{`, `\}`, `\\`) and a `\'hh` escape is one byte of
 * text, so neither is a group. Everything else that looks like a brace is counted, including the
 * bytes of a `\bin` group, which can only make the count larger, never smaller.
 */
export function rtfDepthWithinLimit(bytes: Uint8Array): boolean {
  let depth = 0;
  let escaped = false;
  let hex = 0;
  for (const byte of bytes) {
    if (hex > 0) { hex--; continue; }
    if (escaped) { escaped = false; if (byte === 0x27) hex = 2; continue; }
    if (byte === 0x5c) { escaped = true; continue; }
    if (byte === 0x7b) { if (++depth > LIMITS.rtfMaxDepth) return false; }
    else if (byte === 0x7d && depth > 0) depth--;
  }
  return true;
}

/**
 * Whether the bytes are an RTF file (they start with its signature) whose groups nest deeper than
 * `LIMITS.rtfMaxDepth`. `detectFormat` refuses such a file without saying "rtf", so the front desk
 * cannot tell it from bytes that are not an RTF at all; this lets it tell, so that under `.rtf`
 * the file is answered as unsafe (the owner's answer of 2026-12-13, 13.30; intake.ts).
 */
export const isRtfOverNestingLimit = (bytes: Uint8Array) =>
  startsWith(bytes, RTF_SIGNATURE) && !rtfDepthWithinLimit(bytes);

export function detectFormat(bytes: Uint8Array, name: string): Detection {
  const checksNewFormats = NEW_FORMAT_ENDINGS.includes(extensionOf(name));
  if (startsWith(bytes, ascii('%PDF-'))) return { supported: true, format: 'pdf' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { supported: true, format: 'png' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { supported: true, format: 'jpg' };
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return { supported: true, format: 'webp' };
  if (isZip(bytes)) {
    // `bytes` must be the whole zip here: its file list is at the end.
    const names = zipNames(bytes);
    const kind = names && (checksNewFormats ? zipKind(bytes, names) : isWordListing(names) ? 'docx' : undefined);
    return kind ? { supported: true, format: kind } : { supported: false };
  }
  // A Compound File container is a Word 97-2003 file only when it holds a `WordDocument` stream
  // whose first two bytes are 0xA5EC; our own code decides that on the raw bytes (cfb.ts).
  if (checksNewFormats && isCompoundFile(bytes)) {
    return inspectContainer(bytes).kind === 'word' ? { supported: true, format: 'doc' } : { supported: false };
  }
  // The RTF signature comes before the text check: a `\bin` group holds NUL bytes, so an RTF
  // with a picture in it is not text (the plan's section 3.2, measured).
  if (checksNewFormats && startsWith(bytes, RTF_SIGNATURE)) {
    return rtfDepthWithinLimit(bytes) ? { supported: true, format: 'rtf' } : { supported: false };
  }

  const sample = bytes.subarray(0, TEXT_SAMPLE);
  const binary = looksBinary(sample);
  // Bytes that are not text are never a text file, whatever the name says: the front
  // desk calls such a file damaged (the rule of SPEC "Stage 3 decisions" 27).
  if (binary) return { supported: false };
  const text = new TextDecoder('utf-8').decode(sample).replace(/^﻿/, '').trimStart();
  // A DOCTYPE may hold an internal subset (the entities of an entity bomb), so
  // the subset is matched as a whole: the file is still an SVG, and the
  // reader refuses it as unsafe (SPEC Stage 6 decision 137).
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE(?:[^>\[]|\[[\s\S]*?\])*>\s*)*<svg[\s>]/i.test(text)) {
    return { supported: true, format: 'svg' };
  }
  // Text has no signature, so only the name says a file is meant as text, and
  // which kind. The Text & Code family's endings and names are in one table
  // (Stage 12 Part C, codeFormats.ts): the ending first, the whole name second.
  // The class (3) files are read by the line reader (Stage 12 Part D), so they
  // are the code family.
  const entry = entryForFile(name, extensionOf(name));
  if (entry) return { supported: true, format: FORMAT_OF_READER[entry.reader] };
  return { supported: false };
}
