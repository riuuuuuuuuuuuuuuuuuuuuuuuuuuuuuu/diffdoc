// The rows of the change list and the order they show the cards in (Stage 8 Parts E1, E3 and G).
// Moved out of Result.tsx word for word (Stage 9 Part B), so the export model makes the list in the
// same order as the screen. Nothing on the screen changed.
import type { ChangeCard } from '@diffdoc/engine';

export type ListRow = { kind: 'card'; index: number } | { kind: 'group'; first: number; members: readonly number[] };

/**
 * The rows of the change list. Every group of changes is one row with a count (SPEC section 4: "a group
 * shows as one line with a count beside it"; RES-4; decision 152 (c) for the SVG groups): the cards of a
 * group are folded into one line, whichever label they carry. A card with no group, or a group of one card,
 * is a card of its own. Grouping is display only, so the summary and Previous and Next still count every
 * card (section 4).
 *
 * `visible`: the cards the filters leave, in order (Stage 8 Part E1, decision 173); every card when
 * left out. A group shows only its cards that pass the filters, and a group with one card left is a
 * card of its own.
 */
export function listRows(changes: readonly ChangeCard[], visible?: readonly number[]): ListRow[] {
  const rows: ListRow[] = [];
  const order = visible ?? changes.map((_, k) => k);
  // The cards of each group, in the order they come.
  const groups = new Map<NonNullable<ChangeCard['group']>, number[]>();
  for (const k of order) {
    const group = changes[k]!.group;
    if (group === undefined) continue;
    const members = groups.get(group);
    if (members) members.push(k); else groups.set(group, [k]);
  }
  const folded = new Set<number>();
  for (const k of order) {
    if (folded.has(k)) continue;
    const group = changes[k]!.group;
    const members = group === undefined ? undefined : groups.get(group)!;
    if (!members || members.length < 2) { rows.push({ kind: 'card', index: k }); continue; }
    rows.push({ kind: 'group', first: members[0]!, members });
    for (const m of members) folded.add(m);
  }
  return rows;
}

/** The cards of the list rows, in list order: a group's cards where its row is (Stage 8 Part E3, decision 175). */
export const listOrder = (rows: readonly ListRow[]): number[] => rows.flatMap((row) => (row.kind === 'card' ? [row.index] : row.members));
