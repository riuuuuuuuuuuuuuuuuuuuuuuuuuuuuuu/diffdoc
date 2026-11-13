// The shared language for documents (ROADMAP "How DiffDoc works on the inside").
//
// Every reader turns a PDF, Word, text or Markdown file into a DocumentModel:
// an ordered list of headings, paragraphs, list items, tables and images, with
// headers and footers kept apart from the main text. Each piece notes where it
// sits, so the comparers can write section 5 locations without the original file.

import type { Box, DocumentFormat, FileDetails, Size } from './file.ts';

/** SPEC 3.2: the properties a Formatting changed card can name. */
export interface RunFormat {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly font?: string;
  /** Points. */
  readonly size?: number;
  /** "#RRGGBB". Absent means the document's automatic colour. */
  readonly colour?: string;
}

/** A stretch of text with one format. */
export interface TextRun {
  readonly kind: 'text';
  readonly text: string;
  readonly format: RunFormat;
  /** Where the words sit on the page (PDF and scans, OCR-2). */
  readonly box?: Box;
  /** 0 to 1, for text read from a scan (OCR-2). Low values become the "Unsure" marker. */
  readonly confidence?: number;
  /**
   * The word was read with less confidence than the cut-off, so it is left out of the text
   * that is compared (Stage 7 Part D, decision 16). It keeps its place in the layout, so it
   * can never split a paragraph. Its text is empty.
   */
  readonly dropped?: true;
}

/**
 * A page number or page total written by the file itself. Counting up is not a
 * change (3.6). Word's PAGE is "page"; NUMPAGES and SECTIONPAGES are "pageCount".
 */
export interface PageField {
  readonly kind: 'field';
  readonly field: 'page' | 'pageCount';
  /** What the file shows for it, for display only. */
  readonly shown: string;
}

export type Inline = TextRun | PageField;

/** Where a block sits. Locations (section 5) are written from these facts. */
export interface Placement {
  /** PDF page, or Word page when known (DOC-12). Counted from 1. */
  readonly page?: number;
  /** TXT and Markdown, counted from 1. */
  readonly line?: number;
  /** Word without a known page: the nearest heading above. */
  readonly underHeading?: string;
  /** Position on the page, in points (Page layout changed, 3.5). */
  readonly box?: Box;
  /** The text came from reading a picture of the page (3.10). */
  readonly readFromScan?: boolean;
  /** Word: a picture inside a table cell, located "Table N, row M" (SPEC Stage 6 decision 149). Counted from 1. */
  readonly tableRow?: { readonly table: number; readonly row: number };
}

export interface Heading { readonly kind: 'heading'; readonly level: number; readonly inlines: readonly Inline[]; readonly placement: Placement }
export interface Paragraph { readonly kind: 'paragraph'; readonly inlines: readonly Inline[]; readonly placement: Placement }
export interface ListItem {
  readonly kind: 'listItem';
  readonly ordered: boolean;
  /** Nesting depth, counted from 0. */
  readonly level: number;
  readonly inlines: readonly Inline[];
  readonly placement: Placement;
}
export interface TableCell { readonly inlines: readonly Inline[] }
export interface TableRow {
  readonly cells: readonly TableCell[];
  /** A header row, whose cells name the columns of a Table row changed card (3.3). */
  readonly header?: boolean;
}
export interface Table { readonly kind: 'table'; readonly rows: readonly TableRow[]; readonly placement: Placement }
export interface DocumentImage {
  readonly kind: 'image';
  /**
   * The picture's file bytes as stored in the document. Word, a linked picture (decision 149): the link's text,
   * never fetched.
   */
  readonly bytes: Uint8Array;
  /** "image/png", "image/jpeg", "image/webp" (decoded and compared as pictures), else bytes only (decision 136). */
  readonly mediaType: string;
  /** Word: a short name of the stored format for the views ("PNG", "EMF", "link"). */
  readonly formatName?: string;
  /** Size on the page, in points (Image resized, 3.4). */
  readonly displaySize: Size;
  readonly placement: Placement;
}

export type Block = Heading | Paragraph | ListItem | Table | DocumentImage;

/**
 * What a document has that DiffDoc does not compare (decisions 64 and 77).
 * Word: "notes" (never). PDF's "pdfPagesWithoutText" was removed in Stage 7
 * Part F (decision 83): the pages are read from a scan now, so nothing is left
 * out. PDF's "pdfPicturesAndLayout" was removed in Stage 6 Part E (decisions
 * 77, 83, 147), Word's "pictures" in Part G (decisions 64, 149).
 */
export type NotCompared = 'notes';

/** A header or footer, kept apart from the main text (DOC-8). */
export interface HeaderFooter {
  readonly kind: 'header' | 'footer';
  /** The page it was read from (PDF), or the first page of its section (Word, when pages are known). */
  readonly page?: number;
  /** Word: the section it belongs to, counted from 1. Headers are compared section by section (decision 56). */
  readonly section?: number;
  /** Word: which pages of the section it is for. "default" runs throughout the section. */
  readonly variant?: 'default' | 'first' | 'even';
  readonly inlines: readonly Inline[];
  /** Word: the pictures in it, in order (Stage 6 Part G, decision 149). */
  readonly images?: readonly DocumentImage[];
}

export interface PageInfo {
  /** Counted from 1. */
  readonly number: number;
  /** Points. */
  readonly size: Size;
  /** No text layer: the page is a picture of paper (OCR-1). */
  readonly scanned: boolean;
}

/**
 * One Word section's page setup, read from w:sectPr (Stage 6 Part H, SPEC
 * decision 150), in twips (1/1440 inch). Every number is bounded: a missing,
 * non-numeric, negative or absurd value is undefined, never a crash. Margins
 * are read but not compared (decision 150); they are only checked for safety.
 */
export interface SectionLayout {
  /** w:pgSz w:w. Undefined when missing or invalid. */
  readonly width: number | undefined;
  /** w:pgSz w:h. Undefined when missing or invalid. */
  readonly height: number | undefined;
  /** w:orient, when it is one of the two Word values. Read, not used by the comparer. */
  readonly orient: 'portrait' | 'landscape' | undefined;
  /** w:pgMar, bounded. Read for safety, never compared (decision 150). */
  readonly marginTop: number | undefined;
  readonly marginRight: number | undefined;
  readonly marginBottom: number | undefined;
  readonly marginLeft: number | undefined;
}

export interface DocumentModel {
  readonly kind: 'document';
  readonly format: DocumentFormat;
  readonly details: FileDetails;
  /**
   * Title, author, subject and similar (3.7), keyed by the name a Document
   * property changed card shows ("title", "author", "subject", "keywords"...).
   * A property the file does not store is absent, not "".
   */
  readonly properties: Readonly<Record<string, string>>;
  /** The main text as one continuous story, in reading order (DOC-10, DOC-11). */
  readonly story: readonly Block[];
  readonly headers: readonly HeaderFooter[];
  readonly footers: readonly HeaderFooter[];
  /** PDF pages. Empty for formats without fixed pages. */
  readonly pages: readonly PageInfo[];
  /** Word: each section's page setup, in document order (Stage 6 Part H, decision 150). Absent for other formats. */
  readonly sections?: readonly SectionLayout[];
  /**
   * Content the file has that DiffDoc does not compare, so the result says so
   * (decision 64). Word: "notes" (footnotes, endnotes, comments, text boxes),
   * permanent (decision 52).
   */
  readonly notCompared?: readonly NotCompared[];
}
