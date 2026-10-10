// The front desk (ROADMAP desk 1): checks the real type of both files (IN-3),
// their sizes (IN-5, SPEC section 7) and whether they can be paired (IN-4,
// locked decision 6). Page and megapixel limits need the file opened, so the
// readers check those in their own stages.

import { LIMITS } from '../model/limits.ts';
import { MESSAGES } from '../model/messages.ts';
import type { FileFormat } from '../model/file.ts';
import type { Refusal } from '../model/result.ts';
import { detectFormat, extensionOf } from './detect.ts';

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

/** The extensions a name may carry for each format. */
const EXTENSIONS: Record<FileFormat, readonly string[]> = {
  pdf: ['pdf'], docx: ['docx'], txt: ['txt'], md: ['md', 'markdown'],
  png: ['png'], jpg: ['jpg', 'jpeg'], webp: ['webp'], svg: ['svg'],
};

/** Locked decision 6. */
export function canPair(a: FileFormat, b: FileFormat): boolean {
  if (RASTER.includes(a) && RASTER.includes(b)) return true;
  return a === b;
}

function formatLimit(format: FileFormat): number {
  if (format === 'txt' || format === 'md') return LIMITS.textBytes;
  if (format === 'svg') return LIMITS.svgBytes;
  return LIMITS.anyFileBytes;
}

type Checked = { ok: true; format: FileFormat } | { ok: false; refusal: Refusal };

function checkOne(file: InputFile, side: 'old' | 'new'): Checked {
  const refuse = (message: Refusal['message']): Checked => ({ ok: false, refusal: { kind: 'refused', file: side, message } });
  // The size check needs no parsing, so it runs first.
  if (file.bytes.length > LIMITS.anyFileBytes) return refuse(MESSAGES.fileTooLarge(file.bytes.length, LIMITS.anyFileBytes));
  const detected = detectFormat(file.bytes, file.name);
  if (!detected.supported) return refuse(MESSAGES.unsupportedFormat(extensionOf(file.name) || file.name));
  const limit = formatLimit(detected.format);
  if (file.bytes.length > limit) return refuse(MESSAGES.fileTooLarge(file.bytes.length, limit));
  return { ok: true, format: detected.format };
}

/** Run every check that can be made before reading the files. */
export function checkFiles(oldFile: InputFile, newFile: InputFile): Accepted | Refusal {
  const o = checkOne(oldFile, 'old');
  if (!o.ok) return o.refusal;
  const n = checkOne(newFile, 'new');
  if (!n.ok) return n.refusal;
  if (!canPair(o.format, n.format)) {
    // Blame the file whose contents do not match its name, if only one does not.
    const misnamed = (file: InputFile, format: FileFormat) => !EXTENSIONS[format].includes(extensionOf(file.name));
    const oldBad = misnamed(oldFile, o.format);
    const newBad = misnamed(newFile, n.format);
    const file = oldBad === newBad ? 'both' : oldBad ? 'old' : 'new';
    return { kind: 'refused', file, message: MESSAGES.cannotPair };
  }
  return { kind: 'accepted', old: o.format, new: n.format };
}
