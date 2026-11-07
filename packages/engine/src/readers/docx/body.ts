// The body of a Word document: its paragraphs, read from SAX events in one
// pass, never recursively (SPEC Stage 4 decisions 45, 46 and 52).
//
// What is read (decision 46):
// - Every element is walked into unless it is listed in SKIPPED, so text
//   inside hyperlinks, content controls (w:sdt), smart tags, simple fields,
//   inserted and moved-to text and custom XML is never lost.
// - Tracked changes read as if accepted: deleted and moved-from text is skipped.
// - mc:AlternateContent: only the first mc:Choice is read, never mc:Fallback.
// - Field codes (w:instrText) are never text; a field's result is. PAGE,
//   NUMPAGES and SECTIONPAGES become page fields, whose cached result is
//   shown but never compared (decision 56).
// - w:tab is a tab, a w:br with no type or textWrapping is a line break, a
//   w:noBreakHyphen is "-", a w:softHyphen is nothing.
// - Text boxes (w:txbxContent) are not read (decision 52).
//
// Pictures (Stage 6 Part G, SPEC decision 149): every a:blip of a w:drawing
// (r:embed, else r:link) and every VML v:imagedata (r:id or o:relid) outside a
// text box and outside mc:Fallback is a picture, with its display size: the
// drawing's wp:extent, or the width and height in the VML shape's style. Its
// bytes are fetched from the package by `finish`'s resolver (read.ts), never
// here. A picture follows the text of its paragraph in the story; a picture in
// a table cell follows its table and is located at its row.
//
// Tables (decision 54): a top-level w:tbl is one Table block, w:tr its rows,
// w:tc its cells. A cell's text is its paragraphs joined by line breaks. A
// row marked deleted (w:trPr > w:del) is dropped and a row marked inserted
// counts, as if accepted. A gridSpan cell is one cell; a vertical-merge
// continuation cell is empty. A table nested in a cell is read into that
// cell's text, in order (decision 55). Paragraphs in a table never become
// blocks of their own, and never set the heading above.
//
// Kinds of block: a paragraph whose outline level (its own or its style's)
// is 0 to 8, or whose style is a built-in "heading N", is a heading of that
// level. Otherwise a paragraph in a list (w:numPr, its own or its style's,
// with a w:numId other than 0) is a list item at w:ilvl. Anything else is a
// paragraph.
//
// Pages (decision 45) are worked out after the walk, from a list of marks
// left in document order: visible content, hard breaks, page-break-before,
// section ends and Word's last-laid-out page markers. See resolvePages.

import type { Block, DocumentImage, Inline, Placement, RunFormat, SectionLayout, TableCell, TableRow } from '../../model/document.ts';
import type { Size } from '../../model/file.ts';
import type { Tag, XmlHandlers } from './xml.ts';
import { MC, isW, toggle, wAttr } from './names.ts';
import { ParagraphPropsReader, headingLevel, paragraphProp, type Styles } from './styles.ts';
import type { Numbering } from './numbering.ts';
import { RunPropsReader, resolveFormat } from './format.ts';
import type { ThemeFonts } from './theme.ts';

/** Elements whose content is never read: deleted text, old versions of properties, text boxes, control properties. */
const SKIPPED = new Set([
  'del', 'moveFrom', 'delText', 'delInstrText',
  'pPrChange', 'rPrChange', 'sectPrChange', 'tblPrChange', 'tblGridChange', 'trPrChange', 'tcPrChange', 'numberingChange',
  'txbxContent', 'sdtPr', 'sdtEndPr',
]);

/** Fields whose result is a page number or total: they become page fields (decision 56). */
const PAGE_FIELDS: Readonly<Record<string, 'page' | 'pageCount'>> = { PAGE: 'page', NUMPAGES: 'pageCount', SECTIONPAGES: 'pageCount' };
const pageField = (instr: string) => PAGE_FIELDS[instr.trim().split(/\s+/)[0]?.toUpperCase() ?? ''];

/** Beyond any real page (22 in is 31,680 twips), so an absurd value is rejected, not kept (Stage 4 safety). */
const MAX_TWIPS = 1_000_000;
/** A bounded Word twip measurement: missing, non-numeric, negative or absurd values become undefined, never a crash. */
function boundedTwips(raw: string | undefined, min = 0): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && Number.isInteger(n) && n >= min && n <= MAX_TWIPS ? n : undefined;
}

const RELATIONSHIPS = new Set([
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  'http://purl.oclc.org/ooxml/officeDocument/relationships',
]);

/** A header or footer a section points to: w:headerReference or w:footerReference. */
export interface HeaderReference {
  readonly kind: 'header' | 'footer';
  readonly variant: 'default' | 'first' | 'even';
  readonly id: string;
}

/** One section's properties, in document order. */
export interface Section {
  readonly references: readonly HeaderReference[];
  /** w:titlePg: the first page has its own header and footer. */
  readonly titlePage: boolean;
  /** Page setup from w:pgSz and w:pgMar (Stage 6 Part H, decision 150). */
  readonly layout: SectionLayout;
}

type Mark =
  | { readonly kind: 'content' }
  /** The end of any paragraph, empty or not: what a page-break-before looks back to (decision 45). */
  | { readonly kind: 'paragraphEnd' }
  | { readonly kind: 'hard' }
  | { readonly kind: 'before' }
  | { readonly kind: 'rendered' }
  /** The end of section `section`; whether it starts a page depends on the next section's type. */
  | { readonly kind: 'sectionEnd'; readonly section: number };

/** A page field's inline, filled in while its cached result is read. */
interface ShownField { readonly kind: 'field'; readonly field: 'page' | 'pageCount'; shown: string }

interface Field { instr: string; phase: 'instr' | 'result'; shown?: ShownField }

/** A picture found while reading, before its bytes are fetched. */
interface PictureStub {
  /** The relationship id that holds its bytes, or its link (r:link). */
  readonly id: string;
  /** Display size in points; 0 by 0 when the file does not say. */
  readonly size: Size;
  /** Index in marks of the drawing it belongs to, for its page. */
  readonly mark: number;
}

/** What a picture's relationship gives: its bytes and media type (read.ts). Undefined drops the picture. */
export type PictureResolver = (id: string) => Pick<DocumentImage, 'bytes' | 'mediaType' | 'formatName'> | undefined;

interface ParagraphBuilder {
  readonly depth: number;
  images: PictureStub[];
  inlines: Inline[];
  props: ParagraphPropsReader;
  styleId?: string;
  /** Index in marks of the paragraph's first visible content. */
  firstContent?: number;
  /** A w:sectPr inside the paragraph's properties: the paragraph ends a section. */
  endsSection: boolean;
  /** Where the page-break-before mark sits, so it can be set once the properties are known. */
  readonly beforeAt: number;
}

export interface BodyResult {
  readonly story: Block[];
  /** True when the document has any page boundary, so pages are known (decision 42). */
  readonly pagesKnown: boolean;
  /** The number of pages counted (decision 45). */
  readonly pageCount: number;
  /** Every section, in order; the last is the body's own w:sectPr. */
  readonly sections: readonly Section[];
  /** The page each section starts on, when pages are known. */
  readonly sectionFirstPage: readonly number[];
  /** A text box with text in it, which is never compared (decisions 52 and 64). */
  readonly hasTextBox: boolean;
}

const DRAWINGML = new Set(['http://schemas.openxmlformats.org/drawingml/2006/main', 'http://purl.oclc.org/ooxml/drawingml/main']);
const WORD_DRAWING = new Set([
  'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing',
]);
const VML = 'urn:schemas-microsoft-com:vml';
const OFFICE = 'urn:schemas-microsoft-com:office:office';
/** English Metric Units per point (DrawingML sizes). */
const EMU_PER_POINT = 12700;

/** A relationship attribute's value (r:embed, r:link, r:id). */
const relAttr = (tag: Tag, local: string) => Object.values(tag.attributes).find((a) => a.local === local && RELATIONSHIPS.has(a.uri))?.value;

/** Points per unit of a VML style length. */
const VML_UNITS: Readonly<Record<string, number>> = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, pc: 12, px: 0.75, '': 0.75 };

/** The width and height in a VML style ("width:225pt;height:140.25pt"), in points. */
export function vmlSize(style: string | undefined): Size | undefined {
  if (!style) return undefined;
  const get = (name: string) => {
    const m = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([0-9.]+)\\s*([a-z]*)`, 'i').exec(style);
    const unit = m && VML_UNITS[m[2]!.toLowerCase()];
    return m && unit !== undefined && unit !== null ? Number(m[1]) * unit : undefined;
  };
  const width = get('width');
  const height = get('height');
  return width !== undefined && height !== undefined && Number.isFinite(width) && Number.isFinite(height) ? { width, height } : undefined;
}

const NO_SIZE: Size = { width: 0, height: 0 };

type Kind =
  | { readonly kind: 'paragraph' }
  | { readonly kind: 'heading'; readonly level: number }
  | { readonly kind: 'listItem'; readonly ordered: boolean; readonly level: number };

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };
const LINE_BREAK: Inline = { kind: 'text', text: '\n', format: PLAIN };

interface CellBuilder { paragraphs: Inline[][]; continuation: boolean }
interface RowBuilder { cells: TableCell[]; deleted: boolean; images: PictureStub[] }
interface TableBuilder {
  readonly depth: number;
  rows: TableRow[];
  /** Pictures in the cells, with the row they are in (counted from 1). */
  images: { stub: PictureStub; row: number }[];
  /** Tables nested in a cell of this one, open right now. */
  nested: number;
  row?: RowBuilder;
  cell?: CellBuilder;
}

type Pending =
  | { kind: Kind; inlines: Inline[]; firstContent: number | undefined; underHeading?: string }
  | { kind: { readonly kind: 'table' }; rows: TableRow[]; firstContent: number | undefined; underHeading?: string }
  | { kind: { readonly kind: 'image' }; stub: PictureStub; tableRow?: { table: number; row: number }; underHeading?: string };

/** Reads w:body. Hand `handlers` to parsePart, then call `finish`. */
export function bodyReader(styles: Styles, numbering: Numbering, theme: ThemeFonts = {}): { handlers: XmlHandlers; finish(resolve?: PictureResolver): BodyResult } {
  const marks: (Mark | undefined)[] = [];
  const blocks: Pending[] = [];
  let table: (TableBuilder & { firstContent?: number; underHeading?: string }) | undefined;
  let inTrPr = 0;
  let inTcPr = 0;
  const sectionTypes: string[] = [];
  const sections: Section[] = [];
  let references: HeaderReference[] = [];
  let titlePage = false;
  let lastHeading: string | undefined;

  let skip = 0;
  let hasTextBox = false;
  /** Tables pushed so far: a picture in a cell is in "Table N". */
  let tableCount = 0;
  /** The open drawing's display size (wp:extent) and the open VML shape's (its style). */
  let drawingSize: Size | undefined;
  let vmlShapeSize: Size | undefined;
  let drawingMark = -1;
  const addPicture = (id: string | undefined, size: Size | undefined) => {
    if (!id || !paragraph) return;
    paragraph.images.push({ id, size: size ?? NO_SIZE, mark: drawingMark >= 0 ? drawingMark : marks.length - 1 });
  };
  /** Depth of the text box being skipped, and whether its w:t is open: only to notice that it has text. */
  let textBox = 0;
  let inBoxText = false;
  const alternates: { taken: boolean }[] = [];
  const fields: Field[] = [];
  let paragraph: ParagraphBuilder | undefined;
  let inPPr = 0;
  let inSectPr = 0;
  let sectionType: string | undefined;
  let sectWidth: number | undefined;
  let sectHeight: number | undefined;
  let sectOrient: 'portrait' | 'landscape' | undefined;
  let marginTop: number | undefined;
  let marginRight: number | undefined;
  let marginBottom: number | undefined;
  let marginLeft: number | undefined;
  let run: RunPropsReader | undefined;
  let inRPr = 0;
  let format: RunFormat | undefined;
  let inText = false;
  let inInstr = false;
  let text = '';

  const textAllowed = () => fields.every((f) => f.phase === 'result');
  /** A field's result starts: a page field becomes an inline whose shown text is its cached result. */
  const startResult = (f: Field) => {
    f.phase = 'result';
    const kind = pageField(f.instr);
    if (!kind || !paragraph || !textAllowed()) return;
    f.shown = { kind: 'field', field: kind, shown: '' };
    paragraph.inlines.push(f.shown);
  };
  const content = () => {
    marks.push({ kind: 'content' });
    if (paragraph && paragraph.firstContent === undefined) paragraph.firstContent = marks.length - 1;
    if (table && table.firstContent === undefined) table.firstContent = marks.length - 1;
  };
  /** The current run's format, worked out once per run from its properties and the paragraph's style. */
  const currentFormat = (): RunFormat => (format ??= resolveFormat(styles, paragraph?.styleId, run?.result() ?? {}, theme));
  const addText = (value: string) => {
    if (!paragraph || value === '' || !textAllowed()) return;
    const shown = fields.at(-1)?.shown ?? fields.find((x) => x.shown)?.shown;
    if (shown) { shown.shown += value; content(); return; }
    const f = currentFormat();
    const last = paragraph.inlines.at(-1);
    if (last?.kind === 'text' && sameFormat(last.format, f)) paragraph.inlines[paragraph.inlines.length - 1] = { ...last, text: last.text + value };
    else paragraph.inlines.push({ kind: 'text', text: value, format: f });
    content();
  };

  const handlers: XmlHandlers = {
    open(tag: Tag, depth: number) {
      if (skip) {
        skip++;
        if (textBox && isW(tag) && tag.local === 't') inBoxText = true;
        return;
      }
      if (tag.uri === MC) {
        if (tag.local === 'AlternateContent') alternates.push({ taken: false });
        else if (tag.local === 'Choice') {
          const top = alternates.at(-1);
          if (!top || top.taken) skip = 1;
          else top.taken = true;
        } else if (tag.local === 'Fallback') skip = 1;
        return;
      }
      // Pictures (decision 149): never inside a text box or mc:Fallback, which are skipped above.
      if (WORD_DRAWING.has(tag.uri) && tag.local === 'extent') {
        const plain = (local: string) => Number(Object.values(tag.attributes).find((a) => a.local === local && a.uri === '')?.value);
        const cx = plain('cx');
        const cy = plain('cy');
        if (Number.isFinite(cx) && Number.isFinite(cy) && cx >= 0 && cy >= 0) drawingSize = { width: cx / EMU_PER_POINT, height: cy / EMU_PER_POINT };
        return;
      }
      if (DRAWINGML.has(tag.uri) && tag.local === 'blip') { addPicture(relAttr(tag, 'embed') ?? relAttr(tag, 'link'), drawingSize); return; }
      if (tag.uri === VML) {
        if (tag.local === 'imagedata') {
          addPicture(relAttr(tag, 'id') ?? Object.values(tag.attributes).find((a) => a.local === 'relid' && a.uri === OFFICE)?.value, vmlShapeSize);
        } else {
          const size = vmlSize(Object.values(tag.attributes).find((a) => a.local === 'style' && a.uri === '')?.value);
          if (size) vmlShapeSize = size;
        }
        return;
      }
      if (!isW(tag)) return;
      const name = tag.local;
      // Row properties: a row marked deleted is dropped (read as accepted).
      if (inTrPr) {
        if (name === 'del' && table?.row) table.row.deleted = true;
        skip = 1;
        return;
      }
      if (inTcPr) {
        if (name === 'vMerge' && table?.cell && (wAttr(tag, 'val') ?? 'continue') === 'continue') table.cell.continuation = true;
        if (SKIPPED.has(name)) skip = 1;
        return;
      }
      if (SKIPPED.has(name)) {
        skip = 1;
        if (name === 'txbxContent') textBox = depth;
        return;
      }

      // Tables: only the top level has rows and cells; a nested table's text joins the open cell.
      if (name === 'tbl') {
        if (table) table.nested++;
        else table = { depth, rows: [], images: [], nested: 0, ...(lastHeading !== undefined ? { underHeading: lastHeading } : {}) };
        return;
      }
      if (table && table.nested === 0) {
        if (name === 'tr') { table.row = { cells: [], deleted: false, images: [] }; return; }
        if (name === 'trPr' && table.row) { inTrPr = depth; return; }
        if (name === 'tc' && table.row) { table.cell = { paragraphs: [], continuation: false }; return; }
        if (name === 'tcPr' && table.cell) { inTcPr = depth; return; }
      }

      // Section properties: in a paragraph's properties (that paragraph ends a section) or at the end of the body.
      if (name === 'sectPr') {
        inSectPr = depth; sectionType = undefined; references = []; titlePage = false;
        sectWidth = undefined; sectHeight = undefined; sectOrient = undefined;
        marginTop = undefined; marginRight = undefined; marginBottom = undefined; marginLeft = undefined;
        return;
      }
      if (inSectPr) {
        if (name === 'type') sectionType = wAttr(tag, 'val');
        else if (name === 'titlePg') titlePage = toggle(tag);
        else if (name === 'headerReference' || name === 'footerReference') {
          const type = wAttr(tag, 'type') ?? 'default';
          const id = Object.values(tag.attributes).find((a) => a.local === 'id' && RELATIONSHIPS.has(a.uri))?.value;
          if (id && (type === 'default' || type === 'first' || type === 'even')) {
            references.push({ kind: name === 'headerReference' ? 'header' : 'footer', variant: type, id });
          }
        } else if (name === 'pgSz') {
          sectWidth = boundedTwips(wAttr(tag, 'w'), 1);
          sectHeight = boundedTwips(wAttr(tag, 'h'), 1);
          const orient = wAttr(tag, 'orient');
          sectOrient = orient === 'portrait' || orient === 'landscape' ? orient : undefined;
        } else if (name === 'pgMar') {
          marginTop = boundedTwips(wAttr(tag, 'top'));
          marginRight = boundedTwips(wAttr(tag, 'right'));
          marginBottom = boundedTwips(wAttr(tag, 'bottom'));
          marginLeft = boundedTwips(wAttr(tag, 'left'));
        }
        return;
      }

      if (name === 'p') {
        paragraph = { depth, images: [], inlines: [], props: new ParagraphPropsReader(), endsSection: false, beforeAt: marks.length };
        marks.push(undefined); // page-break-before, set at the paragraph's end
        return;
      }
      if (name === 'pPr' && paragraph && !inPPr) { inPPr = depth; return; }
      if (inPPr) {
        if (name === 'rPr') { skip = 1; return; } // the paragraph mark's own formatting
        if (name === 'pStyle' && paragraph) {
          const id = wAttr(tag, 'val');
          if (id !== undefined) paragraph.styleId = id;
        }
        paragraph?.props.open(tag);
        return;
      }

      if (name === 'r') { run = new RunPropsReader(); format = undefined; return; }
      if (name === 'rPr' && run && !inRPr) { inRPr = depth; return; }
      if (inRPr) { run?.open(tag); return; }

      switch (name) {
        case 't': inText = true; text = ''; break;
        case 'instrText': inInstr = true; break;
        case 'tab': addText('\t'); break;
        case 'noBreakHyphen': addText('-'); break;
        case 'softHyphen': break;
        case 'cr': addText('\n'); break;
        case 'sym': {
          const code = parseInt(wAttr(tag, 'char') ?? '', 16);
          if (Number.isInteger(code)) addText(String.fromCodePoint(code));
          break;
        }
        case 'br': {
          const type = wAttr(tag, 'type');
          if (type === 'page') marks.push({ kind: 'hard' });
          else if (textAllowed()) addText('\n'); // textWrapping, no type, and column breaks
          break;
        }
        case 'lastRenderedPageBreak': marks.push({ kind: 'rendered' }); break;
        case 'drawing': case 'pict': case 'object':
          content();
          drawingMark = marks.length - 1;
          drawingSize = undefined;
          vmlShapeSize = undefined;
          break;
        case 'fldSimple': {
          const f: Field = { instr: wAttr(tag, 'instr') ?? '', phase: 'instr' };
          fields.push(f);
          startResult(f);
          break;
        }
        case 'fldChar': {
          const type = wAttr(tag, 'fldCharType');
          if (type === 'begin') fields.push({ instr: '', phase: 'instr' });
          else if (type === 'separate') { const top = fields.at(-1); if (top) startResult(top); }
          else if (type === 'end') fields.pop();
          break;
        }
        default: break; // Wrappers and anything unknown: walked into.
      }
    },
    close(tag: Tag, depth: number) {
      if (skip) {
        skip--;
        inBoxText = false;
        if (textBox === depth) textBox = 0;
        return;
      }
      if (tag.uri === MC) {
        if (tag.local === 'AlternateContent') alternates.pop();
        return;
      }
      if (!isW(tag)) return;
      const name = tag.local;
      if (inTrPr === depth) { inTrPr = 0; return; }
      if (inTcPr === depth) { inTcPr = 0; return; }
      if (table && name === 'tbl') {
        if (table.nested > 0) { table.nested--; return; }
        const t = table;
        table = undefined;
        if (t.rows.length) {
          tableCount++;
          blocks.push({ kind: { kind: 'table' }, rows: t.rows, firstContent: t.firstContent, ...(t.underHeading !== undefined ? { underHeading: t.underHeading } : {}) });
          for (const { stub, row } of t.images) {
            blocks.push({ kind: { kind: 'image' }, stub, tableRow: { table: tableCount, row }, ...(t.underHeading !== undefined ? { underHeading: t.underHeading } : {}) });
          }
        }
        return;
      }
      if (table && table.nested === 0) {
        if (name === 'tc' && table.cell && table.row) {
          const c = table.cell;
          delete table.cell;
          const inlines = c.continuation ? [] : c.paragraphs.flatMap((p, k) => (k === 0 ? p : [LINE_BREAK, ...p]));
          table.row.cells.push({ inlines });
          return;
        }
        if (name === 'tr' && table.row) {
          const r = table.row;
          delete table.row;
          if (!r.deleted) {
            table.rows.push({ cells: r.cells });
            for (const stub of r.images) table.images.push({ stub, row: table.rows.length });
          }
          return;
        }
      }
      if (inSectPr === depth && name === 'sectPr') {
        inSectPr = 0;
        sectionTypes.push(sectionType ?? 'nextPage');
        sections.push({ references, titlePage, layout: {
          width: sectWidth, height: sectHeight, orient: sectOrient,
          marginTop, marginRight, marginBottom, marginLeft,
        } });
        if (paragraph && inPPr) paragraph.endsSection = true;
        return;
      }
      if (inSectPr) return;
      if (inPPr === depth) { inPPr = 0; return; }
      if (inPPr) return;
      if (inRPr === depth) { inRPr = 0; format = undefined; return; }
      if (inRPr) return;
      if (name === 'r') { run = undefined; format = undefined; return; }
      if (name === 'drawing' || name === 'pict' || name === 'object') { drawingMark = -1; drawingSize = undefined; vmlShapeSize = undefined; return; }
      if (name === 't' && inText) { inText = false; addText(text); return; }
      if (name === 'instrText') { inInstr = false; return; }
      if (name === 'fldSimple') { fields.pop(); return; }
      if (name === 'p' && paragraph && paragraph.depth === depth) {
        const p = paragraph;
        paragraph = undefined;
        const own = p.props.props();
        if (paragraphProp(styles, own, p.styleId, 'pageBreakBefore')) marks[p.beforeAt] = { kind: 'before' };
        marks.push({ kind: 'paragraphEnd' });
        if (p.endsSection) marks.push({ kind: 'sectionEnd', section: sectionTypes.length - 1 });
        const words = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
        const under = lastHeading !== undefined ? { underHeading: lastHeading } : {};
        const pictures = () => { for (const stub of p.images) blocks.push({ kind: { kind: 'image' }, stub, ...under }); };
        if (table) {
          // A cell's paragraph, at any depth of nesting, joins the open top-level cell.
          table.row?.images.push(...p.images);
          if (words.trim() !== '') table.cell?.paragraphs.push(p.inlines);
          return;
        }
        if (words.trim() === '') { pictures(); return; }
        const level = headingLevel(styles, own, p.styleId);
        const numId = paragraphProp(styles, own, p.styleId, 'numId');
        const listLevel = paragraphProp(styles, own, p.styleId, 'listLevel') ?? 0;
        const kind: Kind = level !== undefined ? { kind: 'heading', level }
          : numId !== undefined && numId !== '0' ? { kind: 'listItem', ordered: numbering.ordered(numId, listLevel), level: listLevel }
          : { kind: 'paragraph' };
        blocks.push({
          kind,
          inlines: p.inlines,
          firstContent: p.firstContent,
          ...(lastHeading !== undefined ? { underHeading: lastHeading } : {}),
        });
        pictures();
        if (level !== undefined) lastHeading = words.trim();
      }
    },
    text(value: string) {
      if (inBoxText && value.trim()) hasTextBox = true;
      if (skip) return;
      if (inText) text += value;
      else if (inInstr && !inPPr) { const top = fields.at(-1); if (top && top.phase === 'instr') top.instr += value; }
    },
  };

  return {
    handlers,
    /** `resolve` fetches each picture's bytes; without it, pictures are left out. */
    finish(resolve?: PictureResolver) {
      const pages = resolvePages(marks, sectionTypes);
      const story: Block[] = blocks.flatMap((b): Block[] => {
        const first = 'stub' in b ? b.stub.mark : b.firstContent;
        const placement: Placement = pages.known
          ? { page: first === undefined || first < 0 ? 1 : pages.pageAt[first] ?? 1 }
          : b.underHeading !== undefined ? { underHeading: b.underHeading } : {};
        if ('stub' in b) {
          const found = resolve?.(b.stub.id);
          if (!found) return [];
          return [{ kind: 'image', ...found, displaySize: b.stub.size, placement: { ...placement, ...(b.tableRow ? { tableRow: b.tableRow } : {}) } }];
        }
        return ['rows' in b ? { kind: 'table', rows: b.rows, placement } : { ...b.kind, inlines: b.inlines, placement }];
      });
      return { story, pagesKnown: pages.known, pageCount: pages.count, sections, sectionFirstPage: pages.sectionFirstPage, hasTextBox };
    },
  };
}

/** Section types that start the section on a new page. */
const NEW_PAGE = new Set(['nextPage', 'evenPage', 'oddPage']);

/**
 * Page numbers from the marks (decision 45).
 * - A hard break always starts a page, even right after another boundary: a blank page is real.
 * - The end of a section starts a page when the next section starts on a new
 *   page. The body's final section has no next section, so it is never a break.
 * - Page-break-before starts a page unless the paragraph is already at the top
 *   of one: at the start of the document, or right after another boundary
 *   with no paragraph at all between, not even an empty one. An empty
 *   paragraph sits at the top of the page, so a page-break-before after it
 *   starts a new page. This includes the rest of the paragraph that holds a
 *   hard break.
 * - Word's last-laid-out marker starts a page unless it follows another
 *   boundary with no visible content between: then it is that same boundary.
 *   Before any content it is the first page, already counted.
 */
export function resolvePages(marks: readonly (Mark | undefined)[], sectionTypes: readonly string[]): {
  known: boolean; count: number; pageAt: number[]; sectionFirstPage: number[];
} {
  let page = 1;
  let boundaries = 0;
  let atTop = true; // no visible content since the last boundary or the start
  let paragraphSince = false; // a paragraph ended since the last boundary or the start
  const pageAt: number[] = [];
  const sectionFirstPage = [1];
  const boundary = () => { page++; boundaries++; atTop = true; paragraphSince = false; };
  marks.forEach((mark, k) => {
    if (mark?.kind === 'content') { atTop = false; pageAt[k] = page; }
    else if (mark?.kind === 'paragraphEnd') paragraphSince = true;
    else if (mark?.kind === 'hard') boundary();
    else if (mark?.kind === 'sectionEnd') {
      if (NEW_PAGE.has(sectionTypes[mark.section + 1] ?? 'continuous')) boundary();
      sectionFirstPage[mark.section + 1] = page;
    }
    else if (mark?.kind === 'before') { if (paragraphSince) boundary(); }
    else if (mark?.kind === 'rendered') { if (!atTop) boundary(); }
  });
  return { known: boundaries > 0, count: page, pageAt, sectionFirstPage };
}

const sameFormat = (a: RunFormat, b: RunFormat) =>
  a.bold === b.bold && a.italic === b.italic && a.underline === b.underline
  && a.font === b.font && a.size === b.size && a.colour === b.colour;
