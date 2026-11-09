// IN-3: the real file type comes from the bytes, not the name.

import type { FileFormat } from '../model/file.ts';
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
  if (sample.includes(0)) return { supported: false };
  const text = new TextDecoder('utf-8').decode(sample).replace(/^﻿/, '').trimStart();
  // A DOCTYPE may hold an internal subset (the entities of an entity bomb), so
  // the subset is matched as a whole: the file is still an SVG, and the
  // reader refuses it as unsafe (SPEC Stage 6 decision 137).
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE(?:[^>\[]|\[[\s\S]*?\])*>\s*)*<svg[\s>]/i.test(text)) {
    return { supported: true, format: 'svg' };
  }
  // Text has no signature, so only the name says a file is meant as text, and
  // which kind. Only .txt, .md and .markdown count (SPEC "Stage 3 decisions"
  // 27): a .csv, .json, .html or .log file is not compared as text.
  const ext = extensionOf(name);
  if (ext === 'txt') return { supported: true, format: 'txt' };
  if (ext === 'md' || ext === 'markdown') return { supported: true, format: 'md' };
  return { supported: false };
}
