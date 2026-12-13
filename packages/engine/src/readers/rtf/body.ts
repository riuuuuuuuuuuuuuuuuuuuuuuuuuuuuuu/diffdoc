// The content of an RTF file: its story, its headers and footers, its sections, its properties
// and its page count, read from the lexer's tokens in one pass and never recursively (Stage 13
// Part D; docs/STAGE13_PLAN.md section 3.2, section 5 and Part D).
//
// What is read:
// - the text of the body, with the character format of each run (bold, italic, underline, font,
//   size, colour) and the paragraph's style, heading level and list;
// - the tables (`\trowd`, `\cellxN`, `\cell`, `\row`), whose cells are their paragraphs;
// - the headers and the footers (`\header`, `\headerl`, `\headerr`, `\headerf` and the footer
//   ones), kept APART from the body (13.6, Option A), each with its section and its variant;
// - the pictures (`\pict` with `\pngblip` or `\jpegblip`, or any other kind, which is compared by
//   its bytes only, as the Word reader does), whose bytes are never text;
// - the properties of `\info` (the title and the author), and the page layout of the document and
//   of each section (`\paperw`, `\paperh`, `\landscape`, `\margl` and the rest).
//
// What is never read: `\object` and `\objdata`, a `\password` group (a password hash, with or
// without the star), a field's code (`\fldinst`), a bookmark, a revision table, a shape's
// properties, the text of a list marker and every `{\*\...}` group this reader does not know. A
// footnote, a comment and a text box are never compared, and the result says the file has one.
// Nothing in the file is ever run.
//
// The reader keeps its own stack of groups (it never recurses), decodes every byte through the
// code page the file declares, and refuses a file whose groups are not balanced.

import type { Block, DocumentImage, HeaderFooter, Inline, Placement, SectionLayout, Table, TableRow } from '../../model/document.ts';
import type { Size } from '../../model/file.ts';
import { tableText } from '../../compare/tables.ts';
import { isTextBlock } from '../../compare/text.ts';
import { RtfLexer } from './lexer.ts';
import { decoderFor, type Charset, type Decoder } from './codePages.ts';
import { DESTINATIONS, NOTICED, type Mode } from './destinations.ts';
import { Declarations, sameCharProps, type CharProps, type ParaProps } from './declarations.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';

/** How many groups may be open at once; the front desk's scan checks this before the body is read. */
const MAX_DEPTH = LIMITS.rtfMaxDepth;
/** The largest `\ucN` skip count kept: an absurd count would swallow the rest of the file. */
const MAX_UC = 255;
/** Fields whose result is a page number or a page total: they become page fields (the Word reader's rule). */
const PAGE_FIELDS: Readonly<Record<string, 'page' | 'pageCount'>> = { PAGE: 'page', NUMPAGES: 'pageCount', SECTIONPAGES: 'pageCount' };

/** A run as the reader saw it; its format is worked out when the whole file has been read. */
type RawInline =
  | { readonly kind: 'text'; readonly text: string; readonly props: CharProps }
  | { readonly kind: 'field'; readonly field: 'page' | 'pageCount'; readonly shown: string };

/** A picture found while reading, before its bytes are checked (read.ts). */
interface PictureStub {
  /** Index in the reader's pictures. */
  readonly index: number;
  /** Display size in points; 0 by 0 when the file does not say. */
  readonly size: Size;
  /** Index in the sink's items of the content that stands for it, for its page. */
  readonly item: number;
}

/** A picture's bytes as the file holds them, and what the file says it is. */
export interface PictureData {
  readonly bytes: Uint8Array;
  readonly declared: string | undefined;
}

interface RawParagraph { readonly props: ParaProps; readonly inlines: readonly RawInline[] }
interface RawCell { readonly paragraphs: readonly RawParagraph[] }
interface RawRow { readonly cells: readonly RawCell[]; readonly images: readonly PictureStub[] }

type RawBlock =
  | { readonly kind: 'paragraph'; readonly props: ParaProps; readonly inlines: readonly RawInline[]; readonly firstContent?: number; readonly underHeading?: string }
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

/** One section's own page setup; what it does not say comes from the document. */
interface SectionState {
  width: number | undefined;
  height: number | undefined;
  landscape: boolean | undefined;
  marginLeft: number | undefined;
  marginRight: number | undefined;
  marginTop: number | undefined;
  marginBottom: number | undefined;
  /** `\sbkpage` (the default), `\sbkcol`, `\sbknone`, `\sbkeven` or `\sbkodd`. */
  breakKind: 'page' | 'column' | 'none' | 'even' | 'odd';
  /** `\titlepg`: the first page of the section has its own header and footer. */
  titlePage: boolean;
  readonly bands: Band[];
}

interface ParagraphBuilder {
  readonly sink: Sink;
  readonly inlines: RawInline[];
  readonly images: PictureStub[];
  /** Index in the sink's items of the paragraph's start, patched when it closes. */
  readonly start: number;
  firstContent: number | undefined;
  /** A list marker (`\pntext`, `\listtext`) was read for this paragraph. */
  legacy: { readonly level: number; readonly ordered: boolean } | undefined;
}

interface RowBuilder { readonly cells: RawCell[]; readonly images: PictureStub[]; expected: number | undefined }
interface CellBuilder { readonly paragraphs: RawParagraph[] }
interface TableBuilder {
  readonly sink: Sink;
  readonly rows: RawRow[];
  readonly images: { readonly stub: PictureStub; readonly row: number }[];
  nested: number;
  firstContent: number | undefined;
  readonly underHeading: string | undefined;
  row: RowBuilder | undefined;
  cell: CellBuilder | undefined;
}

type FrameChar = { bold: boolean | undefined; italic: boolean | undefined; underline: boolean | undefined; font: number | undefined; size: number | undefined; colour: number | undefined };
type FramePara = { style: number | undefined; outlineLevel: number | undefined; listId: number | undefined; listLevel: number | undefined; legacy: { level: number; ordered: boolean } | undefined; pageBreakBefore: boolean | undefined; inTable: boolean | undefined; tableDepth: number | undefined };

/** One group: the formatting in effect inside it, and what the group is. */
interface Frame {
  char: FrameChar;
  para: FramePara;
  uc: number;
  mode: Mode;
  /** Nothing has been read in this group yet. */
  pending: boolean;
  /** The group began with `\*`: an ignorable destination. */
  ignorable: boolean;
  destination: string | undefined;
  property: string | undefined;
  band: Band | undefined;
  sinkBefore: Sink | undefined;
  picture: PictureBuilder | undefined;
  /** The text collected in a declaration: a property's value, a font's or a style's name. */
  value: string;
  /** The index of the font or the style being declared. */
  index: number | undefined;
  basedOn: number | undefined;
  /** The colour being declared in `\colortbl`. */
  red: number | undefined;
  green: number | undefined;
  blue: number | undefined;
  /** The declaration's name has ended at its `;`. */
  done: boolean;
}

interface PictureBuilder {
  readonly data: number[];
  declared: string | undefined;
  goalWidth: number | undefined;
  goalHeight: number | undefined;
  width: number | undefined;
  height: number | undefined;
  scaleX: number | undefined;
  scaleY: number | undefined;
  nibble: number | undefined;
  readonly item: number;
  readonly sink: Sink;
}

interface Field {
  instr: string;
  phase: 'instr' | 'result';
  shown: { kind: 'field'; field: 'page' | 'pageCount'; shown: string } | undefined;
}

/** What a picture's index gives: its bytes and media type (read.ts). Undefined drops the picture. */
export type PictureResolver = (index: number) => Pick<DocumentImage, 'bytes' | 'mediaType' | 'formatName'> | undefined;

export interface RtfContent {
  readonly story: Block[];
  readonly headers: HeaderFooter[];
  readonly footers: HeaderFooter[];
  /** Every section, in order, with its page layout. */
  readonly sections: readonly SectionLayout[];
  /** True when the document has any page boundary, so pages are known. */
  readonly pagesKnown: boolean;
  /** The number of pages counted. */
  readonly pageCount: number;
  /** What `\info`'s `\nofpages` says, when it says it. */
  readonly storedPages?: number;
  readonly properties: Record<string, string>;
  /** A footnote, a comment or a text box with text in it, which is never compared. */
  readonly hasNote: boolean;
  /** Every picture's bytes, by index. */
  readonly pictures: readonly PictureData[];
}

/** What the reader did with a destination: its text is kept, it is skipped, or it is a declaration. */
export type DestinationAction = 'kept' | 'skipped' | 'read';

const emptyChar = (): FrameChar => ({ bold: undefined, italic: undefined, underline: undefined, font: undefined, size: undefined, colour: undefined });
const emptyPara = (): FramePara => ({ style: undefined, outlineLevel: undefined, listId: undefined, listLevel: undefined, legacy: undefined, pageBreakBefore: undefined, inTable: undefined, tableDepth: undefined });

const newSection = (): SectionState => ({
  width: undefined, height: undefined, landscape: undefined,
  marginLeft: undefined, marginRight: undefined, marginTop: undefined, marginBottom: undefined,
  breakKind: 'page', titlePage: false, bands: [],
});

const isHex = (b: number) => (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66);
const hexValue = (b: number) => (b <= 0x39 ? b - 0x30 : (b & 0x0f) + 9);

/** The text a control symbol stands for, or undefined when it stands for nothing. */
function symbolText(byte: number): string | undefined {
  switch (byte) {
    case 0x5c: return '\\';
    case 0x7b: return '{';
    case 0x7d: return '}';
    case 0x7e: return '\u00a0'; // a non-breaking space
    case 0x5f: return '-'; // a non-breaking hyphen
    default: return undefined; // `\*`, `\-` (an optional hyphen), `\:` and anything unknown
  }
}

/** The text a control word stands for, or undefined when it stands for nothing. */
const WORD_TEXT: Readonly<Record<string, string>> = {
  tab: '\t',
  line: '\n',
  emdash: '\u2014',
  endash: '\u2013',
  emspace: '\u2003',
  enspace: '\u2002',
  qmspace: '\u2005',
  bullet: '\u2022',
  lquote: '\u2018',
  rquote: '\u2019',
  ldblquote: '\u201c',
  rdblquote: '\u201d',
};

/** Whether the text of this mode is the document's text (the body, a band, a field's result). */
const readsText = (mode: Mode) => mode === 'text' || mode === 'band';

/** Reads the tokens of one RTF file. Call `read` once, then `finish`. */
export function rtfReader(onDestination?: (name: string, action: DestinationAction) => void): {
  read(bytes: Uint8Array): void;
  finish(resolve?: PictureResolver): RtfContent;
} {
  const declarations = new Declarations();
  const story: Sink = { blocks: [], items: [] };
  const sections: SectionState[] = [newSection()];
  const document = {
    width: undefined as number | undefined, height: undefined as number | undefined, landscape: undefined as boolean | undefined,
    marginLeft: undefined as number | undefined, marginRight: undefined as number | undefined,
    marginTop: undefined as number | undefined, marginBottom: undefined as number | undefined,
  };
  const properties: Record<string, string> = {};
  const pictures: PictureData[] = [];
  const fields: Field[] = [];
  const listState = { listId: undefined as number | undefined, level: -1, format: undefined as number | undefined };
  let overrides = 0;
  let storedPages: number | undefined;
  let hasNote = false;
  let facingPages = false;
  let sink = story;
  let table: TableBuilder | undefined;
  let tableCount = 0;
  let paragraph: ParagraphBuilder | undefined;
  let documentCodePage: number | undefined;
  let documentCharset: Charset | undefined;
  let decoder: Decoder = decoderFor(undefined, undefined);
  let pending: number[] = [];
  let out = '';
  let ucSkip = 0;
  let highSurrogate: number | undefined;
  let sealed = false;

  const frames: Frame[] = [{
    char: emptyChar(), para: emptyPara(), uc: 1, mode: 'text', pending: false, ignorable: false,
    destination: undefined, property: undefined, band: undefined, sinkBefore: undefined, picture: undefined,
    value: '', index: undefined, basedOn: undefined, red: undefined, green: undefined, blue: undefined, done: false,
  }];
  const top = () => frames[frames.length - 1]!;
  const section = () => sections[sections.length - 1]!;
  const report = (name: string, action: DestinationAction) => onDestination?.(name, action);

  // --- The text buffer: the bytes of the file's code page and the code points of `\uN`, in order.
  const flush = () => {
    if (pending.length > 0) {
      out += decoder.decode(Uint8Array.from(pending));
      pending = [];
    }
  };
  const pushBytes = (bytes: Uint8Array) => { for (const byte of bytes) pending.push(byte); };
  const pushCodePoint = (text: string) => { flush(); out += text; };
  const take = () => { flush(); const text = out; out = ''; return text; };

  // --- Paragraphs and marks.
  const content = () => {
    const at = paragraph?.sink ?? sink;
    at.items.push({ kind: 'content' });
    if (paragraph && paragraph.firstContent === undefined) paragraph.firstContent = at.items.length - 1;
    if (table && table.firstContent === undefined) table.firstContent = at.items.length - 1;
  };
  const openParagraph = (): ParagraphBuilder => {
    if (paragraph) return paragraph;
    const at = sink;
    at.items.push({ kind: 'paragraphStart' });
    paragraph = { sink: at, inlines: [], images: [], start: at.items.length - 1, firstContent: undefined, legacy: undefined };
    return paragraph;
  };
  const charPropsOf = (frame: Frame): CharProps => ({
    ...(frame.char.bold !== undefined ? { bold: frame.char.bold } : {}),
    ...(frame.char.italic !== undefined ? { italic: frame.char.italic } : {}),
    ...(frame.char.underline !== undefined ? { underline: frame.char.underline } : {}),
    ...(frame.char.font !== undefined ? { font: frame.char.font } : {}),
    ...(frame.char.size !== undefined ? { size: frame.char.size } : {}),
    ...(frame.char.colour !== undefined ? { colour: frame.char.colour } : {}),
  });
  const paraPropsOf = (frame: Frame, at: ParagraphBuilder | undefined): ParaProps => {
    const p = frame.para;
    const legacy = at?.legacy ?? p.legacy;
    return {
      ...(p.style !== undefined ? { style: p.style } : {}),
      ...(p.outlineLevel !== undefined ? { outlineLevel: p.outlineLevel } : {}),
      ...(p.listId !== undefined ? { listId: p.listId } : {}),
      ...(p.listLevel !== undefined ? { listLevel: p.listLevel } : {}),
      ...(legacy !== undefined ? { legacy } : {}),
      ...(p.pageBreakBefore !== undefined ? { pageBreakBefore: p.pageBreakBefore } : {}),
      ...(p.inTable !== undefined ? { inTable: p.inTable } : {}),
    };
  };
  const textAllowed = () => fields.every((f) => f.phase === 'result');
  const addText = (value: string) => {
    if (value === '' || !textAllowed()) return;
    const p = openParagraph();
    const shown = fields.at(-1)?.shown;
    if (shown) { shown.shown += value; content(); return; }
    const props = charPropsOf(top());
    const last = p.inlines.at(-1);
    if (last?.kind === 'text' && sameCharProps(last.props, props)) {
      p.inlines[p.inlines.length - 1] = { ...last, text: last.text + value };
    } else {
      p.inlines.push({ kind: 'text', text: value, props });
    }
    content();
  };

  // --- Tables.
  const openRow = () => {
    if (!table) {
      table = { sink, rows: [], images: [], nested: 0, firstContent: undefined, underHeading: sink.lastHeading, row: undefined, cell: undefined };
    }
    table.row = { cells: [], images: [], expected: undefined };
    table.cell = { paragraphs: [] };
  };
  const finishRow = () => {
    const t = table;
    const row = t?.row;
    if (!t || !row) return;
    const cell = t.cell;
    if (cell && (cell.paragraphs.length > 0 || (row.expected !== undefined && row.cells.length < row.expected))) {
      row.cells.push({ paragraphs: cell.paragraphs });
    }
    // The `\cellxN` boundaries say how many cells the row has: a cell the file left out is empty.
    if (row.expected !== undefined) while (row.cells.length < row.expected) row.cells.push({ paragraphs: [] });
    t.rows.push({ cells: row.cells, images: row.images });
    for (const stub of row.images) t.images.push({ stub, row: t.rows.length });
    t.row = undefined;
    t.cell = undefined;
  };
  const emitTable = () => {
    const t = table;
    if (!t) return;
    if (t.row) finishRow();
    table = undefined;
    if (t.rows.length === 0) return;
    tableCount++;
    const under = t.underHeading !== undefined ? { underHeading: t.underHeading } : {};
    t.sink.blocks.push({ kind: 'table', rows: t.rows, ...(t.firstContent !== undefined ? { firstContent: t.firstContent } : {}), ...under });
    for (const { stub, row } of t.images) {
      t.sink.blocks.push({ kind: 'image', stub, tableRow: { table: tableCount, row }, ...under });
    }
  };

  const closeParagraph = () => {
    const p = paragraph;
    if (!p) return;
    const props = paraPropsOf(top(), p);
    paragraph = undefined;
    const at = p.sink;
    at.items[p.start] = { kind: 'paragraphStart', ...(props.pageBreakBefore ? { breakBefore: true } : {}) };
    at.items.push({ kind: 'paragraphEnd' });
    const words = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
    const under = at.lastHeading !== undefined ? { underHeading: at.lastHeading } : {};
    const pictures = () => { for (const stub of p.images) at.blocks.push({ kind: 'image', stub, ...under }); };
    // A paragraph that is not in a cell ends the table it follows.
    if (table && !table.row && !props.inTable) emitTable();
    if (table) {
      // A cell's paragraph joins the open cell; its pictures belong to the row.
      table.row?.images.push(...p.images);
      if (words.trim() !== '') table.cell?.paragraphs.push({ props, inlines: p.inlines });
      return;
    }
    if (words.trim() === '') { pictures(); return; }
    at.blocks.push({
      kind: 'paragraph', props, inlines: p.inlines,
      ...(p.firstContent !== undefined ? { firstContent: p.firstContent } : {}),
      ...under,
    });
    pictures();
    if (declarations.headingLevel(props.style, props) !== undefined) at.lastHeading = words.trim();
  };

  // --- Pictures.
  const pictBytes = (bytes: Uint8Array) => {
    const picture = top().picture;
    if (!picture) return;
    for (const byte of bytes) {
      if (!isHex(byte)) continue;
      if (picture.nibble === undefined) picture.nibble = hexValue(byte);
      else { picture.data.push((picture.nibble << 4) | hexValue(byte)); picture.nibble = undefined; }
    }
  };
  const finishPicture = (frame: Frame) => {
    const picture = frame.picture;
    if (!picture) return;
    frame.picture = undefined;
    const index = pictures.length;
    pictures.push({ bytes: Uint8Array.from(picture.data), declared: picture.declared });
    const stub: PictureStub = { index, size: Declarations.pictureSize(picture), item: picture.item };
    if (table?.row) table.row.images.push(stub);
    else if (paragraph) paragraph.images.push(stub);
    else picture.sink.blocks.push({ kind: 'image', stub, ...(picture.sink.lastHeading !== undefined ? { underHeading: picture.sink.lastHeading } : {}) });
  };

  // --- The text of the current destination, by what the destination is.
  const flushText = () => {
    const text = take();
    if (text === '') return;
    const frame = top();
    switch (frame.mode) {
      case 'text': case 'band': addText(text); break;
      case 'property': frame.value += text; break;
      case 'fieldCode': { const field = fields.at(-1); if (field) field.instr += text; break; }
      case 'note': case 'textbox': if (text.trim() !== '') hasNote = true; break;
      case 'fonttbl': case 'stylesheet': {
        const at = text.indexOf(';');
        if (at < 0) { frame.value += text; break; }
        if (!frame.done && frame.index !== undefined) {
          const name = (frame.value + text.slice(0, at)).trim();
          if (frame.mode === 'fonttbl') declarations.addFont(frame.index, name);
          else declarations.addStyle({ index: frame.index, name, basedOn: frame.basedOn, char: charPropsOf(frame), para: paraPropsOf(frame, undefined) });
        }
        frame.done = true;
        frame.value = '';
        break;
      }
      case 'colortbl': {
        for (const character of text) {
          if (character !== ';') continue;
          const { red, green, blue } = frame;
          const complete = red !== undefined && green !== undefined && blue !== undefined
            && red >= 0 && red <= 255 && green >= 0 && green <= 255 && blue >= 0 && blue <= 255;
          declarations.addColour(complete
            ? `#${[red, green, blue].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`
            : undefined);
          frame.red = undefined; frame.green = undefined; frame.blue = undefined;
        }
        break;
      }
      default: break; // A skipped destination and the list tables: their text is never read.
    }
  };

  // --- Destinations.
  const enterDestination = (frame: Frame, name: string) => {
    const entry = DESTINATIONS[name];
    const inherited = frame.mode;
    frame.destination = name;
    if (!entry || (inherited === 'skip' && !NOTICED.has(name))) {
      frame.mode = 'skip';
      report(name, 'skipped');
      return;
    }
    if (entry.mode === 'property' && inherited !== 'info') {
      frame.mode = 'skip';
      report(name, 'skipped');
      return;
    }
    frame.mode = entry.mode;
    frame.property = entry.property;
    report(name, readsText(entry.mode) ? 'kept'
      : entry.mode === 'skip' || entry.mode === 'note' || entry.mode === 'textbox' || entry.mode === 'fieldCode' ? 'skipped' : 'read');
    if (entry.mode === 'band' && entry.band) {
      const band: Band = { kind: entry.band.kind, variant: entry.band.variant, section: sections.length - 1, sink: { blocks: [], items: [] } };
      section().bands.push(band);
      frame.band = band;
      frame.sinkBefore = sink;
      sink = band.sink;
    } else if (entry.mode === 'pict') {
      // A picture stands in the paragraph it is written in, as a Word picture does.
      const at = openParagraph().sink;
      content();
      frame.picture = {
        data: [], declared: undefined, goalWidth: undefined, goalHeight: undefined,
        width: undefined, height: undefined, scaleX: undefined, scaleY: undefined,
        nibble: undefined, item: at.items.length - 1, sink: at,
      };
    } else if (name === 'field') {
      fields.push({ instr: '', phase: 'instr', shown: undefined });
    } else if (name === 'fldinst') {
      const field = fields.at(-1);
      if (field) field.phase = 'instr';
    } else if (name === 'fldrslt') {
      const field = fields.at(-1);
      if (field) {
        field.phase = 'result';
        const kind = PAGE_FIELDS[field.instr.trim().split(/\s+/)[0]?.toUpperCase() ?? ''];
        if (kind) {
          const p = openParagraph();
          const shown = { kind: 'field' as const, field: kind, shown: '' };
          field.shown = shown;
          p.inlines.push(shown);
        }
      }
    } else if ((name === 'pntext' || name === 'listtext') && inherited === 'text') {
      // The old bullet: the paragraph is a list item, whatever the marker's own text is. The
      // marker's group usually closes before the paragraph's text, so the mark goes on the
      // paragraph when it is open and on the enclosing group otherwise.
      const legacy = { level: 0, ordered: false };
      if (paragraph) paragraph.legacy = legacy;
      else {
        const outer = frames.length >= 2 ? frames[frames.length - 2] : undefined;
        if (outer) outer.para.legacy = legacy;
      }
    } else if (name === 'list') {
      listState.listId = undefined; listState.level = -1; listState.format = undefined;
    } else if (name === 'listlevel') {
      listState.level++;
      listState.format = undefined;
    }
  };

  /** The first token of a group that is not a control word: the group holds no destination. */
  const settle = () => {
    const frame = top();
    frame.pending = false;
    if (frame.ignorable) { frame.mode = 'skip'; report('(unknown)', 'skipped'); }
  };

  const onGroupStart = () => {
    if (frames.length > MAX_DEPTH) throw new ReadRefusal(MESSAGES.unsafe);
    const parent = top();
    frames.push({
      char: { ...parent.char }, para: { ...parent.para }, uc: parent.uc, mode: parent.mode,
      pending: true, ignorable: false, destination: undefined, property: undefined,
      band: undefined, sinkBefore: undefined, picture: undefined,
      value: '', index: undefined, basedOn: undefined, red: undefined, green: undefined, blue: undefined, done: false,
    });
    ucSkip = 0;
  };

  const onGroupEnd = () => {
    if (frames.length === 1) throw damaged(); // one closing brace too many
    const frame = frames.pop()!;
    ucSkip = 0;
    if (frame.mode === 'pict') finishPicture(frame);
    if (frame.mode === 'property' && frame.property !== undefined) {
      const value = frame.value.trim();
      if (value !== '') properties[frame.property] = value;
    }
    if (frame.mode === 'fonttbl' && !frame.done && frame.index !== undefined) {
      declarations.addFont(frame.index, frame.value.trim());
    }
    if (frame.mode === 'stylesheet' && !frame.done && frame.index !== undefined) {
      declarations.addStyle({ index: frame.index, name: frame.value.trim(), basedOn: frame.basedOn, char: charPropsOf(frame), para: paraPropsOf(frame, undefined) });
    }
    if (frame.destination === 'listlevel' && listState.listId !== undefined && listState.level >= 0) {
      declarations.addListLevel(listState.listId, listState.level, listState.format);
    }
    if (frame.destination === 'listoverride' && listState.listId !== undefined) {
      declarations.addOverride(++overrides, listState.listId);
    }
    if (frame.destination === 'fldrslt') {
      const field = fields.at(-1);
      if (field) field.phase = 'instr';
    }
    if (frame.destination === 'field') fields.pop();
    if (frame.band) sink = frame.sinkBefore ?? story;
  };

  // --- Control words.
  const onControl = (name: string, param: number | undefined) => {
    const frame = top();
    ucSkip = 0;
    if (frame.pending) {
      frame.pending = false;
      if (DESTINATIONS[name] !== undefined) { enterDestination(frame, name); return; }
      if (frame.ignorable) { frame.destination = name; frame.mode = 'skip'; report(name, 'skipped'); return; }
    }
    switch (frame.mode) {
      case 'fonttbl':
        if (name === 'f' && param !== undefined) { frame.index = param; frame.value = ''; frame.done = false; }
        return;
      case 'stylesheet':
        if (name === 's' || name === 'cs' || name === 'ds' || name === 'ts') {
          frame.index = param; frame.value = ''; frame.done = false; frame.basedOn = undefined;
          frame.char = emptyChar(); frame.para = emptyPara();
          return;
        }
        if (name === 'sbasedon') { frame.basedOn = param; return; }
        break;
      case 'colortbl':
        if (name === 'red') frame.red = param;
        else if (name === 'green') frame.green = param;
        else if (name === 'blue') frame.blue = param;
        return;
      case 'info':
        if (name === 'nofpages' && param !== undefined && param >= 0) storedPages = param;
        return;
      case 'listtable':
        if (name === 'listid') listState.listId = param;
        else if (name === 'levelnfc') listState.format = param;
        return;
      case 'listoverridetable':
        if (name === 'listid') listState.listId = param;
        return;
      case 'pict': {
        const picture = frame.picture;
        if (!picture) return;
        switch (name) {
          case 'pngblip': picture.declared = 'png'; break;
          case 'jpegblip': picture.declared = 'jpeg'; break;
          case 'emfblip': picture.declared = 'emf'; break;
          case 'wmetafile': picture.declared = 'wmf'; break;
          case 'dibitmap': picture.declared = 'dib'; break;
          case 'wbitmap': picture.declared = 'bmp'; break;
          case 'picw': picture.width = param; break;
          case 'pich': picture.height = param; break;
          case 'picwgoal': picture.goalWidth = param; break;
          case 'pichgoal': picture.goalHeight = param; break;
          case 'picscalex': picture.scaleX = param; break;
          case 'picscaley': picture.scaleY = param; break;
          default: break;
        }
        return;
      }
      default: break;
    }
    // Nothing in a destination that is not the document's text changes the document.
    if (!readsText(frame.mode)) return;
    switch (name) {
      // The code page the file declares (codePages.ts).
      case 'ansi': case 'mac': case 'pc': case 'pca':
        documentCharset = name as Charset;
        decoder = decoderFor(documentCodePage, documentCharset);
        return;
      case 'ansicpg':
        documentCodePage = param;
        decoder = decoderFor(param, documentCharset);
        return;
      case 'deff': if (param !== undefined && param >= 0) declarations.defaultFont = param; return;
      case 'facingp': facingPages = param !== 0; return;

      // The page layout of the document.
      case 'paperw': document.width = Declarations.twips(param, 1); return;
      case 'paperh': document.height = Declarations.twips(param, 1); return;
      case 'margl': document.marginLeft = Declarations.twips(param); return;
      case 'margr': document.marginRight = Declarations.twips(param); return;
      case 'margt': document.marginTop = Declarations.twips(param); return;
      case 'margb': document.marginBottom = Declarations.twips(param); return;
      case 'landscape': document.landscape = param !== 0; return;

      // The page layout of the section in effect.
      case 'pgwsxn': section().width = Declarations.twips(param, 1); return;
      case 'pghsxn': section().height = Declarations.twips(param, 1); return;
      case 'marglsxn': section().marginLeft = Declarations.twips(param); return;
      case 'margrsxn': section().marginRight = Declarations.twips(param); return;
      case 'margtsxn': section().marginTop = Declarations.twips(param); return;
      case 'margbsxn': section().marginBottom = Declarations.twips(param); return;
      case 'lndscpsxn': section().landscape = param !== 0; return;
      case 'sbkpage': section().breakKind = 'page'; return;
      case 'sbkcol': section().breakKind = 'column'; return;
      case 'sbknone': section().breakKind = 'none'; return;
      case 'sbkeven': section().breakKind = 'even'; return;
      case 'sbkodd': section().breakKind = 'odd'; return;
      case 'titlepg': section().titlePage = param !== 0; return;
      case 'sectd': {
        const current = section();
        current.width = undefined; current.height = undefined; current.landscape = undefined;
        current.marginLeft = undefined; current.marginRight = undefined; current.marginTop = undefined; current.marginBottom = undefined;
        current.breakKind = 'page'; current.titlePage = false;
        return;
      }

      // The text itself.
      case 'par': closeParagraph(); return;
      case 'line': addText('\n'); return;
      case 'sect':
        closeParagraph();
        emitTable();
        (paragraph?.sink ?? sink).items.push({ kind: 'sectionEnd', section: sections.length - 1 });
        sections.push(newSection());
        return;
      case 'page': (paragraph?.sink ?? sink).items.push({ kind: 'hard' }); return;
      case 'cell': {
        if (!table?.row) openRow();
        closeParagraph();
        const t = table;
        const row = t?.row;
        if (t && row && t.nested === 0) {
          row.cells.push({ paragraphs: t.cell?.paragraphs ?? [] });
          t.cell = { paragraphs: [] };
        }
        return;
      }
      case 'row':
        if (!table) return;
        closeParagraph();
        if (table.nested > 0) table.nested--;
        else finishRow();
        return;
      case 'trowd': {
        const depth = frame.para.tableDepth ?? 1;
        if (!table?.row) openRow();
        else if (depth >= 2 || table.row.cells.length > 0 || table.row.images.length > 0 || (table.cell?.paragraphs.length ?? 0) > 0) table.nested++;
        return;
      }
      case 'cellx': if (table?.row) table.row.expected = (table.row.expected ?? 0) + 1; return;
      case 'intbl': frame.para.inTable = true; return;
      case 'itap': frame.para.tableDepth = param ?? 1; return;

      // The character format.
      case 'plain': frame.char = emptyChar(); return;
      case 'b': frame.char.bold = param !== 0; return;
      case 'i': frame.char.italic = param !== 0; return;
      case 'ul': frame.char.underline = param !== 0; return;
      case 'ulnone': frame.char.underline = false; return;
      case 'f': if (param !== undefined && param >= 0) frame.char.font = param; return;
      case 'fs': if (param !== undefined && param >= 0) frame.char.size = param; return;
      case 'cf': if (param !== undefined && param >= 0) frame.char.colour = param; return;

      // The paragraph format.
      case 'pard': frame.para = emptyPara(); return;
      case 's': if (param !== undefined && param >= 0) frame.para.style = param; return;
      case 'outlinelevel': if (param !== undefined && param >= 0) frame.para.outlineLevel = param; return;
      case 'ls': if (param !== undefined && param >= 0) frame.para.listId = param; return;
      case 'ilvl': if (param !== undefined && param >= 0) frame.para.listLevel = param; return;
      case 'pagebb': frame.para.pageBreakBefore = param !== 0; return;
      case 'pnlvlbody': frame.para.legacy = { level: 0, ordered: frame.para.legacy?.ordered ?? false }; return;
      case 'pnlvl': {
        const level = param !== undefined && param >= 1 ? param - 1 : 0;
        frame.para.legacy = { level, ordered: frame.para.legacy?.ordered ?? false };
        return;
      }
      case 'pnf': {
        const legacy = frame.para.legacy ?? { level: 0, ordered: false };
        frame.para.legacy = { level: legacy.level, ordered: param !== undefined && param !== 22 && param !== 23 };
        return;
      }

      // `\ucN` and `\uN`.
      case 'uc': frame.uc = param !== undefined && param >= 0 ? Math.min(param, MAX_UC) : 1; return;
      case 'u': {
        if (param === undefined) return;
        const point = param < 0 ? param + 65536 : param;
        if (point < 0 || point > 0xffff) return;
        if (highSurrogate !== undefined) {
          if (point >= 0xdc00 && point <= 0xdfff) {
            const combined = 0x10000 + ((highSurrogate - 0xd800) << 10) + (point - 0xdc00);
            highSurrogate = undefined;
            pushCodePoint(String.fromCodePoint(combined));
            ucSkip = frame.uc;
            return;
          }
          // A high surrogate that no low surrogate follows is not a character.
          pushCodePoint('\ufffd');
          highSurrogate = undefined;
        }
        if (point >= 0xd800 && point <= 0xdbff) highSurrogate = point;
        else if (point >= 0xdc00 && point <= 0xdfff) pushCodePoint('\ufffd');
        else pushCodePoint(String.fromCodePoint(point));
        ucSkip = frame.uc;
        return;
      }
      default: break;
    }
    const text = WORD_TEXT[name];
    if (text !== undefined) addText(text);
  };

  const read = (bytes: Uint8Array) => {
    const lexer = new RtfLexer(bytes);
    for (;;) {
      const token = lexer.next();
      if (token.kind === 'end') break;
      switch (token.kind) {
        case 'text': {
          if (top().pending) settle();
          if (top().mode === 'pict') { pictBytes(token.bytes); break; }
          if (ucSkip > 0) {
            const skipped = Math.min(ucSkip, token.bytes.length);
            ucSkip -= skipped;
            pushBytes(token.bytes.subarray(skipped));
            break;
          }
          pushBytes(token.bytes);
          break;
        }
        case 'hex': {
          if (top().pending) settle();
          if (top().mode === 'pict') { top().picture?.data.push(token.byte); break; }
          if (ucSkip > 0) { ucSkip--; break; }
          pending.push(token.byte);
          break;
        }
        case 'bin': {
          if (top().pending) settle();
          ucSkip = 0;
          // Raw bytes are data, never text: a picture's data is kept, anything else is dropped.
          const frame = top();
          if (frame.mode === 'pict' && frame.picture) {
            // One byte at a time: `push(...token.data)` would build an argument list as long as
            // the group, and a `\binN` of 1,000,000 bytes overflows the stack (measured: a spread
            // of 1,000,000 arguments throws RangeError, one of 100,000 does not). The answer key's
            // unsafe-55 reads such a group.
            const data = frame.picture.data;
            for (const byte of token.data) data.push(byte);
          }
          break;
        }
        case 'symbol': {
          const frame = top();
          if (frame.pending && token.byte === 0x2a) { frame.ignorable = true; break; }
          if (frame.pending) settle();
          if (ucSkip > 0) { ucSkip--; break; }
          const text = symbolText(token.byte);
          if (text !== undefined && readsText(frame.mode)) pushCodePoint(text);
          break;
        }
        case 'control': flushText(); onControl(token.name, token.param); break;
        case 'groupStart': flushText(); onGroupStart(); break;
        case 'groupEnd': flushText(); onGroupEnd(); break;
      }
    }
    flushText();
    // A file whose groups are not balanced is damaged: an unclosed group or one brace too many.
    if (lexer.truncated || frames.length !== 1) throw damaged();
  };

  /** What is left open at the end of the file is closed once, so `finish` may be called twice. */
  const seal = () => {
    if (sealed) return;
    sealed = true;
    closeParagraph();
    emitTable();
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
    finish(resolve?: PictureResolver): RtfContent {
      seal();
      const { marks, itemToMark } = marksOf(story);
      const pages = resolvePages(marks, sections.map((s) => s.breakKind));
      const placementOf = (firstContent: number | undefined, underHeading: string | undefined): Placement => {
        if (!pages.known) return underHeading !== undefined ? { underHeading } : {};
        const at = firstContent === undefined ? undefined : itemToMark[firstContent];
        return { page: at === undefined || pages.pageAt[at] === undefined ? 1 : pages.pageAt[at]! };
      };
      const plain = () => declarations.format(undefined, {});
      const inlinesOf = (raw: RawParagraph): Inline[] => raw.inlines.map((i) => (i.kind === 'field'
        ? { kind: 'field', field: i.field, shown: i.shown }
        : { kind: 'text', text: i.text, format: declarations.format(raw.props.style, i.props) }));
      const blockOf = (raw: RawBlock, band: boolean): Block[] => {
        const under = 'underHeading' in raw ? raw.underHeading : undefined;
        if (raw.kind === 'image') {
          const found = resolve?.(raw.stub.index);
          if (!found) return [];
          const placement: Placement = band ? {} : { ...placementOf(raw.stub.item, under), ...(raw.tableRow ? { tableRow: raw.tableRow } : {}) };
          return [{ kind: 'image', ...found, displaySize: raw.stub.size, placement }];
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
        const level = declarations.headingLevel(raw.props.style, raw.props);
        if (level !== undefined) return [{ kind: 'heading', level, inlines, placement }];
        const list = declarations.listItem(raw.props.style, raw.props);
        if (list) return [{ kind: 'listItem', ordered: list.ordered, level: list.level, inlines, placement }];
        return [{ kind: 'paragraph', inlines, placement }];
      };

      const storyBlocks = story.blocks.flatMap((raw) => blockOf(raw, false));
      // A section with no band of its own for a kind and variant uses the previous section's, so an
      // inherited header is never "added" (the Word reader's rule).
      const headers: HeaderFooter[] = [];
      const footers: HeaderFooter[] = [];
      const inherited = new Map<string, Band>();
      sections.forEach((state, k) => {
        for (const band of state.bands) inherited.set(`${band.kind} ${band.variant}`, band);
        for (const kind of ['header', 'footer'] as const) {
          for (const variant of ['default', 'first', 'even'] as const) {
            if (variant === 'first' && !state.titlePage) continue;
            if (variant === 'even' && !facingPages) continue;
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
      const layouts: SectionLayout[] = sections.map((state) => {
        const landscape = state.landscape ?? document.landscape;
        return {
          width: state.width ?? document.width,
          height: state.height ?? document.height,
          orient: landscape === undefined ? undefined : landscape ? 'landscape' : 'portrait',
          marginTop: state.marginTop ?? document.marginTop,
          marginRight: state.marginRight ?? document.marginRight,
          marginBottom: state.marginBottom ?? document.marginBottom,
          marginLeft: state.marginLeft ?? document.marginLeft,
        };
      });
      return {
        story: storyBlocks, headers, footers, sections: layouts,
        pagesKnown: pages.known, pageCount: pages.count,
        ...(storedPages !== undefined ? { storedPages } : {}),
        properties, hasNote, pictures,
      };
    },
  };
}

/**
 * Page numbers from the marks (the Word reader's rule, with RTF's own marks):
 * - A hard break (`\page`) always starts a page, even right after another boundary.
 * - The end of a section (`\sect`) starts a page when the next section does (the default); a
 *   section that says `\sbknone` or `\sbkcol` continues on the same page.
 * - A page break before a paragraph (`\pagebb`) starts a page unless the paragraph is already at
 *   the top of one.
 */
export function resolvePages(marks: readonly (Mark | undefined)[], breakKinds: readonly SectionState['breakKind'][]): {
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
      const next = breakKinds[mark.section + 1] ?? 'page';
      if (next === 'page' || next === 'even' || next === 'odd') boundary();
      sectionFirstPage[mark.section + 1] = page;
    }
  });
  return { known: boundaries > 0, count: page, pageAt, sectionFirstPage };
}
