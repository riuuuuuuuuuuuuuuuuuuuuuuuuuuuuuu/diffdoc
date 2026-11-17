// Markdown reader: bytes in, DocumentModel out (ROADMAP Stage 4).
//
// The file is parsed as CommonMark by mdast-util-from-markdown, which keeps
// the line every block starts on, so every block gets its "Line 12" location
// (SPEC section 5).
//
// - Headings, paragraphs and list items become those blocks. A list item's
//   words are its first paragraph; anything else inside it (more paragraphs,
//   a nested list) follows as blocks of its own. Nested items count their
//   depth from 0.
// - **Bold** and *italic* are formatting (3.2): the markers go and the words
//   carry the format, so bold added to a word is a Formatting changed, not a
//   Text changed.
// - Everything else is kept as the characters the file has, so no edit can go
//   unseen: inline code, links and images inside a block keep their source
//   text, and any other block (code, quote, table, rule, raw HTML) is one
//   plain paragraph of its source lines. A table is therefore one ordinary
//   paragraph.
// - Raw HTML is never run or drawn as HTML (PRV-7). It is plain text here,
//   and the page shows text, never markup.
//
// Line endings and a byte order mark are handled as for TXT (Stage 3
// decisions 10 and 11).

import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes, PhrasingContent, RootContent } from 'mdast';
import type { Block, DocumentModel, Inline, RunFormat } from '../../model/document.ts';
import type { FileDetails } from '../../model/file.ts';
import { LIMITS } from '../../model/limits.ts';
import { unsafe } from '../refusal.ts';
import { decodeText } from '../txt/read.ts';
import { markdownNestingDepth } from './nesting.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };

/** Deeper nesting than this is kept as source text, so a hostile file cannot exhaust the stack. */
const MAX_DEPTH = 64;

export function readMd(bytes: Uint8Array, name: string): DocumentModel {
  const source = decodeText(bytes);
  // A file that nests deeper than the limit is refused before the parser runs
  // (SPEC Stage 10 decision 187): the parser reads a block's content once for
  // every level of nesting, so a deep file would take it minutes and gigabytes.
  if (markdownNestingDepth(source) > LIMITS.mdMaxDepth) throw unsafe();
  const tree = fromMarkdown(source);
  const sourceOf = (node: Nodes) => source.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0);
  const lineOf = (node: Nodes) => node.position?.start.line ?? 0;

  function inlines(nodes: readonly PhrasingContent[], format: RunFormat, depth: number): Inline[] {
    const out: Inline[] = [];
    const push = (text: string, f: RunFormat) => {
      const last = out.at(-1);
      // Neighbouring text with one format is one run.
      if (last?.kind === 'text' && sameFormat(last.format, f)) out[out.length - 1] = { ...last, text: last.text + text };
      else if (text) out.push({ kind: 'text', text, format: f });
    };
    for (const node of nodes) {
      if (node.type === 'text') push(node.value, format);
      else if (node.type === 'break') push('\n', format);
      else if (node.type === 'strong' && depth < MAX_DEPTH) for (const i of inlines(node.children, { ...format, bold: true }, depth + 1)) push(text(i), i.kind === 'text' ? i.format : format);
      else if (node.type === 'emphasis' && depth < MAX_DEPTH) for (const i of inlines(node.children, { ...format, italic: true }, depth + 1)) push(text(i), i.kind === 'text' ? i.format : format);
      else push(sourceOf(node), format);
    }
    return out;
  }

  const story: Block[] = [];
  const raw = (node: Nodes) => story.push({ kind: 'paragraph', inlines: [{ kind: 'text', text: sourceOf(node), format: PLAIN }], placement: { line: lineOf(node) } });

  function blocks(nodes: readonly RootContent[], listLevel: number, depth: number): void {
    for (const node of nodes) {
      if (node.type === 'heading') {
        story.push({ kind: 'heading', level: node.depth, inlines: inlines(node.children, PLAIN, 0), placement: { line: lineOf(node) } });
      } else if (node.type === 'paragraph') {
        story.push({ kind: 'paragraph', inlines: inlines(node.children, PLAIN, 0), placement: { line: lineOf(node) } });
      } else if (node.type === 'list' && depth < MAX_DEPTH) {
        for (const item of node.children) {
          const [first, ...rest] = item.children;
          const words = first?.type === 'paragraph' ? inlines(first.children, PLAIN, 0) : [];
          story.push({ kind: 'listItem', ordered: node.ordered === true, level: listLevel, inlines: words, placement: { line: lineOf(item) } });
          blocks(first?.type === 'paragraph' ? rest : item.children, listLevel + 1, depth + 1);
        }
      } else {
        raw(node);
      }
    }
  }
  blocks(tree.children, 0, 0);

  const details: FileDetails = { name, sizeBytes: bytes.length, format: 'md' };
  return { kind: 'document', format: 'md', details, properties: {}, story, headers: [], footers: [], pages: [] };
}

const text = (i: Inline) => (i.kind === 'text' ? i.text : i.shown);

const sameFormat = (a: RunFormat, b: RunFormat) =>
  a.bold === b.bold && a.italic === b.italic && a.underline === b.underline
  && a.font === b.font && a.size === b.size && a.colour === b.colour;
