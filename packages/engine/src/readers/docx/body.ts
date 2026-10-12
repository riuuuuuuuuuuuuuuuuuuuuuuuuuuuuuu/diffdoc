// The body of a Word document: its paragraphs, read from SAX events in one
// pass, never recursively (SPEC Stage 4 decisions 45, 46 and 52).
//
// What is read (decision 46):
// - Every element is walked into unless it is listed in SKIPPED, so text
//   inside hyperlinks, content controls (w:sdt), smart tags, simple fields,
//   inserted and moved-to text and custom XML is never lost.
// - Tracked changes read as if accepted: deleted and moved-from text is skipped.
// - mc:AlternateContent: only the first mc:Choice is read, never mc:Fallback.
// - Field codes (w:instrText) are never text; a field's result is. Results of
//   PAGE and NUMPAGES are left out (they become page fields in Part B2).
// - w:tab is a tab, a w:br with no type or textWrapping is a line break, a
//   w:noBreakHyphen is "-", a w:softHyphen is nothing.
// - Text boxes (w:txbxContent) are not read (decision 52).
// - A table's paragraphs are read as ordinary paragraphs until tables are built.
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

import type { Block, Inline, Placement, RunFormat } from '../../model/document.ts';
import type { Tag, XmlHandlers } from './xml.ts';
import { MC, isW, toggle, wAttr } from './names.ts';
import { ParagraphPropsReader, headingLevel, paragraphProp, type Styles } from './styles.ts';
import type { Numbering } from './numbering.ts';
import { RunPropsReader, resolveFormat } from './format.ts';

/** Elements whose content is never read: deleted text, old versions of properties, text boxes, control properties. */
const SKIPPED = new Set([
  'del', 'moveFrom', 'delText', 'delInstrText',
  'pPrChange', 'rPrChange', 'sectPrChange', 'tblPrChange', 'tblGridChange', 'trPrChange', 'tcPrChange', 'numberingChange',
  'txbxContent', 'sdtPr', 'sdtEndPr',
]);

/** Fields whose result is a page number or total: left out until Part B2 makes them page fields. */
const PAGE_FIELDS = new Set(['PAGE', 'NUMPAGES']);

type Mark =
  | { readonly kind: 'content' }
  | { readonly kind: 'hard' }
  | { readonly kind: 'before' }
  | { readonly kind: 'rendered' }
  /** The end of section `section`; whether it starts a page depends on the next section's type. */
  | { readonly kind: 'sectionEnd'; readonly section: number };

interface Field { instr: string; phase: 'instr' | 'result' }

interface ParagraphBuilder {
  readonly depth: number;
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
}

/** Reads w:body. Hand `handlers` to parsePart, then call `finish`. */
type Kind =
  | { readonly kind: 'paragraph' }
  | { readonly kind: 'heading'; readonly level: number }
  | { readonly kind: 'listItem'; readonly ordered: boolean; readonly level: number };

export function bodyReader(styles: Styles, numbering: Numbering): { handlers: XmlHandlers; finish(): BodyResult } {
  const marks: (Mark | undefined)[] = [];
  const blocks: { kind: Kind; inlines: Inline[]; firstContent: number | undefined; underHeading?: string }[] = [];
  const sectionTypes: string[] = [];
  let lastHeading: string | undefined;

  let skip = 0;
  const alternates: { taken: boolean }[] = [];
  const fields: Field[] = [];
  let paragraph: ParagraphBuilder | undefined;
  let inPPr = 0;
  let inSectPr = 0;
  let sectionType: string | undefined;
  let run: RunPropsReader | undefined;
  let inRPr = 0;
  let format: RunFormat | undefined;
  let inText = false;
  let inInstr = false;
  let text = '';

  const textAllowed = () => fields.every((f) => f.phase === 'result' && !PAGE_FIELDS.has(f.instr.trim().split(/\s+/)[0]?.toUpperCase() ?? ''));
  const content = () => {
    marks.push({ kind: 'content' });
    if (paragraph && paragraph.firstContent === undefined) paragraph.firstContent = marks.length - 1;
  };
  /** The current run's format, worked out once per run from its properties and the paragraph's style. */
  const currentFormat = (): RunFormat => (format ??= resolveFormat(styles, paragraph?.styleId, run?.result() ?? {}));
  const addText = (value: string) => {
    if (!paragraph || value === '' || !textAllowed()) return;
    const f = currentFormat();
    const last = paragraph.inlines.at(-1);
    if (last?.kind === 'text' && sameFormat(last.format, f)) paragraph.inlines[paragraph.inlines.length - 1] = { ...last, text: last.text + value };
    else paragraph.inlines.push({ kind: 'text', text: value, format: f });
    content();
  };

  const handlers: XmlHandlers = {
    open(tag: Tag, depth: number) {
      if (skip) { skip++; return; }
      if (tag.uri === MC) {
        if (tag.local === 'AlternateContent') alternates.push({ taken: false });
        else if (tag.local === 'Choice') {
          const top = alternates.at(-1);
          if (!top || top.taken) skip = 1;
          else top.taken = true;
        } else if (tag.local === 'Fallback') skip = 1;
        return;
      }
      if (!isW(tag)) return;
      const name = tag.local;
      if (SKIPPED.has(name)) { skip = 1; return; }

      // Section properties: in a paragraph's properties (that paragraph ends a section) or at the end of the body.
      if (name === 'sectPr') { inSectPr = depth; sectionType = undefined; return; }
      if (inSectPr) {
        if (name === 'type') sectionType = wAttr(tag, 'val');
        return;
      }

      if (name === 'p') {
        paragraph = { depth, inlines: [], props: new ParagraphPropsReader(), endsSection: false, beforeAt: marks.length };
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
        case 'drawing': case 'pict': case 'object': content(); break;
        case 'fldSimple': fields.push({ instr: wAttr(tag, 'instr') ?? '', phase: 'result' }); break;
        case 'fldChar': {
          const type = wAttr(tag, 'fldCharType');
          if (type === 'begin') fields.push({ instr: '', phase: 'instr' });
          else if (type === 'separate') { const top = fields.at(-1); if (top) top.phase = 'result'; }
          else if (type === 'end') fields.pop();
          break;
        }
        default: break; // Wrappers and anything unknown: walked into.
      }
    },
    close(tag: Tag, depth: number) {
      if (skip) { skip--; return; }
      if (tag.uri === MC) {
        if (tag.local === 'AlternateContent') alternates.pop();
        return;
      }
      if (!isW(tag)) return;
      const name = tag.local;
      if (inSectPr === depth && name === 'sectPr') {
        inSectPr = 0;
        sectionTypes.push(sectionType ?? 'nextPage');
        if (paragraph && inPPr) paragraph.endsSection = true;
        return;
      }
      if (inSectPr) return;
      if (inPPr === depth) { inPPr = 0; return; }
      if (inPPr) return;
      if (inRPr === depth) { inRPr = 0; format = undefined; return; }
      if (inRPr) return;
      if (name === 'r') { run = undefined; format = undefined; return; }
      if (name === 't' && inText) { inText = false; addText(text); return; }
      if (name === 'instrText') { inInstr = false; return; }
      if (name === 'fldSimple') { fields.pop(); return; }
      if (name === 'p' && paragraph && paragraph.depth === depth) {
        const p = paragraph;
        paragraph = undefined;
        const own = p.props.props();
        if (paragraphProp(styles, own, p.styleId, 'pageBreakBefore')) marks[p.beforeAt] = { kind: 'before' };
        if (p.endsSection) marks.push({ kind: 'sectionEnd', section: sectionTypes.length - 1 });
        const words = p.inlines.map((i) => (i.kind === 'text' ? i.text : i.shown)).join('');
        const level = headingLevel(styles, own, p.styleId);
        if (words.trim() === '') return;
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
        if (level !== undefined) lastHeading = words.trim();
      }
    },
    text(value: string) {
      if (skip) return;
      if (inText) text += value;
      else if (inInstr && !inPPr) { const top = fields.at(-1); if (top && top.phase === 'instr') top.instr += value; }
    },
  };

  return {
    handlers,
    finish() {
      const pages = resolvePages(marks, sectionTypes);
      const story: Block[] = blocks.map((b) => {
        const placement: Placement = pages.known
          ? { page: b.firstContent === undefined ? 1 : pages.pageAt[b.firstContent]! }
          : b.underHeading !== undefined ? { underHeading: b.underHeading } : {};
        return { ...b.kind, inlines: b.inlines, placement };
      });
      return { story, pagesKnown: pages.known, pageCount: pages.count };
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
 *   of one: at the start of the document, or right after another boundary.
 * - Word's last-laid-out marker starts a page unless it follows another
 *   boundary with no visible content between: then it is that same boundary.
 *   Before any content it is the first page, already counted.
 */
export function resolvePages(marks: readonly (Mark | undefined)[], sectionTypes: readonly string[]): { known: boolean; count: number; pageAt: number[] } {
  let page = 1;
  let boundaries = 0;
  let atTop = true; // at the top of a page: no visible content since the last boundary or the start
  const pageAt: number[] = [];
  const boundary = () => { page++; boundaries++; atTop = true; };
  marks.forEach((mark, k) => {
    if (mark?.kind === 'content') { atTop = false; pageAt[k] = page; }
    else if (mark?.kind === 'hard') boundary();
    else if (mark?.kind === 'sectionEnd') { if (NEW_PAGE.has(sectionTypes[mark.section + 1] ?? 'continuous')) boundary(); }
    else if (mark?.kind === 'before' || mark?.kind === 'rendered') { if (!atTop) boundary(); }
  });
  return { known: boundaries > 0, count: page, pageAt };
}

const sameFormat = (a: RunFormat, b: RunFormat) =>
  a.bold === b.bold && a.italic === b.italic && a.underline === b.underline
  && a.font === b.font && a.size === b.size && a.colour === b.colour;
