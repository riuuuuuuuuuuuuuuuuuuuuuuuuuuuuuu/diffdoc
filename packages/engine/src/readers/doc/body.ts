// The content of a Word 97-2003 file: its story, its headers and footers, its sections and its
// page count, read from the four streams (Stage 13 Part E; docs/STAGE13_PLAN.md section 4.3
// and Part E).
//
// What is read ([MS-DOC] for each):
// - the text of the main document, character by character through the piece table (2.4.1), with
//   the character properties of every run (2.4.6.2) and the paragraph properties of every
//   paragraph (2.4.6.1);
// - the paragraph's style and outline level, which make a heading (2.4.6.6, 2.9.260);
// - the tables: a paragraph at table depth 1 that ends with a cell mark (0x07) closes a cell,
//   one that ends with a TTP mark (0x07 with sprmPFTtp) closes a row (2.4.3);
// - the header and footer stories, kept APART from the body (2.3.3, DOC-8);
// - the pictures (a U+0001 with sprmCFSpec, 2.6.1), whose bytes are never text;
// - the fields: the code is never text, the result is; PAGE, NUMPAGES and SECTIONPAGES become
//   page fields, exactly as the Word reader does (2.8.25).
//
// What is never read: a floating object (0x08), a footnote or endnote reference, a comment
// reference, a horizontal line and a symbol are not text; a list is read as the paragraph it is
// (the list tables are not read); the notes, the comments and the text boxes are never compared
// and the result says the file has them. Nothing in the file is ever run.

import type { Block, DocumentImage, HeaderFooter, Inline, Placement, RunFormat, SectionLayout, Table, TableRow } from '../../model/document.ts';
import type { Size } from '../../model/file.ts';
import { tableText } from '../../compare/tables.ts';
import { isTextBlock } from '../../compare/text.ts';
import type { CharSegment, ParaSegment, Segments } from './fkp.ts';
import type { PieceTable } from './pieces.ts';
import type { DocPicture } from './pictures.ts';
import { SEPARATOR_STORIES, STORY_SLOTS, type DocSection } from './sections.ts';
import { SPRM, lastPrl, operand16, operand16Signed, operand32, operand8, type Prl } from './sprm.ts';
import type { StyleSheet } from './styles.ts';

/** Fields whose result is a page number or total: they become page fields (the Word reader's rule). */
const PAGE_FIELDS: Readonly<Record<string, 'page' | 'pageCount'>> = { PAGE: 'page', NUMPAGES: 'pageCount', SECTIONPAGES: 'pageCount' };
const pageField = (instr: string) => PAGE_FIELDS[instr.trim().split(/\s+/)[0]?.toUpperCase() ?? ''];

/** The characters that end a paragraph ([MS-DOC] 2.4.2 and 2.4.3). */
const PARAGRAPH_MARK = 0x0d;
const CELL_MARK = 0x07;
const SECTION_MARK = 0x0c;
/** A line break and a column break are line breaks in the text (2.6.1, 2.6.4). */
const LINE_BREAK = 0x0b;
const COLUMN_BREAK = 0x0e;
/** The special characters of sprmCFSpec (2.6.1) this reader acts on. */
const PICTURE_CHAR = 0x01;
const FOOTNOTE_CHAR = 0x02;
const ANNOTATION_CHAR = 0x05;
const DRAWN_OBJECT = 0x08;
const FIELD_BEGIN = 0x13;
const FIELD_SEPARATOR = 0x14;
const FIELD_END = 0x15;

/** The Ico palette of [MS-DOC] 2.9.119: the value 0 is the automatic colour. */
const ICO: readonly (string | undefined)[] = [
  undefined, '#000000', '#0000FF', '#00FFFF', '#00FF00', '#FF00FF', '#FF0000', '#FFFF00', '#FFFFFF',
  '#000080', '#008080', '#008000', '#800080', '#800080', '#808000', '#808080', '#C0C0C0',
];

/** A run as the reader saw it; its format is worked out when the whole file has been read. */
type RawInline =
  | { readonly kind: 'text'; readonly text: string; readonly prls: readonly Prl[] }
  | { readonly kind: 'field'; readonly field: 'page' | 'pageCount'; readonly shown: string };

/** A picture found while reading, before its bytes are checked (read.ts). */
interface PictureStub {
  /** Index in the reader's pictures. */
  readonly index: number;
  /** Index in the sink's items of the content that stands for it, for its page. */
  readonly item: number;
}

/** What one paragraph's properties say, worked out when the paragraph is read. */
interface ParaProps {
  readonly istd: number;
  readonly prls: readonly Prl[];
  /** The table depth: 0 outside a table, 1 in a table, more in a nested table (2.4.3). */
  readonly depth: number;
  /** The paragraph ends a table row (sprmPFTtp). */
  readonly rowEnd: boolean;
  readonly pageBreakBefore: boolean;
  readonly outlineLevel: number | undefined;
}

interface RawParagraph { readonly props: ParaProps; readonly inlines: readonly RawInline[]; readonly firstContent?: number }
interface RawCell { readonly paragraphs: readonly RawParagraph[] }
interface RawRow { readonly cells: readonly RawCell[] }

type RawBlock =
  | { readonly kind: 'paragraph'; readonly props: ParaProps; readonly inlines: readonly RawInline[]; readonly images: readonly PictureStub[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'table'; readonly rows: readonly RawRow[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'image'; readonly stub: PictureStub; readonly tableRow?: { readonly table: number; readonly row: number }; readonly underHeading?: string };

/** What the page numbers are worked out from, in document order (as the Word reader's marks). */
type Item =
  | { readonly kind: 'content' }
  | { readonly kind: 'paragraphStart'; readonly breakBefore?: boolean }
  | { readonly kind: 'paragraphEnd' }
  | { readonly kind: 'hard' }
  | { readonly kind: 'sectionEnd'; readonly section: number };

type Mark =
  | { readonly kind: 'content' }
  | { readonly kind: 'paragraphEnd' }
  | { readonly kind: 'hard' }
  | { readonly kind: 'before' }
  | { readonly kind: 'sectionEnd'; readonly section: number };

interface Sink { readonly blocks: RawBlock[]; readonly items: Item[]; lastHeading?: string }

interface Band {
  readonly kind: 'header' | 'footer';
  readonly variant: 'default' | 'first' | 'even';
  readonly section: number;
  readonly sink: Sink;
}

interface ParaBuilder {
  readonly inlines: RawInline[];
  readonly images: PictureStub[];
  firstContent: number | undefined;
  readonly props: ParaProps;
}

interface RowBuilder { readonly cells: RawCell[] }
interface CellBuilder { readonly paragraphs: RawParagraph[] }
interface TableBuilder {
  readonly rows: RawRow[];
  readonly images: { readonly stub: PictureStub; readonly row: number }[];
  firstContent: number | undefined;
  readonly underHeading: string | undefined;
  row: RowBuilder | undefined;
  cell: CellBuilder | undefined;
}

interface Field { instr: string; phase: 'instr' | 'result'; shown?: { kind: 'field'; field: 'page' | 'pageCount'; shown: string } }

/** What the reader needs from the file's structures. */
export interface DocSource {
  readonly word: Uint8Array;
  readonly pieces: PieceTable;
  readonly chars: Segments<CharSegment>;
  readonly paras: Segments<ParaSegment>;
  readonly styles: StyleSheet;
  readonly fonts: readonly (string | undefined)[];
  readonly sections: readonly DocSection[];
  /** The bounds of the header document's stories, relative to the header document (2.8.22). */
  readonly storyBounds: readonly number[];
  /** The first character position of the header document (ccpText + ccpFtn, 2.3.3). */
  readonly headerStart: number;
  /** The length of the header document (ccpHdd). */
  readonly ccpHdd: number;
  /** The length of the main document (ccpText). */
  readonly ccpText: number;
  /** Whether even and odd pages have different headers and footers (DopBase.fFacingPages). */
  readonly facingPages: boolean;
}

/** A picture's position in the Data stream, by index; the resolver reads its bytes (read.ts). */
export type PictureResolver = (index: number) => DocPicture | undefined;

export interface DocContent {
  readonly story: Block[];
  readonly headers: HeaderFooter[];
  readonly footers: HeaderFooter[];
  readonly sections: readonly SectionLayout[];
  /** True when the document has any page boundary, so pages are known. */
  readonly pagesKnown: boolean;
  /** The number of pages counted. */
  readonly pageCount: number;
  /** A footnote, an endnote, a comment or a text box, which is never compared. */
  readonly hasNote: boolean;
  /** Every picture's position in the Data stream, by index. */
  readonly pictures: readonly number[];
}

/** Reads the text of one file. Call `read` once, then `finish`. */
export function docReader(source: DocSource): { read(): void; finish(resolve?: PictureResolver): DocContent } {
  const story: Sink = { blocks: [], items: [] };
  const bands: Band[] = [];
  const pictures: number[] = [];
  let hasNote = false;

  /** The paragraph properties of the paragraph that starts at stream offset `fc` (2.4.6.1). */
  const paraPropsAt = (fc: number): ParaProps => {
    const segment = source.paras.at(fc);
    const istd = segment?.istd ?? 0;
    const all = [...source.styles.papxOf(istd), ...(segment?.prls ?? [])];
    const itap = lastPrl(all, SPRM.pItap);
    const inTable = lastPrl(all, SPRM.pFInTable);
    const ttp = lastPrl(all, SPRM.pFTtp);
    const innerTtp = lastPrl(all, SPRM.pFInnerTtp);
    const innerCell = lastPrl(all, SPRM.pFInnerTableCell);
    const fromItap = itap ? operand32(itap) : undefined;
    const depth = fromItap !== undefined && fromItap > 0
      ? fromItap
      : (inTable ? (operand8(inTable) ?? 0) : 0) !== 0 || (innerCell ? (operand8(innerCell) ?? 0) : 0) !== 0 ? 1 : 0;
    const breakBefore = lastPrl(all, SPRM.pFPageBreakBefore);
    const outline = lastPrl(all, SPRM.pOutLvl);
    return {
      istd,
      prls: all,
      depth,
      rowEnd: (ttp ? (operand8(ttp) ?? 0) : 0) !== 0 || (innerTtp ? (operand8(innerTtp) ?? 0) : 0) !== 0,
      pageBreakBefore: (breakBefore ? (operand8(breakBefore) ?? 0) : 0) !== 0,
      outlineLevel: outline ? operand8(outline) : undefined,
    };
  };

  const headingLevelOf = (props: ParaProps): number | undefined => {
    if (props.outlineLevel !== undefined) return props.outlineLevel >= 0 && props.outlineLevel <= 8 ? props.outlineLevel + 1 : undefined;
    return source.styles.headingLevel(props.istd);
  };

  /** The section whose last character is the end-of-section character at `cp`, if it is one. */
  const sectionEndingAt = (cp: number): number | undefined => {
    const index = source.sections.findIndex((section, at) => at < source.sections.length - 1 && section.cpLim - 1 === cp);
    return index < 0 ? undefined : index;
  };

  /** Walk the characters of one range of the text into a sink. */
  const walk = (from: number, to: number, sink: Sink): void => {
    let para: ParaBuilder | undefined;
    let table: TableBuilder | undefined;
    let run: { text: string; prls: readonly Prl[] } | undefined;
    const fields: Field[] = [];
    const textAllowed = () => fields.every((f) => f.phase === 'result');

    const content = () => {
      sink.items.push({ kind: 'content' });
      if (para && para.firstContent === undefined) para.firstContent = sink.items.length - 1;
      if (table && table.firstContent === undefined) table.firstContent = sink.items.length - 1;
    };
    const openParagraph = (fc: number) => {
      const props = paraPropsAt(fc);
      sink.items.push({ kind: 'paragraphStart', ...(props.pageBreakBefore ? { breakBefore: true } : {}) });
      para = { inlines: [], images: [], firstContent: undefined, props };
    };
    const flushRun = () => {
      if (run && run.text !== '') {
        content();
        para?.inlines.push({ kind: 'text', text: run.text, prls: run.prls });
      }
      run = undefined;
    };
    const closeTable = () => {
      if (!table) return;
      const closed = table;
      table = undefined;
      const number = sink.blocks.filter((block) => block.kind === 'table').length + 1;
      sink.blocks.push({
        kind: 'table', rows: closed.rows, ...(closed.firstContent !== undefined ? { firstContent: closed.firstContent } : {}),
        ...(closed.underHeading !== undefined ? { underHeading: closed.underHeading } : {}),
      });
      for (const { stub, row } of closed.images) {
        sink.blocks.push({
          kind: 'image', stub, tableRow: { table: number, row: row + 1 },
          ...(closed.underHeading !== undefined ? { underHeading: closed.underHeading } : {}),
        });
      }
    };
    const closeParagraph = (mark: number | undefined) => {
      const p = para;
      if (!p) return;
      flushRun();
      para = undefined;
      sink.items.push({ kind: 'paragraphEnd' });
      const words = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
      const under = sink.lastHeading !== undefined ? { underHeading: sink.lastHeading } : {};
      if (p.props.depth === 0) {
        closeTable();
        sink.blocks.push({
          kind: 'paragraph', props: p.props, inlines: p.inlines, images: p.images,
          ...(p.firstContent !== undefined ? { firstContent: p.firstContent } : {}), ...under,
        });
        if (headingLevelOf(p.props) !== undefined && words.trim() !== '') sink.lastHeading = words.trim();
        return;
      }
      // A paragraph of a table cell (2.4.3): a cell mark closes the cell, a TTP mark the row.
      if (!table) table = { rows: [], images: [], firstContent: undefined, underHeading: sink.lastHeading, row: undefined, cell: undefined };
      if (table.firstContent === undefined && p.firstContent !== undefined) table.firstContent = p.firstContent;
      if (!table.row) table.row = { cells: [] };
      if (!table.cell) table.cell = { paragraphs: [] };
      if (words.trim() !== '') {
        table.cell.paragraphs.push({
          props: p.props, inlines: p.inlines, ...(p.firstContent !== undefined ? { firstContent: p.firstContent } : {}),
        });
      }
      for (const stub of p.images) table.images.push({ stub, row: table.rows.length });
      const endsRow = mark === CELL_MARK && p.props.rowEnd;
      const endsCell = mark === CELL_MARK && !p.props.rowEnd;
      if (endsCell || endsRow) {
        table.row.cells.push({ paragraphs: table.cell.paragraphs });
        table.cell = undefined;
      }
      if (endsRow) {
        table.rows.push({ cells: table.row.cells });
        table.row = undefined;
      }
    };

    for (let cp = from; cp < to; cp++) {
      const found = source.pieces.at(cp, source.word);
      if (!found) break;
      const { code, offset } = found;
      const prls = source.chars.at(offset)?.prls ?? [];
      const special = prls.some((prl) => prl.sprm === SPRM.cFSpec && (operand8(prl) ?? 0) !== 0);
      const deleted = prls.some((prl) => prl.sprm === SPRM.cFRMarkDel && (operand8(prl) ?? 0) !== 0);
      if (!para) openParagraph(offset);

      if (code === SECTION_MARK) {
        // An end-of-section character that ends a section ends the paragraph too; any other one
        // is a manual page break inside the paragraph ([MS-DOC] 2.4.2 and 2.8.26).
        const section = sectionEndingAt(cp);
        if (section !== undefined) {
          // The paragraph's own content is marked before the section ends, so it stays on the
          // page it is on.
          flushRun();
          sink.items.push({ kind: 'sectionEnd', section });
          closeParagraph(code);
        } else {
          flushRun();
          sink.items.push({ kind: 'hard' });
        }
        continue;
      }
      if (code === PARAGRAPH_MARK || code === CELL_MARK) { closeParagraph(code); continue; }
      if (deleted) { flushRun(); continue; }

      if (special && code === FIELD_BEGIN) { flushRun(); fields.push({ instr: '', phase: 'instr' }); continue; }
      if (special && code === FIELD_SEPARATOR) {
        flushRun();
        const top = fields.at(-1);
        if (top) {
          top.phase = 'result';
          const kind = pageField(top.instr);
          if (kind && textAllowed()) {
            top.shown = { kind: 'field', field: kind, shown: '' };
            para?.inlines.push(top.shown);
          }
        }
        continue;
      }
      if (special && code === FIELD_END) { flushRun(); fields.pop(); continue; }
      if (special && code === PICTURE_CHAR) {
        flushRun();
        const location = lastPrl(prls, SPRM.cPicLocation);
        const position = location ? operand32(location) : undefined;
        if (position !== undefined && position < 0x7fffffff) {
          content();
          pictures.push(position);
          para?.images.push({ index: pictures.length - 1, item: sink.items.length - 1 });
        }
        continue;
      }
      if (special && (code === FOOTNOTE_CHAR || code === ANNOTATION_CHAR)) { hasNote = true; flushRun(); continue; }
      if (special && code === DRAWN_OBJECT) { flushRun(); continue; }

      const text = code === LINE_BREAK || code === COLUMN_BREAK ? '\n' : String.fromCharCode(code);
      const top = fields.at(-1);
      if (top && top.phase === 'instr') { top.instr += text; continue; }
      if (!textAllowed()) continue;
      if (top?.shown) { top.shown.shown += text; content(); continue; }
      if (run && run.prls !== prls) flushRun();
      if (!run) run = { text: '', prls };
      run.text += text;
    }
    closeParagraph(undefined);
    closeTable();
  };

  const read = (): void => {
    walk(0, source.ccpText, story);
    // The header document's stories ([MS-DOC] 2.3.3): the first six are the footnote and endnote
    // separators, then six for every section.
    const bounds = source.storyBounds;
    const stories = Math.max(0, bounds.length - 1);
    for (let index = 0; index < stories; index++) {
      const from = source.headerStart + bounds[index]!;
      const to = source.headerStart + bounds[index + 1]!;
      if (from >= to) continue;
      // A story's last character is the guard paragraph mark, which is not part of its contents.
      const last = source.pieces.at(to - 1, source.word);
      const end = last?.code === PARAGRAPH_MARK ? to - 1 : to;
      const slot = index < SEPARATOR_STORIES ? -1 : (index - SEPARATOR_STORIES) % STORY_SLOTS.length;
      const section = index < SEPARATOR_STORIES ? -1 : Math.floor((index - SEPARATOR_STORIES) / STORY_SLOTS.length);
      if (slot < 0 || section >= source.sections.length) continue;
      const name = STORY_SLOTS[slot]!;
      const sink: Sink = { blocks: [], items: [] };
      walk(from, end, sink);
      if (sink.blocks.length === 0) continue;
      bands.push({
        kind: name.endsWith('Header') ? 'header' : 'footer',
        variant: name.startsWith('even') ? 'even' : name.startsWith('first') ? 'first' : 'default',
        section,
        sink,
      });
    }
  };

  const marksOf = (at: Sink): { marks: (Mark | undefined)[]; itemToMark: number[] } => {
    const marks: (Mark | undefined)[] = [];
    const itemToMark: number[] = [];
    for (const item of at.items) {
      itemToMark.push(marks.length);
      if (item.kind === 'content') marks.push({ kind: 'content' });
      else if (item.kind === 'paragraphStart') marks.push(item.breakBefore ? { kind: 'before' } : undefined);
      else if (item.kind === 'paragraphEnd') marks.push({ kind: 'paragraphEnd' });
      else if (item.kind === 'hard') marks.push({ kind: 'hard' });
      else marks.push({ kind: 'sectionEnd', section: item.section });
    }
    return { marks, itemToMark };
  };

  return {
    read,
    /** `resolve` checks each picture's bytes; without it, pictures are left out. */
    finish(resolve?: PictureResolver): DocContent {
      const { marks, itemToMark } = marksOf(story);
      const pages = resolvePages(marks, source.sections.map((section) => section.breakKind));
      const placementOf = (firstContent: number | undefined, underHeading: string | undefined): Placement => {
        if (!pages.known) return underHeading !== undefined ? { underHeading } : {};
        const at = firstContent === undefined ? undefined : itemToMark[firstContent];
        return { page: at === undefined || pages.pageAt[at] === undefined ? 1 : pages.pageAt[at]! };
      };
      const plain = (): RunFormat => ({ bold: false, italic: false, underline: false });
      const formatOf = (istd: number, prls: readonly Prl[]): RunFormat => {
        const state: CharState = {};
        for (const prl of source.styles.chpxOf(istd)) applyChar(state, prl);
        const charStyle = lastPrl(prls, SPRM.cIstd);
        const charIstd = charStyle ? operand16(charStyle) : undefined;
        if (charIstd !== undefined) for (const prl of source.styles.chpxOf(charIstd)) applyChar(state, prl);
        for (const prl of prls) applyChar(state, prl);
        const font = state.font === undefined ? undefined : source.fonts[state.font];
        return {
          bold: state.bold ?? false,
          italic: state.italic ?? false,
          underline: state.underline ?? false,
          ...(font !== undefined ? { font } : {}),
          ...(state.size !== undefined && state.size > 0 ? { size: state.size / 2 } : {}),
          ...(state.colour !== undefined ? { colour: state.colour } : {}),
        };
      };
      const inlinesOf = (raw: RawParagraph): Inline[] => raw.inlines.map((inline) => (inline.kind === 'field'
        ? { kind: 'field', field: inline.field, shown: inline.shown }
        : { kind: 'text', text: inline.text, format: formatOf(raw.props.istd, inline.prls) }));
      const blockOf = (raw: RawBlock, band: boolean): Block[] => {
        const under = raw.underHeading;
        if (raw.kind === 'image') {
          const found = resolve?.(raw.stub.index);
          if (!found) return [];
          const placement: Placement = band ? {} : {
            ...placementOf(raw.stub.item, under), ...(raw.tableRow ? { tableRow: raw.tableRow } : {}),
          };
          const image: DocumentImage = {
            kind: 'image', bytes: found.bytes, mediaType: found.mediaType,
            ...(found.formatName !== undefined ? { formatName: found.formatName } : {}),
            displaySize: found.displaySize, placement,
          };
          return [image];
        }
        if (raw.kind === 'table') {
          const rows: TableRow[] = raw.rows.map((row) => ({
            cells: row.cells.map((cell) => ({
              inlines: cell.paragraphs.flatMap((p, k) => (k === 0
                ? inlinesOf(p)
                : [{ kind: 'text' as const, text: '\n', format: plain() }, ...inlinesOf(p)])),
            })),
          }));
          const block: Table = { kind: 'table', rows, placement: band ? {} : placementOf(raw.firstContent, under) };
          return [block];
        }
        const inlines = inlinesOf(raw);
        const placement = band ? {} : placementOf(raw.firstContent, under);
        const blocks: Block[] = [];
        // A paragraph with no words in it is no block, exactly as the Word reader leaves it out.
        const words = inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
        if (words.trim() !== '') {
          const level = headingLevelOf(raw.props);
          blocks.push(level !== undefined
            ? { kind: 'heading', level, inlines, placement }
            : { kind: 'paragraph', inlines, placement });
        }
        for (const stub of raw.images) {
          const found = resolve?.(stub.index);
          if (!found) continue;
          blocks.push({
            kind: 'image', bytes: found.bytes, mediaType: found.mediaType,
            ...(found.formatName !== undefined ? { formatName: found.formatName } : {}),
            displaySize: found.displaySize, placement: band ? {} : placementOf(stub.item, under),
          });
        }
        return blocks;
      };

      const storyBlocks = story.blocks.flatMap((raw) => blockOf(raw, false));
      // A section with no story of its own for a kind and variant uses the previous section's, so
      // an inherited header is never "added" (the Word reader's rule, [MS-DOC] 2.3.3).
      const headers: HeaderFooter[] = [];
      const footers: HeaderFooter[] = [];
      const inherited = new Map<string, Band>();
      source.sections.forEach((section, k) => {
        for (const band of bands) if (band.section === k) inherited.set(`${band.kind} ${band.variant}`, band);
        for (const kind of ['header', 'footer'] as const) {
          for (const variant of ['default', 'first', 'even'] as const) {
            if (variant === 'first' && !section.titlePage) continue;
            if (variant === 'even' && !source.facingPages) continue;
            const band = inherited.get(`${kind} ${variant}`);
            if (!band) continue;
            const blocks = band.sink.blocks.flatMap((raw) => blockOf(raw, true));
            const images = blocks.flatMap((b): DocumentImage[] => (b.kind === 'image' ? [b] : []));
            const lines = blocks.flatMap((b): Inline[][] => (b.kind === 'table'
              ? [[{ kind: 'text', text: tableText(b), format: plain() }]]
              : isTextBlock(b) ? [[...b.inlines]] : []));
            const inlines = lines.flatMap((line, at) => (at === 0
              ? line
              : [{ kind: 'text' as const, text: '\n', format: plain() }, ...line]));
            if (inlines.length === 0 && images.length === 0) continue;
            const page = pages.known ? pages.sectionFirstPage[k] : undefined;
            (kind === 'header' ? headers : footers).push({
              kind, section: k + 1, variant, inlines,
              ...(images.length ? { images } : {}),
              ...(page !== undefined ? { page } : {}),
            });
          }
        }
      });
      return {
        story: storyBlocks, headers, footers, sections: source.sections.map((s) => s.layout),
        pagesKnown: pages.known, pageCount: pages.count, hasNote, pictures,
      };
    },
  };
}

/** What a run's own properties set; the defaults stay undefined so nothing is invented. */
interface CharState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** The index in the font table (sprmCRgFtc0). */
  font?: number;
  /** Half-points (sprmCHps). */
  size?: number;
  colour?: string;
}

/** Apply one Prl to a run's formatting ([MS-DOC] 2.6.1). */
function applyChar(state: CharState, prl: Prl): void {
  const toggle = (key: 'bold' | 'italic') => {
    const value = operand8(prl);
    // A ToggleOperand: 0 off, 1 on, 0x80 the style's own value, 0x81 its opposite (2.9.327).
    if (value === 0) state[key] = false;
    else if (value === 1) state[key] = true;
    else if (value === 0x81) state[key] = !state[key];
  };
  switch (prl.sprm) {
    case SPRM.cFBold: toggle('bold'); break;
    case SPRM.cFItalic: toggle('italic'); break;
    case SPRM.cKul: { const value = operand8(prl); if (value !== undefined) state.underline = value !== 0; break; }
    case SPRM.cHps: { const value = operand16(prl); if (value !== undefined) state.size = value; break; }
    case SPRM.cRgFtc0: { const value = operand16Signed(prl); if (value !== undefined && value >= 0) state.font = value; break; }
    case SPRM.cIco: {
      const value = operand8(prl);
      if (value !== undefined && value < ICO.length) state.colour = ICO[value]!;
      break;
    }
    case SPRM.cCv: {
      if (prl.operand.length !== 4) break;
      const [red, green, blue, auto] = [prl.operand[0]!, prl.operand[1]!, prl.operand[2]!, prl.operand[3]!];
      // A COLORREF with fAuto set is the automatic colour (2.9.43).
      if (auto === 0xff) delete state.colour;
      else state.colour = `#${[red, green, blue].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
      break;
    }
    default: break;
  }
}

/**
 * Page numbers from the marks (the Word reader's rule):
 * - a hard break (a manual page break) always starts a page, even right after another boundary;
 * - the end of a section starts a page unless the section's break is continuous or a column
 *   break ([MS-DOC] 2.9.235 SBkcOperand);
 * - a page break before a paragraph starts a page unless the paragraph is already at the top of one.
 */
export function resolvePages(marks: readonly (Mark | undefined)[], breakKinds: readonly (number | undefined)[]): {
  known: boolean; count: number; pageAt: number[]; sectionFirstPage: number[];
} {
  let page = 1;
  let boundaries = 0;
  let atTop = true;
  let paragraphSince = false;
  const pageAt: number[] = [];
  const sectionFirstPage = [1];
  const boundary = () => { page++; boundaries++; atTop = true; paragraphSince = false; };
  marks.forEach((mark, k) => {
    if (mark?.kind === 'content') { atTop = false; pageAt[k] = page; }
    else if (mark?.kind === 'paragraphEnd') paragraphSince = true;
    else if (mark?.kind === 'hard') boundary();
    else if (mark?.kind === 'before') { if (paragraphSince) boundary(); }
    else if (mark?.kind === 'sectionEnd') {
      const kind = breakKinds[mark.section];
      if (kind === undefined || kind >= 2) boundary();
      sectionFirstPage[mark.section + 1] = page;
    }
  });
  return { known: boundaries > 0, count: page, pageAt, sectionFirstPage };
}
