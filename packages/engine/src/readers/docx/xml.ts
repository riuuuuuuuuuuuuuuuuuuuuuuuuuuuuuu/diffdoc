// One XML part of a Word file, parsed as it is unpacked (SPEC Stage 4
// decisions 48 and 49). The bytes go straight from the unzipper through a
// streaming TextDecoder into saxes, so no part is ever held as one string.
//
// - A DOCTYPE anywhere is refused as unsafe: Word never writes one, and it is
//   how entity bombs and external entities get in.
// - Nesting deeper than LIMITS.xmlMaxDepth is refused as unsafe. saxes keeps
//   its own stack in an array, and the handlers here never recurse, so deep
//   nesting cannot overflow the call stack.
// - XML that is not well-formed, or not valid UTF-8 or UTF-16, is damaged.

import { SaxesParser, type SaxesTagNS } from 'saxes';
import { LIMITS } from '../../model/limits.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import type { Package } from './package.ts';

export type Tag = SaxesTagNS;

export interface XmlHandlers {
  /** `depth` counts from 1 for the root element. */
  open?(tag: Tag, depth: number): void;
  close?(tag: Tag, depth: number): void;
  /** Character data, including CDATA. May come in several pieces. */
  text?(text: string): void;
}

/** An attribute's value by its local name and namespace. */
export function attribute(tag: Tag, uri: string, local: string): string | undefined {
  for (const a of Object.values(tag.attributes)) if (a.local === local && a.uri === uri) return a.value;
  return undefined;
}

/** Parse one part of `pkg`. Throws a ReadRefusal for anything unsafe or damaged. */
export function parsePart(pkg: Package, name: string, handlers: XmlHandlers): void {
  const parser = new SaxesParser({ xmlns: true, position: false });
  let depth = 0;
  parser.on('doctype', () => { throw unsafe(); });
  parser.on('opentag', (tag) => {
    depth++;
    if (depth > LIMITS.xmlMaxDepth) throw unsafe();
    handlers.open?.(tag, depth);
  });
  parser.on('closetag', (tag) => {
    handlers.close?.(tag, depth);
    depth--;
  });
  parser.on('text', (text) => handlers.text?.(text));
  parser.on('cdata', (text) => handlers.text?.(text));

  let decoder: TextDecoder | undefined;
  try {
    pkg.read(name, (chunk) => {
      // UTF-16 parts start with a byte order mark; everything else is UTF-8.
      decoder ??= new TextDecoder(chunk[0] === 0xff && chunk[1] === 0xfe ? 'utf-16le'
        : chunk[0] === 0xfe && chunk[1] === 0xff ? 'utf-16be' : 'utf-8', { fatal: true });
      parser.write(decoder.decode(chunk, { stream: true }));
    });
    if (decoder) parser.write(decoder.decode());
    parser.close();
  } catch (error) {
    if (error instanceof ReadRefusal) throw error;
    throw damaged();
  }
}
