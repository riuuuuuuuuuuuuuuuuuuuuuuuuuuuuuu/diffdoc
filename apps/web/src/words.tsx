// The words of a paragraph or an element, with the changed ones marked (SPEC section 2).
import type { WordPart } from '@diffdoc/engine';

/** One paragraph's words. Old side: same and removed words; new side: same and added; both: all. */
export function Words({ words, side }: { words: readonly WordPart[]; side: 'old' | 'new' | 'both' }) {
  return (
    <>
      {words.map((w, k) => {
        if (w.op === 'same') return <span key={k}>{w.text}</span>;
        if (side === (w.op === 'removed' ? 'new' : 'old')) return null;
        // Mark the words only, not the spaces around them.
        const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(w.text) ?? ['', '', w.text, ''];
        const marked = w.op === 'removed' ? <del className="del">{core}</del> : <ins className="ins">{core}</ins>;
        return <span key={k}>{lead}{core ? marked : null}{trail}</span>;
      })}
    </>
  );
}
