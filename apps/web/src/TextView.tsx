// Text View (VIEW-3, Stage 8 Part F, plan decision 1, SPEC decision 176): one column of the new
// file's plain wording, with no formatting, the changed words marked as in Redline, and the line
// numbers (TXT, MD) or the page numbers (PDF, Word) kept. Built on the screen from the rows the
// worker already made for Side by Side and Redline (PERF-1: the page never reads a file), so it can
// never disagree with them; it adds no change and counts nothing.
//
// The owner's answers (2026-11-15): a paragraph only the old file has is one struck line in its
// place with the first words of the old wording ("− removed (old line 12): The silver tower…"),
// and the old place of a moved one says where it went ("moved to line 30: The patient orchard…");
// a table row is one line of cells; headers and footers are lines of their own, at the top and
// the bottom, as Redline places them; pictures are left out.
import { memo, useContext, useMemo, type ReactNode } from 'react';
import { MESSAGES, formatLocation, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable, type ViewTableRow, type WordPart } from '@diffdoc/engine';
import { CELL_SEPARATOR } from './cardText.ts';
import { Highlight, Words, spacingOnly } from './words.tsx';
import { CodeContext } from './codeContext.ts';
import { CodeLine } from './codeTokens.tsx';
import { LONG_LINE_CHARS, changePlaces, shortText, shortWords } from './shortLine.ts';
import { WindowedRows, rowsWithText } from './window.tsx';

type Row = ViewRow | ViewTable | ViewBand;

/**
 * One line of Text View. `id` is the element the change list jumps to (the same id Side by Side
 * and Redline give it), `gutter` the number shown beside it, `changes` the cards that touch it.
 */
export interface TextLine {
  readonly id: string | undefined;
  readonly gutter: string;
  readonly changes: readonly number[];
  /**
   * - text: a line of the new file (`words` when it changed, `whole` when it was added or moved here).
   * - gone: the place of something only the old file has, as one short struck line.
   * - table: a table's name.
   * - band: a header or a footer, with its label as `tag`.
   */
  readonly kind: 'text' | 'gone' | 'table' | 'band';
  /** The words shown, plain. */
  readonly text: string;
  readonly words?: readonly WordPart[] | undefined;
  readonly whole?: 'added' | 'moved' | undefined;
  readonly tag?: string | undefined;
  /** A table row's cells, each with its words when it changed. */
  readonly cells?: readonly { readonly text: string; readonly words?: readonly WordPart[] | undefined }[] | undefined;
}

/** The first words of a text, cut at about 60 characters with "…" (the owner's answer, decision 176 (b)). */
export function preview(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const space = flat.lastIndexOf(' ', max);
  return `${(space >= max * 0.6 ? flat.slice(0, space) : flat.slice(0, max)).trimEnd()}…`;
}

const isWordView = (p: ViewParagraph) => p.id !== undefined;
/** The gutter: a line number for TXT and MD, the page for PDF and Word ("p. 4"), or nothing when it is not known. */
const gutterOf = (p: ViewParagraph) => (isWordView(p) ? (p.page !== undefined ? `p. ${p.page}` : '') : String(p.line));
const idOf = (p: ViewParagraph, side: 'old' | 'new') => p.id ?? `${side}-${p.line}`;
/** Where an old-only paragraph was, in words: "old line 12", "old p. 4", or "" when not known. */
const oldPlace = (p: ViewParagraph) => (isWordView(p) ? (p.page !== undefined ? `old p. ${p.page}` : '') : `old line ${p.line}`);
/** A move's other place: as Redline names it on the new place ("Moved from Line 12"), and in plain words on the old one ("moved to line 30"). */
const tagPlace = (p: ViewParagraph) => p.otherPlace ?? formatLocation({ kind: 'line', line: p.otherLine ?? 0 });
const gonePlace = (p: ViewParagraph) => p.otherPlace ?? `line ${p.otherLine ?? 0}`;

function paragraphLine(p: ViewParagraph): TextLine | undefined {
  if (p.picture) return undefined; // Pictures are left out (decision 176 (c)).
  const base = { id: idOf(p, 'new'), gutter: gutterOf(p), changes: p.changes, kind: 'text' as const, text: p.text };
  switch (p.mark) {
    case 'changed': return { ...base, words: p.words };
    case 'added': return { ...base, whole: 'added' };
    case 'movedTo': return { ...base, whole: 'moved', words: p.words, tag: MESSAGES.textViewMovedFrom(tagPlace(p)) };
    default: return base;
  }
}

function goneLine(p: ViewParagraph): TextLine | undefined {
  if (p.picture) return undefined;
  const text = p.mark === 'movedFrom' ? MESSAGES.textViewMovedTo(gonePlace(p), preview(p.text)) : MESSAGES.textViewRemoved(oldPlace(p), preview(p.text));
  return { id: idOf(p, 'old'), gutter: '', changes: p.changes, kind: 'gone', text };
}

const cellsOf = (r: ViewTableRow) => r.cells.map((c) => ({ text: c.text, words: c.words }));
const cellsText = (r: ViewTableRow) => r.cells.map((c) => c.text).join(' | ');

function tableLines(t: ViewTable): TextLine[] {
  if (t.mark === 'removed') {
    const first = t.rows[0];
    const text = first ? cellsText(first.kind === 'new' ? first.new : first.old) : '';
    return [{ id: t.id, gutter: '', changes: t.changes, kind: 'gone', text: MESSAGES.textViewRemoved(`old table ${t.oldNumber ?? ''}`.trim(), preview(text)) }];
  }
  const lines: TextLine[] = [{ id: undefined, gutter: t.page !== undefined ? `p. ${t.page}` : '', changes: [], kind: 'table', text: `Table ${t.newNumber ?? ''}`.trim() }];
  for (const pair of t.rows) {
    if (pair.kind === 'old') {
      const r = pair.old;
      const text = r.mark === 'movedFrom' ? MESSAGES.textViewMovedTo(`row ${r.otherNumber ?? 0}`, preview(cellsText(r)))
        : MESSAGES.textViewRemoved(`old row ${r.number}`, preview(cellsText(r)));
      lines.push({ id: r.id, gutter: '', changes: r.changes, kind: 'gone', text });
      continue;
    }
    const r = pair.new;
    lines.push({
      id: r.id, gutter: `row ${r.number}`, changes: r.changes, kind: 'text', text: cellsText(r), cells: cellsOf(r),
      ...(t.mark === 'added' || r.mark === 'added' ? { whole: 'added' as const }
        : r.mark === 'movedTo' ? { whole: 'moved' as const, tag: MESSAGES.textViewMovedFrom(`row ${r.otherNumber ?? 0}`) } : {}),
    });
  }
  return lines;
}

/** A header or footer: one line with its label, as Redline shows it (the new side, or the old one when only the old file has it). */
function bandLine(b: ViewBand): TextLine | undefined {
  const p = b.new ?? b.old;
  if (!p) return undefined;
  if (!b.new) return { id: p.id, gutter: '', changes: p.changes, kind: 'gone', text: MESSAGES.textViewRemoved(b.label, preview(p.text)) };
  return {
    id: p.id, gutter: '', changes: p.changes, kind: 'band', text: p.text, tag: b.label,
    ...(p.mark === 'changed' ? { words: p.words } : p.mark === 'added' ? { whole: 'added' as const } : {}),
  };
}

/** The lines of Text View, in the order of the new file: headers first, footers last, pictures left out (decision 176). */
export function textLines(rows: readonly Row[]): TextLine[] {
  const out: TextLine[] = [];
  for (const row of rows) {
    if (row.kind === 'band') { const line = bandLine(row); if (line) out.push(line); continue; }
    if (row.kind === 'table') { out.push(...tableLines(row)); continue; }
    const line = row.kind === 'old' ? goneLine(row.old) : paragraphLine(row.new);
    if (line) out.push(line);
  }
  return out;
}

/**
 * The line as it is drawn: a very long line is drawn shorter, around its change (Stage 12 Part J,
 * round 3, the owner's answer 12.32).
 */
function shortenedLine(line: TextLine): TextLine {
  // The common case: the line is short, and nothing is cut.
  if (line.text.length <= LONG_LINE_CHARS) return line;
  const places = changePlaces(line.words);
  const text = shortText(line.text, places.added, line.words);
  const words = line.words ? shortWords(line.words) : undefined;
  if (!text.cut && !words?.cut) return line;
  return words?.words ? { ...line, text: text.text, words: words.words } : { ...line, text: text.text };
}

function Content({ line: given, query }: { line: TextLine; query: string | undefined }): ReactNode {
  const line = shortenedLine(given);
  // Stage 12 Part E2: a code line is drawn with the syntax colours, inside the view that already
  // exists. The marks are the site's own (.del and .ins), and the search's blue mark is in the
  // coloured line too.
  const code = useContext(CodeContext);
  const grammar = code.new;
  if (line.kind === 'gone') return <del className="del text-view__gone"><Highlight text={line.text} query={query} /></del>;
  if (line.cells) {
    const cells = line.cells.map((c, k) => (
      <span key={k}>{k > 0 && <span className="text-view__sep" aria-hidden="true">{CELL_SEPARATOR}</span>}
        {c.words ? <Words words={c.words} side="both" query={query} /> : <Highlight text={c.text} query={query} />}</span>
    ));
    return line.whole === 'added' ? <ins className="ins">{cells}</ins> : line.whole === 'moved' ? <ins className="ins ins--moved">{cells}</ins> : <>{cells}</>;
  }
  if (line.whole === 'added') return <ins className="ins">{grammar ? <CodeLine text={line.text} grammar={grammar} tokens={code.tokens} query={query} /> : <Highlight text={line.text} query={query} />}</ins>;
  if (line.whole === 'moved') return <ins className="ins ins--moved">{line.words ? (grammar ? <CodeLine text={line.text} grammar={grammar} words={line.words} side="new" tokens={code.tokens} query={query} /> : <Words words={line.words} side="new" query={query} />) : (grammar ? <CodeLine text={line.text} grammar={grammar} tokens={code.tokens} query={query} /> : <Highlight text={line.text} query={query} />)}</ins>;
  if (line.words) return grammar ? <CodeLine text={line.text} grammar={grammar} words={line.words} side="both" tokens={code.tokens} query={query} /> : <Words words={line.words} side="both" query={query} />;
  return grammar ? <CodeLine text={line.text} grammar={grammar} tokens={code.tokens} query={query} /> : <Highlight text={line.text} query={query} />;
}

/** A line whose only change is spacing has the tag "Spacing changed" (Stage 8 Part G, decision 178). */
const spaced = (line: TextLine) => !line.whole && (line.cells
  ? line.cells.some((c) => c.words?.some((w) => w.op !== 'same')) && line.cells.every((c) => !c.words?.some((w) => w.op !== 'same') || spacingOnly(c.words))
  : spacingOnly(line.words));

/** One line, drawn again only when it or its current state changes (Stage 8 Part G): a step redraws two lines, not all. */
const Line = memo(function Line({ line, isCurrent, query }: { line: TextLine; isCurrent: boolean; query: string | undefined }) {
  return (
    <div id={line.id} className={`text-view__line text-view__line--${line.kind}${isCurrent ? ' para--current' : ''}`}>
      <span className="text-view__gutter" aria-hidden="true">{line.gutter}</span>
      <span className="text-view__text">
        {line.tag && <span className="para__tag">{line.tag}</span>}
        {spaced(line) && <span className="para__tag">{MESSAGES.spacingChanged}</span>}
        <Content line={line} query={query} />
      </span>
    </div>
  );
});

/**
 * Text View: one column, in the new file's order. The current change's line is marked. When the
 * current change has no line here (a picture, a document property), a quiet line says so.
 */
export function TextView({ rows, current, query }: { rows: readonly Row[]; current: number | undefined; query?: string | undefined }) {
  const lines = useMemo(() => textLines(rows), [rows]);
  const absent = current !== undefined && !lines.some((line) => line.changes.includes(current));
  // The rows that are drawn whatever the screen shows (Stage 12 Part J, round 3, 12.30): the
  // line of the current change, and the lines that hold the search text, so the search's places
  // stay on the screen.
  const pinned: number[] = [];
  lines.forEach((line, k) => { if (current !== undefined && line.changes.includes(current)) pinned.push(k); });
  for (const k of rowsWithText(lines.map((line) => line.text), query ?? '')) if (!pinned.includes(k)) pinned.push(k);
  return (
    <div className="text-view">
      {absent && <p className="text-view__absent" role="status">{MESSAGES.textViewAbsent}</p>}
      <WindowedRows count={lines.length} pinned={pinned} rowSelector=".text-view__line">
        {(start, end) => lines.slice(start, end).map((line, k) => (
          <Line key={line.id ?? `l${start + k}`} line={line} query={query} isCurrent={current !== undefined && line.changes.includes(current)} />
        ))}
      </WindowedRows>
    </div>
  );
}
