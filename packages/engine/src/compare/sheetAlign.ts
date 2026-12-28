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
//   4. In each gap, the tokens most alike (they share cells, a rare value counting more), the pairs
//      kept in the same order; and then one old and one new token standing alone between the same
//      neighbours are the same token.
//   5. Over the whole sheet, a token left over and the one most alike on the other side: moved.
//   6. Last, for a gap whose tokens could not be compared because every value they share is too
//      common (or the bound of the work ran out): the tokens by their place (the owner's answer to
//      14.7). How often this is done is counted.
// An empty run is paired only in order (steps 1, 4 and 6) and never moved.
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

/** What the alignment is given for one side. */
export interface Side {
  /** Each token's key: whole numbers below 2^53, 0 for an empty run. */
  readonly keys: Float64Array;
  /**
   * The values of a token, as numbers: a token's value may be given more than once (a column holds
   * the same value in many rows). Asked only for tokens left over after the exact steps.
   */
  features(index: number): readonly number[];
}

export interface Aligned {
  /** For each old token, the new token it is paired with, or -1. */
  readonly oldPartner: Int32Array;
  /** For each new token, the old token it is paired with, or -1. */
  readonly newPartner: Int32Array;
  /** For each old token, whether its pair is moved. */
  readonly moved: Uint8Array;
  /** How many pairs were made by their place (step 6). */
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
  /** 1 for a pair made in order (steps 1, 4 and 6), which the backbone keeps when it can. */
  readonly ordered: Uint8Array;
  readonly signal: AbortSignal | undefined;
  ticks: number;
  likenessWork: number;
}

function pair(s: State, i: number, j: number, ordered: boolean): void {
  s.pa[i] = j;
  s.pb[j] = i;
  s.ordered[i] = ordered ? 1 : 0;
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
// Step 3: the backbone, the most pairs in the same order (a pair made in order counts a little more).

/** A tree of the best value up to each place (a Fenwick tree for the largest value). */
class BestUpTo {
  private readonly value: Float64Array;
  private readonly from: Int32Array;
  constructor(size: number) {
    this.value = new Float64Array(size + 1);
    this.from = new Int32Array(size + 1).fill(-1);
  }
  /** The best value and its place among the places 0 to `at` - 1. */
  best(at: number): [number, number] {
    let value = 0;
    let from = -1;
    for (let i = at; i > 0; i -= i & -i) {
      if (this.value[i]! > value) { value = this.value[i]!; from = this.from[i]!; }
    }
    return [value, from];
  }
  set(at: number, value: number, from: number): void {
    for (let i = at + 1; i < this.value.length; i += i & -i) {
      if (value > this.value[i]!) { this.value[i] = value; this.from[i] = from; }
    }
  }
}

/**
 * The heaviest set of pairs in the same order on both sides: pair k is old `olds[k]` with new
 * `news[k]`, of `weights[k]`; the indices of the pairs kept are returned, in order. The new indices
 * are below `size`. `sorted`: the pairs already stand in the order of their old indices, one pair
 * to an old index.
 */
export function heaviestInOrder(
  olds: ArrayLike<number>, news: ArrayLike<number>, weights: ArrayLike<number>, size: number, sorted = false, signal?: AbortSignal,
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
  const previous = new Int32Array(count).fill(-1);
  let bestTotal = 0;
  let bestEnd = -1;
  for (let q = 0; q < count; q++) {
    if ((q & 8191) === 8191) signal?.throwIfAborted();
    const k = order[q]!;
    const j = news[k]!;
    const [value, from] = tree.best(j);
    total[k] = value + weights[k]!;
    previous[k] = from;
    tree.set(j, total[k]!, k);
    if (total[k]! > bestTotal) { bestTotal = total[k]!; bestEnd = k; }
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
  const base = s.a.length + 1;
  let at = 0;
  for (let i = 0; i < s.a.length; i++) {
    tick(s);
    if (s.pa[i] === -1) continue;
    olds[at] = i;
    news[at] = s.pa[i]!;
    weights[at++] = base + s.ordered[i]!;
  }
  tick(s, count);
  const keptSet = new Uint8Array(count);
  for (const k of heaviestInOrder(olds, news, weights, s.b.length, true, s.signal)) keptSet[k] = 1;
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
// Steps 4 to 6.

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

/** The values of tokens as counts: each value and how many times the token holds it. */
function counted(values: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const v of values) out.set(v, (out.get(v) ?? 0) + 1);
  return out;
}

/**
 * The pairs of tokens alike enough between the old tokens and the new ones: they share at least
 * half of the values of the one that holds more, or a value that only they hold (a weight of 1 or
 * more, each value shared counting 1 over the most tokens that hold it on one side). `skipped` is
 * set when a value they share was too common to look at, or when the work ran out.
 */
function alike(s: State, olds: readonly number[], news: readonly number[], oldSide: Side, newSide: Side): { candidates: Candidate[]; skipped: boolean } {
  const candidates: Candidate[] = [];
  let skipped = false;
  if (olds.length === 0 || news.length === 0) return { candidates, skipped };
  if (s.likenessWork > LIKENESS_WORK) return { candidates, skipped: true };
  const newValues = news.map((j) => { tick(s); return counted(newSide.features(j)); });
  const oldValues = olds.map((i) => { tick(s); return counted(oldSide.features(i)); });
  const postings = new Map<number, number[]>();
  newValues.forEach((values, k) => {
    tick(s);
    for (const v of values.keys()) {
      const list = postings.get(v);
      if (list === undefined) postings.set(v, [k]); else list.push(k);
    }
  });
  const oldCount = new Map<number, number>();
  for (const values of oldValues) {
    tick(s);
    for (const v of values.keys()) oldCount.set(v, (oldCount.get(v) ?? 0) + 1);
  }
  const newTotal = newValues.map((values) => { let t = 0; for (const c of values.values()) t += c; return t; });
  /** How many tokens hold a value, on the side where more do. */
  const most = (v: number): number => Math.max(postings.get(v)?.length ?? 0, oldCount.get(v) ?? 0);
  const seen = new Uint8Array(news.length);
  const touched: number[] = [];
  for (let k = 0; k < olds.length; k++) {
    tick(s);
    const mine = oldValues[k]!;
    let total = 0;
    // A value this token shares that was too common to look for its tokens by.
    let common = false;
    for (const [v, c] of mine) {
      total += c;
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
      const theirs = newValues[kk]!;
      const [small, large] = mine.size <= theirs.size ? [mine, theirs] : [theirs, mine];
      s.likenessWork += small.size;
      let shared = 0;
      let score = 0;
      for (const [v, c] of small) {
        const other = large.get(v);
        if (other === undefined) continue;
        const both = Math.min(c, other);
        shared += both;
        score += both / most(v);
      }
      const larger = Math.max(total, newTotal[kk]!);
      if (shared * 2 >= larger || score >= 1) {
        candidates.push({ i: olds[k]!, j: news[kk]!, score: score + shared / Math.max(1, larger) });
        found = true;
      }
    }
    tick(s, touched.length);
    touched.length = 0;
    // Only a token that found nothing alike because what it shares is too common leaves the gap to its place.
    if (common && !found) skipped = true;
    if (s.likenessWork > LIKENESS_WORK) { skipped = true; break; }
  }
  return { candidates, skipped };
}

/**
 * One old and one new token standing alone between the same neighbours are the same token (both
 * empty runs, or both not); the empty runs left beside them are paired in order, on each side of it.
 */
function standing(s: State, olds: readonly number[], news: readonly number[]): void {
  const o = olds.filter((i) => s.pa[i] === -1);
  const n = news.filter((j) => s.pb[j] === -1);
  const of = o.filter((i) => s.a[i] !== EMPTY_KEY);
  const nf = n.filter((j) => s.b[j] !== EMPTY_KEY);
  const empties = (oe: readonly number[], ne: readonly number[]): void => {
    for (let k = 0; k < Math.min(oe.length, ne.length); k++) pair(s, oe[k]!, ne[k]!, true);
  };
  if (of.length === 1 && nf.length === 1) {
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

/** Steps 4 and 6 in one gap. */
function inGap(s: State, gap: Gap, oldSide: Side, newSide: Side): number {
  const oldFull = gap.olds.filter((i) => s.a[i] !== EMPTY_KEY);
  const newFull = gap.news.filter((j) => s.b[j] !== EMPTY_KEY);
  let skipped = false;
  if (oldFull.length > 0 && newFull.length > 0 && !(oldFull.length === 1 && newFull.length === 1)) {
    const found = alike(s, oldFull, newFull, oldSide, newSide);
    skipped = found.skipped;
    const c = found.candidates;
    // Between two pairings of the same weight, the one whose tokens keep their places in the gap
    // wins: a weight far below any real difference of score is added for being near the same place.
    const oldRank = new Map<number, number>(oldFull.map((i, k) => [i, k]));
    const newRank = new Map<number, number>(newFull.map((j, k) => [j, k]));
    const weights = c.map((x) => x.score + 1e-9 / (1 + Math.abs(oldRank.get(x.i)! - newRank.get(x.j)!)));
    for (const k of heaviestInOrder(c.map((x) => x.i), c.map((x) => x.j), weights, s.b.length, false, s.signal)) pair(s, c[k]!.i, c[k]!.j, true);
  }
  for (const part of stretches(s, gap)) standing(s, part.olds, part.news);
  if (!skipped) return 0;
  // Step 6: what is left of a gap that could not be compared, paired by its place.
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
  const { candidates } = alike(s, olds, news, oldSide, newSide);
  // The most alike first; between two as alike, the one nearer its own place.
  candidates.sort((x, y) => y.score - x.score || Math.abs(x.i - x.j) - Math.abs(y.i - y.j) || x.i - y.i || x.j - y.j);
  for (const c of candidates) {
    tick(s);
    if (s.pa[c.i] !== -1 || s.pb[c.j] !== -1) continue;
    pair(s, c.i, c.j, false);
  }
}

/** Lines up the tokens of two sides (the steps at the top of this file). */
export function alignLines(oldSide: Side, newSide: Side, signal?: AbortSignal): Aligned {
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
    pa: new Int32Array(n).fill(-1), pb: new Int32Array(m).fill(-1), ordered: new Uint8Array(n),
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
  // The moved pairs, last: the fewest pairs that leave every other one in the same order.
  backbone(s, moved);
  signal?.throwIfAborted();
  return { oldPartner: s.pa, newPartner: s.pb, moved, byPlace };
}
