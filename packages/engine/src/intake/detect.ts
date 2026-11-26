// IN-3: the real file type comes from the bytes, not the name.

import type { FileFormat } from '../model/file.ts';
import { entryForFile } from './codeFormats.ts';
import { isWordListing, zipNames } from './zip.ts';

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

export function detectFormat(bytes: Uint8Array, name: string): Detection {
  if (startsWith(bytes, ascii('%PDF-'))) return { supported: true, format: 'pdf' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { supported: true, format: 'png' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { supported: true, format: 'jpg' };
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return { supported: true, format: 'webp' };
  if (isZip(bytes)) {
    // `bytes` must be the whole zip here: its file list is at the end.
    const names = zipNames(bytes);
    return names && isWordListing(names) ? { supported: true, format: 'docx' } : { supported: false };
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
  // The class (3) files need the line reader, which Part D builds: until then
  // they are refused with today's message (the plan's section 5).
  const entry = entryForFile(name, extensionOf(name));
  if (entry && entry.reader !== 'line') {
    return { supported: true, format: entry.reader === 'md' ? 'md' : 'txt' };
  }
  return { supported: false };
}
