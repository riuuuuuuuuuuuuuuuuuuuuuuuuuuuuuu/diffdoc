// Stage 12 Part E2: the drawing of a line of code.
//
// The line is drawn with the change marks the site's own views draw (the old words struck through
// in red, the new words highlighted in green, SPEC section 2) and, once the highlighter has
// loaded, with the syntax colours: class names (.tok-keyword and the like) in apps/web/src/styles.css,
// never a style="..." attribute in an HTML string (the policy has no style-src, so style-src-attr
// falls back to default-src 'self' and an inline style attribute in parsed HTML is blocked,
// apps/web/csp.ts:11).
//
// The colours never change a result: the highlighter lives in apps/web, never in packages/engine.
import { memo, useContext, type ReactNode } from 'react';
import { MESSAGES, type WordPart } from '@diffdoc/engine';
import { SearchQuery, searchPattern } from './words.tsx';

/** One token of a text, with its place in it. */
export interface Token {
  /** Prism's own token type: 'keyword', 'string', 'comment' and so on. */
  readonly type: string;
  readonly start: number;
  readonly end: number;
}

/** The highlighter's own function: the tokens of a text, or nothing when it has no grammar. */
export type TokensOf = (text: string, grammar: string) => readonly Token[];

/** The class name of a token: the site's own (.tok-keyword), never refractor's. */
export const classOf = (type: string): string => `tok-${type}`;

/** One piece of a line: the text, the change mark it carries, and the signs of a spacing change. */
interface Piece {
  /** The piece's place in the line's text. */
  readonly start: number;
  readonly end: number;
  readonly mark?: 'del' | 'ins';
  /** The signs of a spacing-only change ("·" a space, "→" a tab, "↵" a line break). */
  readonly signs?: string;
  readonly spaces: number;
  readonly tabs: number;
  readonly breaks: number;
}

/** The signs of a spacing-only change, as the site's own Spacing draws them (words.tsx:59). */
const signsOf = (text: string): { signs: string; spaces: number; tabs: number; breaks: number } => {
  const tabs = (text.match(/\t/g) ?? []).length;
  const breaks = (text.match(/\r\n|\n|\r/g) ?? []).length;
  const spaces = text.replace(/\r\n|\n|\r|\t/g, '').length;
  const signs = text.replace(/\r\n|\n|\r/g, '↵').replace(/\t/g, '→').replace(/[^↵→]/g, '·');
  return { signs, spaces, tabs, breaks };
};

/** A part that is only spaces, tabs or line breaks (words.tsx:42). */
const blank = (text: string): boolean => text.length > 0 && text.trim() === '';

/**
 * The pieces of a line, from the words the engine gave and the side that is drawn: the same words
 * the site's own Words draws, with the same marks.
 */
export function piecesOf(words: readonly WordPart[], side: 'old' | 'new' | 'both'): { pieces: Piece[]; text: string } {
  const pieces: Piece[] = [];
  let text = '';
  const add = (piece: Omit<Piece, 'start' | 'end'>, source: string): void => {
    pieces.push({ ...piece, start: text.length, end: text.length + source.length });
    text += source;
  };
  for (const w of words) {
    // The old side hides what only the new file has, and the new side hides what only the old file
    // has (the site's own Words: words.tsx:74).
    if (w.op === 'removed' && side === 'new') continue;
    if (w.op === 'added' && side === 'old') continue;
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(w.text) ?? ['', '', w.text, ''];
    const mark = w.op === 'same' ? undefined : w.op === 'removed' ? 'del' : 'ins';
    if (mark && blank(w.text)) {
      // A change of spacing only: its signs, so it is never invisible (decision 178).
      const { signs, spaces, tabs, breaks } = signsOf(w.text);
      add({ mark, signs, spaces, tabs, breaks }, w.text);
      continue;
    }
    if (lead) add({ spaces: 0, tabs: 0, breaks: 0 }, lead);
    if (core) add({ ...(mark ? { mark } : {}), spaces: 0, tabs: 0, breaks: 0 }, core);
    if (trail) add({ spaces: 0, tabs: 0, breaks: 0 }, trail);
  }
  return { pieces, text };
}

/** The tokens of a piece, split where the tokens change. */
const spansOf = (tokens: readonly Token[], text: string, start: number, end: number): { type: string | undefined; text: string }[] => {
  const out: { type: string | undefined; text: string }[] = [];
  let at = start;
  for (const token of tokens) {
    if (token.end <= at) continue;
    if (token.start >= end) break;
    const from = Math.max(token.start, at);
    const to = Math.min(token.end, end);
    if (to > from) { out.push({ type: token.type, text: text.slice(from, to) }); at = to; }
  }
  if (at < end) out.push({ type: undefined, text: text.slice(at, end) });
  return out;
};

/**
 * The search's own mark inside a piece of code: the hit in blue, as everywhere else (the search
 * finds places in the text of both files, and the code is text).
 */
function hits(text: string, pattern: RegExp | undefined, key: string): ReactNode {
  if (!pattern) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<mark key={`${key}-${at}`} className="hit">{m[0]}</mark>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/**
 * One line of code: the change marks, and the syntax colours once the highlighter has loaded.
 * Without the highlighter the line is drawn Plain (the same words, the same marks, no colours).
 */
export const CodeLine = memo(function CodeLine({ text, grammar, words, side = 'both', tokens, query }: {
  text: string; grammar?: string | undefined; words?: readonly WordPart[] | undefined; side?: 'old' | 'new' | 'both';
  tokens?: TokensOf | undefined; query?: string | undefined;
}): ReactNode {
  const built = words ? piecesOf(words, side) : undefined;
  const source = built ? built.text : text;
  const pieces = built ? built.pieces : [{ start: 0, end: text.length, spaces: 0, tabs: 0, breaks: 0 }];
  // The highlighter is only used when the file has a grammar and it has loaded.
  const cut = grammar && tokens ? tokens(source, grammar) : [];
  // The search's own query, from the context the site's own Highlight reads it from, so a code line
  // is marked by the search exactly like a line of prose.
  const contextQuery = useContext(SearchQuery);
  const pattern = searchPattern(query ?? contextQuery);
  const nodes: ReactNode[] = [];
  pieces.forEach((piece, k) => {
    const inner = piece.signs !== undefined
      ? <><span aria-hidden="true">{piece.signs}</span><span className="visually-hidden">{MESSAGES.spacingWords(piece.spaces, piece.tabs, piece.breaks, piece.mark === 'ins')}</span></>
      : spansOf(cut, source, piece.start, piece.end).map((span, j) => span.type
        ? <span key={j} className={classOf(span.type)}>{hits(span.text, pattern, `${k}-${j}`)}</span>
        : <span key={j}>{hits(span.text, pattern, `${k}-${j}`)}</span>);
    if (piece.mark === 'del') nodes.push(<del key={k} className="del">{inner}</del>);
    else if (piece.mark === 'ins') nodes.push(<ins key={k} className="ins">{inner}</ins>);
    else nodes.push(<span key={k}>{inner}</span>);
  });
  return <>{nodes}</>;
});
