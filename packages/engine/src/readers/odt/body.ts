// The content of an ODT: its story, and the headers and footers of its master pages, read from
// SAX events in one pass per part, never recursively (ODF 1.2; the Stage 13 plan's Part C).
//
// What is read:
// - text:h (a heading, with its text:outline-level), text:p (a paragraph), text:span (a run with
//   a style), text:list and text:list-item (a list item, with its level), table:table with its
//   rows and cells, and draw:frame with draw:image (a picture, with its display size).
// - text:tab is a tab, text:line-break a line break, text:s its spaces, text:page-number and
//   text:page-count page fields (whose shown number is never compared, as Word's PAGE and
//   NUMPAGES), text:soft-page-break a page boundary the producer laid out.
// - A master page's style:header, style:header-left, style:header-first, style:footer,
//   style:footer-left and style:footer-first are read apart from the body (SPEC 3.6, DOC-8).
//
// What is never read: a note (text:note), an annotation (office:annotation), a text box or any
// other shape, an embedded object (draw:object and its sub-document), the bytes of a picture
// held as office:binary-data, every declaration (styles, sequences, variables, index sources)
// and every element of a namespace this reader does not know.
//
// Everything a style decides (a run's format, a paragraph's breaks and master page) is asked
// after the whole package has been walked, so a style declared late is still found.

import type { Block, DocumentImage, HeaderFooter, Inline, Placement, SectionLayout, Table, TableRow } from '../../model/document.ts';
import type { Size } from '../../model/file.ts';
import type { Tag, XmlHandlers } from '../docx/xml.ts';
import { tableText } from '../../compare/tables.ts';
import { isTextBlock } from '../../compare/text.ts';
import { DRAW, FO, OFFICE, STYLE, SVG, TABLE, TEXT, XLINK, attribute, lengthPoints, lengthTwips } from './names.ts';
import { StyleSet, paragraphProperties, textProperties, type PageLayout, type TextProps, type ParagraphProps } from './styles.ts';

/** How many spaces one text:s element may stand for; a bigger count is cut (a hostile value). */
const MAX_SPACES = 1_000;
/** A heading's level in the shared language is 1 to 9; ODF's outline levels above that read as 9. */
const MAX_HEADING_LEVEL = 9;

/** A run as the walker saw it; its format is worked out when the whole package has been read. */
type RawInline =
  | { readonly kind: 'text'; readonly text: string; readonly runStyle?: string }
  | { readonly kind: 'field'; readonly field: 'page' | 'pageCount'; readonly shown: string };

interface PictureStub {
  /** The part that holds its bytes, or its link. */
  readonly href: string;
  /** Display size in points; 0 by 0 when the file does not say. */
  readonly size: Size;
  /** Index in the sink's items of the frame, for its page. */
  readonly item: number;
}

interface RawCell { readonly paragraphs: readonly (readonly RawInline[])[]; readonly continuation: boolean }
interface RawRow { readonly cells: readonly RawCell[]; readonly images: readonly PictureStub[] }

type RawBlock =
  | { readonly kind: 'paragraph'; readonly style?: string; readonly inlines: readonly RawInline[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'heading'; readonly level: number; readonly style?: string; readonly inlines: readonly RawInline[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'listItem'; readonly level: number; readonly listStyle?: string; readonly style?: string; readonly inlines: readonly RawInline[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'table'; readonly rows: readonly RawRow[]; readonly firstContent?: number; readonly underHeading?: string }
  | { readonly kind: 'image'; readonly stub: PictureStub; readonly tableRow?: { readonly table: number; readonly row: number }; readonly underHeading?: string };

/** What the page numbers are worked out from, in document order (as the Word reader's marks). */
type Item =
  | { readonly kind: 'content' }
  | { readonly kind: 'rendered' }
  | { readonly kind: 'paragraphStart'; readonly style?: string }
  | { readonly kind: 'paragraphEnd'; readonly style?: string };

type Mark =
  | { readonly kind: 'content' }
  | { readonly kind: 'paragraphEnd' }
  | { readonly kind: 'hard' }
  | { readonly kind: 'before' }
  | { readonly kind: 'rendered' }
  | { readonly kind: 'sectionEnd'; readonly section: number };

interface Sink { readonly blocks: RawBlock[]; readonly items: Item[]; lastHeading?: string }

interface Band {
  readonly masterPage: string;
  readonly kind: 'header' | 'footer';
  readonly variant: 'default' | 'first' | 'even';
  readonly sink: Sink;
}

interface TableBuilder {
  readonly depth: number;
  readonly rows: RawRow[];
  /** Pictures in the cells, with the row they are in (counted from 1). */
  readonly images: { readonly stub: PictureStub; readonly row: number }[];
  nested: number;
  firstContent?: number;
  readonly underHeading?: string;
  row?: { cells: RawCell[]; images: PictureStub[] };
  cell?: { paragraphs: RawInline[][]; continuation: boolean };
}

interface ParagraphBuilder {
  readonly depth: number;
  readonly style?: string;
  readonly heading?: number;
  readonly listLevel?: number;
  readonly listStyle?: string;
  readonly inlines: RawInline[];
  readonly images: PictureStub[];
  firstContent?: number;
}

/** What a picture's reference gives: its bytes and media type (read.ts). Undefined drops the picture. */
export type PictureResolver = (href: string) => Pick<DocumentImage, 'bytes' | 'mediaType' | 'formatName'> | undefined;

export interface OdtContent {
  readonly story: Block[];
  readonly headers: HeaderFooter[];
  readonly footers: HeaderFooter[];
  /** Every master page the body uses, in order, with its page layout. */
  readonly sections: readonly SectionLayout[];
  /** True when the document has any page boundary, so pages are known. */
  readonly pagesKnown: boolean;
  /** The number of pages counted. */
  readonly pageCount: number;
  /** A note or an annotation with text in it, which is never compared. */
  readonly hasNote: boolean;
}

/** The elements of the text namespace whose content is never read. */
const SKIPPED_TEXT = new Set([
  'note', 'note-body', 'note-citation', 'tracked-changes', 'changed-region', 'deletion', 'insertion',
  'sequence-decls', 'variable-decls', 'user-field-decls', 'dde-connection-decls', 'alphabetical-index-auto-mark-file',
  'bookmark', 'bookmark-start', 'bookmark-end', 'reference-mark', 'reference-mark-start', 'reference-mark-end',
  'change', 'ruby-text', 'page-continuation', 'index-source',
]);

/** The elements of the office namespace whose content is never read. */
const SKIPPED_OFFICE = new Set(['annotation', 'binary-data', 'forms', 'database', 'settings', 'scripts', 'change-tracking', 'font-face-decls']);

/** The containers of declarations: only the style elements are read inside them. */
const DECLARATIONS = new Set(['styles', 'automatic-styles', 'master-styles', 'font-face-decls']);

/** A master page's header and footer parts, and the variant each one is. */
const BAND_PARTS: Readonly<Record<string, { readonly kind: 'header' | 'footer'; readonly variant: 'default' | 'first' | 'even' }>> = {
  header: { kind: 'header', variant: 'default' },
  'header-left': { kind: 'header', variant: 'even' },
  'header-first': { kind: 'header', variant: 'first' },
  footer: { kind: 'footer', variant: 'default' },
  'footer-left': { kind: 'footer', variant: 'even' },
  'footer-first': { kind: 'footer', variant: 'first' },
};

/** The elements of the style namespace that carry a style's own properties. */
const STYLE_PROPERTIES = new Set(['text-properties', 'paragraph-properties']);

/**
 * Reads the parts of an ODT package. Hand `handlers` to `parsePart` for styles.xml and then for
 * content.xml, and call `finish` once, after both.
 */
export function odtReader(styles: StyleSet): { handlers: XmlHandlers; finish(resolve?: PictureResolver): OdtContent } {
  const story: Sink = { blocks: [], items: [] };
  const bands: Band[] = [];
  let sink = story;
  let hasNote = false;
  let skip = 0;
  let noteDepth = 0;

  // Declarations: a style, a page layout, a master page, a list style.
  let declarations = 0;
  let style: { name: string; family: string; parent?: string; masterPage?: string; text: TextProps; paragraph: ParagraphProps; isDefault: boolean } | undefined;
  let pageLayout: { name: string; layout: PageLayout } | undefined;
  let masterPage: string | undefined;
  let bandDepth = 0;
  let listStyle: string | undefined;

  // The body.
  let table: TableBuilder | undefined;
  let tableCount = 0;
  let paragraph: ParagraphBuilder | undefined;
  const lists: (string | undefined)[] = [];
  const spans: (string | undefined)[] = [];
  let frame: { depth: number; item: number; href?: string; object: boolean; size: Size } | undefined;
  let field: { field: 'page' | 'pageCount'; shown: string } | undefined;

  const content = () => {
    sink.items.push({ kind: 'content' });
    if (paragraph && paragraph.firstContent === undefined) paragraph.firstContent = sink.items.length - 1;
    if (table && table.firstContent === undefined) table.firstContent = sink.items.length - 1;
  };
  const addText = (value: string) => {
    if (!paragraph || value === '') return;
    const runStyle = spans.at(-1);
    const last = paragraph.inlines.at(-1);
    if (last?.kind === 'text' && last.runStyle === runStyle) {
      paragraph.inlines[paragraph.inlines.length - 1] = { ...last, text: last.text + value };
    } else {
      paragraph.inlines.push({ kind: 'text', text: value, ...(runStyle !== undefined ? { runStyle } : {}) });
    }
    content();
  };
  const addImage = (stub: PictureStub) => {
    if (table && table.nested === 0 && table.row) table.row.images.push(stub);
    else if (paragraph) paragraph.images.push(stub);
    else sink.blocks.push({ kind: 'image', stub, ...(sink.lastHeading !== undefined ? { underHeading: sink.lastHeading } : {}) });
  };
  const openParagraph = (tag: Tag, depth: number, heading: number | undefined) => {
    const styleName = attribute(tag, TEXT, 'style-name');
    const listStyle = lists.at(-1);
    paragraph = {
      depth, inlines: [], images: [],
      ...(styleName !== undefined ? { style: styleName } : {}),
      ...(heading !== undefined ? { heading } : {}),
      ...(lists.length > 0 ? { listLevel: lists.length - 1 } : {}),
      ...(lists.length > 0 && listStyle !== undefined ? { listStyle } : {}),
    };
    sink.items.push({ kind: 'paragraphStart', ...(styleName !== undefined ? { style: styleName } : {}) });
  };
  const closeParagraph = (depth: number) => {
    if (!paragraph || paragraph.depth !== depth) return;
    const p = paragraph;
    paragraph = undefined;
    sink.items.push({ kind: 'paragraphEnd', ...(p.style !== undefined ? { style: p.style } : {}) });
    const words = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
    const under = sink.lastHeading !== undefined ? { underHeading: sink.lastHeading } : {};
    const pictures = () => { for (const stub of p.images) sink.blocks.push({ kind: 'image', stub, ...under }); };
    if (table) {
      // A cell's paragraph, at any depth of nesting, joins the open top-level cell.
      table.row?.images.push(...p.images);
      if (words.trim() !== '') table.cell?.paragraphs.push(p.inlines);
      return;
    }
    if (words.trim() === '') { pictures(); return; }
    const common = {
      ...(p.style !== undefined ? { style: p.style } : {}),
      inlines: p.inlines,
      ...(p.firstContent !== undefined ? { firstContent: p.firstContent } : {}),
      ...under,
    };
    if (p.heading !== undefined) sink.blocks.push({ kind: 'heading', level: p.heading, ...common });
    else if (p.listLevel !== undefined) {
      sink.blocks.push({ kind: 'listItem', level: p.listLevel, ...(p.listStyle !== undefined ? { listStyle: p.listStyle } : {}), ...common });
    } else sink.blocks.push({ kind: 'paragraph', ...common });
    pictures();
    if (p.heading !== undefined) sink.lastHeading = words.trim();
  };

  const handlers: XmlHandlers = {
    open(tag: Tag, depth: number) {
      if (skip) {
        skip++;
        return;
      }
      // A frame holds a picture, an object or a text box: nothing inside it is the document's text.
      if (frame) {
        if (tag.uri === DRAW && tag.local === 'image') {
          const href = attribute(tag, XLINK, 'href');
          if (href !== undefined) frame.href = href;
        } else if (tag.uri === DRAW && (tag.local === 'object' || tag.local === 'object-ole' || tag.local === 'applet' || tag.local === 'plugin')) {
          // An embedded object's sub-document is never unpacked and never parsed (plan section 5).
          frame.object = true;
        }
        skip = 1;
        return;
      }
      if (tag.uri === DRAW) {
        if (tag.local !== 'frame') { skip = 1; return; }
        const width = lengthPoints(attribute(tag, SVG, 'width'));
        const height = lengthPoints(attribute(tag, SVG, 'height'));
        content();
        frame = {
          depth, item: sink.items.length - 1, object: false,
          size: width !== undefined && height !== undefined ? { width, height } : { width: 0, height: 0 },
        };
        return;
      }
      if (tag.uri === OFFICE && tag.local === 'annotation') { noteDepth = depth; skip = 1; return; }
      if (tag.uri === TEXT && tag.local === 'note') { noteDepth = depth; skip = 1; return; }
      if (tag.uri === OFFICE && SKIPPED_OFFICE.has(tag.local)) { skip = 1; return; }
      if (tag.uri === TEXT && (SKIPPED_TEXT.has(tag.local) || tag.local.endsWith('-source'))) { skip = 1; return; }

      // Declarations: a style, a page layout, a master page or a list style, and nothing else.
      if (declarations > 0 && bandDepth === 0) {
        if (tag.uri === OFFICE && DECLARATIONS.has(tag.local)) { declarations++; return; }
        if (tag.uri === STYLE && (tag.local === 'style' || tag.local === 'default-style')) {
          const name = attribute(tag, STYLE, 'name') ?? '';
          const family = attribute(tag, STYLE, 'family') ?? 'paragraph';
          const parent = attribute(tag, STYLE, 'parent-style-name');
          const master = attribute(tag, STYLE, 'master-page-name');
          style = {
            name, family, text: {}, isDefault: tag.local === 'default-style',
            paragraph: { ...(master !== undefined ? { masterPage: master } : {}) },
            ...(parent !== undefined ? { parent } : {}),
          };
          return;
        }
        if (tag.uri === STYLE && STYLE_PROPERTIES.has(tag.local)) {
          if (style) {
            if (tag.local === 'text-properties') style.text = { ...style.text, ...textProperties(tag) };
            else style.paragraph = { ...style.paragraph, ...paragraphProperties(tag) };
          }
          return;
        }
        if (tag.uri === STYLE && tag.local === 'page-layout') {
          pageLayout = { name: attribute(tag, STYLE, 'name') ?? '', layout: {} };
          return;
        }
        if (tag.uri === STYLE && tag.local === 'page-layout-properties' && pageLayout) {
          const orient = attribute(tag, STYLE, 'print-orientation');
          const layout: { width?: number; height?: number; orient?: 'portrait' | 'landscape'; marginTop?: number; marginRight?: number; marginBottom?: number; marginLeft?: number } = {};
          const set = (key: 'width' | 'height' | 'marginTop' | 'marginRight' | 'marginBottom' | 'marginLeft', raw: string | undefined, min = 0) => {
            const twips = lengthTwips(raw, min);
            if (twips !== undefined) layout[key] = twips;
          };
          set('width', attribute(tag, FO, 'page-width'), 1);
          set('height', attribute(tag, FO, 'page-height'), 1);
          set('marginTop', attribute(tag, FO, 'margin-top'));
          set('marginRight', attribute(tag, FO, 'margin-right'));
          set('marginBottom', attribute(tag, FO, 'margin-bottom'));
          set('marginLeft', attribute(tag, FO, 'margin-left'));
          if (orient === 'portrait' || orient === 'landscape') layout.orient = orient;
          pageLayout.layout = layout;
          return;
        }
        if (tag.uri === STYLE && tag.local === 'master-page') {
          masterPage = attribute(tag, STYLE, 'name') ?? '';
          styles.addMasterPage(masterPage, attribute(tag, STYLE, 'page-layout-name'));
          return;
        }
        if (tag.uri === STYLE && BAND_PARTS[tag.local] && masterPage !== undefined) {
          const part = BAND_PARTS[tag.local]!;
          const band: Band = { masterPage, kind: part.kind, variant: part.variant, sink: { blocks: [], items: [] } };
          bands.push(band);
          sink = band.sink;
          bandDepth = depth;
          return;
        }
        if (tag.uri === TEXT && tag.local === 'list-style') {
          listStyle = attribute(tag, STYLE, 'name') ?? '';
          return;
        }
        if (tag.uri === TEXT && (tag.local === 'list-level-style-bullet' || tag.local === 'list-level-style-number' || tag.local === 'list-level-style-image')) {
          const level = Number(attribute(tag, TEXT, 'level'));
          if (listStyle !== undefined && Number.isInteger(level) && level >= 1) {
            styles.setListLevel(listStyle, level - 1, tag.local === 'list-level-style-number' ? 'number' : 'other');
          }
          return;
        }
        // Anything else in a declaration is not read.
        skip = 1;
        return;
      }
      if (tag.uri === OFFICE && DECLARATIONS.has(tag.local)) { declarations++; return; }

      // The body, and a master page's header and footer.
      if (tag.uri === TEXT) {
        switch (tag.local) {
          case 'p': case 'numbered-paragraph': openParagraph(tag, depth, undefined); return;
          case 'h': {
            const level = Number(attribute(tag, TEXT, 'outline-level'));
            openParagraph(tag, depth, Number.isInteger(level) && level >= 1 ? Math.min(level, MAX_HEADING_LEVEL) : 1);
            return;
          }
          case 'span': {
            const name = attribute(tag, TEXT, 'style-name');
            spans.push(name);
            return;
          }
          case 'list': lists.push(attribute(tag, TEXT, 'style-name')); return;
          case 'tab': addText('\t'); return;
          case 'line-break': addText('\n'); return;
          case 's': {
            const count = Number(attribute(tag, TEXT, 'c') ?? '1');
            addText(' '.repeat(Number.isInteger(count) && count > 0 ? Math.min(count, MAX_SPACES) : 1));
            return;
          }
          case 'soft-page-break': sink.items.push({ kind: 'rendered' }); return;
          case 'page-number': case 'page-count':
            field = { field: tag.local === 'page-number' ? 'page' : 'pageCount', shown: '' };
            return;
          default: return; // Wrappers (a link, a section, an index body) are walked into.
        }
      }
      if (tag.uri === TABLE) {
        if (tag.local === 'table') {
          if (table) table.nested++;
          else table = { depth, rows: [], images: [], nested: 0, ...(sink.lastHeading !== undefined ? { underHeading: sink.lastHeading } : {}) };
          return;
        }
        if (table && table.nested === 0) {
          if (tag.local === 'table-row') { table.row = { cells: [], images: [] }; return; }
          if (tag.local === 'table-cell') { table.cell = { paragraphs: [], continuation: false }; return; }
          if (tag.local === 'covered-table-cell') { table.cell = { paragraphs: [], continuation: true }; return; }
        }
        return;
      }
      // An element of a namespace this reader does not know is not read.
      if (tag.uri !== OFFICE && tag.uri !== TABLE && tag.uri !== TEXT) skip = 1;
    },
    close(tag: Tag, depth: number) {
      if (skip) {
        skip--;
        if (noteDepth === depth) noteDepth = 0;
        return;
      }
      if (frame) {
        if (tag.uri === DRAW && tag.local === 'frame' && frame.depth === depth) {
          const f = frame;
          frame = undefined;
          if (f.href !== undefined && !f.object) addImage({ href: f.href, size: f.size, item: f.item });
        }
        return;
      }
      if (declarations > 0 && bandDepth === 0) {
        if (tag.uri === OFFICE && DECLARATIONS.has(tag.local)) { declarations--; return; }
        if (tag.uri === STYLE && (tag.local === 'style' || tag.local === 'default-style') && style) {
          const { isDefault, ...rest } = style;
          styles.add(rest, isDefault);
          style = undefined;
          return;
        }
        if (tag.uri === STYLE && STYLE_PROPERTIES.has(tag.local)) return;
        if (tag.uri === STYLE && tag.local === 'page-layout' && pageLayout) {
          styles.addPageLayout(pageLayout.name, pageLayout.layout);
          pageLayout = undefined;
          return;
        }
        if (tag.uri === STYLE && tag.local === 'master-page') { masterPage = undefined; return; }
        if (tag.uri === TEXT && tag.local === 'list-style') { listStyle = undefined; return; }
        return;
      }
      if (tag.uri === OFFICE && DECLARATIONS.has(tag.local)) { declarations--; return; }
      if (tag.uri === STYLE && BAND_PARTS[tag.local] && bandDepth === depth) {
        sink = story;
        bandDepth = 0;
        return;
      }
      if (tag.uri === TEXT) {
        switch (tag.local) {
          case 'p': case 'h': case 'numbered-paragraph': closeParagraph(depth); return;
          case 'span': spans.pop(); return;
          case 'list': lists.pop(); return;
          case 'page-number': case 'page-count': {
            if (field && paragraph) {
              paragraph.inlines.push({ kind: 'field', field: field.field, shown: field.shown });
              content();
            }
            field = undefined;
            return;
          }
          default: return;
        }
      }
      if (tag.uri === TABLE && table) {
        if (tag.local === 'table') {
          if (table.nested > 0) { table.nested--; return; }
          const t = table;
          table = undefined;
          if (t.rows.length) {
            tableCount++;
            const under = t.underHeading !== undefined ? { underHeading: t.underHeading } : {};
            sink.blocks.push({ kind: 'table', rows: t.rows, ...(t.firstContent !== undefined ? { firstContent: t.firstContent } : {}), ...under });
            for (const { stub, row } of t.images) {
              sink.blocks.push({ kind: 'image', stub, tableRow: { table: tableCount, row }, ...under });
            }
          }
          return;
        }
        if (table.nested === 0) {
          if ((tag.local === 'table-cell' || tag.local === 'covered-table-cell') && table.cell && table.row) {
            const c = table.cell;
            delete table.cell;
            table.row.cells.push(c);
            return;
          }
          if (tag.local === 'table-row' && table.row) {
            const r = table.row;
            delete table.row;
            table.rows.push({ cells: r.cells, images: r.images });
            for (const stub of r.images) table.images.push({ stub, row: table.rows.length });
            return;
          }
        }
      }
    },
    text(value: string) {
      if (skip) {
        if (noteDepth > 0 && value.trim()) hasNote = true;
        return;
      }
      // Text written straight into a frame is the frame's own, never the document's.
      if (frame) return;
      if (field) { field.shown += value; return; }
      addText(value);
    },
  };

  /** The marks of one sink, from its items and the styles its paragraphs use. */
  const marksOf = (sink: Sink): { marks: (Mark | undefined)[]; itemToMark: number[]; sections: string[] } => {
    const marks: (Mark | undefined)[] = [];
    const itemToMark: number[] = [];
    const sections: string[] = [];
    let current = styles.masterPages[0]?.name;
    if (current !== undefined) sections.push(current);
    let started = false;
    for (const item of sink.items) {
      itemToMark.push(marks.length);
      if (item.kind === 'content') { marks.push({ kind: 'content' }); started = true; }
      else if (item.kind === 'rendered') marks.push({ kind: 'rendered' });
      else if (item.kind === 'paragraphStart') {
        const props = styles.paragraph(item.style);
        if (props.masterPage !== undefined && props.masterPage !== current) {
          // A new master page starts here, and it starts a new page (ODF 1.2, 19.467). The
          // document's first paragraph chooses the page it starts on without making a blank one.
          if (!started && sections.length === 1) sections.pop();
          else if (current !== undefined) marks.push({ kind: 'sectionEnd', section: sections.length - 1 });
          current = props.masterPage;
          sections.push(current);
        }
        marks.push(props.breakBefore ? { kind: 'before' } : undefined);
      } else {
        marks.push({ kind: 'paragraphEnd' });
        if (styles.paragraph(item.style).breakAfter) marks.push({ kind: 'hard' });
      }
    }
    return { marks, itemToMark, sections };
  };

  return {
    handlers,
    /** `resolve` fetches each picture's bytes; without it, pictures are left out. */
    finish(resolve?: PictureResolver): OdtContent {
      const { marks, itemToMark, sections } = marksOf(story);
      const pages = resolvePages(marks);
      const placementOf = (firstContent: number | undefined, underHeading: string | undefined): Placement => {
        if (!pages.known) return underHeading !== undefined ? { underHeading } : {};
        const at = firstContent === undefined ? undefined : itemToMark[firstContent];
        return { page: at === undefined || pages.pageAt[at] === undefined ? 1 : pages.pageAt[at]! };
      };
      const inlinesOf = (raw: readonly RawInline[], style: string | undefined): Inline[] => raw.map((i) => (i.kind === 'field'
        ? { kind: 'field', field: i.field, shown: i.shown }
        : { kind: 'text', text: i.text, format: styles.format(style, i.runStyle) }));
      const rowOf = (row: RawRow): TableRow => ({
        cells: row.cells.map((cell) => ({
          inlines: cell.continuation ? [] : cell.paragraphs.flatMap((p, k) => (k === 0 ? inlinesOf(p, undefined) : [{ kind: 'text' as const, text: '\n', format: styles.format(undefined, undefined) }, ...inlinesOf(p, undefined)])),
        })),
      });
      const blockOf = (raw: RawBlock, band: boolean): Block[] => {
        const under = 'underHeading' in raw ? raw.underHeading : undefined;
        if (raw.kind === 'image') {
          const found = resolve?.(raw.stub.href);
          if (!found) return [];
          const placement: Placement = band ? {} : { ...placementOf(raw.stub.item, under), ...(raw.tableRow ? { tableRow: raw.tableRow } : {}) };
          return [{ kind: 'image', ...found, displaySize: raw.stub.size, placement }];
        }
        if (raw.kind === 'table') {
          const table: Table = { kind: 'table', rows: raw.rows.map(rowOf), placement: band ? {} : placementOf(raw.firstContent, under) };
          return [table];
        }
        const inlines = inlinesOf(raw.inlines, raw.style);
        const placement = band ? {} : placementOf(raw.firstContent, under);
        if (raw.kind === 'heading') return [{ kind: 'heading', level: raw.level, inlines, placement }];
        if (raw.kind === 'listItem') return [{ kind: 'listItem', level: raw.level, ordered: styles.ordered(raw.listStyle, raw.level), inlines, placement }];
        return [{ kind: 'paragraph', inlines, placement }];
      };

      const storyBlocks = story.blocks.flatMap((raw) => blockOf(raw, false));
      const headers: HeaderFooter[] = [];
      const footers: HeaderFooter[] = [];
      sections.forEach((name, k) => {
        for (const band of bands.filter((b) => b.masterPage === name)) {
          const blocks = band.sink.blocks.flatMap((raw) => blockOf(raw, true));
          const images = blocks.flatMap((b): DocumentImage[] => (b.kind === 'image' ? [b] : []));
          const lines = blocks.flatMap((b): Inline[][] => (b.kind === 'table'
            ? [[{ kind: 'text', text: tableText(b), format: styles.format(undefined, undefined) }]]
            : isTextBlock(b) ? [[...b.inlines]] : []));
          const inlines = lines.flatMap((line, at) => (at === 0 ? line : [{ kind: 'text' as const, text: '\n', format: styles.format(undefined, undefined) }, ...line]));
          if (inlines.length === 0 && images.length === 0) continue;
          const page = pages.known ? pages.sectionFirstPage[k] : undefined;
          (band.kind === 'header' ? headers : footers).push({
            kind: band.kind, section: k + 1, variant: band.variant, inlines,
            ...(images.length ? { images } : {}),
            ...(page !== undefined ? { page } : {}),
          });
        }
      });
      const layouts: SectionLayout[] = sections.map((name) => {
        const layout = styles.layoutOf(name);
        return {
          width: layout.width, height: layout.height, orient: layout.orient,
          marginTop: layout.marginTop, marginRight: layout.marginRight, marginBottom: layout.marginBottom, marginLeft: layout.marginLeft,
        };
      });
      return { story: storyBlocks, headers, footers, sections: layouts, pagesKnown: pages.known, pageCount: pages.count, hasNote };
    },
  };
}

/**
 * Page numbers from the marks (the Word reader's rule, decision 45, with ODF's own marks):
 * - A page break after a paragraph (fo:break-after="page") always starts a page.
 * - A page break before a paragraph starts a page unless the paragraph is already at the top of
 *   one: at the start of the document, or right after another boundary with no paragraph between.
 * - A soft page break the producer laid out starts a page unless no visible content precedes it.
 * - A new master page starts a page (ODF 1.2, 19.467).
 */
export function resolvePages(marks: readonly (Mark | undefined)[]): {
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
    else if (mark?.kind === 'rendered') { if (!atTop) boundary(); }
    else if (mark?.kind === 'sectionEnd') { boundary(); sectionFirstPage[mark.section + 1] = page; }
  });
  return { known: boundaries > 0, count: page, pageAt, sectionFirstPage };
}
