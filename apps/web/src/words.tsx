// The words of a paragraph or an element, with the changed ones marked (SPEC section 2).
import { createContext, useContext, type ReactNode } from 'react';
import { MESSAGES, type WordPart } from '@diffdoc/engine';

/**
 * The search as a pattern (Stage 8 Part F, plan decision 9, SPEC decision 177): plain text, not
 * case-sensitive, no patterns, so every character of the query is taken as itself.
 */
export function searchPattern(query: string): RegExp | undefined {
  const q = query.trim();
  return q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu') : undefined;
}

/** How many times the query is in a text. */
export function countIn(text: string, query: string): number {
  const pattern = searchPattern(query);
  return pattern ? (text.match(pattern) ?? []).length : 0;
}

/** The search text of the result on screen, for every view that draws text (Stage 8 Part F). */
export const SearchQuery = createContext('');

/** A text with every place the search finds marked (a `mark`, read as "search match"). */
export function Highlight({ text, query }: { text: string; query?: string | undefined }): ReactNode {
  const shared = useContext(SearchQuery);
  const pattern = searchPattern(query ?? shared);
  if (!pattern) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<mark key={at} className="hit">{m[0]}</mark>);
    last = at + m[0].length;
  }
  if (!out.length) return text;
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

/** A part that is only spaces, tabs or line breaks. */
const blank = (text: string) => text.length > 0 && text.trim() === '';

/**
 * Whether the only change in these words is spacing (Stage 8 Part G, SPEC decision 178): at least one
 * removed or added part, and every one of them only spaces, tabs or line breaks. The line then has
 * the tag "Spacing changed".
 */
export function spacingOnly(words: readonly WordPart[] | undefined): boolean {
  const changed = (words ?? []).filter((w) => w.op !== 'same');
  return changed.length > 0 && changed.every((w) => blank(w.text));
}

/**
 * A changed run of spacing, made visible (decision 178): "·" for a space, "→" for a tab, "↵" for a
 * line break, struck through in red on the old side and highlighted in green on the new side, as
 * every changed word is. A screen reader hears it in words ("2 spaces added").
 */
function Spacing({ text, added }: { text: string; added: boolean }) {
  const tabs = (text.match(/\t/g) ?? []).length;
  const breaks = (text.match(/\r\n|\n|\r/g) ?? []).length;
  const spaces = text.replace(/\r\n|\n|\r|\t/g, '').length;
  const signs = text.replace(/\r\n|\n|\r/g, '↵').replace(/\t/g, '→').replace(/[^↵→]/g, '·');
  const inner = <><span aria-hidden="true">{signs}</span><span className="visually-hidden">{MESSAGES.spacingWords(spaces, tabs, breaks, added)}</span></>;
  return added ? <ins className="ins ws">{inner}</ins> : <del className="del ws">{inner}</del>;
}

/** One paragraph's words. Old side: same and removed words; new side: same and added; both: all. */
export function Words({ words, side, query }: { words: readonly WordPart[]; side: 'old' | 'new' | 'both'; query?: string | undefined }) {
  return (
    <>
      {words.map((w, k) => {
        if (w.op === 'same') return <span key={k}><Highlight text={w.text} query={query} /></span>;
        if (side === (w.op === 'removed' ? 'new' : 'old')) return null;
        // A change of spacing only: its signs, so it is never invisible (decision 178).
        if (blank(w.text)) return <span key={k}><Spacing text={w.text} added={w.op === 'added'} /></span>;
        // Mark the words only, not the spaces around them.
        const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(w.text) ?? ['', '', w.text, ''];
        const inner = <Highlight text={core!} query={query} />;
        const marked = w.op === 'removed' ? <del className="del">{inner}</del> : <ins className="ins">{inner}</ins>;
        return <span key={k}>{lead}{core ? marked : null}{trail}</span>;
      })}
    </>
  );
}
