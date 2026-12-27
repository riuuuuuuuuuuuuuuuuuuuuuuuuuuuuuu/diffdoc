// The change card, SPEC.md section 4.
//
// ChangeCard is a union with one member per label in the catalogue. Picking a
// label fixes the change type, the allowed content types, the allowed location
// forms, which value fields exist and the label's extra detail. Getting any of
// these wrong does not compile.

import type {
  AreaLabel, ChangeLabel, ContentTypeOf, LocationKindOf, MovedLabel, TypeOf,
} from './catalogue.ts';
import type { LocationOfKind } from './location.ts';
import type { Box, Raster } from './file.ts';
import type { CellValue } from './sheet.ts';
import { MESSAGES } from './messages.ts';

/** SPEC section 4. Minor changes are what the "ignore minor differences" switches hide. */
export type Significance = 'Major' | 'Minor';

/**
 * SPEC 3.10. The words of the markers are the MESSAGES entries (Stage 7 Part E), so the card and
 * the site always say the same thing.
 */
export type Marker = typeof MESSAGES.markerReadFromScan | typeof MESSAGES.markerUnsure;

/** Changes that belong together share a group id (RES-4). Display only: groups never change the summary. */
export type GroupId = string & { readonly __brand: 'GroupId' };

/** One piece of a word-level comparison: the card "shows exactly which words" (3.1). */
export interface WordPart {
  readonly op: 'same' | 'removed' | 'added';
  readonly text: string;
}

/**
 * The properties a Formatting changed card can name (3.2). Stage 14 Part C, the owner's answer of
 * 2026-12-16, 14.40: a card may name two more properties, "number format" and "fill colour", for a
 * cell's number format (1000 against 1,000) and its fill colour (14.35). The other six names are
 * unchanged. Stage 14 Part G, the owner's answer of 2026-12-28, 14.83: "A change of a cell's border
 * or alignment alone is a "Formatting changed" too, Minor, and hidden by "Ignore formatting". The
 * names of 14.40 grow by "border" and "alignment"."
 */
export type FormattingProperty =
  | 'bold' | 'italic' | 'underline' | 'font' | 'size' | 'colour'
  | 'number format' | 'fill colour' | 'border' | 'alignment';

/**
 * The kinds of block a Style changed card moves between (3.2). A heading
 * names its level, so a level 2 heading that became a level 3 one is a
 * Style changed too: "Heading 2" to "Heading 3".
 */
export type BlockStyle = `Heading ${number}` | 'Paragraph' | 'List item';

/** A changed cell in a Table row changed card: "the card names which cells" (3.3). */
export interface CellChange {
  /** Counted from 1, left to right. */
  readonly column: number;
  /** The column's header text, where the table has a header row. */
  readonly header?: string;
  readonly oldValue: string;
  readonly newValue: string;
}

/** What an Element changed card names (3.9): attributes, styles or geometry. */
export interface ElementPropertyChange {
  readonly kind: 'attribute' | 'style' | 'geometry';
  readonly name: string;
  readonly oldValue?: string;
  readonly newValue?: string;
}

/**
 * What a Cell changed card shows beside its values (Stage 14 Part B; the plan's section 3.4 and the
 * owner's answers of 2026-12-16 to 14.5, 14.6 and, in the evening, 14.35).
 *
 * The values themselves are the card's own `oldValue` and `newValue`: what the cell held and what
 * it holds, as the user sees it. `formula` is the formula **as text** (as the file stores it in an
 * XLSX or an ODS, and as Excel shows it in an XLS, 14.63), never calculated, and it is there
 * whenever either file's cell has one: `old` equal to `new` says the formula is the same and only
 * the stored value differs (14.6). **"Cell changed" is for the value and the formula only** (14.35): a change of a cell's
 * formatting alone is a "Formatting changed" card at the cell's location, so this detail holds no
 * number format.
 *
 * Stage 14 Part G (the owner's answers of 2026-12-28):
 * - `kinds`: what each value is (14.84: "A number and the same characters stored as a text are
 *   different, and the change says which one is the text"), so "12" the text against 12 the number
 *   says which one is the text, although the two values are written the same.
 * - `words`: for a text that became another text, the words that changed, as a "Text changed" card
 *   shows them.
 * - `formula.rewritten`: the old formula with its references moved to where their cells went (the
 *   rows, the columns and the sheets the comparison paired), written only when it is not the old
 *   formula itself. When the old and the new text are the same and the rewritten one is not (a
 *   program inserted a row and did not adjust the formula), the formula now points at other cells,
 *   and the three texts are kept.
 */
export interface CellDetail {
  readonly kinds?: { readonly old: CellValueKind; readonly new: CellValueKind };
  readonly words?: readonly WordPart[];
  readonly formula?: { readonly old?: string; readonly new?: string; readonly rewritten?: string };
}

/** What a cell holds, by kind (model/sheet.ts): a text, a number, a boolean, an error, a date, or nothing. */
export type CellValueKind = CellValue['kind'];

/** Where a sheet stands among the tabs, before and after (14.79), counted from 1. */
export interface SheetMoveDetail {
  readonly oldPosition: number;
  readonly newPosition: number;
}

/** A numbered area: its box (IMG-3) and a crop from each image (IMG-4). */
export interface AreaDetail {
  /** Pixels. In new-image coordinates, or old-image coordinates for Area removed. */
  readonly box: Box;
  readonly crops: { readonly old: Raster; readonly new: Raster };
}

/** Label-specific detail the spec says a card shows. Labels not listed carry none. */
interface DetailByLabel {
  'Text changed': { readonly words: readonly WordPart[] };
  'Line changed': { readonly words: readonly WordPart[] };
  'Heading changed': { readonly words: readonly WordPart[] };
  'List item changed': { readonly words: readonly WordPart[] };
  'Formatting changed': { readonly property: FormattingProperty; readonly text: string };
  'Style changed': { readonly oldStyle: BlockStyle; readonly newStyle: BlockStyle };
  'Table row changed': { readonly cells: readonly CellChange[] };
  'Header added': { readonly runsThroughout: boolean };
  'Header removed': { readonly runsThroughout: boolean };
  /** `words`: the exact words that changed. */
  'Header changed': { readonly runsThroughout: boolean; readonly words: readonly WordPart[] };
  'Footer added': { readonly runsThroughout: boolean };
  'Footer removed': { readonly runsThroughout: boolean };
  /** `words`: the exact words that changed. */
  'Footer changed': { readonly runsThroughout: boolean; readonly words: readonly WordPart[] };
  'Document property changed': { readonly property: string };
  'Area added': AreaDetail;
  'Area removed': AreaDetail;
  'Area changed': AreaDetail;
  /** Pixels; positive means right and down (10: "direction and distance"). */
  'Image shifted': { readonly dx: number; readonly dy: number };
  /** 125 means the content is 125% of its old size (10: "the right percentage"). */
  'Image scaled': { readonly percent: number };
  'Image rotated': { readonly degrees: number; readonly direction: 'clockwise' | 'anticlockwise' };
  'Metadata changed': { readonly property: string };
  'Element changed': { readonly changed: readonly [ElementPropertyChange, ...ElementPropertyChange[]] };
  /** The formula of a changed cell (Stage 14 Part B, 14.5, 14.6 and 14.35: the value and the formula only). */
  'Cell changed': CellDetail;
  /** Where the sheet stood among the tabs and where it stands now (Stage 14 Part G, 14.79). */
  'Sheet moved': SheetMoveDetail;
}

type DetailOf<L extends ChangeLabel> = L extends keyof DetailByLabel
  ? { readonly detail: DetailByLabel[L] }
  : { readonly detail?: never };

/** Added has only a new value, Removed only an old one, Modified may have both. */
type ValuesOf<L extends ChangeLabel> =
  TypeOf<L> extends 'Added' ? { readonly newValue?: string; readonly oldValue?: never }
  : TypeOf<L> extends 'Removed' ? { readonly oldValue?: string; readonly newValue?: never }
  : { readonly oldValue?: string; readonly newValue?: string };

/** Moves link both positions (locked decision 1). `location` is the new one. */
type MoveOf<L extends ChangeLabel> = L extends MovedLabel
  ? { readonly oldLocation: LocationOfKind<LocationKindOf<L>> }
  : { readonly oldLocation?: never };

type CardFor<L extends ChangeLabel> = {
  readonly type: TypeOf<L>;
  readonly label: L;
  readonly location: LocationOfKind<LocationKindOf<L>>;
  readonly contentType: ContentTypeOf<L>;
  readonly significance: Significance;
  readonly group?: GroupId;
  readonly markers?: readonly Marker[];
} & ValuesOf<L> & MoveOf<L> & DetailOf<L>;

/** One change, as listed, filtered, counted and exported (SPEC section 4). */
export type ChangeCard = { [L in ChangeLabel]: CardFor<L> }[ChangeLabel];

/** The card for one particular label. */
export type ChangeCardOf<L extends ChangeLabel> = Extract<ChangeCard, { label: L }>;

/** An area drawn by the SVG picture view (3.9). Same shape as an area card, never counted. */
export type AreaCard = ChangeCardOf<AreaLabel>;
