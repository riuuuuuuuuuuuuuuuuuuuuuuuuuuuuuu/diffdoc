// Stage 12 Part E2: the highlighter, in a chunk of its own.
//
// The chunk is loaded ONLY when a code result is on the screen: the home page and every result
// that is not code never fetch it (the proof is in the report: the list of the JavaScript files
// each page loads). While it loads, the code is drawn Plain; when it arrives, the colours appear
// and nothing else moves.
//
// The colours never change a result: the highlighter lives in apps/web, never in packages/engine
// (the engine sends the cards and the words, the screen draws them).
//
// refractor is the Prism highlighter; its grammars are Prism's, and both licences are served from
// our own site (apps/web/public/licences) and named in the Privacy section.
import { refractor } from 'refractor/all';
import type { Token } from './codeTokens.tsx';

/**
 * The tokens of a text: the pieces Prism's grammar finds in it, with their places in it. The text
 * is never changed by the highlighter, only cut into pieces.
 *
 * The tree refractor gives is walked into leaves, and the leaves of the same kind are put together.
 * The kind is the class Prism gives the piece ('keyword', 'string', 'comment' and so on), and the
 * site's own class name is made of it (.tok-keyword).
 */
export function tokensOf(text: string, grammar: string): Token[] {
  if (!text || !refractor.registered(grammar)) return [];
  const tree = refractor.highlight(text, grammar) as unknown as HastNode;
  const leaves: { type: string; text: string }[] = [];
  const walk = (node: HastNode, type: string): void => {
    if (node.type === 'text') { leaves.push({ type, text: node.value ?? '' }); return; }
    const classes = node.properties?.className ?? [];
    const own = classes.find((c) => c !== 'token') ?? type;
    for (const child of node.children ?? []) walk(child, own);
  };
  walk(tree, 'plain');
  const tokens: { type: string; start: number; end: number }[] = [];
  let at = 0;
  for (const leaf of leaves) {
    const last = tokens[tokens.length - 1];
    if (last && last.type === leaf.type) last.end = at + leaf.text.length;
    else tokens.push({ type: leaf.type, start: at, end: at + leaf.text.length });
    at += leaf.text.length;
  }
  return tokens;
}

/** The tree refractor gives: its own nodes, with the token classes. */
interface HastNode {
  readonly type: string;
  readonly value?: string;
  readonly properties?: { readonly className?: readonly string[] };
  readonly children?: readonly HastNode[];
}

/** The names of the grammars refractor has: the test checks the table against them. */
export function grammars(): string[] {
  return refractor.listLanguages();
}

/** Whether refractor has a grammar of this name. */
export function hasGrammar(grammar: string): boolean {
  return refractor.registered(grammar);
}
