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

/**
 * A parser with our safety rules. The caller writes the document to it and
 * closes it; a write that is not well-formed XML is damaged, and a DOCTYPE or
 * nesting deeper than the limit is unsafe.
 */
export function xmlParser(handlers: XmlHandlers): SaxesParser {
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
