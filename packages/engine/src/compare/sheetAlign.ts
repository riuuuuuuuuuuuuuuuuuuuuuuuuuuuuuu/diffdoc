// Lining up the lines of one axis of two sheets: the rows, or the columns (Stage 14 Part G1, the
// brief of Part G1 in place of the plan's section 4.2, whose key of every value of a row and whose
// fallback by position reported 500,050 changed cells for one inserted row).
//
// The input is two lists of tokens. A token is a line that holds a value, or a run of lines that
// hold none (an empty run). Each token has a key: two tokens with the same key are the same line.
// The steps, each on what the steps before it left:
//   1. In order and exact: the common start and end, then the tokens whose key is unique on both
//      sides as anchors (the longest run of them in the same order), each gap between two anchors
//      the same way again, and a gap with no anchor by Myers' O(ND) difference, bounded.
//   2. Exact and moved: a token left over whose key a token left over on the other side has.
//   3. The pairs so far that keep the most in the same order are the backbone; every other one is
//      moved. Between two pairs of the backbone is a gap.
//   4. In each gap, the tokens alike (the rules below), the pairs kept in the same order; and then,
//      for rows, one old and one new token standing alone between the same neighbours are the same
//      token, whatever changed.
//   5. Over the whole sheet, a token left over and the one most alike on the other side: moved,
//      under a stricter rule than in a gap (the place is no proof any more).
//   6. For columns: the columns left over between the same neighbours, as many on both sides, pair
//      by their place when the rows are lined up by other columns, unless both have a heading and
//      the headings differ.
//   7. Last, for a gap whose tokens could not be compared because every value they share is too
//      common (or the bound of the work ran out): the tokens by their place (the owner's answer to
//      14.7). How often this is done is counted.
// An empty run is paired only in order (steps 1, 4, 6 and 7) and never moved.
//
// When two tokens are alike (the reviewer's rules of 2026-12-29, round 2 of Part G1). A row's TYPED
// values are the values of its cells that come from no formula; its results are the values its
// formulas stored. A value "held by no other row" is held by no other line of the WHOLE sheet in
// that column, on both sides (Side.count), never only among the lines left over: with one row left
// on each side, every value two rows share was held "only by them", so any two rows were the same
// row, moved (the reviewer's case: a row removed, a row added elsewhere, every cell changed).
// - Rows in a gap (step 4): at least half of the typed values of the one that holds more are the
//   same, or one typed value they share is held by no other row. Two rows with no typed value: as
//   before, by their results and their formulas (at least half of them, or a weight of 1 or more,
//   each value shared counting 1 over the most tokens left over that hold it on one side).
// - Rows moved (step 5): all their typed values are the same (one or more), or at least half of the
//   typed values of the one that holds more are the same and one of these is held by no other row.
//   Two rows with no typed value: the same with their results. A formula's shape is no proof here.
// - A typed value is the same as a result of the same value in the same column (a sheet pasted as
//   values is the same rows, a label typed in both beside it or not); two results alone are no proof
//   when the rows hold typed values. A row with typed values and a row with none (every value a
//   formula's result): the same rules, with all their values, typed or results, read alike.
// - Columns, in a gap and moved: the same heading, held by no other column, or at least half of the
//   values of the one that holds more (rule d). A column left over in a gap is settled by step 6.
// Among the pairings with the fewest moves, the lines whose number did not change keep their place
// (the backbone weighs them more), and a Row moved or Column moved card is never written for a line
// whose old and new numbers are the same (compare/sheets.ts). A pair made by its place that ends up
// moved must be alike as a moved pair; else the backbone keeps it in place when that moves nothing
// more and no line that keeps its number, and one still moved is let go, and step 4 is done again
// where it stood (settleMoved).
//
// The work grows with the tokens and the cells they hold, never with the square of the lines: the
// difference of step 1 is bounded, every list of a value's tokens longer than COMMON is not read in
// steps 4 and 5, and the work of those steps is bounded as a whole.

/** The key of an empty run. Every other key is above it. */
export const EMPTY_KEY = 0;

/** A value held by more tokens than this, on either side, is too common to tell tokens apart. */
const COMMON = 64;
/** The most the difference of step 1 may cost in one gap: its edits times the gap's length. */
const DIFF_WORK = 40_000_000;
/** The most edits the difference of step 1 looks for in one gap (its memory grows with the square). */
const DIFF_EDITS = 2_000;
/** The most work steps 4 and 5 may do together, counted in the values they look at. */
const LIKENESS_WORK = 60_000_000;

/**
 * What the alignment reads of a token left over after the exact steps, each value as a number: a
 * token may hold a value more than once (a column holds the same value in many rows).
 */
export interface Features {
  /** A row: the values of its cells that come from no formula, each with its column. A column: its values (sampled). */
  readonly typed: readonly number[];
  /** A row: the values its formulas stored, each with its column. A column: none. */
  readonly results: readonly number[];
  /** A row: the shapes of its formulas, each with its column. A column: none. */
  readonly formulas: readonly number[];
  /** A column: its heading, when it has one (compare/sheetPairing.ts). A row: none. */
  readonly heading?: number;
}

/** Which lines the tokens are: the rules of likeness differ (the top of this file). */
export type Axis = 'rows' | 'columns';

/** What the alignment is given for one side. */
export interface Side {
  /** Each token's key: whole numbers below 2^53, 0 for an empty run. */
  readonly keys: Float64Array;
  /** Each token's first line, so a line that keeps its number keeps its place when it can. */
  readonly lines: ArrayLike<number>;
  /** The values of a token. Asked only for tokens left over after the exact steps. */
  features(index: number): Features;
  /**
   * How many tokens of this side, over the WHOLE sheet, hold this value (a typed value, a result or
   * a heading, as `features` gives it). Asked only when two tokens are judged.
   */
  count(value: number): number;
}

export interface Aligned {
  /** For each old token, the new token it is paired with, or -1. */
  readonly oldPartner: Int32Array;
  /** For each new token, the old token it is paired with, or -1. */
  readonly newPartner: Int32Array;
  /** For each old token, whether its pair is moved. */
  readonly moved: Uint8Array;
  /** How many pairs were made by their place because the values were too common (step 7). */
  readonly byPlace: number;
}

interface State {
  /** The keys as small numbers, the same key the same number on both sides (0 an empty run). */
  readonly a: Int32Array;
  readonly b: Int32Array;
  /** Room for counting keys in a gap, one place for each key, put back to 0 after each gap. */
  readonly countA: Int32Array;
  readonly countB: Int32Array;
  readonly whereB: Int32Array;
  readonly pa: Int32Array;
  readonly pb: Int32Array;
  /** 1 for a pair made in order (steps 1, 4, 6 and 7), which the backbone keeps when it can. */
  readonly ordered: Uint8Array;
  /**
   * 1 for a pair made by its place (in a gap, or standing alone, or by place) that is not alike as a
   * moved pair: the backbone keeps it in order when it can, after the lines that keep their number
   * (settleMoved).
   */
  readonly fragile: Uint8Array;
  /** Each token's first line, old and new (Side.lines). */
  readonly oldLines: ArrayLike<number>;
  readonly newLines: ArrayLike<number>;
  readonly axis: Axis;
  readonly signal: AbortSignal | undefined;
  ticks: number;
  likenessWork: number;
}

function pair(s: State, i: number, j: number, ordered: boolean): void {
  s.pa[i] = j;
  s.pb[j] = i;
  s.ordered[i] = ordered ? 1 : 0;
  s.fragile[i] = 0;
}

/** Checked between the steps and every few thousand tokens, so a Cancel ends the alignment soon. */
function tick(s: State, count = 1): void {
  s.ticks += count;
  if (s.ticks >= 4096) {
    s.ticks = 0;
    s.signal?.throwIfAborted();
  }
}

// ---------------------------------------------------------------------------
// Step 1.

/** The longest run of anchors in the same order: anchor k is old `olds[k]` with new `news[k]`, sorted by old. */
function longestIncreasing(s: State, olds: readonly number[], news: readonly number[]): number[] {
  const tails: number[] = [];
  const tailIndex: number[] = [];
  const previous = new Int32Array(olds.length).fill(-1);
  for (let k = 0; k < olds.length; k++) {
    tick(s);
    const value = news[k]!;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid]! < value) lo = mid + 1; else hi = mid;
    }
    if (lo > 0) previous[k] = tailIndex[lo - 1]!;
    tails[lo] = value;
    tailIndex[lo] = k;
  }
  const out: number[] = [];
  for (let k = tails.length > 0 ? tailIndex[tails.length - 1]! : -1; k >= 0; k = previous[k]!) { tick(s); out.push(k); }
  return out.reverse();
}

/**
 * Myers' difference of a[aLo, aHi) and b[bLo, bHi), with at most `limit` edits: the pairs of the
 * shortest edit, or undefined when it needs more. Each round keeps only the diagonals it can reach,
 * so the memory grows with the square of the edits and never with the lines.
 */
function myers(s: State, aLo: number, aHi: number, bLo: number, bHi: number, limit: number): [number, number][] | undefined {
  const n = aHi - aLo;
  const m = bHi - bLo;
  const max = Math.min(n + m, limit);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    tick(s, d + 1);
    // The diagonals -d - 1 to d + 1 as they stood before this round.
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && s.a[aLo + x] === s.b[bLo + y]) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) return walkBack(trace, n, m, aLo, bLo);
    }
  }
  return undefined;
}

/** The pairs of the diagonals of the shortest edit Myers' rounds found, from the end back. */
function walkBack(trace: readonly Int32Array[], n: number, m: number, aLo: number, bLo: number): [number, number][] {
  const pairs: [number, number][] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const t = trace[d]!;
    const at = (k: number): number => t[k + d + 1]!;
    const k = x - y;
    const previousK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const previousX = at(previousK);
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      x--;
      y--;
      pairs.push([aLo + x, bLo + y]);
    }
    x = previousX;
    y = previousY;
  }
  return pairs.reverse();
}

/** Step 1 on a[aLo, aHi) and b[bLo, bHi), with a stack in place of recursion. */
function inOrder(s: State, aLo0: number, aHi0: number, bLo0: number, bHi0: number): void {
  const stack: [number, number, number, number][] = [[aLo0, aHi0, bLo0, bHi0]];
  while (stack.length > 0) {
    let [aLo, aHi, bLo, bHi] = stack.pop()!;
    while (aLo < aHi && bLo < bHi && s.a[aLo] === s.b[bLo]) { pair(s, aLo, bLo, true); aLo++; bLo++; tick(s); }
    while (aLo < aHi && bLo < bHi && s.a[aHi - 1] === s.b[bHi - 1]) { aHi--; bHi--; pair(s, aHi, bHi, true); tick(s); }
    if (aLo >= aHi || bLo >= bHi) continue;
    // The keys unique on both sides of the gap (an empty run is never an anchor).
    const { countA, countB, whereB } = s;
    for (let i = aLo; i < aHi; i++) countA[s.a[i]!]!++;
    for (let j = bLo; j < bHi; j++) {
      const key = s.b[j]!;
      if (countA[key] === 1) { countB[key]!++; whereB[key] = j; }
    }
    tick(s, aHi - aLo + bHi - bLo);
    const anchorOld: number[] = [];
    const anchorNew: number[] = [];
    for (let i = aLo; i < aHi; i++) {
      tick(s);
      const key = s.a[i]!;
      if (key !== EMPTY_KEY && countA[key] === 1 && countB[key] === 1) { anchorOld.push(i); anchorNew.push(whereB[key]!); }
    }
    for (let i = aLo; i < aHi; i++) countA[s.a[i]!] = 0;
    for (let j = bLo; j < bHi; j++) countB[s.b[j]!] = 0;
    if (anchorOld.length > 0) {
      let pi = aLo;
      let pj = bLo;
      for (const k of longestIncreasing(s, anchorOld, anchorNew)) {
        tick(s);
        const i = anchorOld[k]!;
        const j = anchorNew[k]!;
        pair(s, i, j, true);
        if (i > pi || j > pj) stack.push([pi, i, pj, j]);
        pi = i + 1;
        pj = j + 1;
      }
      if (aHi > pi || bHi > pj) stack.push([pi, aHi, pj, bHi]);
      continue;
    }
    const length = aHi - aLo + bHi - bLo;
    const limit = Math.min(DIFF_EDITS, Math.floor(DIFF_WORK / Math.max(1, length)));
    const pairs = limit > 0 ? myers(s, aLo, aHi, bLo, bHi, limit) : undefined;
    if (pairs !== undefined) for (const [i, j] of pairs) pair(s, i, j, true);
  }
}

// ---------------------------------------------------------------------------
// Step 2.

function exactMoves(s: State): void {
  const waiting = new Map<number, number[]>();
  for (let i = 0; i < s.a.length; i++) {
    tick(s);
    if (s.pa[i] !== -1 || s.a[i] === EMPTY_KEY) continue;
    const key = s.a[i]!;
    const list = waiting.get(key);
    if (list === undefined) waiting.set(key, [i]); else list.push(i);
  }
  if (waiting.size === 0) return;
  const next = new Map<number, number>();
  for (let j = 0; j < s.b.length; j++) {
    tick(s);
    if (s.pb[j] !== -1 || s.b[j] === EMPTY_KEY) continue;
    const list = waiting.get(s.b[j]!);
    if (list === undefined) continue;
    const at = next.get(s.b[j]!) ?? 0;
    if (at >= list.length) continue;
    next.set(s.b[j]!, at + 1);
    pair(s, list[at]!, j, false);
  }
}

// ---------------------------------------------------------------------------
// Step 3: the backbone, the most pairs in the same order (a pair whose line keeps its number counts a
// little more, and a pair made in order a little more again, both far less than one pair).

/** A tree of the best value up to each place (a Fenwick tree for the largest value). */
/** A value of two parts, the first counted before the second: whether (a, b) is more than (x, y). */
const more = (a: number, b: number, x: number, y: number): boolean => a > x || (a === x && b > y);

class BestUpTo {
  private readonly value: Float64Array;
  private readonly minor: Float64Array;
  private readonly from: Int32Array;
  constructor(size: number) {
    this.value = new Float64Array(size + 1);
    this.minor = new Float64Array(size + 1);
    this.from = new Int32Array(size + 1).fill(-1);
  }
  /** The best value (its two parts) and its place among the places 0 to `at` - 1. */
  best(at: number): [number, number, number] {
    let value = 0;
    let minor = 0;
    let from = -1;
    for (let i = at; i > 0; i -= i & -i) {
      if (more(this.value[i]!, this.minor[i]!, value, minor)) { value = this.value[i]!; minor = this.minor[i]!; from = this.from[i]!; }
    }
    return [value, minor, from];
  }
  set(at: number, value: number, minor: number, from: number): void {
    for (let i = at + 1; i < this.value.length; i += i & -i) {
      if (more(value, minor, this.value[i]!, this.minor[i]!)) { this.value[i] = value; this.minor[i] = minor; this.from[i] = from; }
    }
  }
}

/**
 * The heaviest set of pairs in the same order on both sides: pair k is old `olds[k]` with new
 * `news[k]`, of `weights[k]`; the indices of the pairs kept are returned, in order. The new indices
 * are below `size`. `sorted`: the pairs already stand in the order of their old indices, one pair
 * to an old index. `minors`: a second weight of each pair, counted only between two sets of the
 * same weight (so each part stays a whole number a Float64 holds exactly).
 */
export function heaviestInOrder(
  olds: ArrayLike<number>, news: ArrayLike<number>, weights: ArrayLike<number>, size: number, sorted = false, signal?: AbortSignal,
  minors?: ArrayLike<number>,
): number[] {
  const count = olds.length;
  let order: ArrayLike<number>;
  if (sorted) {
    order = { length: count } as ArrayLike<number>;
    const identity = new Int32Array(count);
    for (let k = 0; k < count; k++) identity[k] = k;
    order = identity;
  } else {
    order = Array.from({ length: count }, (_, k) => k).sort((x, y) => olds[x]! - olds[y]! || news[y]! - news[x]!);
  }
  const tree = new BestUpTo(size);
  const total = new Float64Array(count);
  const totalMinor = new Float64Array(count);
  const previous = new Int32Array(count).fill(-1);
  let bestTotal = 0;
  let bestMinor = 0;
  let bestEnd = -1;
  for (let q = 0; q < count; q++) {
    if ((q & 8191) === 8191) signal?.throwIfAborted();
    const k = order[q]!;
    const j = news[k]!;
    const [value, minor, from] = tree.best(j);
    total[k] = value + weights[k]!;
    totalMinor[k] = minor + (minors?.[k] ?? 0);
    previous[k] = from;
    tree.set(j, total[k]!, totalMinor[k]!, k);
    if (more(total[k]!, totalMinor[k]!, bestTotal, bestMinor)) { bestTotal = total[k]!; bestMinor = totalMinor[k]!; bestEnd = k; }
  }
  const kept: number[] = [];
  for (let k = bestEnd; k >= 0; k = previous[k]!) kept.push(k);
  return kept.reverse();
}

function backbone(s: State, moved: Uint8Array): void {
  moved.fill(0);
  let count = 0;
  for (let i = 0; i < s.a.length; i++) { tick(s); if (s.pa[i] !== -1) count++; }
  const olds = new Int32Array(count);
  const news = new Int32Array(count);
  const weights = new Float64Array(count);
  const minors = new Float64Array(count);
  // The pairs kept, counted in this order, each before the next: the most lines paired (the fewest
  // moves; a pair of lines that hold a value is one line, a pair of empty runs the lines of the
  // shorter run); then the most lines that keep their numbers (rule f of the review: among the
  // choices with the fewest moves the lines whose number did not change keep their place, so three
  // rows reversed move rows 1 and 3, never "row 2 from row 2"); then the most pairs of lines that hold
  // a value and pairs that are the same line only by their place (settleMoved lets go the ones left
  // moved), counted together; then the most pairs made in order. So one empty row that ties one row
  // that holds values is let go (an empty run is never moved), and the row keeps its place (the review
  // of ab3f91c), while three empty rows in a run still outweigh one row moved past them. A pair of
  // empty runs is never marked (it is exact), so the third level is 0 for it, 1 for a pair that holds
  // values and 2 for one marked. The first two are `weights` and the last two `minors`, each the part
  // before times `base` plus the part after (the part after sums to less than `base` over any
  // choice), so each sum is a whole number below 2^53 (base times the lines of a side, for a million
  // lines, is 10^12).
  const base = s.a.length + 1;
  const run = (lines: ArrayLike<number>, k: number): number => (k + 1 < lines.length ? lines[k + 1]! - lines[k]! : 1);
  let at = 0;
  for (let i = 0; i < s.a.length; i++) {
    tick(s);
    if (s.pa[i] === -1) continue;
    const j = s.pa[i]!;
    const empty = s.a[i] === EMPTY_KEY;
    olds[at] = i;
    news[at] = j;
    weights[at] = base * (empty ? Math.min(run(s.oldLines, i), run(s.newLines, j)) : 1) + (s.oldLines[i] === s.newLines[j] ? 1 : 0);
    minors[at++] = base * (s.fragile[i]! + (empty ? 0 : 1)) + s.ordered[i]!;
  }
  tick(s, count);
  const keptSet = new Uint8Array(count);
  for (const k of heaviestInOrder(olds, news, weights, s.b.length, true, s.signal, minors)) keptSet[k] = 1;
  for (let k = 0; k < count; k++) {
    tick(s);
    if (keptSet[k]) continue;
    const i = olds[k]!;
    const j = news[k]!;
    if (s.a[i] === EMPTY_KEY) {
      // An empty run is never moved: it is let go, and step 4 or 6 may pair it in order.
      s.pa[i] = -1;
      s.pb[j] = -1;
    } else {
      moved[i] = 1;
    }
  }
}


// ---------------------------------------------------------------------------
// Steps 4 to 7.

interface Gap { readonly olds: number[]; readonly news: number[] }

/** The gaps between the pairs of the backbone, with the tokens left in each. */
function gaps(s: State, moved: Uint8Array): Gap[] {
  const out: Gap[] = [];
  let i = 0;
  let j = 0;
  const n = s.a.length;
  const m = s.b.length;
  while (i < n || j < m) {
    const olds: number[] = [];
    const news: number[] = [];
    while (i < n && (s.pa[i] === -1 || moved[i])) { tick(s); if (s.pa[i] === -1) olds.push(i); i++; }
    while (j < m && (s.pb[j] === -1 || moved[s.pb[j]!])) { tick(s); if (s.pb[j] === -1) news.push(j); j++; }
    tick(s);
    if (olds.length > 0 || news.length > 0) out.push({ olds, news });
    // Both now stand on a pair of the backbone (the same pair), or at the end.
    i++;
    j++;
  }
  return out;
}

interface Candidate { readonly i: number; readonly j: number; readonly score: number }

/** What a value is to a token, in the low bits of its entry in Read.all: one of its typed values, a result, or neither. */
const TYPED = 1;
const RESULT = 2;
/** The entry of a value is its count times KINDS, plus the kinds it is to the token. */
const KINDS = 4;

/** A token's values as the likeness reads them: one map, so a gap of many tokens costs one map a token. */
interface Read {
  /** Every value it holds (the typed values, the results, the formulas' shapes and a heading): count * KINDS + kinds. */
  readonly all: Map<number, number>;
  readonly total: number;
  readonly typedTotal: number;
  readonly resultsTotal: number;
  readonly heading: number | undefined;
}

function read(f: Features): Read {
  const all = new Map<number, number>();
  const add = (values: readonly number[], kind: number): void => {
    for (const v of values) all.set(v, ((all.get(v) ?? 0) | kind) + KINDS);
  };
  add(f.typed, TYPED);
  add(f.results, RESULT);
  add(f.formulas, 0);
  if (f.heading !== undefined) add([f.heading], 0);
  const total = f.typed.length + f.results.length + f.formulas.length + (f.heading !== undefined ? 1 : 0);
  return { all, total, typedTotal: f.typed.length, resultsTotal: f.results.length, heading: f.heading };
}

/** How many times a token holds a value, from its entry. */
const timesOf = (entry: number): number => Math.floor(entry / KINDS);

/** How many values of one kind two tokens share, each value as many times as both hold it. */
function sharedOf(kind: number, x: ReadonlyMap<number, number>, y: ReadonlyMap<number, number>): number {
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  let shared = 0;
  for (const [v, c] of small) {
    if ((c & kind) === 0) continue;
    const other = large.get(v);
    if (other !== undefined && (other & kind) !== 0) shared += Math.min(timesOf(c), timesOf(other));
  }
  return shared;
}

/** Whether a value of one kind two tokens share is held by no other token of the whole sheet, on both sides. */
function uniqueShared(kind: number, x: ReadonlyMap<number, number>, y: ReadonlyMap<number, number>, oldSide: Side, newSide: Side): boolean {
  // The smaller map, as sharedOf: one wide row against many narrow ones costs the narrow ones.
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  for (const [v, c] of small) {
    if ((c & kind) === 0) continue;
    const other = large.get(v);
    if (other !== undefined && (other & kind) !== 0 && oldSide.count(v) === 1 && newSide.count(v) === 1) return true;
  }
  return false;
}

/**
 * Whether the values of one kind two tokens hold are the proof the rules ask for (the top of this
 * file): in a gap at least half of the values of the one that holds more, or one value they share
 * that no other token holds; moved, all of them the same, or at least half of them with one that no
 * other token holds.
 */
function proof(mode: 'gap' | 'moved', kind: number, o: Read, n: Read, oldSide: Side, newSide: Side): boolean {
  const shared = sharedOf(kind, o.all, n.all);
  if (shared === 0) return false;
  const totalOf = (r: Read): number => (kind & TYPED ? r.typedTotal : 0) + (kind & RESULT ? r.resultsTotal : 0);
  const oTotal = totalOf(o);
  const nTotal = totalOf(n);
  const half = shared * 2 >= Math.max(oTotal, nTotal);
  if (mode === 'gap') return half || uniqueShared(kind, o.all, n.all, oldSide, newSide);
  if (shared === oTotal && shared === nTotal) return true;
  return half && uniqueShared(kind, o.all, n.all, oldSide, newSide);
}

/**
 * The proof of two rows that both hold typed values (the top of this file): a typed value of one is
 * the same as the other's value in that column whether that one is typed or a formula's result (a
 * label typed in both beside numbers pasted as values), and two results alone are no proof. Each
 * row's typed values found in the other are counted; "the one that holds more" is the one with more
 * typed values (between two that hold as many, the fewer found counts).
 */
function typedProof(mode: 'gap' | 'moved', o: Read, n: Read, oldSide: Side, newSide: Side): boolean {
  const oldIsSmall = o.all.size <= n.all.size;
  const [small, large] = oldIsSmall ? [o.all, n.all] : [n.all, o.all];
  const VALUE = TYPED | RESULT;
  /** The other token's entry of a value they share that counts (one of the two typed), else undefined. */
  const match = (v: number, c: number): number | undefined => {
    if ((c & VALUE) === 0) return undefined;
    const other = large.get(v);
    return other === undefined || (other & VALUE) === 0 || ((c | other) & TYPED) === 0 ? undefined : other;
  };
  let oFound = 0;
  let nFound = 0;
  for (const [v, c] of small) {
    if ((c & VALUE) === 0) continue;
    const other = large.get(v);
    if (other === undefined || (other & VALUE) === 0 || ((c | other) & TYPED) === 0) continue;
    const times = Math.min(timesOf(c), timesOf(other));
    if ((oldIsSmall ? c : other) & TYPED) oFound += times;
    if ((oldIsSmall ? other : c) & TYPED) nFound += times;
  }
  if (oFound === 0 && nFound === 0) return false;
  const found = o.typedTotal > n.typedTotal ? oFound : n.typedTotal > o.typedTotal ? nFound : Math.min(oFound, nFound);
  const half = found * 2 >= Math.max(o.typedTotal, n.typedTotal);
  // Whether a value they share is held by no other token: asked only when it decides, as the whole
  // sheet's counts are made when first asked.
  const unique = (): boolean => {
    for (const [v, c] of small) if (match(v, c) !== undefined && oldSide.count(v) === 1 && newSide.count(v) === 1) return true;
    return false;
  };
  if (mode === 'gap') return half || unique();
  if (oFound === o.typedTotal && nFound === n.typedTotal) return true;
  return half && unique();
}

/** Whether two tokens are alike, by the rules at the top of this file. `shared` and `score` are of all their values. */
function judge(
  s: State, mode: 'gap' | 'moved', o: Read, n: Read, shared: number, score: number, oldSide: Side, newSide: Side,
): boolean {
  if (s.axis === 'columns') {
    if (o.heading !== undefined && o.heading === n.heading && oldSide.count(o.heading) === 1 && newSide.count(n.heading) === 1) return true;
    // The same in a gap and moved: one value a column shares with another is no proof (a column of
    // ids and a column of discounts share 5, 10 and 15), and step 6 pairs by place what is left.
    return sharedOf(TYPED, o.all, n.all) * 2 >= Math.max(1, o.typedTotal, n.typedTotal);
  }
  if (o.typedTotal > 0 && n.typedTotal > 0) return typedProof(mode, o, n, oldSide, newSide);
  // A row with typed values and a row with none, whose every value is a formula's result (a sheet
  // pasted as values, or values turned into formulas): their values, typed or results, read alike
  // (a typed value and a result of the same value in the same column are the same value).
  if (o.typedTotal > 0 || n.typedTotal > 0) return proof(mode, TYPED | RESULT, o, n, oldSide, newSide);
  // Two rows with no typed value.
  if (mode === 'gap') return shared * 2 >= Math.max(o.total, n.total) || score >= 1;
  return proof(mode, RESULT, o, n, oldSide, newSide);
}

/**
 * The pairs of tokens alike between the old tokens and the new ones (the rules at the top of this
 * file). A token is looked for by the values it holds that are not too common among the tokens left
 * over, and then compared with this one value by value. Each candidate's score is its values shared,
 * each counting 1 over the most tokens left over that hold it on one side, and the part of its values
 * it shares. `skipped` is set when a value they share was too common to look at, or when the work ran
 * out.
 */
function alike(
  s: State, olds: readonly number[], news: readonly number[], oldSide: Side, newSide: Side, mode: 'gap' | 'moved',
): { candidates: Candidate[]; skipped: boolean } {
  const candidates: Candidate[] = [];
  let skipped = false;
  if (olds.length === 0 || news.length === 0) return { candidates, skipped };
  if (s.likenessWork > LIKENESS_WORK) return { candidates, skipped: true };
  const newReads = news.map((j) => { tick(s); return read(newSide.features(j)); });
  const oldReads = olds.map((i) => { tick(s); return read(oldSide.features(i)); });
  const postings = new Map<number, number[]>();
  newReads.forEach((values, k) => {
    tick(s);
    for (const v of values.all.keys()) {
      const list = postings.get(v);
      if (list === undefined) postings.set(v, [k]); else list.push(k);
    }
  });
  const oldCount = new Map<number, number>();
  for (const values of oldReads) {
    tick(s);
    for (const v of values.all.keys()) oldCount.set(v, (oldCount.get(v) ?? 0) + 1);
  }
  /** How many tokens left over hold a value, on the side where more do. */
  const most = (v: number): number => Math.max(postings.get(v)?.length ?? 0, oldCount.get(v) ?? 0);
  const seen = new Uint8Array(news.length);
  const touched: number[] = [];
  for (let k = 0; k < olds.length; k++) {
    tick(s);
    const mine = oldReads[k]!;
    // A value this token shares that was too common to look for its tokens by.
    let common = false;
    for (const v of mine.all.keys()) {
      const list = postings.get(v);
      if (list === undefined) continue;
      if (most(v) > COMMON) { common = true; continue; }
      s.likenessWork += list.length;
      for (const kk of list) if (!seen[kk]) { seen[kk] = 1; touched.push(kk); }
    }
    // Each token found by a value that is not common is then compared with this one value by value,
    // the common values too, so two rows with the same name and the same quantity are told from two
    // rows with the same name alone.
    let found = false;
    for (const kk of touched) {
      seen[kk] = 0;
      const theirs = newReads[kk]!;
      const [small, large] = mine.all.size <= theirs.all.size ? [mine.all, theirs.all] : [theirs.all, mine.all];
      // Every walk of judge goes over the smaller map too, so this counts its work as well.
      s.likenessWork += small.size;
      tick(s, 1 + small.size);
      let shared = 0;
      let score = 0;
      for (const [v, c] of small) {
        const other = large.get(v);
        if (other === undefined) continue;
        const both = Math.min(timesOf(c), timesOf(other));
        shared += both;
        score += both / most(v);
      }
      if (judge(s, mode, mine, theirs, shared, score, oldSide, newSide)) {
        candidates.push({ i: olds[k]!, j: news[kk]!, score: score + shared / Math.max(1, mine.total, theirs.total) });
        found = true;
      }
    }
    touched.length = 0;
    // Only a token that found nothing alike because what it shares is too common leaves the gap to its place.
    if (common && !found) skipped = true;
    if (s.likenessWork > LIKENESS_WORK) { skipped = true; break; }
  }
  return { candidates, skipped };
}

/**
 * The empty runs of a stretch paired in order; and, when `singles` is set, one old and one new token
 * standing alone between the same neighbours are the same token (both empty runs, or both not), the
 * empty runs left beside them paired in order on each side of it.
 */
function standing(s: State, olds: readonly number[], news: readonly number[], singles: boolean): void {
  const o = olds.filter((i) => s.pa[i] === -1);
  const n = news.filter((j) => s.pb[j] === -1);
  const of = o.filter((i) => s.a[i] !== EMPTY_KEY);
  const nf = n.filter((j) => s.b[j] !== EMPTY_KEY);
  const empties = (oe: readonly number[], ne: readonly number[]): void => {
    for (let k = 0; k < Math.min(oe.length, ne.length); k++) pair(s, oe[k]!, ne[k]!, true);
  };
  if (singles && of.length === 1 && nf.length === 1) {
    const i = of[0]!;
    const j = nf[0]!;
    pair(s, i, j, true);
    empties(o.filter((x) => x < i && s.a[x] === EMPTY_KEY), n.filter((y) => y < j && s.b[y] === EMPTY_KEY));
    empties(o.filter((x) => x > i && s.a[x] === EMPTY_KEY), n.filter((y) => y > j && s.b[y] === EMPTY_KEY));
    return;
  }
  empties(o.filter((x) => s.a[x] === EMPTY_KEY), n.filter((y) => s.b[y] === EMPTY_KEY));
}

/** Splits a gap's tokens at the pairs made in it: the stretches between them. */
function stretches(s: State, gap: Gap): Gap[] {
  const out: Gap[] = [];
  let olds: number[] = [];
  let news: number[] = [];
  let j = 0;
  for (const i of gap.olds) {
    const partner = s.pa[i]!;
    if (partner === -1) { olds.push(i); continue; }
    while (j < gap.news.length && gap.news[j]! < partner) { if (s.pb[gap.news[j]!] === -1) news.push(gap.news[j]!); j++; }
    if (j < gap.news.length && gap.news[j] === partner) j++;
    out.push({ olds, news });
    olds = [];
    news = [];
  }
  for (; j < gap.news.length; j++) if (s.pb[gap.news[j]!] === -1) news.push(gap.news[j]!);
  out.push({ olds, news });
  return out;
}

/**
 * Steps 4 and 7 in one gap. Rows: the tokens alike, then one old and one new row standing alone, then
 * the empty runs in order. Columns: the tokens alike, a single pair too (a column is not the same
 * column by its place alone here: step 6 settles what is left).
 */
function inGap(s: State, gap: Gap, oldSide: Side, newSide: Side): number {
  const rows = s.axis === 'rows';
  const oldFull = gap.olds.filter((i) => s.a[i] !== EMPTY_KEY);
  const newFull = gap.news.filter((j) => s.b[j] !== EMPTY_KEY);
  let skipped = false;
  if (oldFull.length > 0 && newFull.length > 0 && !(rows && oldFull.length === 1 && newFull.length === 1)) {
    const found = alike(s, oldFull, newFull, oldSide, newSide, 'gap');
    skipped = found.skipped;
    const c = found.candidates;
    // Between two pairings of the same weight, the one whose tokens keep their places in the gap
    // wins: a weight far below any real difference of score is added for being near the same place.
    const oldRank = new Map<number, number>(oldFull.map((i, k) => [i, k]));
    const newRank = new Map<number, number>(newFull.map((j, k) => [j, k]));
    const weights = c.map((x) => x.score + 1e-9 / (1 + Math.abs(oldRank.get(x.i)! - newRank.get(x.j)!)));
    for (const k of heaviestInOrder(c.map((x) => x.i), c.map((x) => x.j), weights, s.b.length, false, s.signal)) pair(s, c[k]!.i, c[k]!.j, true);
  }
  if (rows) for (const part of stretches(s, gap)) standing(s, part.olds, part.news, true);
  if (!skipped) return 0;
  // Step 7: what is left of a gap that could not be compared, paired by its place.
  let byPlace = 0;
  for (const part of stretches(s, gap)) {
    const o = part.olds.filter((i) => s.pa[i] === -1);
    const n = part.news.filter((j) => s.pb[j] === -1);
    let x = 0;
    let y = 0;
    while (x < o.length && y < n.length) {
      const oe = s.a[o[x]!] === EMPTY_KEY;
      const ne = s.b[n[y]!] === EMPTY_KEY;
      if (oe === ne) { pair(s, o[x]!, n[y]!, true); byPlace++; x++; y++; } else if (oe) x++; else y++;
    }
  }
  return byPlace;
}

/** Step 5: over the whole sheet, a token left over and the one most alike on the other side. */
function likeMoves(s: State, oldSide: Side, newSide: Side): void {
  const olds: number[] = [];
  const news: number[] = [];
  for (let i = 0; i < s.a.length; i++) { tick(s); if (s.pa[i] === -1 && s.a[i] !== EMPTY_KEY) olds.push(i); }
  for (let j = 0; j < s.b.length; j++) { tick(s); if (s.pb[j] === -1 && s.b[j] !== EMPTY_KEY) news.push(j); }
  if (olds.length === 0 || news.length === 0) return;
  const { candidates } = alike(s, olds, news, oldSide, newSide, 'moved');
  // The most alike first; between two as alike, the one nearer its own place.
  candidates.sort((x, y) => y.score - x.score || Math.abs(x.i - x.j) - Math.abs(y.i - y.j) || x.i - y.i || x.j - y.j);
  for (const c of candidates) {
    tick(s);
    if (s.pa[c.i] !== -1 || s.pb[c.j] !== -1) continue;
    pair(s, c.i, c.j, false);
  }
}

/**
 * Step 6, for columns: in each gap, the columns left over, as many on both sides, pair by their
 * place, when the rows can be lined up by other columns (a column paired by what it holds) or when
 * one stands alone on each side (as before this rule); a pair whose two columns both have a heading,
 * and different ones, is not made. Then the empty runs of each stretch pair in order.
 */
function columnsByPlace(s: State, moved: Uint8Array, oldSide: Side, newSide: Side, only?: (gap: Gap) => boolean): void {
  let held = 0;
  for (let i = 0; i < s.a.length; i++) { tick(s); if (s.pa[i] !== -1 && s.a[i] !== EMPTY_KEY) held++; }
  for (const gap of gaps(s, moved)) {
    if (only !== undefined && !only(gap)) continue;
    const o = gap.olds.filter((i) => s.a[i] !== EMPTY_KEY);
    const n = gap.news.filter((j) => s.b[j] !== EMPTY_KEY);
    if (o.length > 0 && o.length === n.length && (held > 0 || o.length === 1)) {
      for (let k = 0; k < o.length; k++) {
        tick(s);
        const x = oldSide.features(o[k]!).heading;
        const y = newSide.features(n[k]!).heading;
        if (x !== undefined && y !== undefined && x !== y) continue;
        pair(s, o[k]!, n[k]!, true);
      }
    }
    for (const part of stretches(s, gap)) standing(s, part.olds, part.news, false);
  }
}

/**
 * Last: a pair made by its place (in a gap, standing alone, or by place in steps 6 and 7) that the
 * backbone moved is the same line only if it is alike as a moved pair (rule a of the review of
 * 2026-12-29: the place is no proof any more). When one is not, it is marked and the backbone is drawn
 * again, keeping it in order when that moves nothing more and no line that keeps its number; one that
 * is still moved after that is let go, so its two lines are a line removed and a line added, never a
 * line moved with its cells changed. Steps 4 and 7 (and 6, for columns) are then done again in each
 * gap that holds a line let go, so one old and one new row left alone there between the same
 * neighbours are the same row (rule c), and step 5 again over the whole sheet, so a line let go may
 * still be a line moved elsewhere. All of it at most three times; what the last time lets go stays
 * unpaired (alignLines pairs what stands alone in a gap last). The pairs made by their place again
 * are counted, as step 7's.
 */
function settleMoved(s: State, moved: Uint8Array, oldSide: Side, newSide: Side): number {
  let byPlace = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let round = 0; round < 4; round++) {
      let marked = false;
      for (let i = 0; i < s.a.length; i++) {
        tick(s);
        if (!moved[i] || !s.ordered[i] || s.fragile[i]) continue;
        const j = s.pa[i]!;
        // An exact pair (steps 1 and 2) is the same line wherever it stands.
        if (s.a[i] === s.b[j]) continue;
        if (judge(s, 'moved', read(oldSide.features(i)), read(newSide.features(j)), 0, 0, oldSide, newSide)) continue;
        s.fragile[i] = 1;
        marked = true;
      }
      if (!marked) break;
      backbone(s, moved);
    }
    const freedOld = new Uint8Array(s.a.length);
    const freedNew = new Uint8Array(s.b.length);
    let freed = false;
    for (let i = 0; i < s.a.length; i++) {
      tick(s);
      if (!moved[i] || !s.fragile[i]) continue;
      const j = s.pa[i]!;
      freedOld[i] = 1;
      freedNew[j] = 1;
      freed = true;
      s.pb[j] = -1;
      s.pa[i] = -1;
      s.fragile[i] = 0;
      moved[i] = 0;
    }
    if (!freed || pass === 2) break;
    const opened = (gap: Gap): boolean => gap.olds.some((i) => freedOld[i] === 1) || gap.news.some((j) => freedNew[j] === 1);
    for (const gap of gaps(s, moved)) if (opened(gap)) byPlace += inGap(s, gap, oldSide, newSide);
    if (s.axis === 'columns') {
      backbone(s, moved);
      columnsByPlace(s, moved, oldSide, newSide, opened);
    }
    // A line let go may be a line moved elsewhere (step 5 again), judged by the moved rule.
    likeMoves(s, oldSide, newSide);
    backbone(s, moved);
  }
  return byPlace;
}

/** Lines up the tokens of two sides (the steps at the top of this file). */
export function alignLines(oldSide: Side, newSide: Side, axis: Axis, signal?: AbortSignal): Aligned {
  const n = oldSide.keys.length;
  const m = newSide.keys.length;
  // The keys as small numbers, so they can be counted in arrays.
  const ids = new Map<number, number>();
  const small = (keys: Float64Array): Int32Array => {
    const out = new Int32Array(keys.length);
    for (let k = 0; k < keys.length; k++) {
      if ((k & 8191) === 8191) signal?.throwIfAborted();
      const key = keys[k]!;
      if (key === EMPTY_KEY) continue;
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = ids.size + 1));
      out[k] = id;
    }
    return out;
  };
  const a = small(oldSide.keys);
  const b = small(newSide.keys);
  const s: State = {
    a, b, countA: new Int32Array(ids.size + 1), countB: new Int32Array(ids.size + 1), whereB: new Int32Array(ids.size + 1),
    pa: new Int32Array(n).fill(-1), pb: new Int32Array(m).fill(-1), ordered: new Uint8Array(n), fragile: new Uint8Array(n),
    oldLines: oldSide.lines, newLines: newSide.lines, axis,
    signal, ticks: 0, likenessWork: 0,
  };
  signal?.throwIfAborted();
  inOrder(s, 0, n, 0, m);
  exactMoves(s);
  const moved = new Uint8Array(n);
  backbone(s, moved);
  let byPlace = 0;
  const found = gaps(s, moved);
  for (const gap of found) byPlace += inGap(s, gap, oldSide, newSide);
  likeMoves(s, oldSide, newSide);
  if (axis === 'columns') {
    backbone(s, moved);
    columnsByPlace(s, moved, oldSide, newSide);
  }
  // The moved pairs, last: the fewest pairs that leave every other one in the same order.
  backbone(s, moved);
  byPlace += settleMoved(s, moved, oldSide, newSide);
  // Rule c, last: a row moved out of a gap (step 5) or let go may leave one old and one new row alone
  // between the same neighbours; they are the same row, and the empty runs beside them pair in order.
  // Each pair made here stands in a gap of the backbone, so it is in order with every pair kept.
  if (axis === 'rows') for (const gap of gaps(s, moved)) standing(s, gap.olds, gap.news, true);
  signal?.throwIfAborted();
  return { oldPartner: s.pa, newPartner: s.pb, moved, byPlace };
}
