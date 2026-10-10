// IN-3: the real file type comes from the bytes, not the name.

import type { FileFormat } from '../model/file.ts';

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

/** True when the bytes contain the ASCII text anywhere. Used to look inside a zip. */
function contains(bytes: Uint8Array, text: string): boolean {
  const needle = ascii(text);
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** How many leading bytes are looked at to decide whether a file is text. */
const TEXT_SAMPLE = 8192;

export function detectFormat(bytes: Uint8Array, name: string): Detection {
  if (startsWith(bytes, ascii('%PDF-'))) return { supported: true, format: 'pdf' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { supported: true, format: 'png' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { supported: true, format: 'jpg' };
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return { supported: true, format: 'webp' };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    // A Word file is a zip whose entries include word/document.xml. Other zips
    // (pptx, xlsx, plain archives) are not supported.
    return contains(bytes, 'word/document.xml') ? { supported: true, format: 'docx' } : { supported: false };
  }

  const sample = bytes.subarray(0, TEXT_SAMPLE);
  if (sample.includes(0)) return { supported: false };
  const text = new TextDecoder('utf-8').decode(sample).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(text)) {
    return { supported: true, format: 'svg' };
  }
  // Plain text and Markdown share the same bytes; only the name tells them apart.
  const ext = extensionOf(name);
  return { supported: true, format: ext === 'md' || ext === 'markdown' ? 'md' : 'txt' };
}
