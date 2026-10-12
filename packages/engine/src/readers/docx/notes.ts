// Whether a Word file has footnotes, endnotes or comments with real content
// (decision 64). They are never compared (decision 52), but the result says
// they exist. Only the small notes and comments parts are read, through the
// same unpacking limits and XML rules as every other part (decisions 40, 48, 49).
//
// A footnote or endnote counts when it is a normal note (not one of Word's
// separator notes) with text. A comments part counts when it holds a comment.

import { parsePart } from './xml.ts';
import type { Package } from './package.ts';
import type { Relationship } from './opc.ts';
import { RELATIONSHIP } from './opc.ts';
import { isW, wAttr } from './names.ts';

const SEPARATORS = new Set(['separator', 'continuationSeparator', 'continuationNotice']);

function hasRealNote(pkg: Package, part: string): boolean {
  let real = false;
  let inNote = false;
  let inText = false;
  parsePart(pkg, part, {
    open(tag) {
      if (!isW(tag)) return;
      if (tag.local === 'footnote' || tag.local === 'endnote') inNote = !SEPARATORS.has(wAttr(tag, 'type') ?? 'normal');
      else if (tag.local === 't') inText = inNote;
    },
    close(tag) {
      if (!isW(tag)) return;
      if (tag.local === 't') inText = false;
      else if (tag.local === 'footnote' || tag.local === 'endnote') inNote = false;
    },
    text(t) { if (inText && t.trim()) real = true; },
  });
  return real;
}

function hasComment(pkg: Package, part: string): boolean {
  let found = false;
  parsePart(pkg, part, { open(tag) { if (isW(tag) && tag.local === 'comment') found = true; } });
  return found;
}

export function hasNotesOrComments(pkg: Package, related: readonly Relationship[]): boolean {
  const parts = (type: string) => related.filter((r) => r.type === `${RELATIONSHIP}/${type}` && r.part && pkg.has(r.part)).map((r) => r.part!);
  return parts('footnotes').some((p) => hasRealNote(pkg, p))
    || parts('endnotes').some((p) => hasRealNote(pkg, p))
    || parts('comments').some((p) => hasComment(pkg, p));
}
