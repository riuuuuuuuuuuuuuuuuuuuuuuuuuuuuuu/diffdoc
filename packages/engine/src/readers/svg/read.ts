// The SVG reader: an SVG file, bytes in and a cleaned SvgModel out
// (SPEC SVG-1, Stage 6 decision 137).
//
// The file is cleaned before anything else happens to it (clean.ts): the
// scripts, the outside references and the animation are gone, and what is
// left is both the element tree Part J compares inside the file (SVG-2) and
// the text Part K draws as a picture (SVG-3).
//
// A file that cannot be opened is refused with one of the two section 8
// messages: damaged for XML that is not well-formed or a file that is not an
// SVG, unsafe for a DOCTYPE, an entity, nesting deeper than the limit or
// more elements than the limit.

import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { FileDetails } from '../../model/file.ts';
import type { SvgModel } from '../../model/picture.ts';
import { ReadRefusal, unsafe } from '../refusal.ts';
import { cleanSvg } from './clean.ts';
import { countSvgElements } from './count.ts';

/** The bytes of an SVG file as text. Not UTF-8 is damaged. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ReadRefusal(MESSAGES.damaged);
  }
}

/** Read an SVG file: its cleaned element tree and the text that is drawn. */
export function readSvg(bytes: Uint8Array, name: string): SvgModel {
  if (bytes.length > LIMITS.svgBytes) {
    throw new ReadRefusal(MESSAGES.fileTooLarge(bytes.length, LIMITS.svgBytes));
  }
  const source = decode(bytes);
  // The elements are counted before the cleaner builds its tree (SPEC Stage 10 decision
  // 189), so a file with too many of them is refused without the tree's memory.
  if (countSvgElements(source) > LIMITS.svgMaxElements) throw unsafe();
  const cleaned = cleanSvg(source);
  const details: FileDetails = {
    name, sizeBytes: bytes.length, format: 'svg',
    ...(cleaned.size ? { dimensions: cleaned.size } : {}),
  };
  return {
    kind: 'svg',
    details,
    root: cleaned.root,
    cleaned: cleaned.text,
    ...(cleaned.size ? { size: cleaned.size } : {}),
  };
}
