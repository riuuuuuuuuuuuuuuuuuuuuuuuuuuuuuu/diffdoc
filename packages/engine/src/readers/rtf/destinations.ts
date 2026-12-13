// The destinations of an RTF file: what each one is read as, and what is never read at all
// (Stage 13 Part D; docs/STAGE13_PLAN.md section 3.2, section 5 and Part D).
//
// A destination is a group whose first control word names what the group holds. This reader knows
// the names below; a group that starts with any other control word is a formatting group and its
// text is the document's text, as the RTF specification says. A group that starts with `\*` is an
// ignorable destination: it is skipped whole unless its name is one this reader knows.
//
// Nothing in a skipped destination is ever read as text, and nothing in the file is ever run:
// `\object` and `\objdata` (an embedded object), a `\password` group (a password hash, with or
// without the star), a field's code (`\fldinst`), a bookmark, a revision table, a shape's
// properties and every unknown `{\*\...}` group are skipped; a footnote, a comment and a text
// box are never compared and the result says the file has one.

/** What the reader does with the content of a destination. */
export type Mode =
  /** The document's text (the body, a field's result, a header or a footer). */
  | 'text'
  /** Nothing in the group is read. */
  | 'skip'
  /** A footnote or a comment: never compared, and the file is marked as having one. */
  | 'note'
  /** A shape's text: never compared, and the file is marked as having one. */
  | 'textbox'
  /** A field's instruction: kept to know the field, never text. */
  | 'fieldCode'
  | 'fonttbl' | 'colortbl' | 'stylesheet' | 'info' | 'pict' | 'listtable' | 'listoverridetable'
  /** A header or a footer, kept apart from the body (13.6, Option A). */
  | 'band'
  /** One value of `\info` (the title, the author...). */
  | 'property';

export interface Destination {
  readonly mode: Mode;
  /** A band's kind and variant: `\header` and `\headerr` are the section's default, `\headerl`
   *  its even pages, `\headerf` its first page (and the footers the same way). */
  readonly band?: { readonly kind: 'header' | 'footer'; readonly variant: 'default' | 'first' | 'even' };
  /** The property a value of `\info` stands for, in the shared language's own names. */
  readonly property?: string;
}

const band = (kind: 'header' | 'footer', variant: 'default' | 'first' | 'even'): Destination => ({ mode: 'band', band: { kind, variant } });

/**
 * Every destination this reader knows. A name that is not here is not a destination, so its group
 * is a formatting group and its text is read.
 */
export const DESTINATIONS: Readonly<Record<string, Destination>> = {
  // The text of the document: a field's result is text, and so is a field's own group (its
  // children decide what is kept).
  field: { mode: 'text' },
  fldrslt: { mode: 'text' },
  shppict: { mode: 'text' },

  // Headers and footers, kept apart from the body.
  header: band('header', 'default'),
  headerr: band('header', 'default'),
  headerl: band('header', 'even'),
  headerf: band('header', 'first'),
  footer: band('footer', 'default'),
  footerr: band('footer', 'default'),
  footerl: band('footer', 'even'),
  footerf: band('footer', 'first'),

  // The declarations the reader needs.
  fonttbl: { mode: 'fonttbl' },
  colortbl: { mode: 'colortbl' },
  stylesheet: { mode: 'stylesheet' },
  info: { mode: 'info' },
  pict: { mode: 'pict' },
  listtable: { mode: 'listtable' },
  listoverridetable: { mode: 'listoverridetable' },
  // The groups inside the two list tables; their text is never the document's text.
  list: { mode: 'listtable' },
  listlevel: { mode: 'listtable' },
  listoverride: { mode: 'listoverridetable' },

  // The values of \info that are compared (the Word reader's own names).
  title: { mode: 'property', property: 'title' },
  subject: { mode: 'property', property: 'subject' },
  author: { mode: 'property', property: 'author' },
  keywords: { mode: 'property', property: 'keywords' },
  doccomm: { mode: 'property', property: 'description' },
  category: { mode: 'property', property: 'category' },

  // Never read as text: an embedded object and its data, a field's code, the text of a list
  // marker, a password group and the file's own bookkeeping.
  object: { mode: 'skip' },
  objdata: { mode: 'skip' },
  // A `{\password ...}` group, with or without the star, holds a password hash: it is never
  // document text, and it is skipped as `\object` is (Stage 13 Parts F and G, round 2). No
  // message is added for it.
  password: { mode: 'skip' },
  objclass: { mode: 'skip' },
  objname: { mode: 'skip' },
  objtime: { mode: 'skip' },
  objalias: { mode: 'skip' },
  objsect: { mode: 'skip' },
  result: { mode: 'skip' },
  fldinst: { mode: 'fieldCode' },
  pntext: { mode: 'skip' },
  listtext: { mode: 'skip' },
  revtbl: { mode: 'skip' },
  rsidtbl: { mode: 'skip' },
  generator: { mode: 'skip' },
  xmlnstbl: { mode: 'skip' },
  themedata: { mode: 'skip' },
  colorschememapping: { mode: 'skip' },
  latentstyles: { mode: 'skip' },
  datastore: { mode: 'skip' },
  mmathPr: { mode: 'skip' },
  defchp: { mode: 'skip' },
  defpap: { mode: 'skip' },
  bkmkstart: { mode: 'skip' },
  bkmkend: { mode: 'skip' },
  xe: { mode: 'skip' },
  tc: { mode: 'skip' },
  tcn: { mode: 'skip' },
  ftnsep: { mode: 'skip' },
  ftnsepc: { mode: 'skip' },
  aftnsep: { mode: 'skip' },
  aftnsepc: { mode: 'skip' },
  ftnalt: { mode: 'skip' },
  aftnpar: { mode: 'skip' },
  atnid: { mode: 'skip' },
  atnauthor: { mode: 'skip' },
  atnref: { mode: 'skip' },
  atndate: { mode: 'skip' },
  atrfstart: { mode: 'skip' },
  atrfend: { mode: 'skip' },
  keycode: { mode: 'skip' },
  userprops: { mode: 'skip' },
  protusertbl: { mode: 'skip' },
  pgp: { mode: 'skip' },
  pgptbl: { mode: 'skip' },
  nonshppict: { mode: 'skip' },
  shp: { mode: 'text' },
  shpinst: { mode: 'skip' },
  company: { mode: 'skip' },
  manager: { mode: 'skip' },
  operator: { mode: 'skip' },

  // Never compared, and the result says the file has one (the Word reader's rule).
  footnote: { mode: 'note' },
  annotation: { mode: 'note' },
  shptxt: { mode: 'textbox' },
};

/**
 * The destinations whose text is never read but which are entered even inside a skipped group, so
 * that a footnote, a comment or a text box inside one is still noticed.
 */
export const NOTICED: ReadonlySet<string> = new Set(['footnote', 'annotation', 'shptxt']);
