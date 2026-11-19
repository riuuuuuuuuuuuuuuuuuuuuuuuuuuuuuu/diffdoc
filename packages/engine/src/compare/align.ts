// Step 1 of the text comparer: line up two lists of paragraph keys, finding
// the longest run of paragraphs that match exactly, in order.
//
// Several matchings are often equally long. The one chosen is the first when
// they are listed as pairs (old index, new index) and sorted: it matches the
// earliest old paragraph it can, then the earliest new one. So earlier copies
// are matched first, and when either of two identical paragraphs could be the
// removed (or added) one, the later copy is reported (SPEC "Stage 3
// decisions").
//
// alignSimple finds it with a full table and is the definition. align gives
// the same answer for every input, because none of its shortcuts change which
// matchings exist or how they sort:
// - A paragraph with no exact copy on the other side is in no matching, so it
//   is left out.
// - When both files start with the same paragraph, the pair (0, 0) is the
//   first pair possible and some longest matching uses it, so it is taken
//   without building the table. Repeated, this takes the whole common start.
// - Only every k-th row of the table is kept, and the rows in between are
//   rebuilt as the walk reaches them, so memory grows with the files' length,
//   not with its square.

/** An old paragraph's index and the index of the new paragraph it matches. */
export type Match = readonly [oldIndex: number, newIndex: number];

/**
 * Builds the first longest matching, pair by pair. `row(i)[j]` is the length
 * of the longest matching of a[i..] with b[j..]. Old paragraph i is matched to
 * the earliest new paragraph that still leaves the rest as long as possible;
 * if there is none, it is skipped.
 */
function walk(n: number, m: number, same: (i: number, j: number) => boolean, row: (i: number) => Int32Array, signal?: AbortSignal): Match[] {
  const matches: Match[] = [];
  let j = 0;
  for (let i = 0; i < n && j < m; i++) {
    signal?.throwIfAborted(); // the comparison can be stopped between the rows (Stage 10 Part D)
    const here = row(i);
    const longest = here[j]!;
    if (longest === 0) break;
    const below = row(i + 1);
    // Past the first k where here[k] < longest, no match with i can reach the longest.
    for (let k = j; k < m && here[k] === longest; k++) {
      if (same(i, k) && below[k + 1]! + 1 === longest) { matches.push([i, k]); j = k + 1; break; }
    }
  }
  return matches;
}

/** Row i of the table, from row i + 1. */
function fillRow(a: ArrayLike<number | string>, b: ArrayLike<number | string>, i: number, below: Int32Array, out: Int32Array): void {
  out[b.length] = 0;
  for (let j = b.length - 1; j >= 0; j--) {
    out[j] = a[i] === b[j] ? below[j + 1]! + 1 : Math.max(below[j]!, out[j + 1]!);
  }
}

/** The definition: the walk over the full table. Kept for tests that prove align gives the same answer. */
export function alignSimple(a: readonly string[], b: readonly string[]): Match[] {
  const table = Array.from({ length: a.length + 1 }, () => new Int32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) fillRow(a, b, i, table[i + 1]!, table[i]!);
  return walk(a.length, b.length, (i, j) => a[i] === b[j], (i) => table[i]!);
}

/**
 * The blocks of two documents lined up (the longest run of blocks that match, in order).
 *
 * `signal`: when the comparison is stopped (a Cancel, or a newer comparison again, SPEC decision
 * 170 (e)), the alignment stops at the next row instead of at its end. The check costs a boolean
 * read per row.
 */
export function align(a: readonly string[], b: readonly string[], signal?: AbortSignal): Match[] {
  // Paragraphs with a copy on the other side, as numbers, with their original indexes.
  const ids = new Map<string, number>();
  for (const key of a) if (!ids.has(key)) ids.set(key, ids.size);
  const inB = new Set<number>();
  for (const key of b) { const id = ids.get(key); if (id !== undefined) inB.add(id); }
  const oldAt: number[] = [];
  const A: number[] = [];
  a.forEach((key, i) => { const id = ids.get(key)!; if (inB.has(id)) { oldAt.push(i); A.push(id); } });
  const newAt: number[] = [];
  const B: number[] = [];
  b.forEach((key, j) => { const id = ids.get(key); if (id !== undefined && inB.has(id)) { newAt.push(j); B.push(id); } });

  // The common start.
  let start = 0;
  while (start < A.length && start < B.length && A[start] === B[start]) start++;
  const matches: Match[] = [];
  for (let k = 0; k < start; k++) matches.push([oldAt[k]!, newAt[k]!]);

  // The rest, walked over a table kept in blocks of rows.
  const restA = A.slice(start);
  const restB = B.slice(start);
  const n = restA.length;
  const m = restB.length;
  if (n && m) {
    const every = Math.max(1, Math.ceil(Math.sqrt(n)));
    const kept = new Map<number, Int32Array>();
    let row: Int32Array = new Int32Array(m + 1);
    kept.set(n, row);
    for (let i = n - 1; i >= 0; i--) {
      signal?.throwIfAborted(); // the comparison can be stopped between the rows (Stage 10 Part D)
      const next = new Int32Array(m + 1);
      fillRow(restA, restB, i, row, next);
      row = next;
      if (i % every === 0) kept.set(i, row);
    }
    let block = -1;
    let rows: Int32Array[] = [];
    const rowAt = (i: number): Int32Array => {
      const saved = kept.get(i);
      if (saved) return saved;
      const b = Math.floor(i / every);
      if (b !== block) {
        // Rebuild the rows between two kept rows, from the one below.
        const top = b * every;
        const bottom = Math.min(top + every, n);
        rows = [];
        let below = kept.get(bottom)!;
        for (let r = bottom - 1; r > top; r--) {
          const next = new Int32Array(m + 1);
          fillRow(restA, restB, r, below, next);
          rows[r - top] = next;
          below = next;
        }
        block = b;
      }
      return rows[i - b * every]!;
    };
    for (const [i, j] of walk(n, m, (i, j) => restA[i] === restB[j], rowAt, signal)) {
      matches.push([oldAt[start + i]!, newAt[start + j]!]);
    }
  }
  return matches;
}
