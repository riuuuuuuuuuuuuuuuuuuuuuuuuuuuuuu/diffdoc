// The change catalogue, SPEC.md section 3, as data the type system can read.
//
// Every label DiffDoc can report is a key here. Each entry fixes the label's
// change type (section 2), the content types it may carry (section 4) and the
// location forms it may use (section 5). The change card type in change.ts is
// built from this table, so a label that is not here, a wrong change type, a
// wrong content type or a wrong kind of location is a compile error.

/** SPEC section 2. There is no fourth type. */
export const CHANGE_TYPES = ['Added', 'Removed', 'Modified'] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

/** SPEC section 4: what the content filters use (NAV-6). */
export const CONTENT_TYPES = ['Text', 'Formatting', 'Image', 'Table', 'Page', 'Metadata', 'SVG element', 'Cell'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

/** Location forms from SPEC section 5. The shapes live in location.ts. */
export type LocationKind =
  | 'page' | 'line' | 'underHeading' | 'startOfDocument' | 'header' | 'footer'
  | 'tableRow' | 'area' | 'svgElement' | 'wholeFile' | 'section' | 'cell';

interface LabelSpec {
  readonly type: ChangeType;
  readonly section: string;
  readonly contentTypes: readonly ContentType[];
  readonly locations: readonly LocationKind[];
}

/** Where a block in a document sits: PDF page, Word page, heading or start of document, text line. */
const IN_DOCUMENT = ['page', 'underHeading', 'startOfDocument', 'line'] as const;
/**
 * Where a picture inside a document sits (SPEC Stage 6 decision 149): as a block, or, in Word, in a table cell
 * ("Table N, row M") or in a header or footer ("Header, page N", "Header").
 */
const IMAGE_IN_DOCUMENT = [...IN_DOCUMENT, 'tableRow', 'header', 'footer'] as const;

export const CATALOGUE = {
  // 3.1 Text in documents. Text changed is also the SVG text label (3.9).
  'Paragraph added': { type: 'Added', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'Paragraph removed': { type: 'Removed', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'Text changed': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: [...IN_DOCUMENT, 'svgElement'] },
  'Paragraph moved': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  // 3.1 The code family (Stage 12 Part D): a file read by the line reader has one block
  // per line, so a change names the line it is on (the owner's answer of 2026-11-24,
  // question 12.3: "Line added", "Line removed", "Line changed"). A line that only moved
  // is a Line moved (the owner's answer of 2026-11-26, question 12.11), with the move
  // rule of locked decision 1: the old and the new place linked.
  'Line added': { type: 'Added', section: '3.1', contentTypes: ['Text'], locations: ['line'] },
  'Line removed': { type: 'Removed', section: '3.1', contentTypes: ['Text'], locations: ['line'] },
  'Line changed': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: ['line'] },
  'Line moved': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: ['line'] },
  'Heading added': { type: 'Added', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'Heading removed': { type: 'Removed', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'Heading changed': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'Heading moved': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'List item added': { type: 'Added', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'List item removed': { type: 'Removed', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'List item changed': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },
  'List item moved': { type: 'Modified', section: '3.1', contentTypes: ['Text'], locations: IN_DOCUMENT },

  // 3.2 Formatting. Stage 14 Part B, the owner's answer of 2026-12-16 (evening) to 14.35: a change
  // of a cell's formatting only is a "Formatting changed" card at the cell's location, with the
  // content type Formatting, Minor, and hidden by "Ignore formatting", as in a Word file. Stage 14
  // Part G, the owner's answer of 2026-12-28 to 14.81: a change of the whole file's standard look
  // (its default font, for example) is one "Formatting changed" for the whole file, so the label
  // may also stand at Whole file. Nothing else about the label changes.
  'Formatting changed': { type: 'Modified', section: '3.2', contentTypes: ['Formatting'], locations: [...IN_DOCUMENT, 'cell', 'wholeFile'] },
  'Style changed': { type: 'Modified', section: '3.2', contentTypes: ['Formatting'], locations: IN_DOCUMENT },

  // 3.3 Tables: a table's rows only. Stage 14 Part B had widened the three row labels to a sheet's
  // rows (14.34); the owner's answer of 2026-12-28 to 14.78 replaces 14.34 with labels of their
  // own (3.12), so these are back to what they were before it.
  'Table added': { type: 'Added', section: '3.3', contentTypes: ['Table'], locations: IN_DOCUMENT },
  'Table removed': { type: 'Removed', section: '3.3', contentTypes: ['Table'], locations: IN_DOCUMENT },
  'Table row added': { type: 'Added', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] },
  'Table row removed': { type: 'Removed', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] },
  'Table row changed': { type: 'Modified', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] },
  'Table row moved': { type: 'Modified', section: '3.3', contentTypes: ['Table'], locations: ['tableRow'] },

  // 3.4 Images inside documents
  'Image added': { type: 'Added', section: '3.4', contentTypes: ['Image'], locations: IMAGE_IN_DOCUMENT },
  'Image removed': { type: 'Removed', section: '3.4', contentTypes: ['Image'], locations: IMAGE_IN_DOCUMENT },
  'Image changed': { type: 'Modified', section: '3.4', contentTypes: ['Image'], locations: IMAGE_IN_DOCUMENT },
  'Image moved': { type: 'Modified', section: '3.4', contentTypes: ['Image'], locations: IMAGE_IN_DOCUMENT },
  'Image resized': { type: 'Modified', section: '3.4', contentTypes: ['Image'], locations: IMAGE_IN_DOCUMENT },

  // 3.5 Pages and layout. Page count is a file detail (3.11), not a label.
  'Page added': { type: 'Added', section: '3.5', contentTypes: ['Page'], locations: ['page'] },
  'Page removed': { type: 'Removed', section: '3.5', contentTypes: ['Page'], locations: ['page'] },
  'Page moved': { type: 'Modified', section: '3.5', contentTypes: ['Page'], locations: ['page'] },
  'Page layout changed': { type: 'Modified', section: '3.5', contentTypes: ['Page'], locations: ['page', 'section'] },

  // 3.6 Headers and footers
  'Header added': { type: 'Added', section: '3.6', contentTypes: ['Text'], locations: ['header'] },
  'Header removed': { type: 'Removed', section: '3.6', contentTypes: ['Text'], locations: ['header'] },
  'Header changed': { type: 'Modified', section: '3.6', contentTypes: ['Text'], locations: ['header'] },
  'Footer added': { type: 'Added', section: '3.6', contentTypes: ['Text'], locations: ['footer'] },
  'Footer removed': { type: 'Removed', section: '3.6', contentTypes: ['Text'], locations: ['footer'] },
  'Footer changed': { type: 'Modified', section: '3.6', contentTypes: ['Text'], locations: ['footer'] },

  // 3.7 Document properties. File size is a file detail (3.11), not a label.
  'Document property changed': { type: 'Modified', section: '3.7', contentTypes: ['Metadata'], locations: ['wholeFile'] },

  // 3.8 Image files
  'Area added': { type: 'Added', section: '3.8', contentTypes: ['Image'], locations: ['area'] },
  'Area removed': { type: 'Removed', section: '3.8', contentTypes: ['Image'], locations: ['area'] },
  'Area changed': { type: 'Modified', section: '3.8', contentTypes: ['Image'], locations: ['area'] },
  'Image shifted': { type: 'Modified', section: '3.8', contentTypes: ['Image'], locations: ['wholeFile'] },
  'Image scaled': { type: 'Modified', section: '3.8', contentTypes: ['Image'], locations: ['wholeFile'] },
  'Image rotated': { type: 'Modified', section: '3.8', contentTypes: ['Image'], locations: ['wholeFile'] },
  'Dimensions changed': { type: 'Modified', section: '3.8', contentTypes: ['Metadata'], locations: ['wholeFile'] },
  'Resolution changed': { type: 'Modified', section: '3.8', contentTypes: ['Metadata'], locations: ['wholeFile'] },
  'Format changed': { type: 'Modified', section: '3.8', contentTypes: ['Metadata'], locations: ['wholeFile'] },
  'Metadata changed': { type: 'Modified', section: '3.8', contentTypes: ['Metadata'], locations: ['wholeFile'] },

  // 3.9 SVG, inside the file. Text inside an SVG uses Text changed (section 4).
  'Element added': { type: 'Added', section: '3.9', contentTypes: ['SVG element'], locations: ['svgElement'] },
  'Element removed': { type: 'Removed', section: '3.9', contentTypes: ['SVG element'], locations: ['svgElement'] },
  'Element changed': { type: 'Modified', section: '3.9', contentTypes: ['SVG element'], locations: ['svgElement'] },
  'Element moved': { type: 'Modified', section: '3.9', contentTypes: ['SVG element'], locations: ['svgElement'] },

  // 3.12 Spreadsheets (Stage 14 Part B, the owner's answers of 2026-12-16 to 14.1, 14.3 and 14.4):
  // the three cell labels, each with the content type "Cell" and the location form of a cell.
  //
  // Stage 14 Part G, the owner's answers of 2026-12-28: "A whole row, column or sheet that is
  // added, removed or moved is one change with a label of its own: "Row added", "Row removed",
  // "Row moved", "Column added", "Column removed", "Column moved", "Sheet added", "Sheet removed",
  // "Sheet moved". Each counts as 1. This replaces 14.34, and the part of 14.3 that reports a
  // column or a sheet as a group of cells." (14.78), and "A sheet whose tab got another name is
  // "Sheet renamed", and a sheet that stands at another place among the tabs is "Sheet moved", one
  // change each. The cells inside are still compared." (14.79). Each has the content type "Cell"
  // and the cell location in the form that names it: the row, the column or the sheet (14.4).
  'Cell added': { type: 'Added', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Cell removed': { type: 'Removed', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Cell changed': { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Row added': { type: 'Added', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Row removed': { type: 'Removed', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Row moved': { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Column added': { type: 'Added', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Column removed': { type: 'Removed', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Column moved': { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Sheet added': { type: 'Added', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Sheet removed': { type: 'Removed', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Sheet renamed': { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
  'Sheet moved': { type: 'Modified', section: '3.12', contentTypes: ['Cell'], locations: ['cell'] },
} as const satisfies Record<string, LabelSpec>;

export type ChangeLabel = keyof typeof CATALOGUE;
export type TypeOf<L extends ChangeLabel> = (typeof CATALOGUE)[L]['type'];
export type ContentTypeOf<L extends ChangeLabel> = (typeof CATALOGUE)[L]['contentTypes'][number];
export type LocationKindOf<L extends ChangeLabel> = (typeof CATALOGUE)[L]['locations'][number];

/**
 * Labels whose card links an old and a new position (locked decision 1, DOC-3). A sheet's row,
 * column and sheet moves link both places too (Stage 14 Part G, 14.78).
 */
export type MovedLabel =
  | 'Paragraph moved' | 'Line moved' | 'Heading moved' | 'List item moved' | 'Table row moved'
  | 'Image moved' | 'Page moved' | 'Element moved' | 'Row moved' | 'Column moved' | 'Sheet moved';

/** Labels drawn as numbered areas on a picture (3.8). */
export type AreaLabel = 'Area added' | 'Area removed' | 'Area changed';
