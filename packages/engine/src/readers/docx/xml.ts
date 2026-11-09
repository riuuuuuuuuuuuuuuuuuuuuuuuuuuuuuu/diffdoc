// One XML part of a Word file, parsed as it is unpacked (SPEC Stage 4
// decisions 48 and 49). The bytes go straight from the unzipper through a
// streaming TextDecoder into saxes, so no part is ever held as one string.
//
// The safety rules (no DOCTYPE, depth at most 256, damaged XML) are the ones
// every XML file DiffDoc reads follows; they live in readers/xml.ts, which
// this module shares with the SVG reader.

import { ReadRefusal, damaged } from '../refusal.ts';
import { xmlParser, type Tag, type XmlHandlers } from '../xml.ts';
import type { Package } from './package.ts';

export type { Tag, XmlHandlers };

/** An attribute's value by its local name and namespace. */
export function attribute(tag: Tag, uri: string, local: string): string | undefined {
  for (const a of Object.values(tag.attributes)) if (a.local === local && a.uri === uri) return a.value;
  return undefined;
}

/** Parse one part of `pkg`. Throws a ReadRefusal for anything unsafe or damaged. */
export function parsePart(pkg: Package, name: string, handlers: XmlHandlers): void {
  const parser = xmlParser(handlers);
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
