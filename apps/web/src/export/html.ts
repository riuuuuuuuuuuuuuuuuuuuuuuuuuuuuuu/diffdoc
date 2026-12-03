// The HTML export (EXP-2, Stage 9 Part C, plan decision 5): one self-contained file that opens in
// any browser, shows what the screen shows, and can run nothing.
//
// What it holds, in order: the files compared and the date; the "Left out of this export" block
// (decision 1: at the top, never at the end); the summary with the full totals and the "Showing 12
// of 40 changes" line; the notices; the change list (the changes the list shows, in list order, a
// group as an open `details` row, an area with its crops); then one view per format: Side by Side
// for TXT, MD, Word and a PDF's text, the old and new pictures with numbered boxes for images and
// for a PDF's pages that hold a picture or layout change, the Source rows and the two drawings for
// SVG; then the File details. Every change in the list is a plain `#` link to its place in the view,
// so jumping works with no script.
//
// A PDF's page pictures are at most 1,200 px on their longer side, and one file holds at most 50
// page pairs with pictures (plan decision 15); the pages left out keep their changes in the list,
// with their location, and the model's "Left out" block says how many are without a picture.
//
// Safety (decision 5), the reason this file is written the way it is:
// - a Content-Security-Policy inside the file: `default-src 'none'; img-src data:; style-src
//   'unsafe-inline'`, so nothing can be fetched and no script can run even if one were there;
// - no JavaScript at all: no `<script>`, no event attribute, no `javascript:` link;
// - every piece of file text and every file name is written through one escape function, `esc`,
//   as text and never as markup;
// - pictures are re-drawn as PNG data (never the user's original bytes, so no hidden metadata rides
//   along), and a picture's `src` is written only when it is a PNG data URL (`pngSrc`).
// Every attribute value the file holds is made here from numbers and fixed words, except `alt`
// and `title`, which go through `esc` too.
import { MESSAGES, fileDetailRows, formatSize, type ChangeCard, type FileDetails, type SvgSourceLine, type SvgSourceView, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable, type ViewTableRow, type WordPart } from '@diffdoc/engine';
import { CELL_SEPARATOR, SYMBOL, markersOf } from '../cardText.ts';
import type { ExportChange, ExportInput, ExportModel } from './model.ts';
import { readableLocal, zoneOffsetOf } from './model.ts';

/** The policy inside every HTML export (decision 5). */
export const HTML_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

/** Text as HTML text: the five characters that could start markup or end an attribute are escaped. */
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** A picture's `src`: only a PNG data URL is ever written, anything else is dropped. */
const PNG_DATA = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
export const pngSrc = (url: string): string | undefined => (PNG_DATA.test(url) ? url : undefined);

/** A picture made for the export: PNG data (at most 2,000 px on the longer side; a PDF's page pictures at most 1,200 px, plan decision 15), and the size its boxes are measured in. */
export interface ExportPicture {
  readonly src: string;
  /** The size the boxes are given in (the picture's own pixels, or a page's pixels at 150 dpi). */
  readonly size: { readonly width: number; readonly height: number };
}

/** A numbered box on a picture, as the screen draws it: `index` is the card's place in the result's changes. */
export interface ExportBox {
  readonly index: number;
  /** The number shown on the box, as on screen (an area's number, or a page card's place). */
  readonly number: number;
  readonly type: ChangeCard['type'];
  readonly side: 'old' | 'new';
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly label: string;
}

/** One pair of pictures in the view: an image pair, an SVG pair's drawings, or one PDF page pair. */
export interface ExportPicturePair {
  readonly title: string;
  /** What the pair is, so the file can tell a page picture from an image picture (plan decision 15 (a)). */
  readonly kind: 'image' | 'drawing' | 'page';
  readonly old?: ExportPicture | undefined;
  readonly new?: ExportPicture | undefined;
  readonly boxes: readonly ExportBox[];
  /** A quiet line above the pictures ("These look identical.", "This page is only in the new file."). */
  readonly note?: string | undefined;
}

type Row = ViewRow | ViewTable | ViewBand;

/** What the view of the export draws, besides the model: made from the views the result already has. */
export interface HtmlViews {
  /** Side by Side: TXT, MD, Word and a PDF's text. */
  readonly rows?: readonly Row[] | undefined;
  /** An SVG's Source rows. */
  readonly svgSource?: SvgSourceView | undefined;
  /** The pictures: an image pair, an SVG pair's drawings, a PDF's changed pages. */
  readonly pictures?: readonly ExportPicturePair[] | undefined;
  /** An area card's crops, by its place in the result's changes. */
  readonly crops?: ReadonlyMap<number, { readonly old?: string; readonly new?: string }> | undefined;
  /** The export's own "Left out" lines (plan decision 15 (b)): the page pictures that are cut. */
  readonly leftOut?: readonly string[] | undefined;
}

// ---------------------------------------------------------------------------------------------------
// The words, as the screen's Words component draws them (words.tsx), as text.

const blank = (text: string) => text.length > 0 && text.trim() === '';

function spacing(text: string, added: boolean): string {
  const tabs = (text.match(/\t/g) ?? []).length;
  const breaks = (text.match(/\r\n|\n|\r/g) ?? []).length;
  const spaces = text.replace(/\r\n|\n|\r|\t/g, '').length;
  const signs = text.replace(/\r\n|\n|\r/g, '↵').replace(/\t/g, '→').replace(/[^↵→]/g, '·');
  const inner = `<span aria-hidden="true">${esc(signs)}</span><span class="vh">${esc(MESSAGES.spacingWords(spaces, tabs, breaks, added))}</span>`;
  return added ? `<ins class="ins ws">${inner}</ins>` : `<del class="del ws">${inner}</del>`;
}

function words(parts: readonly WordPart[], side: 'old' | 'new' | 'both'): string {
  return parts.map((w) => {
    if (w.op === 'same') return esc(w.text);
    if (side === (w.op === 'removed' ? 'new' : 'old')) return '';
    if (blank(w.text)) return spacing(w.text, w.op === 'added');
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(w.text) ?? ['', '', w.text, ''];
    const marked = core ? (w.op === 'removed' ? `<del class="del">${esc(core)}</del>` : `<ins class="ins">${esc(core)}</ins>`) : '';
    return `${esc(lead!)}${marked}${esc(trail!)}`;
  }).join('');
}

const spacingOnly = (parts: readonly WordPart[] | undefined) => {
  const changed = (parts ?? []).filter((w) => w.op !== 'same');
  return changed.length > 0 && changed.every((w) => blank(w.text));
};

// ---------------------------------------------------------------------------------------------------
// The change list, with the same words as the screen's list (cardText.ts).

/** The jump targets: a listed card's number, by its place in the result's changes. */
type Numbers = ReadonlyMap<number, number>;

function markersHtml(markers: readonly string[]): string {
  if (!markers.length) return '';
  return `<span class="change__markers"><span class="markers">${markers.map((m) => `<span class="marker">${esc(m)}</span>`).join('')}</span></span>`;
}

function cardHtml(change: ExportChange, index: number, views: HtmlViews, linked: ReadonlySet<number>): string {
  const symbol = `<span class="symbol symbol--${change.type.toLowerCase()}" aria-hidden="true">${esc(change.symbol)}</span><span class="vh">${esc(change.type)}: </span>`;
  const crops = views.crops?.get(index);
  const cropsHtml = change.label === 'Area added' || change.label === 'Area removed' || change.label === 'Area changed'
    ? `<span class="change__crops">${(['old', 'new'] as const).map((side) => {
      const src = crops?.[side] && pngSrc(crops[side]!);
      const area = change.location.kind === 'area' ? change.location.area : change.number;
      return `<span class="crop__side">${src ? `<img class="crop" src="${src}" alt="${esc(`Area ${area}, ${side} picture`)}">` : ''}<span class="crop__name">${side === 'old' ? 'Old' : 'New'}</span></span>`;
    }).join('')}</span>` : '';
  const body = `${symbol}<span class="change__label">${esc(change.label)}</span><span class="change__where">${esc(change.where)}</span>`
    + `${markersHtml(change.markers)}${change.unsure ? `<span class="change__reason">${esc(change.unsure)}</span>` : ''}`
    + `${change.detailLine ? `<span class="change__detail">${esc(change.detailLine)}</span>` : ''}${cropsHtml}`;
  // A plain link to the change's place in the view; a change the view does not show (a property, a
  // whole-file fact) is not a link.
  return linked.has(change.number)
    ? `<a class="change" id="c-${change.number}" href="#v-${change.number}" data-change="${change.number}">${body}</a>`
    : `<div class="change" id="c-${change.number}" data-change="${change.number}">${body}</div>`;
}

function listHtml(model: ExportModel, input: ExportInput, views: HtmlViews, linked: ReadonlySet<number>): string {
  if (!model.changes.length) {
    const line = model.shown.of === 0 ? (model.notices.find((n) => n === MESSAGES.noDifferences || n === MESSAGES.identical || n === MESSAGES.noChangesWithSwitches || n === MESSAGES.noChangesAtSensitivity) ?? MESSAGES.noDifferences)
      : input.query ? MESSAGES.searchNothing(input.query) : MESSAGES.noChangesMatchFilters;
    return `<p class="nothing">${esc(line)}</p>`;
  }
  const groupAt = new Map(model.groups.map((g) => [g.members[0]!, g]));
  const out: string[] = [];
  for (let k = 0; k < model.changes.length; k++) {
    const change = model.changes[k]!;
    const group = groupAt.get(change.number);
    if (!group) { out.push(`<li>${cardHtml(change, input.order[k]!, views, linked)}</li>`); continue; }
    const members = group.members.map((n) => model.changes[n - 1]!);
    const first = members[0]!;
    const markers = markersOf(input.result.changes, group.members.map((n) => input.order[n - 1]!));
    const reason = markers.includes(MESSAGES.markerUnsure) ? MESSAGES.unsureReason : undefined;
    out.push(`<li class="change-group"><details open><summary class="change change-group__head">`
      + `<span class="symbol symbol--${first.type.toLowerCase()}" aria-hidden="true">${esc(first.symbol)}</span><span class="vh">${esc(first.type)}: </span>`
      + `<span class="change__label">${esc(group.label)}</span><span class="change__where">${esc(first.where)}</span>`
      + `${group.swap ? `<span class="change__detail change-group__swap">${esc(group.swap)}</span>` : ''}${markersHtml(markers)}`
      + `${reason ? `<span class="change__reason">${esc(reason)}</span>` : ''}</summary>`
      + `<ol class="change-group__fields">${members.map((m) => `<li>${cardHtml(m, input.order[m.number - 1]!, views, linked)}</li>`).join('')}</ol></details></li>`);
    k += members.length - 1;
  }
  return `<ol class="changes__list">${out.join('')}</ol>`;
}

// ---------------------------------------------------------------------------------------------------
// The document view: Side by Side, as the screen draws it (Result.tsx, SbsRow), as text.

/** The anchors of the changes a piece of the view holds: the first place of each listed change. */
function anchors(indexes: readonly number[], numbers: Numbers, placed: Set<number>): string {
  let out = '';
  for (const index of indexes) {
    const number = numbers.get(index);
    if (number === undefined || placed.has(number)) continue;
    placed.add(number);
    out += `<span class="anchor" id="v-${number}"></span>`;
  }
  return out;
}

const lineName = (line: number) => `Line ${line}`;

function lineNumber(p: ViewParagraph): string {
  const word = p.id !== undefined;
  const number = word ? (p.page !== undefined ? `p. ${p.page}` : '') : String(p.line);
  return `<span class="para__line" aria-hidden="true">${esc(number)}</span>`;
}

function paragraph(p: ViewParagraph, side: 'old' | 'new', changes: readonly ChangeCard[], numbers: Numbers, placed: Set<number>): string {
  const plain = esc(p.text);
  let body = plain, tag: string | undefined;
  const other = p.otherPlace ?? lineName(p.otherLine ?? 0);
  switch (p.mark) {
    case 'removed': body = `<del class="del">${plain}</del>`; break;
    case 'added': body = `<ins class="ins">${plain}</ins>`; break;
    case 'changed':
      body = p.picture ? (side === 'old' ? `<del class="del">${plain}</del>` : `<ins class="ins">${plain}</ins>`) : words(p.words ?? [], side);
      if (!p.picture && spacingOnly(p.words)) tag = MESSAGES.spacingChanged;
      break;
    case 'movedFrom': tag = `Moved to ${other}`; body = `<del class="del del--moved">${p.words ? words(p.words, 'old') : plain}</del>`; break;
    case 'movedTo': tag = `Moved from ${other}`; body = `<ins class="ins ins--moved">${p.words ? words(p.words, 'new') : plain}</ins>`; break;
    case 'same': break;
  }
  const markers = markersOf(changes, p.changes);
  return `<div class="para${p.picture ? ' para--picture' : ''}">${lineNumber(p)}<div class="para__text">${anchors(p.changes, numbers, placed)}`
    + `${tag ? `<span class="para__tag">${esc(tag)}</span>` : ''}${markers.length ? `<span class="markers">${markers.map((m) => `<span class="marker">${esc(m)}</span>`).join('')}</span> ` : ''}${body}</div></div>`;
}

function tableRow(r: ViewTableRow, side: 'old' | 'new', numbers: Numbers, placed: Set<number>): string {
  const whole = (text: string) => (r.mark === 'removed' || r.mark === 'movedFrom' ? `<del class="del${r.mark === 'movedFrom' ? ' del--moved' : ''}">${esc(text)}</del>`
    : r.mark === 'added' || r.mark === 'movedTo' ? `<ins class="ins${r.mark === 'movedTo' ? ' ins--moved' : ''}">${esc(text)}</ins>` : esc(text));
  const rowSpacing = r.cells.some((c) => c.words?.some((w) => w.op !== 'same')) && r.cells.every((c) => !c.words?.some((w) => w.op !== 'same') || spacingOnly(c.words));
  const tag = r.mark === 'movedFrom' ? `Moved to row ${r.otherNumber}` : r.mark === 'movedTo' ? `Moved from row ${r.otherNumber}` : rowSpacing ? MESSAGES.spacingChanged : undefined;
  // The cells are separated as the Text View separates them, so the row's text reads "Q4 | 1,400" and
  // never "Q41,400" (the separator is for the text; a screen reader reads the cells one by one).
  const cells = r.cells.map((c, k) => `<div class="tcell">${k > 0 ? `<span class="tcell__sep" aria-hidden="true">${esc(CELL_SEPARATOR)}</span>` : ''}${c.words ? words(c.words, side) : whole(c.text)}</div>`).join('');
  return `<div class="trow"><span class="para__line" aria-hidden="true">row ${r.number}</span>`
    + `<div class="trow__cells" style="grid-template-columns: repeat(${Math.max(1, r.cells.length)}, minmax(0, 1fr))">${anchors(r.changes, numbers, placed)}`
    + `${tag ? `<span class="para__tag trow__tag">${esc(tag)}</span>` : ''}`
    + `${cells}</div></div>`;
}

const tableName = (t: ViewTable, side: 'old' | 'new') => `Table ${(side === 'old' ? t.oldNumber : t.newNumber) ?? ''}${t.page !== undefined ? ` · p. ${t.page}` : ''}`;

function band(b: ViewBand, side: 'old' | 'new', numbers: Numbers, placed: Set<number>): string {
  const p = side === 'old' ? b.old : b.new;
  if (!p) return '';
  const text = esc(p.text);
  const body = p.mark === 'removed' ? `<del class="del">${text}</del>` : p.mark === 'added' ? `<ins class="ins">${text}</ins>`
    : p.mark === 'changed' ? words(p.words ?? [], side) : text;
  return `<div class="band">${anchors(p.changes, numbers, placed)}<span class="band__label">${esc(b.label)}</span>`
    + `${p.mark === 'changed' && spacingOnly(p.words) ? `<span class="para__tag">${esc(MESSAGES.spacingChanged)}</span>` : ''}<div class="band__text">${body}</div></div>`;
}

function sideBySide(rows: readonly Row[], details: { readonly old: FileDetails; readonly new: FileDetails }, changes: readonly ChangeCard[], numbers: Numbers, placed: Set<number>): string {
  const cell = (html: string) => `<div class="sbs__cell">${html}</div>`;
  const out: string[] = [`<div class="sbs__row sbs__heads">${paneHead('old', details.old)}${paneHead('new', details.new)}</div>`];
  for (const row of rows) {
    if (row.kind === 'band') { out.push(`<div class="sbs__row">${cell(band(row, 'old', numbers, placed))}${cell(band(row, 'new', numbers, placed))}</div>`); continue; }
    if (row.kind === 'table') {
      out.push(`<div class="sbs__row">${cell(row.mark !== 'added' ? `${anchors(row.changes, numbers, placed)}<p class="tbl__name">${esc(tableName(row, 'old'))}</p>` : anchors(row.changes, numbers, placed))}${cell(row.mark !== 'removed' ? `<p class="tbl__name">${esc(tableName(row, 'new'))}</p>` : '')}</div>`);
      for (const r of row.rows) {
        out.push(`<div class="sbs__row">${cell(r.kind === 'new' ? '' : tableRow(r.old, 'old', numbers, placed))}${cell(r.kind === 'old' ? '' : tableRow(r.new, 'new', numbers, placed))}</div>`);
      }
      continue;
    }
    out.push(`<div class="sbs__row">${cell(row.kind === 'new' ? '' : paragraph(row.old, 'old', changes, numbers, placed))}${cell(row.kind === 'old' ? '' : paragraph(row.new, 'new', changes, numbers, placed))}</div>`);
  }
  // The code family (Stage 12 Part K, round 2, the owner's answer of 2026-12-03, 12.38): a code
  // result's lines are drawn in the code (monospace) face, as the screen draws them. Every other
  // result keeps the face it has: the class is on the code result only, and the rule below it.
  const code = details.old.format === 'code' ? ' sbs--code' : '';
  return `<div class="sbs${code}">${out.join('')}</div>`;
}

const paneHead = (side: 'old' | 'new', d: FileDetails) =>
  `<div class="pane-head"><p class="pane-head__title pane-head__title--${side}">${side === 'old' ? 'Old Version' : 'New Version'}</p><p class="pane-head__file">${esc(d.name)} • ${esc(formatSize(d.sizeBytes))}</p></div>`;

// ---------------------------------------------------------------------------------------------------
// The SVG source rows (SvgSourceView.tsx), as text.

function svgLine(line: SvgSourceLine, side: 'old' | 'new', numbers: Numbers, placed: Set<number>): string {
  const changedNames = new Set((line.changed ?? []).map((p) => (p.kind === 'style' ? 'style' : p.name)));
  const attribute = (a: { readonly name: string; readonly value: string }) => {
    const text = esc(` ${a.name}="${a.value}"`);
    if (!changedNames.has(a.name)) return `<span>${text}</span>`;
    return side === 'old' ? `<del class="del">${text}</del>` : `<ins class="ins">${text}</ins>`;
  };
  const tag = `<span class="svg-source__tag"><span class="svg-source__name">${esc(`<${line.name}`)}</span>${line.attributes.map(attribute).join('')}<span class="svg-source__name">${esc(line.empty ? '/>' : '>')}</span></span>`;
  const text = line.text === undefined ? '' : line.words ? `<span class="svg-source__text"> ${words(line.words, side)}</span>` : `<span class="svg-source__text"> ${esc(line.text)}</span>`;
  const whole = line.mark === 'removed' || line.mark === 'added' || line.mark === 'movedFrom' || line.mark === 'movedTo';
  let body = `${tag}${text}`;
  if (whole) body = side === 'old' ? `<del class="del">${body}</del>` : `<ins class="ins">${body}</ins>`;
  const moved = line.otherPlace === undefined ? '' : `<span class="svg-source__moved">${esc(side === 'old' ? MESSAGES.svgMovedTo(line.otherPlace) : MESSAGES.svgMovedFrom(line.otherPlace))}</span>`;
  return `<div class="svg-source__line" style="padding-left: ${line.depth * 14}px">${anchors(line.changes, numbers, placed)}${moved}<span class="svg-source__code">${body}</span></div>`;
}

function svgSource(source: SvgSourceView, details: { readonly old: FileDetails; readonly new: FileDetails }, numbers: Numbers, placed: Set<number>): string {
  const rows = source.rows.map((row) => `<div class="sbs__row svg-source__row"><div class="sbs__cell">${row.kind !== 'new' ? svgLine(row.old, 'old', numbers, placed) : ''}</div>`
    + `<div class="sbs__cell">${row.kind !== 'old' ? svgLine(row.new, 'new', numbers, placed) : ''}</div></div>`);
  return `<div class="svg-source"><div class="sbs__row sbs__heads">${paneHead('old', details.old)}${paneHead('new', details.new)}</div>${rows.join('')}</div>`;
}

// ---------------------------------------------------------------------------------------------------
// The pictures, with their numbered boxes as on screen.

const pct = (n: number) => `${(Math.round(n * 10000) / 100).toFixed(2)}%`;

/**
 * The size of the symbol's badge inside a box, as a percentage of the picture's width (Stage 11 Part F,
 * decision 201). The badge is a fraction of the picture and not a fixed number of pixels, so it is the
 * same size against its box in every window, and the box's own border is never covered by it.
 */
const SYMBOL_PERCENT = 1.4;

/**
 * Whether a box is big enough to hold the symbol's badge: the badge is `SYMBOL_PERCENT` of the
 * picture's width, and the box must be bigger than that in both directions (with room for the box's
 * own 2 px border). A box that is too small gets no badge inside it: a badge that hangs over the box
 * would cover more of the picture than the box marks, and the change's list says the type anyway.
 */
export function symbolFits(box: { readonly width: number; readonly height: number }, pictureWidth: number): boolean {
  const needed = SYMBOL_PERCENT + 1.6;
  return (box.width / pictureWidth) * 100 >= needed && (box.height / pictureWidth) * 100 >= needed;
}

function pictureSide(picture: ExportPicture | undefined, side: 'old' | 'new', title: string, boxes: readonly ExportBox[], numbers: Numbers, placed: Set<number>): string {
  const src = picture && pngSrc(picture.src);
  const label = `${side === 'old' ? 'Old' : 'New'} version: ${title}`;
  if (!picture || !src) return `<figure class="pic"><figcaption>${esc(side === 'old' ? 'Old' : 'New')}</figcaption><p class="pic__none">${esc(MESSAGES.svgNotDrawn)}</p></figure>`;
  const { width, height } = picture.size;
  const marks = boxes.filter((b) => b.side === side).map((b) => {
    const number = numbers.get(b.index);
    const id = number !== undefined && !placed.has(number) ? (placed.add(number), ` id="v-${number}"`) : '';
    const symbol = symbolFits(b.box, width)
      ? `<span class="box__symbol box__symbol--${b.type.toLowerCase()}" aria-hidden="true">${esc(SYMBOL[b.type])}</span>`
      : '';
    return `<span class="box box--${b.type.toLowerCase()}"${id} style="left: ${pct(b.box.x / width)}; top: ${pct(b.box.y / height)}; width: ${pct(b.box.width / width)}; height: ${pct(b.box.height / height)}" title="${esc(b.label)}">${symbol}<span class="box__number">${b.number}</span></span>`;
  }).join('');
  return `<figure class="pic"><figcaption>${esc(side === 'old' ? 'Old' : 'New')}</figcaption><div class="pic__stage"><img src="${src}" alt="${esc(label)}">${marks}</div></figure>`;
}

function picturesHtml(pairs: readonly ExportPicturePair[], numbers: Numbers, placed: Set<number>): string {
  return pairs.map((pair) => `<section class="pics pics--${pair.kind}"><h3>${esc(pair.title)}</h3>${pair.note ? `<p class="pics__note">${esc(pair.note)}</p>` : ''}`
    + `<div class="pics__pair">${pictureSide(pair.old, 'old', pair.title, pair.boxes, numbers, placed)}${pictureSide(pair.new, 'new', pair.title, pair.boxes, numbers, placed)}</div></section>`).join('');
}

// ---------------------------------------------------------------------------------------------------
// The page.

function summaryHtml(model: ExportModel): string {
  const [total, ...counts] = model.summary.line.split(' · ');
  const tones = ['added', 'removed', 'modified'];
  return `<p class="summary"><span>${esc(total!)}</span>${counts.map((part, k) => `<span> · <span class="count count--${tones[k]}"><span class="dot" aria-hidden="true"></span>${esc(part)}</span></span>`).join('')}</p>`;
}

function fileDetailsHtml(model: ExportModel): string {
  const rows = fileDetailRows(model.files.old, model.files.new);
  return `<section class="file-details"><h2>File details</h2><table><thead><tr><td></td><th scope="col">Old</th><th scope="col">New</th></tr></thead><tbody>`
    + `${rows.map((r) => `<tr><th scope="row">${esc(r.label)}</th><td>${esc(r.old)}</td><td>${esc(r.new)}</td></tr>`).join('')}</tbody></table></section>`;
}

/** The HTML export of the result on screen. `views`: what the view draws, made from the views the result already has. */
export function renderHtml(model: ExportModel, input: ExportInput, views: HtmlViews): string {
  const offset = input.zoneOffsetMinutes ?? zoneOffsetOf(input.exportedAt);
  const numbers: Numbers = new Map(input.order.map((index, k) => [index, k + 1]));
  const placed = new Set<number>();
  // The view first, so the list knows which changes it can link to.
  const parts: string[] = [];
  if (views.rows?.length) parts.push(`<section class="view"><h2>Side by Side</h2>${sideBySide(views.rows, model.files, input.result.changes, numbers, placed)}</section>`);
  if (views.svgSource) parts.push(`<section class="view"><h2>Source</h2>${svgSource(views.svgSource, model.files, numbers, placed)}</section>`);
  if (views.pictures?.length) parts.push(`<section class="view view--pictures"><h2>${esc(views.pictures.some((p) => p.kind === 'page') ? 'Pages' : 'Pictures')}</h2>${picturesHtml(views.pictures, numbers, placed)}</section>`);
  const view = parts.join('');
  const dates = [`${MESSAGES.exportedAt} ${readableLocal(input.exportedAt, offset)}`,
    ...(model.date.comparedAt ? [`${MESSAGES.comparedAt} ${readableLocal(input.comparedAt, offset)}`] : [])];
  const notices = model.notices.filter((n) => model.changes.length > 0 || (n !== MESSAGES.noDifferences && n !== MESSAGES.identical));
  // The code result's file carries the rule for the code face (12.38); every other result's file
  // carries the same look as it had before, byte for byte.
  const css = model.files.old.format === 'code' ? `${CSS}${CODE_CSS}` : CSS;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${HTML_POLICY}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`DiffDoc: ${model.files.new.name}`)}</title>
<style>${css}</style>
</head>
<body>
<main class="report">
<header class="head">
<p class="brand">Diff<span>Doc</span></p>
<h1>${esc(model.files.new.name)}</h1>
<p class="files"><span class="files__old">Old: ${esc(model.files.old.name)}</span> <span class="files__new">New: ${esc(model.files.new.name)}</span></p>
<p class="dates">${dates.map(esc).join(' · ')}</p>
</header>
<section class="left-out" aria-labelledby="left-out-title"><h2 id="left-out-title">${esc(MESSAGES.leftOutTitle)}</h2><ul>${model.leftOut.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></section>
${model.summary.total > 0 ? summaryHtml(model) : ''}
${model.shown.line ? `<p class="showing">${esc(model.shown.line)}</p>` : ''}
${notices.map((n) => `<p class="message">${esc(n)}</p>`).join('')}
<section class="changes" aria-labelledby="changes-title"><h2 id="changes-title">Changes</h2>${listHtml(model, input, views, placed)}</section>
${view}
${fileDetailsHtml(model)}
<p class="foot">${esc(MESSAGES.exportPrivacy)}</p>
</main>
</body>
</html>
`;
}

/**
 * The look of a code result (Stage 12 Part K, round 2, the owner's answer of 2026-12-03, 12.38): the
 * code's lines are drawn in the code (monospace) face, as the screen draws them. The face is the
 * system's own: no font file, and the file's own policy stays exactly as it is.
 *
 * The rule is in the file of a code result only, so every other result's file is byte for byte the
 * same as it was.
 */
const CODE_CSS = `.sbs--code .para__text,.sbs--code .para__line{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace}`;

/** The look of the file: the site's colours, light and dark, and the colour rule of SPEC section 2. */
const CSS = `
:root{--bg:#f6f8fc;--surface:#fff;--text:#111827;--muted:#4b5563;--subtle:#6b7280;--border:#e5e9f2;--primary:#1463ff;--red-bg:#fde8e8;--red:#dc2626;--red-text:#991b1b;--green-bg:#e3f6ea;--green:#16a34a;--green-text:#166534;--link:#1463ff;--primary-on-tint:#1d4ed8;--code:#1e40af;--blue-bg:#e7efff;--yellow-bg:#fef3c7;--yellow:#a16207;--yellow-text:#854d0e;--dot-yellow:#f5b50a;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#0d1220;--surface:#161d2e;--text:#f1f4fa;--muted:#b4bdcc;--subtle:#8e98aa;--border:#263049;--primary:#3b7bff;--red-bg:#3a1d24;--red:#f87171;--red-text:#f87171;--green-bg:#15322a;--green:#4ade80;--green-text:#4ade80;--link:#7aa5ff;--primary-on-tint:#93b4ff;--code:#7aa5ff;--blue-bg:#1b2a4a;--yellow-bg:#3a3014;--yellow:#facc15;--yellow-text:#facc15;--dot-yellow:#facc15;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;line-height:1.5}
h1,h2,h3,p{margin:0}
.report{max-width:1280px;margin:0 auto;padding:16px 16px 48px;display:flex;flex-direction:column;gap:14px}
.brand{font-weight:700;font-size:1.1rem}.brand span{color:var(--primary)}
.head h1{font-size:1.5rem;overflow-wrap:anywhere}
.files,.dates,.foot{color:var(--muted);font-size:.9rem;overflow-wrap:anywhere}
.files span{margin-right:12px}
h2{font-size:1rem}
.left-out{padding:10px 14px;border:1px solid var(--border);border-left:4px solid var(--primary);border-radius:10px;background:var(--surface)}
.left-out ul{margin:4px 0 0;padding-left:20px}
.summary{display:flex;flex-wrap:wrap;gap:0 4px;color:var(--muted)}
.count{display:inline-flex;align-items:center;gap:6px}.dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.count--added .dot{background:var(--green)}.count--removed .dot{background:var(--red)}.count--modified .dot{background:var(--dot-yellow)}
.showing{color:var(--muted);font-size:.9rem}
.message{padding:10px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface)}
.changes,.view,.file-details{padding:12px;border:1px solid var(--border);border-radius:14px;background:var(--surface);min-width:0}
.changes__list,.change-group__fields{margin:6px 0 0;padding:0;list-style:none}
.change-group__fields{padding-left:20px}
.change{display:grid;grid-template-columns:26px minmax(0,1fr);column-gap:8px;padding:8px 6px;border:1px solid transparent;border-radius:10px;color:var(--text);text-decoration:none}
a.change:hover,a.change:focus-visible{background:var(--bg);border-color:var(--primary)}
.change .symbol{grid-row:span 2}
.change-group summary{cursor:pointer;list-style:none}
.change-group summary::-webkit-details-marker{display:none}
.change__label{font-weight:500;font-size:.92rem}
.change__where{color:var(--subtle);font-size:.82rem;overflow-wrap:anywhere}
.change__detail,.change__reason,.change__markers,.change__crops{grid-column:2;font-size:.82rem;overflow-wrap:anywhere}
.change__reason{color:var(--muted)}
.change__markers{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.change__crops{display:flex;gap:8px;margin-top:6px}
.crop__side{display:inline-flex;flex-direction:column;gap:2px}
.crop{display:block;max-width:96px;height:auto;border:1px solid var(--border);border-radius:4px}
.crop__name{color:var(--subtle);font-size:.75rem}
.markers{display:inline-flex;flex-wrap:wrap;gap:6px}
.marker,.para__tag{display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--border);border-radius:999px;background:var(--bg);color:var(--muted);font-size:.75rem;white-space:nowrap}
.symbol{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;font-weight:700}
.symbol--added{background:var(--green-bg);color:var(--green-text)}.symbol--removed{background:var(--red-bg);color:var(--red-text)}.symbol--modified{background:var(--yellow-bg);color:var(--yellow-text)}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.nothing{color:var(--muted)}
.sbs__row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.sbs__cell{padding:0 10px;min-width:0}.sbs__cell:first-child{border-right:1px solid var(--border)}
.sbs__heads{border-bottom:1px solid var(--border)}.sbs__heads .pane-head{padding:10px}
.pane-head__title{font-weight:600;font-size:.9rem}.pane-head__title--old{color:var(--red-text)}.pane-head__title--new{color:var(--green-text)}
.pane-head__file{color:var(--subtle);font-size:.82rem;overflow-wrap:anywhere}
.para{display:grid;grid-template-columns:2.6em minmax(0,1fr);gap:6px;margin:6px 0;padding:4px 4px 4px 0;border-radius:6px}
.para__line{color:var(--subtle);font-size:.75rem;text-align:right;padding-top:.2em}
.para__text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}
.para--picture .para__text{border:1px dashed var(--border);border-radius:4px;padding:2px 8px;font-style:italic}
.tbl__name{margin:10px 0 2px 2.6em;color:var(--muted);font-size:.8rem;font-weight:600}
.trow{display:grid;grid-template-columns:2.6em minmax(0,1fr);gap:6px;padding:2px 4px 2px 0}
.trow__cells{display:grid;border-top:1px solid var(--border);border-left:1px solid var(--border)}
.trow__tag{grid-column:1/-1;justify-self:start;margin:2px 4px}
.tcell{padding:3px 6px;border-right:1px solid var(--border);border-bottom:1px solid var(--border);white-space:pre-wrap;overflow-wrap:anywhere}
.tcell__sep{color:var(--subtle)}
.band{margin:6px 0;padding:4px 8px;border:1px solid var(--border);border-radius:6px;background:var(--bg)}
.band__label{display:block;color:var(--muted);font-size:.75rem;font-weight:600}.band__text{white-space:pre-wrap;overflow-wrap:anywhere}
.del{background:var(--red-bg);color:inherit;text-decoration:line-through;text-decoration-color:var(--red);text-decoration-thickness:2px;border-radius:3px}
.ins{background:var(--green-bg);color:inherit;text-decoration:underline;text-decoration-color:var(--green);text-underline-offset:3px;border-radius:3px}
.del--moved,.ins--moved{text-decoration-style:double}
.ws{padding:0 1px;font-weight:700;white-space:pre}
.anchor{display:block;position:relative;top:-40px;width:0;height:0}
:target + *,.para:has(> .para__text > .anchor:target),.trow:has(.anchor:target),.band:has(> .anchor:target),.svg-source__line:has(> .anchor:target){box-shadow:0 0 0 2px var(--primary);background:var(--blue-bg)}
.svg-source__line{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;padding:3px 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.82rem}
.svg-source__code{overflow-wrap:break-word}.svg-source__tag{overflow-wrap:anywhere}.svg-source__name{color:var(--code)}
.svg-source__moved{color:var(--muted);font-size:.75rem}
.svg-source__row{border-bottom:1px solid var(--border)}
.pics{margin-top:12px}.pics h3{font-size:.9rem;margin-bottom:6px}.pics__note{color:var(--muted);font-size:.85rem;margin-bottom:6px}
.pics__pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}
.pic{margin:0;min-width:0}.pic figcaption{font-weight:600;font-size:.85rem;margin-bottom:4px}
/* The stage is a container, so the symbol's badge can be a fraction of the picture (a container query
   unit) and not a fixed number of pixels: the badge is then the same size against its box in every
   window, and a small box never has a badge hanging over it. */
.pic__stage{position:relative;line-height:0;container-type:inline-size}.pic__stage img{display:block;width:100%;height:auto;border:1px solid var(--border)}
.pic__none{color:var(--muted);font-size:.85rem}
.box{position:absolute;border:2px solid var(--yellow);box-shadow:0 0 0 1px #fff}
.box--added{border-color:var(--green)}.box--removed{border-color:var(--red);border-style:dashed}
.box:target{outline:3px solid var(--primary)}
.box__number{position:absolute;top:-2px;left:-2px;transform:translateY(-100%);padding:0 4px;background:var(--text);color:var(--surface);font-size:11px;line-height:16px;font-weight:700}
.box__symbol{position:absolute;top:0;left:0;width:14px;width:1.4cqw;height:14px;height:1.4cqw;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-size:1.1cqw;line-height:1;font-weight:700;border-radius:2px}
.box__symbol--added{background:var(--green-bg);color:var(--green-text)}.box__symbol--removed{background:var(--red-bg);color:var(--red-text)}.box__symbol--modified{background:var(--yellow-bg);color:var(--yellow-text)}
.file-details{color:var(--muted);font-size:.85rem}.file-details table{width:100%;border-collapse:collapse;table-layout:fixed}
.file-details th,.file-details td{padding:2px 6px 2px 0;text-align:left;vertical-align:top;overflow-wrap:anywhere}
@media (max-width:640px){.sbs__row,.pics__pair{grid-template-columns:minmax(0,1fr)}.sbs__cell:first-child{border-right:0;border-bottom:1px dashed var(--border)}.para{grid-template-columns:minmax(0,1fr)}.para__line{text-align:left}}
`;
