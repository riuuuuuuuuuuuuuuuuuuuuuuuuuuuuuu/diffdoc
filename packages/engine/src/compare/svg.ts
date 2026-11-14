// The SVG comparer (Stage 6 Part J, SPEC 3.9, SVG-2, decision 152).
//
// The two cleaned element trees are compared element by element. What the
// cleaner removed is never compared (decision 151), so this compares the
// drawing the files hold, not the words they were written with.
//
// 1. Elements are matched: by id first, then by their exact content, then by
//    their place in the file, and last by how alike they are. The order
//    matters: with the place first, an element inserted before an unchanged
//    sibling would be reported as a changed element plus a wrongly named added
//    one; with the exact content first, the unchanged sibling is recognised
//    and only the new element is added. An id is matched by its order of
//    appearance, so a file that uses the same id twice still pairs its copies
//    up (the later copy is the one reported).
// 2. A matched pair whose properties differ is one Element changed, and the
//    card names every property that differs. The properties of an element are
//    its attributes and its style declarations read as one list, the style
//    over the attributes, so a style property equal to the attribute it
//    replaces is not a change (decision 138). The order the attributes are
//    written in is not a change.
// 3. A matched pair whose place on the canvas changed is one Element moved,
//    and a matched pair that broke the order of the file is one Element moved
//    as well. They are separate cards that share a group, as a paragraph that
//    moved and was edited is in the document comparer.
// 4. An element only one file has is one Element added or one Element removed.
//    A whole group is one card: its children are not listed again, so nothing
//    is counted twice.
// 5. The text of a text element, of a title, a desc and a style element is
//    compared as text: one Text changed card.
//
// The work grows with the number of elements and never with its square: the
// children are lined up with hash maps, the order is found with a longest
// increasing run, and only a small gap of unmatched children is paired by how
// alike they are. The cancel signal is checked between every element and
// every level.

import type { ChangeCard, ElementPropertyChange, GroupId } from '../model/change.ts';
import { formatLocation, type LocationOfKind, type SvgPathStep } from '../model/location.ts';
import type { SvgElement, SvgModel } from '../model/picture.ts';
import type { SvgSourceLine, SvgSourceRow, SvgSourceView } from '../model/svgView.ts';
import { splitDeclarations } from '../readers/svg/clean.ts';
import { normalizeText, onlyMinorDifferences, type CompareOptions } from './options.ts';
import { diffWords } from './words.ts';

/** The elements whose text is compared (decision 152). */
const TEXT_TAGS = new Set(['text', 'tspan', 'textPath', 'title', 'desc', 'style']);

/**
 * The attributes that say where the element is on the canvas. A change in one
 * of them is a move, not a change (decision 152).
 */
const PLACE_ATTRIBUTES = ['x', 'y', 'cx', 'cy', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'points'] as const;

/** The order the place attributes are written in, so the same element always reads the same way. */
const PLACE_ORDER = [...PLACE_ATTRIBUTES, 'transform'] as const;

/**
 * A gap of more than this many unmatched children is not paired by how alike
 * the elements are: the work would grow with the square of the gap
 * (decision 152).
 */
const SIMILARITY_LIMIT = 200;

/** One element of the tree, with where it sits in the file. */
interface Node {
  readonly element: SvgElement;
  /** The path from the root's children down to this element (SPEC section 5). */
  readonly path: readonly SvgPathStep[];
  /** The element's place among its parent's children, counted from 1. */
  readonly childIndex: number;
  /** Its place among the siblings with the same tag, counted from 1. */
  readonly sameTagIndex: number;
  /** Its index in the file, in reading order. */
  readonly order: number;
  /** Its place in the file as a tree: the root first, then its children (the source view's order). */
  readonly fileOrder: number;
  readonly children: readonly Node[];
  /** The name of its parent, as "g#logo": for "child 2 of g#logo". */
  readonly parentName: string;
}

/** Two elements that are the same element, one in each file. */
interface Pair {
  readonly old: Node;
  readonly new: Node;
}

/** One property of an element: its value, and where it came from. */
interface Property {
  readonly value: string;
  readonly kind: 'attribute' | 'style' | 'geometry';
}

/** A namespace declaration: never compared (decision 152). */
const isNamespace = (name: string): boolean => name === 'xmlns' || name.startsWith('xmlns:');

/** The tree of one file's elements, with the places they sit in. */
function buildTree(root: SvgElement): { readonly root: Node; readonly size: number } {
  let size = 0;
  let fileOrder = 0;
  const build = (
    element: SvgElement, path: readonly SvgPathStep[], childIndex: number, sameTagIndex: number, parentName: string,
  ): Node => {
    // The tree's own order: the element comes before its children.
    const inFile = fileOrder++;
    const counts = new Map<string, number>();
    for (const child of element.children) counts.set(child.tag, (counts.get(child.tag) ?? 0) + 1);
    const seen = new Map<string, number>();
    const children = element.children.map((child, at) => {
      const index = (seen.get(child.tag) ?? 0) + 1;
      seen.set(child.tag, index);
      const step: SvgPathStep = {
        tag: child.tag,
        ...(child.id !== undefined ? { id: child.id } : {}),
        ...(index > 1 ? { ordinal: index } : {}),
      };
      return build(child, [...path, step], at + 1, index, nameOfElement(element));
    });
    return { element, path, childIndex, sameTagIndex, order: size++, fileOrder: inFile, children, parentName };
  };
  const built = build(root, [], 0, 1, 'svg');
  return { root: built, size };
}

/** Where an element is, in the SPEC section 5 form. */
function locationOf(node: Node): LocationOfKind<'svgElement'> {
  if (node.path.length) {
    return { kind: 'svgElement', path: node.path as readonly [SvgPathStep, ...SvgPathStep[]] };
  }
  // The root of the file is written as "svg".
  const root: SvgPathStep = { tag: node.element.tag, ...(node.element.id !== undefined ? { id: node.element.id } : {}) };
  return { kind: 'svgElement', path: [root] };
}

/** The name of an element, as "g#logo": for "child 2 of g#logo". */
function nameOfElement(element: SvgElement): string {
  return element.id !== undefined ? `${element.tag}#${element.id}` : element.tag;
}

/** The style declarations of an element, as "name: value" pairs. */
function styleDeclarations(style: string | undefined): [string, string][] {
  if (!style) return [];
  const out: [string, string][] = [];
  for (const part of splitDeclarations(style)) {
    const at = part.indexOf(':');
    if (at < 0) continue;
    const name = part.slice(0, at).trim().toLowerCase();
    const value = part.slice(at + 1).trim();
    if (name && value) out.push([name, value]);
  }
  return out;
}

/**
 * The translate() of a transform, as its numbers. The translate is the place
 * of the element; the rest of the transform is an ordinary change
 * (decision 152).
 */
function translateOf(transform: string): number[] {
  const out: number[] = [];
  for (const match of transform.matchAll(/translate\s*\(([^)]*)\)/gi)) {
    const parts = match[1]!.split(/[\s,]+/).filter((part) => part.length).map(Number);
    if (!parts.length || !parts.every((n) => Number.isFinite(n))) continue;
    out.push(parts[0]!);
    out.push(parts.length > 1 ? parts[1]! : 0);
  }
  return out;
}

/** The transform without its translate: what is left of it is an ordinary change. */
function transformRest(transform: string): string {
  return transform.replace(/translate\s*\([^)]*\)/gi, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * The properties of an element: its attributes and its style declarations read
 * as one list, the style over the attributes (as in SVG, where the style
 * attribute wins over a presentation attribute). The place attributes are not
 * in the list: a change in one of them is a move (decision 152).
 */
function propertiesOf(element: SvgElement): Map<string, Property> {
  const out = new Map<string, Property>();
  for (const [name, value] of Object.entries(element.attributes)) {
    if (name === 'id' || name === 'style' || isNamespace(name)) continue;
    if ((PLACE_ATTRIBUTES as readonly string[]).includes(name)) continue;
    if (name === 'transform') {
      const rest = transformRest(value);
      if (rest) out.set(name, { value: rest, kind: 'attribute' });
      continue;
    }
    out.set(name, { value, kind: 'attribute' });
  }
  for (const [name, value] of styleDeclarations(element.attributes['style'])) {
    out.set(name, { value, kind: 'style' });
  }
  return out;
}

/**
 * The key two elements are matched by when their content is exactly the same.
 * The attributes are sorted, so the order they are written in is not part of
 * the key, and the id is left out, because the id is matched by the id step.
 */
function contentKey(node: Node): string {
  const element = node.element;
  const attributes = Object.entries(element.attributes)
    .filter(([name]) => name !== 'id' && !isNamespace(name))
    .map(([name, value]) => `${name}=${value}`)
    .sort()
    .join('&');
  return `${element.tag}|${attributes}|${element.text ?? ''}`;
}

/** The key two elements are matched by when they sit in the same place in the file. */
function pathKey(node: Node): string {
  return `${node.element.tag}#${node.sameTagIndex}`;
}

/**
 * The attributes that count when two elements are compared for likeness:
 * everything except the id (the id is matched by the id step), the namespace
 * declarations, the place attributes and the transform (its translate is the
 * place on the canvas, and the rest of it is an ordinary property that the
 * change card names), so a moved or turned element can still pair.
 */
function likenessAttributes(element: SvgElement): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, value] of Object.entries(element.attributes)) {
    if (name === 'id' || name === 'transform' || isNamespace(name)) continue;
    if ((PLACE_ATTRIBUTES as readonly string[]).includes(name)) continue;
    out.set(name, value);
  }
  return out;
}

/**
 * The number of attributes two elements name the same and hold the same value
 * in.
 */
function commonAttributes(from: Node, to: Node): number {
  const a = likenessAttributes(from.element);
  const b = likenessAttributes(to.element);
  let common = 0;
  for (const [name, value] of a) if (b.get(name) === value) common++;
  return common;
}

/**
 * Whether two elements are alike: the same tag, and at least half of the
 * attributes of the element with fewer attributes named the same and holding
 * the same value in both (a half counted as a whole number, so one attribute
 * out of one never has to match, and one out of three does). The place
 * attributes and the transform are not counted, so a moved or turned element
 * can still pair. Two elements with no attributes outside the place ones are
 * alike when their own text is the same. Elements of a different tag are
 * never alike (decision 152 (b)).
 */
function alike(from: Node, to: Node): boolean {
  if (from.element.tag !== to.element.tag) return false;
  const a = likenessAttributes(from.element);
  const b = likenessAttributes(to.element);
  const smaller = Math.min(a.size, b.size);
  if (!smaller) return textOf(from.element) === textOf(to.element);
  return commonAttributes(from, to) >= Math.floor(smaller / 2);
}

/**
 * Whether two elements left over are the same element: the same tag, and
 * either they are alike or their own text differs. A text change is a change
 * of the same element, never a removal and an addition (SPEC 3.9).
 */
function sameElement(from: Node, to: Node): boolean {
  if (from.element.tag !== to.element.tag) return false;
  if (alike(from, to)) return true;
  return textOf(from.element) !== textOf(to.element);
}

/** Pairs the elements that share a key, in the order they appear. */
function pairByKey(
  oldKids: readonly Node[], newKids: readonly Node[], freeOld: Set<Node>, freeNew: Set<Node>,
  pairs: Pair[], keyOf: (node: Node) => string | undefined,
  /** Whether the two must also be the same element to be paired (the path step). */
  same?: (from: Node, to: Node) => boolean,
): void {
  const groups = new Map<string, Node[]>();
  for (const node of newKids) {
    if (!freeNew.has(node)) continue;
    const key = keyOf(node);
    if (key === undefined) continue;
    const list = groups.get(key);
    if (list) list.push(node);
    else groups.set(key, [node]);
  }
  const used = new Map<string, number>();
  for (const node of oldKids) {
    if (!freeOld.has(node)) continue;
    const key = keyOf(node);
    if (key === undefined) continue;
    const list = groups.get(key);
    if (!list) continue;
    const at = used.get(key) ?? 0;
    if (at >= list.length) continue;
    used.set(key, at + 1);
    const to = list[at]!;
    // Not the same element: neither is taken, and both may be paired later on.
    if (same && !same(node, to)) continue;
    freeOld.delete(node);
    freeNew.delete(to);
    pairs.push({ old: node, new: to });
  }
}

/**
 * The pairs that keep their order in the file: the longest run of pairs whose
 * new places rise. The pairs that break the run are the ones that moved in
 * the file (decision 152). When two runs are the same length, the one that
 * starts earliest is taken, as the document comparer does.
 */
function pairsInPlace(pairs: readonly Pair[]): Set<Pair> {
  const sorted = [...pairs].sort((a, b) => a.old.order - b.old.order);
  const inPlace = new Set<Pair>();
  if (!sorted.length) return inPlace;
  const tails: number[] = [];
  const tailAt: number[] = [];
  const previous: number[] = [];
  const length: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const value = sorted[i]!.new.order;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid]! < value) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = value;
    tailAt[lo] = i;
    previous[i] = lo > 0 ? tailAt[lo - 1]! : -1;
    length[i] = lo + 1;
  }
  const longest = Math.max(...length);
  let end = 0;
  while (length[end] !== longest) end++;
  for (let i = end; i >= 0; i = previous[i]!) {
    inPlace.add(sorted[i]!);
    if (previous[i]! < 0) break;
  }
  return inPlace;
}

/** What one level of the tree holds: the pairs, and the elements left over. */
interface Level {
  readonly pairs: Pair[];
  /** The elements only the old file has, with the place they are shown at. */
  readonly removed: { readonly node: Node; readonly order: number }[];
  readonly added: Node[];
}

/**
 * Matches the children of two elements that are the same element. The steps
 * are the ones decision 152 names: id, exact content, place in the file, and
 * last how alike the leftovers are.
 */
function matchLevel(oldKids: readonly Node[], newKids: readonly Node[], checkCancel: () => void): Level {
  checkCancel();
  const freeOld = new Set(oldKids);
  const freeNew = new Set(newKids);
  const pairs: Pair[] = [];
  pairByKey(oldKids, newKids, freeOld, freeNew, pairs, (node) => node.element.id);
  pairByKey(oldKids, newKids, freeOld, freeNew, pairs, contentKey);
  // The path step: the same tag in the same place among its same-tag
  // siblings, but only when the two are alike: two unrelated elements of the
  // same tag in the same place are one removed and one added, not one
  // changed element (decision 152 (b)).
  pairByKey(oldKids, newKids, freeOld, freeNew, pairs, pathKey, sameElement);

  // The leftovers are paired by how alike they are, gap by gap: the gap
  // between two matched elements on one side is the gap between the same two
  // on the other side, so an element inserted before an unchanged sibling
  // never takes its place.
  const byOld = [...pairs].sort((a, b) => a.old.order - b.old.order);
  const byNew = [...pairs].sort((a, b) => a.new.order - b.new.order);
  const gapsOld: Node[][] = [];
  const gapsNew: Node[][] = [];
  let oldAt = 0;
  let newAt = 0;
  for (let k = 0; k <= byOld.length; k++) {
    const oldEnd = k < byOld.length ? byOld[k]!.old.order : Infinity;
    const newEnd = k < byNew.length ? byNew[k]!.new.order : Infinity;
    const oldGap: Node[] = [];
    while (oldAt < oldKids.length && oldKids[oldAt]!.order < oldEnd) {
      const node = oldKids[oldAt]!;
      if (freeOld.has(node)) oldGap.push(node);
      oldAt++;
    }
    const newGap: Node[] = [];
    while (newAt < newKids.length && newKids[newAt]!.order < newEnd) {
      const node = newKids[newAt]!;
      if (freeNew.has(node)) newGap.push(node);
      newAt++;
    }
    gapsOld.push(oldGap);
    gapsNew.push(newGap);
  }
  for (let k = 0; k < gapsOld.length; k++) {
    const oldGap = gapsOld[k]!;
    const newGap = gapsNew[k]!;
    if (!oldGap.length || !newGap.length) continue;
    if (oldGap.length > SIMILARITY_LIMIT || newGap.length > SIMILARITY_LIMIT) continue;
    const free = new Set(newGap);
    for (const from of oldGap) {
      let best: Node | undefined;
      let bestScore = 0;
      for (const to of newGap) {
        if (!free.has(to)) continue;
        if (!sameElement(from, to)) continue;
        const score = commonAttributes(from, to);
        if (score > bestScore) {
          best = to;
          bestScore = score;
        }
      }
      if (!best) continue;
      free.delete(best);
      freeOld.delete(from);
      freeNew.delete(best);
      pairs.push({ old: from, new: best });
    }
  }

  const removed: { node: Node; order: number }[] = [];
  const sorted = [...pairs].sort((a, b) => a.old.order - b.old.order);
  let at = 0;
  for (const node of oldKids) {
    if (!freeOld.has(node)) continue;
    // An element only the old file has is shown where it was: just before the
    // element that follows it in the old file.
    while (at < sorted.length && sorted[at]!.old.order <= node.order) at++;
    const next = sorted[at];
    removed.push({ node, order: (next ? next.new.order : Infinity) - 0.5 });
  }
  const added = newKids.filter((node) => freeNew.has(node));
  return { pairs, removed, added };
}

/** An element as the file writes it: its start tag with its attributes, and its own text. */
function writtenOut(element: SvgElement): string {
  const attributes = attributeText(element);
  const text = element.text ?? '';
  if (!text) return `<${element.tag}${attributes}/>`;
  return `<${element.tag}${attributes}>${text}</${element.tag}>`;
}

/** An element's attributes, as the file writes them. */
function attributeText(element: SvgElement): string {
  return Object.entries(element.attributes)
    .filter(([name]) => !isNamespace(name))
    .map(([name, value]) => ` ${name}="${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"`)
    .join('');
}

/** The place of an element on the canvas: the position attributes, and the translate of a transform. */
interface Place {
  readonly attributes: ReadonlyMap<string, string>;
  readonly translate: readonly number[];
}

function placeOf(element: SvgElement): Place {
  const attributes = new Map<string, string>();
  for (const name of PLACE_ATTRIBUTES) {
    const value = element.attributes[name];
    if (value !== undefined) attributes.set(name, value);
  }
  const transform = element.attributes['transform'];
  return { attributes, translate: transform === undefined ? [] : translateOf(transform) };
}

/** Whether two elements sit in the same place on the canvas. */
function samePlace(a: Place, b: Place): boolean {
  if (a.attributes.size !== b.attributes.size) return false;
  for (const [name, value] of a.attributes) if (b.attributes.get(name) !== value) return false;
  return a.translate.length === b.translate.length && a.translate.every((n, k) => n === b.translate[k]);
}

/** The place of an element, as the card shows it: "cx=300 cy=80". */
function placeValue(place: Place): string {
  const parts: string[] = [];
  for (const name of PLACE_ORDER) {
    if (name === 'transform') {
      if (place.translate.length) parts.push(`transform=translate(${place.translate.join(',')})`);
      continue;
    }
    const value = place.attributes.get(name);
    if (value !== undefined) parts.push(`${name}=${value}`);
  }
  return parts.join(' ');
}

/** The properties that differ between two elements, in the order the old element writes them. */
function changedProperties(oldMap: Map<string, Property>, newMap: Map<string, Property>): ElementPropertyChange[] {
  const out: ElementPropertyChange[] = [];
  for (const [name, before] of oldMap) {
    const after = newMap.get(name);
    if (after && after.value === before.value) continue;
    out.push({
      kind: after ? after.kind : before.kind,
      name,
      ...(before ? { oldValue: before.value } : {}),
      ...(after ? { newValue: after.value } : {}),
    });
  }
  for (const [name, after] of newMap) {
    if (oldMap.has(name)) continue;
    out.push({ kind: after.kind, name, newValue: after.value });
  }
  return out;
}

/** The text of an element, as the file shows it. */
function textOf(element: SvgElement): string {
  // The reader already made the runs of whitespace one space; the text of a
  // style element is CSS, which is compared the same way.
  return (element.text ?? '').replace(/\s+/g, ' ').trim();
}

/** One card, with the place it is shown at. */
interface Found {
  readonly order: number;
  readonly card: ChangeCard;
}

/** One row of the source view: the elements of both files that belong together, before it is sorted. */
interface FoundRow {
  readonly order: number;
  readonly old?: Node;
  readonly new?: Node;
}

/** What one comparison of two SVG files gives: the change cards, and what the source view draws. */
export interface SvgComparison {
  /** The change cards (SPEC 3.9), in reading order. These and only these are counted. */
  readonly cards: ChangeCard[];
  /** What the source view draws (VIEW-11): the two files' elements, with the changed ones marked. */
  readonly source: SvgSourceView;
}

/**
 * Compares two SVGs and returns the change cards (SPEC 3.9) and the source view
 * (VIEW-11). The result is in reading order: the changes of an element, then the
 * changes inside it.
 */
export function compareSvg(
  oldSvg: SvgModel, newSvg: SvgModel, options: CompareOptions = {}, checkCancel: () => void = () => {},
): SvgComparison {
  const oldTree = buildTree(oldSvg.root);
  const newTree = buildTree(newSvg.root);
  const found: Found[] = [];
  const rows: FoundRow[] = [];
  // The cards that touch each element, so the source view can mark it (decision 154).
  const touchedOld = new Map<SvgElement, Found[]>();
  const touchedNew = new Map<SvgElement, Found[]>();
  let groups = 0;

  const push = (order: number, card: ChangeCard, old?: SvgElement, neu?: SvgElement): void => {
    const entry: Found = { order, card };
    found.push(entry);
    if (old) touchedOld.set(old, [...(touchedOld.get(old) ?? []), entry]);
    if (neu) touchedNew.set(neu, [...(touchedNew.get(neu) ?? []), entry]);
  };

  /** Compares two elements that are the same element. */
  const compare = (from: Node, to: Node, movedInFile: boolean): void => {
    checkCancel();
    const oldProperties = propertiesOf(from.element);
    const newProperties = propertiesOf(to.element);
    const changed = changedProperties(oldProperties, newProperties);
    const oldPlace = placeOf(from.element);
    const newPlace = placeOf(to.element);
    const movedOnCanvas = !samePlace(oldPlace, newPlace);
    const oldText = textOf(from.element);
    const newText = textOf(to.element);
    const textChanged = TEXT_TAGS.has(to.element.tag)
      && normalizeText(oldText, options) !== normalizeText(newText, options);
    const cards: ChangeCard[] = [];

    if (movedInFile) {
      cards.push({
        type: 'Modified', label: 'Element moved', contentType: 'SVG element', significance: 'Major',
        location: locationOf(to), oldLocation: locationOf(from),
        oldValue: `child ${from.childIndex} of ${from.parentName}`,
        newValue: `child ${to.childIndex} of ${to.parentName}`,
      });
    }
    if (movedOnCanvas) {
      cards.push({
        type: 'Modified', label: 'Element moved', contentType: 'SVG element', significance: 'Major',
        location: locationOf(to), oldLocation: locationOf(from),
        oldValue: placeValue(oldPlace), newValue: placeValue(newPlace),
      });
    }
    if (changed.length) {
      const first = changed[0]!;
      const list: readonly [ElementPropertyChange, ...ElementPropertyChange[]] = [first, ...changed.slice(1)];
      cards.push({
        type: 'Modified', label: 'Element changed', contentType: 'SVG element', significance: 'Major',
        location: locationOf(to),
        ...(first.oldValue !== undefined ? { oldValue: first.oldValue } : {}),
        ...(first.newValue !== undefined ? { newValue: first.newValue } : {}),
        detail: { changed: list },
      });
    }
    if (textChanged) {
      cards.push({
        type: 'Modified', label: 'Text changed', contentType: 'Text',
        significance: onlyMinorDifferences(oldText, newText) ? 'Minor' : 'Major',
        location: locationOf(to), oldValue: oldText, newValue: newText,
        detail: { words: diffWords(oldText, newText, options) },
      });
    }
    // Two cards about the same element show as one line in the change list.
    const group = cards.length > 1 ? `svg-${++groups}` as GroupId : undefined;
    for (const card of cards) push(to.order, group ? { ...card, group } as ChangeCard : card, from.element, to.element);
    // The source view's row for this element (decision 154): the tree's own order.
    rows.push({ order: to.fileOrder, old: from, new: to });

    // The children.
    const level = matchLevel(from.children, to.children, checkCancel);
    const inPlace = pairsInPlace(level.pairs);
    for (const pair of level.pairs) compare(pair.old, pair.new, !inPlace.has(pair));
    // An element only the old file has is shown where it was.
    for (const { node, order } of level.removed) {
      push(order, {
        type: 'Removed', label: 'Element removed', contentType: 'SVG element', significance: 'Major',
        location: locationOf(node), oldValue: writtenOut(node.element),
      }, node.element);
      rows.push({ order: node.fileOrder, old: node });
    }
    for (const node of level.added) {
      push(node.order, {
        type: 'Added', label: 'Element added', contentType: 'SVG element', significance: 'Major',
        location: locationOf(node), newValue: writtenOut(node.element),
      }, undefined, node.element);
      rows.push({ order: node.fileOrder, new: node });
    }
  };

  compare(oldTree.root, newTree.root, false);

  // The cards in reading order, and where each of them sits in that order.
  const sorted = [...found].sort((a, b) => a.order - b.order);
  const indexOf = new Map<Found, number>();
  sorted.forEach((entry, index) => indexOf.set(entry, index));

  /** One line of the source view: an element of one file, with the cards that touch it. */
  const line = (node: Node, side: 'old' | 'new'): SvgSourceLine => {
    const entries = (side === 'old' ? touchedOld : touchedNew).get(node.element) ?? [];
    const cards = entries.map((entry) => indexOf.get(entry)!);
    const labels = entries.map((entry) => entry.card.label);
    const moved = entries.find((entry) => entry.card.label === 'Element moved')?.card;
    const words = entries.find((entry) => entry.card.label === 'Text changed')?.card;
    const mark = labels.includes('Element removed') ? 'removed'
      : labels.includes('Element added') ? 'added'
        : labels.includes('Element moved') ? (side === 'old' ? 'movedFrom' : 'movedTo')
          : labels.includes('Element changed') || labels.includes('Text changed') ? 'changed'
            : 'same';
    const text = node.element.text;
    // A move: the other side's place, in words.
    const otherPlace = moved && moved.label === 'Element moved'
      ? (side === 'old' ? moved.newValue : moved.oldValue)
      : undefined;
    // The properties that changed (an Element changed card), so the view can mark the one attribute.
    const changedCard = entries.find((entry) => entry.card.label === 'Element changed')?.card;
    const changed = changedCard && changedCard.label === 'Element changed' ? changedCard.detail.changed : undefined;
    return {
      id: formatLocation(locationOf(node)),
      depth: node.path.length,
      name: node.element.tag,
      attributes: Object.entries(node.element.attributes)
        .filter(([name]) => !isNamespace(name))
        .map(([name, value]) => ({ name, value })),
      // An element with nothing in it is written the short way, as `<tag .../>`
      // (ROADMAP Stage 10): the source view shows the file's elements as they are.
      ...(node.element.children.length === 0 && text === undefined ? { empty: true as const } : {}),
      ...(text !== undefined && text !== '' ? { text } : {}),
      ...(words && words.label === 'Text changed' ? { words: words.detail.words } : {}),
      ...(changed ? { changed } : {}),
      mark,
      changes: cards,
      ...(otherPlace !== undefined ? { otherPlace } : {}),
    };
  };

  const source: SvgSourceView = {
    rows: [...rows].sort((a, b) => a.order - b.order).map((row): SvgSourceRow => {
      if (row.old && row.new) return { kind: 'pair', old: line(row.old, 'old'), new: line(row.new, 'new') };
      if (row.old) return { kind: 'old', old: line(row.old, 'old') };
      return { kind: 'new', new: line(row.new!, 'new') };
    }),
  };
  return { cards: sorted.map((entry) => entry.card), source };
}
