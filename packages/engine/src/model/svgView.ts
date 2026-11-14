// What the SVG source view draws (VIEW-11, SPEC 3.9, Stage 6 decision 154).
//
// The source view is the answer from inside the file: the two files' elements,
// one per line, with the changed ones marked. It is built by the comparer that
// matched the elements, so the view can never disagree with the change list.
// Display data only: it adds no change and counts nothing.
//
// The picture views are the other answer (SVG-3): the same two files drawn as
// pictures. The two are allowed to disagree, and the picture view says so in
// plain words.

import type { ElementPropertyChange, WordPart } from './change.ts';

/**
 * How an element is marked in the source view:
 * - removed: only the old file has it (struck through on the old side).
 * - added: only the new file has it (highlighted on the new side).
 * - changed: the same element, with a property or its text changed.
 * - movedFrom, movedTo: the old and the new place of an element that moved.
 */
export type SvgSourceMark = 'same' | 'removed' | 'added' | 'changed' | 'movedFrom' | 'movedTo';

/** One attribute of an element, as the file writes it. */
export interface SvgSourceAttribute {
  readonly name: string;
  readonly value: string;
}

/** One element of a file, as one line of the source view. */
export interface SvgSourceLine {
  /** The element's place in the file, in the SPEC section 5 form ("g#logo › rect#badge"). */
  readonly id: string;
  /** How deep the element sits, for the indentation. */
  readonly depth: number;
  /** The element's name, as the file writes it ("rect"). */
  readonly name: string;
  /** The element's attributes, in the order the file writes them. */
  readonly attributes: readonly SvgSourceAttribute[];
  /**
   * The element has nothing in it (no children and no text of its own), so it is written
   * the short way, as `<tag .../>` (ROADMAP Stage 10). Display only: the form is not a
   * property of the element and is never compared.
   */
  readonly empty?: true;
  /** The element's own text, when it has any. */
  readonly text?: string;
  /** The words that changed, for a Text changed card. The old side shows the removed ones struck through, the new side the added ones highlighted. */
  readonly words?: readonly WordPart[];
  /** The properties that changed (an Element changed card): the old value on the old side, the new one on the new side. */
  readonly changed?: readonly ElementPropertyChange[];
  readonly mark: SvgSourceMark;
  /** The indexes of the change cards that touch this element. */
  readonly changes: readonly number[];
  /** A move: the other place, in words ("child 4 of g#logo", "cx=300 cy=160"). */
  readonly otherPlace?: string;
}

/**
 * One row of the source view: an element of both files (the same element, or one
 * that changed), an element only the old file has, or one only the new file has.
 */
export type SvgSourceRow =
  | { readonly kind: 'pair'; readonly old: SvgSourceLine; readonly new: SvgSourceLine }
  | { readonly kind: 'old'; readonly old: SvgSourceLine }
  | { readonly kind: 'new'; readonly new: SvgSourceLine };

/** What the source view draws for two SVG files. */
export interface SvgSourceView {
  readonly rows: readonly SvgSourceRow[];
}
