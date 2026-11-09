// Our XML parser and the safety rules every XML file DiffDoc reads follows
// (SPEC Stage 4 decision 48, Stage 6 decision 137):
// - A DOCTYPE anywhere is refused as unsafe: Word never writes one, and it is
//   how entity bombs and external entities get in.
// - Nesting deeper than LIMITS.xmlMaxDepth is refused as unsafe. saxes keeps
//   its own stack in an array, and the handlers here never recurse, so deep
//   nesting cannot overflow the call stack.
// - XML that is not well-formed is damaged.
//
// The Word reader streams one part of its package into this parser
// (readers/docx/xml.ts); the SVG reader writes a whole file into it
// (readers/svg/read.ts). The rules are the same for both, so they live here.

import { SaxesParser, type SaxesTagNS } from 'saxes';
import { LIMITS } from '../model/limits.ts';
import { ReadRefusal, damaged, unsafe } from './refusal.ts';

export type Tag = SaxesTagNS;

export interface XmlHandlers {
  /** `depth` counts from 1 for the root element. */
  open?(tag: Tag, depth: number): void;
  close?(tag: Tag, depth: number): void;
  /** Character data, including CDATA. May come in several pieces. */
  text?(text: string): void;
}

export interface XmlOptions {
  /**
   * What to do with a DOCTYPE.
   *
   * - `refuse` (the default): any DOCTYPE is refused as unsafe. This is what
   *   the Word reader does: Word never writes one, and it is how entity bombs
   *   and external entities get in (Stage 4 decision 48).
   * - `ignore-plain`: a DOCTYPE that has **no internal subset** (no `[ ... ]`)
   *   is ignored, and one that has an internal subset is refused as unsafe,
   *   because that is where entities are defined. Nothing is ever fetched: a
   *   DOCTYPE that names an outside DTD is read as text and dropped. This is
   *   what the SVG reader does (Stage 6 decision 151): a real SVG file often
   *   names the SVG 1.1 DTD, and that names nothing that is fetched.
   */
  readonly doctype?: 'refuse' | 'ignore-plain';
}

/**
 * A parser with our safety rules. The caller writes the document to it and
 * closes it; a write that is not well-formed XML is damaged, and a DOCTYPE or
 * nesting deeper than the limit is unsafe.
 */
export function xmlParser(handlers: XmlHandlers, options: XmlOptions = {}): SaxesParser {
  const parser = new SaxesParser({ xmlns: true, position: false });
  let depth = 0;
  parser.on('doctype', (doctype: string) => {
    // saxes gives the DOCTYPE's contents: the internal subset, if there is
    // one, is part of it.
    if (options.doctype === 'ignore-plain' && !doctype.includes('[')) return;
    throw unsafe();
  });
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
  return parser;
}

/** Write text to a parser. XML that is not well-formed is damaged. */
export function writeXml(parser: SaxesParser, text: string): void {
  try {
    parser.write(text);
  } catch (error) {
    if (error instanceof ReadRefusal) throw error;
    throw damaged();
  }
}

/** Close a parser: the document must be complete. */
export function closeXml(parser: SaxesParser): void {
  try {
    parser.close();
  } catch (error) {
    if (error instanceof ReadRefusal) throw error;
    throw damaged();
  }
}
