// What the document views draw for two Word files (VIEW-1, VIEW-2; Stage 4
// decision 44 and the Part B layout), and for two PDF files (decision 82):
// the same rows, every paragraph with its page, and bands that say they run
// throughout when their card does (3.6). Built like view/document.ts, from the
// comparer's own cards and its own alignment, so the views never disagree
// with the change list. Display data only.
//
// - Blocks are lined up as the comparer lines them up (unchanged blocks are
//   anchors; edited blocks share a row). Each block shows its page ("p. 4")
//   when the file knows its pages.
// - A table is one row of the view, holding its own table rows lined up the
//   same way: unchanged and edited rows side by side, removed rows on the old
//   side only, added rows on the new side only, moved rows at both places.
// - Headers come first and footers last, one band per section and variant,
//   labelled with their location wording ("Header, page 4", or "Header" when
//   pages are not known), "(section N)" when the file has more than one
//   section whose headers differ, and "(first page)" or "(even pages)" for
//   those variants.
// - Every card says which element it jumps to (targets): the old side for
//   removed things, the new side otherwise. Whole-file cards jump nowhere.
// - A picture (Stage 6 Part G, decision 149) is a row of its own at its place
//   in the story, lined up as compare/docImages.ts lines it up, with a
//   placeholder ("Picture · 300 × 188 pt"); a header or footer's pictures are
//   placeholder lines in its band. No picture bytes reach the page.

import type { ChangeCard, WordPart } from '../model/change.ts';
import type { Block, DocumentImage, DocumentModel, HeaderFooter, Table, TableRow } from '../model/document.ts';
import { formatLocation } from '../model/location.ts';
import { normalizeText, type CompareOptions } from '../compare/options.ts';
import { align } from '../compare/align.ts';
import { isTextBlock, textOf, type TextBlock } from '../compare/text.ts';
import { cellText, tableText } from '../compare/tables.ts';
import { comparedText, runsThroughout, shownText, slot } from '../compare/headers.ts';
import { diffWords } from '../compare/words.ts';
import { refOf } from '../compare/refs.ts';
import { hashKey } from '../compare/docImages.ts';
import { longestOrdered, type ParagraphMark, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable, type ViewTableRow, type ViewTableRowPair, type WordView } from './document.ts';

type Item = TextBlock | Table | DocumentImage;
type Side = 'old' | 'new';

interface Work {
  readonly item: Item;
  readonly index: number;
  readonly key: string;
  mark: ParagraphMark;
  changes: number[];
  words?: readonly WordPart[];
  otherPlace?: string;
  /** Tables: the table's number in its file, and per-row marks. */
  tableNumber?: number;
  rows?: RowWork[];
}

interface RowWork { row: TableRow; number: number; key: string; mark: ParagraphMark; changes: number[]; otherNumber?: number; cells?: { text: string; words?: readonly WordPart[] }[] }

const isItem = (b: Block): b is Item => isTextBlock(b) || b.kind === 'table' || b.kind === 'image';
const IMAGE_MOVED = 'Image moved';

/** A picture's placeholder: "Picture · 300 × 188 pt", with its format when it is compared by bytes only. */
export function picturePlaceholder(image: DocumentImage): string {
  const kind = image.formatName && !['PNG', 'JPEG', 'WebP'].includes(image.formatName) ? ` (${image.formatName})` : '';
  const { width, height } = image.displaySize;
  return `Picture${kind}${width > 0 && height > 0 ? ` · ${Math.round(width)} × ${Math.round(height)} pt` : ''}`;
}
const CHANGED = new Set(['Text changed', 'Heading changed', 'List item changed']);
// The code family's labels are in the document view (view/document.ts): a file read by the
// line reader never reaches this view, which is for Word and PDF. "Line moved" is named here
// anyway, so the set of the move labels is the same in both views.
const MOVED = new Set(['Paragraph moved', 'Line moved', 'Heading moved', 'List item moved']);
const REMOVED = new Set(['Paragraph removed', 'Heading removed', 'List item removed']);
const ADDED = new Set(['Paragraph added', 'Heading added', 'List item added']);

function items(doc: DocumentModel, options: CompareOptions): Work[] {
  let tables = 0;
  let blocks = 0;
  let images = 0;
  return doc.story.filter(isItem).map((item) => {
    // Pictures are counted apart, so a text block's index is the one the comparer's refs use.
    if (item.kind === 'image') return { item, index: images++, key: hashKey(item.bytes), mark: 'same', changes: [] };
    const index = blocks++;
    if (item.kind === 'table') {
      const rows = item.rows.map((row, k) => ({ row, number: k + 1, key: row.cells.map((c) => normalizeText(cellText(c), options)).join('\u0000'), mark: 'same' as ParagraphMark, changes: [] }));
      return { item, index, key: `\u0000table\u0000${normalizeText(tableText(item), options)}`, mark: 'same', changes: [], tableNumber: ++tables, rows };
    }
    return { item, index, key: normalizeText(comparedText(item.inlines), options), mark: 'same', changes: [] };
  });
}

/** Lines up two lists by key (anchors) and, inside each gap, by the pairs given; each side keeps its order. */
function lineUp<T extends { key: string }>(a: readonly T[], b: readonly T[], paired: (x: T) => T | undefined): ({ old?: T; new?: T })[] {
  const out: ({ old?: T; new?: T })[] = [];
  const gap = (old: T[], neu: T[]) => {
    const pairs: [number, number][] = [];
    neu.forEach((n, nj) => {
      const o = old.findIndex((x) => paired(x) === n);
      if (o >= 0) pairs.push([o, nj]);
    });
    let oi = 0;
    let nj = 0;
    for (const [po, pn] of [...longestOrdered(pairs), [old.length, neu.length] as const]) {
      while (oi < po) out.push({ old: old[oi++]! });
      while (nj < pn) out.push({ new: neu[nj++]! });
      if (po < old.length) out.push({ old: old[po]!, new: neu[pn]! });
      oi = po + 1;
      nj = pn + 1;
    }
  };
  let i = 0;
  let j = 0;
  for (const [oi, nj] of [...align(a.map((x) => x.key), b.map((x) => x.key)), [a.length, b.length] as const]) {
    if (oi > i || nj > j) gap(a.slice(i, oi), b.slice(j, nj));
    if (oi < a.length && nj < b.length) out.push({ old: a[oi]!, new: b[nj]! });
    i = oi + 1;
    j = nj + 1;
  }
  return out;
}

export function buildWordView(oldDoc: DocumentModel, newDoc: DocumentModel, changes: readonly ChangeCard[], options: CompareOptions = {}): WordView {
  const a = items(oldDoc, options);
  const b = items(newDoc, options);
  const blocksOf = (list: Work[]) => list.filter((w) => w.item.kind !== 'image');
  const imagesOf = (list: Work[]) => list.filter((w) => w.item.kind === 'image');
  const [aBlocks, bBlocks, aImages, bImages] = [blocksOf(a), blocksOf(b), imagesOf(a), imagesOf(b)];
  const partner = new Map<Work, Work>();
  const rowPartner = new Map<RowWork, RowWork>();
  const targets: (string | undefined)[] = [];
  const blockId = (side: Side, w: Work) => `${side}-${w.item.kind === 'image' ? 'i' : 'b'}${w.index}`;
  const rowId = (side: Side, w: Work, r: RowWork) => `${side}-b${w.index}-r${r.number}`;
  const bandMarks = new Map<string, { card: ChangeCard; index: number }[]>();

  changes.forEach((card, i) => {
    const ref = refOf(card);
    if (!ref) { targets.push(undefined); return; }
    if (ref.band) {
      bandMarks.set(ref.band, [...(bandMarks.get(ref.band) ?? []), { card, index: i }]);
      targets.push(`band-${ref.band.replace(/\s+/g, '-')}`);
      return;
    }
    if (ref.oldImage !== undefined || ref.newImage !== undefined) {
      const from = ref.oldImage !== undefined ? aImages[ref.oldImage] : undefined;
      const to = ref.newImage !== undefined ? bImages[ref.newImage] : undefined;
      if (from && to) partner.set(from, to);
      for (const w of [from, to]) w?.changes.push(i);
      if (card.label === 'Image removed' && from) from.mark = 'removed';
      else if (card.label === 'Image added' && to) to.mark = 'added';
      else if (card.label === IMAGE_MOVED && from && to) {
        Object.assign(from, { mark: 'movedFrom', otherPlace: formatLocation(card.location) });
        Object.assign(to, { mark: 'movedTo', ...(card.oldLocation ? { otherPlace: formatLocation(card.oldLocation) } : {}) });
      } else if (from && to) { from.mark = 'changed'; to.mark = 'changed'; }
      targets.push(card.type === 'Removed' ? (from ? blockId('old', from) : undefined) : to ? blockId('new', to) : undefined);
      return;
    }
    const from = ref.old !== undefined ? aBlocks[ref.old] : undefined;
    const to = ref.new !== undefined ? bBlocks[ref.new] : undefined;
    if (from && to) partner.set(from, to);
    // Table rows.
    if (ref.oldRow !== undefined || ref.newRow !== undefined) {
      const oldRow = ref.oldRow !== undefined ? from?.rows?.[ref.oldRow] : undefined;
      const newRow = ref.newRow !== undefined ? to?.rows?.[ref.newRow] : undefined;
      if (oldRow && newRow) rowPartner.set(oldRow, newRow);
      for (const r of [oldRow, newRow]) r?.changes.push(i);
      if (card.label === 'Table row removed' && oldRow) oldRow.mark = 'removed';
      else if (card.label === 'Table row added' && newRow) newRow.mark = 'added';
      else if (card.label === 'Table row moved' && oldRow && newRow) {
        Object.assign(oldRow, { mark: 'movedFrom', otherNumber: newRow.number });
        Object.assign(newRow, { mark: 'movedTo', otherNumber: oldRow.number });
      } else if (card.label === 'Table row changed' && oldRow && newRow) {
        if (oldRow.mark === 'same') oldRow.mark = 'changed';
        if (newRow.mark === 'same') newRow.mark = 'changed';
        const width = Math.max(oldRow.row.cells.length, newRow.row.cells.length);
        const cells = (r: TableRow) => Array.from({ length: width }, (_, k) => (r.cells[k] ? cellText(r.cells[k]) : ''));
        const o = cells(oldRow.row);
        const n = cells(newRow.row);
        const words = o.map((x, k) => (x === n[k] ? undefined : diffWords(x, n[k]!, options)));
        oldRow.cells = o.map((text, k) => ({ text, ...(words[k] ? { words: words[k] } : {}) }));
        newRow.cells = n.map((text, k) => ({ text, ...(words[k] ? { words: words[k] } : {}) }));
      }
      const target = card.type === 'Removed' ? (from && oldRow ? rowId('old', from, oldRow) : undefined) : to && newRow ? rowId('new', to, newRow) : undefined;
      targets.push(target);
      return;
    }
    for (const w of [from, to]) w?.changes.push(i);
    if (card.label === 'Table removed' && from) from.mark = 'removed';
    else if (card.label === 'Table added' && to) to.mark = 'added';
    else if (REMOVED.has(card.label) && from) from.mark = 'removed';
    else if (ADDED.has(card.label) && to) to.mark = 'added';
    else if (MOVED.has(card.label) && from && to) {
      Object.assign(from, { mark: 'movedFrom', otherPlace: formatLocation(card.location) });
      Object.assign(to, { mark: 'movedTo', ...(card.oldLocation ? { otherPlace: formatLocation(card.oldLocation) } : {}) });
    } else if (CHANGED.has(card.label) && from && to && card.label !== 'Table row changed') {
      if (from.mark === 'same') from.mark = 'changed';
      if (to.mark === 'same') to.mark = 'changed';
      if ('detail' in card && card.detail && 'words' in card.detail) { from.words = card.detail.words; to.words = card.detail.words; }
    }
    targets.push(card.type === 'Removed' ? (from ? blockId('old', from) : undefined) : to ? blockId('new', to) : undefined);
  });

  const paragraph = (side: Side, w: Work): ViewParagraph => {
    const block = w.item as TextBlock | DocumentImage;
    return {
      line: w.index + 1, id: blockId(side, w), text: block.kind === 'image' ? picturePlaceholder(block) : textOf(block), mark: w.mark, changes: w.changes,
      ...(block.kind === 'image' ? { picture: true } : {}),
      ...(block.placement.page !== undefined ? { page: block.placement.page } : {}),
      ...(w.words ? { words: w.words } : {}),
      ...(w.otherPlace ? { otherPlace: w.otherPlace } : {}),
    };
  };
  const tableRow = (side: Side, w: Work, r: RowWork): ViewTableRow => ({
    id: rowId(side, w, r), number: r.number, mark: r.mark, changes: r.changes,
    cells: r.cells ?? r.row.cells.map((c) => ({ text: cellText(c) })),
    ...(r.otherNumber !== undefined ? { otherNumber: r.otherNumber } : {}),
  });
  const table = (o: Work | undefined, n: Work | undefined): ViewTable => {
    const at = n ?? o!;
    const rows: ViewTableRowPair[] = !o ? n!.rows!.map((r) => ({ kind: 'new', new: tableRow('new', n!, r) }))
      : !n ? o.rows!.map((r) => ({ kind: 'old', old: tableRow('old', o, r) }))
      : lineUp(o.rows!, n.rows!, (r) => rowPartner.get(r)).map((p): ViewTableRowPair =>
        p.old && p.new ? { kind: 'pair', old: tableRow('old', o, p.old), new: tableRow('new', n, p.new) }
          : p.old ? { kind: 'old', old: tableRow('old', o, p.old) } : { kind: 'new', new: tableRow('new', n, p.new!) });
    const page = (at.item as Table).placement.page;
    return {
      kind: 'table', id: blockId(n ? 'new' : 'old', at), mark: !o ? 'added' : !n ? 'removed' : 'same',
      ...(o ? { oldNumber: o.tableNumber! } : {}), ...(n ? { newNumber: n.tableNumber! } : {}),
      ...(page !== undefined ? { page } : {}), changes: [...new Set([...(o?.changes ?? []), ...(n?.changes ?? [])])], rows,
    };
  };

  const rows: (ViewRow | ViewTable | ViewBand)[] = [];
  const bands = (kind: 'header' | 'footer') => bandRows(kind, kind === 'header' ? oldDoc.headers : oldDoc.footers,
    kind === 'header' ? newDoc.headers : newDoc.footers, bandMarks);
  rows.push(...bands('header'));
  for (const p of lineUp(a, b, (w) => partner.get(w))) {
    const isTable = (p.old ?? p.new)!.item.kind === 'table';
    if (isTable) {
      // An unchanged or matched table is one row; a table on one side only is its own row.
      if (p.old && p.new && p.old.item.kind === 'table' && p.new.item.kind === 'table') rows.push(table(p.old, p.new));
      else {
        if (p.old) rows.push(p.old.item.kind === 'table' ? table(p.old, undefined) : { kind: 'old', old: paragraph('old', p.old) });
        if (p.new) rows.push(p.new.item.kind === 'table' ? table(undefined, p.new) : { kind: 'new', new: paragraph('new', p.new) });
      }
    } else if (p.old && p.new) rows.push({ kind: 'pair', old: paragraph('old', p.old), new: paragraph('new', p.new) });
    else if (p.old) rows.push({ kind: 'old', old: paragraph('old', p.old) });
    else rows.push({ kind: 'new', new: paragraph('new', p.new!) });
  }
  rows.push(...bands('footer'));
  return { kind: 'word', rows, targets };
}

const VARIANT_WORDS = { default: '', first: ' (first page)', even: ' (even pages)' } as const;

function bandRows(
  kind: 'header' | 'footer', olds: readonly HeaderFooter[], news: readonly HeaderFooter[],
  marks: ReadonlyMap<string, readonly { card: ChangeCard; index: number }[]>,
): ViewBand[] {
  const oldBy = new Map(olds.map((h) => [slot(h), h]));
  const newBy = new Map(news.map((h) => [slot(h), h]));
  const slots = [...new Set([...newBy.keys(), ...oldBy.keys()])].sort((x, y) => {
    const n = (s: string) => Number(/\d+/.exec(s)?.[0] ?? 0);
    return n(x) - n(y) || x.localeCompare(y);
  });
  // "(section N)" only when the file has more than one section whose headers differ (decision 61).
  // A section's first-page and even-page variants are its own, not another section.
  const distinct = (list: readonly HeaderFooter[]) => {
    const perSection = new Map<number, string[]>();
    for (const h of list) {
      if (h.section !== undefined) perSection.set(h.section, [...(perSection.get(h.section) ?? []), `${h.variant ?? 'default'}:${comparedText(h.inlines)}`]);
    }
    return new Set([...perSection.values()].map((v) => v.sort().join('\n'))).size > 1;
  };
  const sectioned = distinct(olds) || distinct(news);
  return slots.map((s) => {
    const o = oldBy.get(s);
    const n = newBy.get(s);
    const at = n ?? o!;
    // A band's text card leads; a picture card (contentType Image) marks the band only when it has no text card.
    const all = marks.get(`${kind} ${s}`) ?? [];
    const mark = all.find((m) => m.card.contentType !== 'Image') ?? all[0];
    const location = mark ? formatLocation(mark.card.location) : formatLocation({ kind, ...(at.page !== undefined ? { page: at.page } : {}) });
    const label = `${location}${sectioned && at.section !== undefined ? ` (section ${at.section})` : ''}${VARIANT_WORDS[at.variant ?? 'default']}${runsThroughout(at) ? ' (runs throughout)' : ''}`;
    const id = `band-${kind}-${s.replace(/\s+/g, '-')}`;
    const words = mark && mark.card.label.endsWith('changed') && 'detail' in mark.card && mark.card.detail && 'words' in mark.card.detail
      ? mark.card.detail.words : undefined;
    const para = (side: Side, h: HeaderFooter): ViewParagraph => ({
      line: 0, id: side === 'new' || !n ? id : `${id}-old`,
      text: [shownText(h.inlines), ...(h.images ?? []).map(picturePlaceholder)].filter((t) => t !== '').join('\n'),
      mark: !mark ? 'same' : mark.card.type === 'Added' && (mark.card.contentType !== 'Image' || !o) ? 'added'
        : mark.card.type === 'Removed' && (mark.card.contentType !== 'Image' || !n) ? 'removed' : 'changed',
      changes: all.map((m) => m.index),
      ...(words ? { words } : {}),
    });
    return { kind: 'band', band: kind, label, ...(o ? { old: para('old', o) } : {}), ...(n ? { new: para('new', n) } : {}) };
  });
}
