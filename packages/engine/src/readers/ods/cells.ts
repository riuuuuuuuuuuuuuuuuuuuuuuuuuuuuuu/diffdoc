// The tables of an ODS file's content.xml, walked once (Stage 14 Part D, the plan's Part D:
// "content.xml for the tables, rows and cells", and the brief's "THE REPEATS (the important
// part)").
//
// The same walk serves two callers: the reader that keeps the cells, and the exact count that runs
// before anything is kept. With `keep` off, no cell object is made, no value is built and no text
// is put together; only the counts are returned.
//
// A cell is a cell when it holds a value or a formula, or when it is empty but has a format that
// sets something. An empty cell with no format is not a cell (the shared language's rule,
// model/sheet.ts), so a sheet that only grew at the bottom holds nothing there.
//
// THE DEFAULT CELL STYLES (the owner's answers of 2026-12-17 and 2026-12-24, 14.45 and 14.66). A
// cell that holds a value and names no style of its own takes the default cell style its row names
// (`table:default-cell-style-name`), else the one its column names. When both name one, the cell
// has the row's style whole, with its parents, and nothing of the column's: that is how LibreOffice
// shows the two (14.66), measured with LibreOffice 26.2 on twelve pairs of styles, among them two
// that name the same property and two that each stand on a parent of their own
// (review-shots/s14-e-round7.md). An empty cell is never made a cell this
// way, so a formatted column does not turn a million empty cells into cells and no count moves. A
// cell that names a style keeps it, even a style that sets nothing. The columns are counted through
// their repeats and never expanded: a run of columns that names one default is one entry, however
// many columns it covers.
//
// THE DATA AREA (the owner's answer of 2026-12-18, 14.48). An empty cell that has only a format is
// a cell only inside its sheet's data area: A1 to the last row that holds a value and the last
// column that holds a value, each found on its own. Formatted empty cells beyond it are dropped,
// like the trailing empty run, so a sheet coloured as a whole is read. A cell that holds a value
// always counts, and the defaults of 14.45 still reach value cells only. Every walk finds the data
// areas as it goes (no element is kept for them); a walk that is given the areas clips a repeated
// run to them by arithmetic, so nothing is ever expanded to find the count.
//
// THE REPEATS. `table:number-rows-repeated` and `table:number-columns-repeated` are counted and
// never expanded into memory for empty cells:
// - a repeated cell that holds a value or a format is N cells, and each counts towards the cell
//   limit; the row it sits in, repeated M times, makes M rows of them;
// - an empty repeat only moves the row or column number;
// - a trailing run of empty rows (the whole-sheet-height row LibreOffice writes) is dropped and
//   does not count: it is held back until a row with a cell comes, and never committed when none
//   does.
// A repeat whose count would pass the limit is refused by the count that runs before anything is
// kept, and again, as the backstop, before the keeping walk expands a row.
//
// The formula is kept as the file stores it: the text of `table:formula`, the "of:=" prefix
// included, with nothing calculated; only another document it uses is named by its file name, not
// its whole address (14.69, links.ts). A cell covered by a merged range (`table:covered-table-cell`)
// is dropped, so a merged range is one cell in its top-left corner; it still counts as the cell
// the file holds.
//
// THE COPY OF A LINKED SHEET (the owner's answer of 2026-12-27, 14.77). LibreOffice keeps a copy of
// the sheet a formula links to as one more table of the spreadsheet, and never shows it as a sheet;
// it tells that table by its name alone (links.ts, isLinkedSheetCopy). Such a table is no sheet: it
// takes no position, its cells are neither kept nor counted, and its rows, columns and styles are
// not read. Its XML is still parsed under the same bounds as the rest of the part. A sheet linked
// with Insert Sheet from File has an ordinary name and is read like any other.
//
// The walk is written for a sheet of a million cells: nothing is allocated per element, and a
// cell's attributes are read in one pass over them.

import type { CellFormat, CellValue, Sheet, SheetCell } from '../../model/sheet.ts';
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { Package } from '../docx/package.ts';
import { parsePart, type XmlHandlers } from '../docx/xml.ts';
import { ReadRefusal, damaged } from '../refusal.ts';
import { isLinkedSheetCopy, linkedFormula } from './links.ts';
import { DRAW, OFFICE, TABLE, TEXT, attribute, type Tag } from './names.ts';
import type { StyleTable } from './styles.ts';

/**
 * The data area of one sheet (14.48): the last row and the last column that hold a value, each
 * counted from 1. Both are 0 for a sheet that holds no value: such a sheet has no data area.
 */
export interface DataArea {
  readonly rows: number;
  readonly columns: number;
}

/** What one walk of content.xml found. */
export interface TablesWalk {
  /** The sheets of the file, in file order. Empty when the walk only counts. */
  readonly sheets: Sheet[];
  /** How many sheets the file holds. */
  readonly tables: number;
  /** How many cells the file holds. */
  readonly fileCells: number;
  /** How many cells the largest sheet holds. */
  readonly sheetCells: number;
  /** The data area of every sheet, in file order (14.48). */
  readonly areas: readonly DataArea[];
}

type MutableCell = { -readonly [K in keyof SheetCell]: SheetCell[K] };

/** One cell element of a row that is a cell, before the row's repeat is worked out. */
interface KeptCell {
  readonly column: number;
  readonly repeat: number;
  readonly value: CellValue;
  readonly formula?: string;
  readonly format?: CellFormat;
  /**
   * The cell names no style and its row names none, and it is repeated across columns: each
   * column's own default is looked up when the cell is expanded.
   */
  readonly byColumn?: boolean;
}

/** A run of columns of one sheet that name the same default cell style; the columns count from 1. */
interface ColumnDefault {
  from: number;
  to: number;
  readonly name: string;
}

const WHOLE_NUMBER = /^\d+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** How many spaces one text:s element may stand for; a bigger count is cut (a hostile value). */
const MAX_SPACES = 1_000;

/** The wrappers a table's rows may sit in (ODF 1.2, 9.1.2): header rows, rows and row groups. */
const ROW_GROUPS: ReadonlySet<string> = new Set(['table-header-rows', 'table-rows', 'table-row-group']);

/** The wrappers a table's columns may sit in (ODF 1.2, 9.1.6): header columns, columns and column groups. */
const COLUMN_GROUPS: ReadonlySet<string> = new Set(['table-header-columns', 'table-columns', 'table-column-group']);

/** A style name as the file writes it; an empty name names none, as LibreOffice reads it. */
function named(raw: string | undefined): string | undefined {
  return raw === undefined || raw === '' ? undefined : raw;
}

/**
 * What a cell may hold that is not its text: a comment, a note, a picture or any other drawing, a
 * table inside the cell, a ruby's reading. Their text is never the text of the cell.
 */
function notText(tag: Tag): boolean {
  switch (tag.uri) {
    case DRAW: return true;
    case OFFICE: return tag.local === 'annotation';
    case TEXT: return tag.local === 'note' || tag.local === 'ruby-text';
    case TABLE: return tag.local === 'table';
    default: return false;
  }
}

/** A repeat count as the file writes it: a whole number of at least 1 (ODF 1.2, 18.2). */
function repeatOf(raw: string): number {
  if (!WHOLE_NUMBER.test(raw)) throw damaged();
  const number = Number(raw);
  if (number < 1) throw damaged();
  return number;
}

/** A number as the file writes it (an xsd:double); anything else is a damaged file. */
function numberOf(raw: string): number {
  const text = raw.trim();
  const number = NUMBER.test(text) ? Number(text) : Number.NaN;
  if (!Number.isFinite(number)) throw damaged();
  return number;
}

/**
 * A boolean as the file writes it. ODF 1.2 says "true" or "false"; a whole number is read as
 * LibreOffice reads it, so that 0 is false and any other number is true. The real file
 * cachedValue.ods writes `office:boolean-value="8"` for a cell that shows TRUE. Anything else is
 * a damaged file.
 */
function booleanOf(raw: string): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (WHOLE_NUMBER.test(raw)) return Number(raw) !== 0;
  throw damaged();
}

/** An attribute of the table namespace, by the name every producer writes first. */
function tableAttribute(tag: Tag, local: string): string | undefined {
  const direct = tag.attributes[`table:${local}`];
  if (direct !== undefined && direct.uri === TABLE) return direct.value;
  return attribute(tag, TABLE, local);
}

/**
 * Walk content.xml. `styles` answers whether a cell has a format; `feed`, when given, is told
 * every event first, so the automatic styles of content.xml are read in the same pass as the
 * count that runs before anything is kept.
 *
 * `areas`, when given, are the data areas of the sheets (14.48): an empty cell that has only a
 * format is then a cell inside its sheet's data area only. Without them every formatted empty cell
 * is counted wherever it is, which is the bound the first count works with.
 */
export function walkTables(pkg: Package, part: string, styles: StyleTable, keep: boolean, feed?: XmlHandlers, areas?: readonly DataArea[]): TablesWalk {
  const sheets: Sheet[] = [];
  const found: DataArea[] = [];
  let tables = 0;
  let fileCells = 0;
  let sheetCells = 0;
  // The sheet being read.
  let sheetName = '';
  let sheetDepth = 0;
  let spreadsheetDepth = 0;
  let sheetCount = 0;
  /** Rows with a cell so far; the empty rows before them are committed when a row with a cell comes. */
  let rowNumber = 0;
  let pendingEmpty = 0;
  let maxRow = 0;
  let maxColumn = 0;
  let cells: SheetCell[] = [];
  /** The data area of the sheet being read, as this walk finds it (14.48). */
  let areaRows = 0;
  let areaColumns = 0;
  /** The data area of the sheet being read, when the walk is given one: a formatted empty cell beyond it is no cell. */
  let clipping = false;
  let clipRows = 0;
  let clipColumns = 0;
  // The row being read.
  let rowDepth = 0;
  let rowRepeat = 1;
  let rowCells = 0;
  /** How many columns of the row hold a value (the data area's last row is the last row with one). */
  let rowValues = 0;
  let nextColumn = 1;
  let kept: KeptCell[] = [];
  /** The default cell style the row being read names, when it names one (14.45). */
  let rowDefault: string | undefined;
  /** The runs of columns of the sheet that name a default cell style, in column order (14.45). */
  let columnDefaults: ColumnDefault[] = [];
  /** How many columns of the sheet the file has declared so far. */
  let columnsDeclared = 0;
  // The cell being read.
  let cellDepth = 0;
  let column = 0;
  let cellRepeat = 1;
  let covered = false;
  let styleName: string | undefined;
  let type: string | undefined;
  let formula: string | undefined;
  let value: string | undefined;
  let dateValue: string | undefined;
  let timeValue: string | undefined;
  let booleanValue: string | undefined;
  let stringValue: string | undefined;
  let paragraphs = 0;
  let inParagraph = false;
  let text = '';
  let shown = '';
  /** Whether the cell shows any text at all: the count that keeps nothing builds no string. */
  let hasText = false;
  /** How deep inside a comment, a note, a picture or a table of the cell the walk is. */
  let skip = 0;
  /** The local names of the table-namespace elements that are open, by depth. */
  const names: string[] = [];
  /** The depth of the copy of a linked workbook's sheet the walk is inside (14.77); 0 when it is in none. */
  let linkedCopyDepth = 0;

  /** A piece of the text a cell shows. The walk that only counts notes that there is one. */
  const add = (piece: string): void => {
    if (piece === '') return;
    if (keep) text += piece;
    else hasText = true;
  };

  /**
   * Whether the cell holds something. A cell with no value type holds something only when it
   * shows text; a cell with a type holds the value its type names, and one that names no value is
   * a damaged file (ODF 1.2, 19.385: the value attribute of the type "shall contain the value").
   */
  const holds = (): boolean => {
    if (formula !== undefined) return true;
    switch (type) {
      case undefined: return keep ? shown !== '' : hasText;
      case 'string': return true;
      case 'float': case 'percentage': case 'currency': if (value === undefined) throw damaged(); return true;
      case 'date': if (dateValue === undefined) throw damaged(); return true;
      case 'time': if (timeValue === undefined) throw damaged(); return true;
      case 'boolean': if (booleanValue === undefined) throw damaged(); return true;
      case 'void': return false;
      default: throw damaged();
    }
  };

  /** What the cell holds, as the shared language says it. */
  const valueOf = (holdsValue: boolean): CellValue => {
    if (!holdsValue) return { kind: 'empty' };
    switch (type) {
      // A formula with no stored result and no text of its own: the file holds no value.
      case undefined: return shown !== '' ? { kind: 'text', text: shown } : { kind: 'empty' };
      // The text a string cell shows; a cell that shows nothing is read from its own value.
      case 'string': return { kind: 'text', text: paragraphs > 0 ? shown : (stringValue ?? '') };
      case 'float': case 'percentage': case 'currency': return { kind: 'number', number: numberOf(value!) };
      case 'date': return { kind: 'date', stored: dateValue! };
      // A time is a duration the file writes out ("PT09H00M00S"); it is kept as the text stored.
      case 'time': return { kind: 'date', stored: timeValue! };
      case 'boolean': return { kind: 'boolean', boolean: booleanOf(booleanValue!) };
      default: return { kind: 'empty' };
    }
  };

  /**
   * The default cell style a column names, for a column counted from 1; undefined when the column
   * names none. The runs are in column order and never overlap, so a binary search finds the one.
   */
  const columnDefaultName = (at: number): string | undefined => {
    let low = 0;
    let high = columnDefaults.length - 1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      const run = columnDefaults[middle]!;
      if (at < run.from) high = middle - 1;
      else if (at > run.to) low = middle + 1;
      else return run.name;
    }
    return undefined;
  };

  const openCell = (tag: Tag, depth: number, isCovered: boolean): void => {
    let repeat = 1;
    let style: string | undefined;
    let kind: string | undefined;
    let cellFormula: string | undefined;
    let cellValue: string | undefined;
    let cellDate: string | undefined;
    let cellTime: string | undefined;
    let cellBoolean: string | undefined;
    let cellString: string | undefined;
    const attributes = tag.attributes;
    for (const key in attributes) {
      const a = attributes[key];
      if (a === undefined) continue;
      switch (a.local) {
        case 'number-columns-repeated': if (a.uri === TABLE) repeat = repeatOf(a.value); break;
        case 'style-name': if (a.uri === TABLE) style = named(a.value); break;
        case 'formula': if (a.uri === TABLE) cellFormula = a.value; break;
        case 'value-type': if (a.uri === OFFICE) kind = a.value; break;
        case 'value': if (a.uri === OFFICE) cellValue = a.value; break;
        case 'date-value': if (a.uri === OFFICE) cellDate = a.value; break;
        case 'time-value': if (a.uri === OFFICE) cellTime = a.value; break;
        case 'boolean-value': if (a.uri === OFFICE) cellBoolean = a.value; break;
        case 'string-value': if (a.uri === OFFICE) cellString = a.value; break;
        default: break;
      }
    }
    column = nextColumn;
    cellRepeat = repeat;
    covered = isCovered;
    styleName = style;
    type = kind;
    formula = cellFormula;
    value = cellValue;
    dateValue = cellDate;
    timeValue = cellTime;
    booleanValue = cellBoolean;
    stringValue = cellString;
    paragraphs = 0;
    inParagraph = false;
    text = '';
    shown = '';
    hasText = false;
    skip = 0;
    cellDepth = depth;
  };

  const finishCell = (): void => {
    const holdsValue = holds();
    // 14.45: a cell that holds a value and names no style of its own takes the default cell style
    // its row names, else the one its column names; the row's wins, whatever the row's style sets.
    // An empty cell is never made a cell this way, and a cell that names a style keeps it.
    let format = styles.formatOf(styleName);
    let byColumn = false;
    if (styleName === undefined && holdsValue && keep) {
      if (rowDefault !== undefined) format = styles.formatOf(rowDefault);
      else if (cellRepeat === 1) format = styles.formatOf(columnDefaultName(column));
      else byColumn = true;
    }
    // 14.48: a cell that holds a value always counts and widens the data area; an empty cell with
    // only a format counts inside the data area only, and a repeated one is clipped to the last
    // value column by arithmetic, never expanded.
    let repeat = cellRepeat;
    if (holdsValue) {
      rowValues += cellRepeat;
      if (column + cellRepeat - 1 > areaColumns) areaColumns = column + cellRepeat - 1;
    } else if (clipping && format !== undefined) {
      if (column > clipColumns) repeat = 0;
      else if (column + cellRepeat - 1 > clipColumns) repeat = clipColumns - column + 1;
    }
    if (holdsValue || (format !== undefined && repeat > 0)) {
      rowCells += repeat;
      if (keep && !covered) {
        kept.push({
          column, repeat, value: valueOf(holdsValue),
          // 14.69: another document the formula uses is named by its file name only (links.ts).
          ...(formula !== undefined ? { formula: linkedFormula(formula) } : {}),
          ...(format !== undefined ? { format } : {}),
          ...(byColumn ? { byColumn } : {}),
        });
      }
    }
    nextColumn = column + cellRepeat;
  };

  const finishRow = (): void => {
    rowDepth = 0;
    const first = rowNumber + pendingEmpty + 1;
    // The data area's last row is the last row that holds a value, repeats included (14.48).
    if (rowValues > 0) areaRows = first + rowRepeat - 1;
    // The rows of a repeated row that lie below the last value row hold no cell.
    const rows = clipping ? Math.max(0, Math.min(first + rowRepeat - 1, clipRows) - first + 1) : rowRepeat;
    if (rowCells === 0 || rows === 0) { pendingEmpty += rowRepeat; return; }
    const added = rowCells * rows;
    // The backstop of the keeping walk: a repeat that would pass a limit is refused here, before
    // one row of it is expanded. (The count that runs first has already refused such a file.)
    if (keep && (sheetCount + added > LIMITS.sheetCells || fileCells + added > LIMITS.fileCells)) {
      throw new ReadRefusal(MESSAGES.spreadsheetTooManyCells(fileCells + added,
        sheetCount + added > LIMITS.sheetCells ? LIMITS.sheetCells : LIMITS.fileCells));
    }
    rowNumber += pendingEmpty;
    pendingEmpty = 0;
    if (keep) {
      for (let r = 0; r < rows; r++) {
        const row = first + r;
        for (const entry of kept) {
          const last = entry.column + entry.repeat;
          for (let c = entry.column; c < last; c++) {
            const cell: MutableCell = { row, column: c, value: entry.value };
            if (entry.formula !== undefined) cell.formula = entry.formula;
            // A cell repeated across columns takes each column's own default (14.45).
            const format = entry.byColumn ? styles.formatOf(columnDefaultName(c)) : entry.format;
            if (format !== undefined) cell.format = format;
            cells.push(cell);
            if (row > maxRow) maxRow = row;
          }
          if (last - 1 > maxColumn) maxColumn = last - 1;
        }
      }
      kept = [];
    }
    rowNumber += rowRepeat;
    sheetCount += added;
    fileCells += added;
    if (sheetCount > sheetCells) sheetCells = sheetCount;
  };

  const finishSheet = (): void => {
    if (keep) {
      sheets.push({
        name: sheetName, position: tables, cells,
        ...(maxRow > 0 ? { range: { rows: maxRow, columns: maxColumn } } : {}),
      });
    }
    found.push({ rows: areaRows, columns: areaColumns });
    sheetDepth = 0;
    sheetCount = 0;
    rowNumber = 0;
    pendingEmpty = 0;
    maxRow = 0;
    maxColumn = 0;
    cells = [];
    areaRows = 0;
    areaColumns = 0;
    clipping = false;
    clipRows = 0;
    clipColumns = 0;
    rowDefault = undefined;
    columnDefaults = [];
    columnsDeclared = 0;
  };

  parsePart(pkg, part, {
    open(tag, depth) {
      feed?.open?.(tag, depth);
      const local = tag.local;
      names[depth - 1] = tag.uri === TABLE ? local : '';
      names.length = depth;
      if (linkedCopyDepth !== 0) return;
      if (cellDepth !== 0) {
        // Inside a cell: only the text of its own paragraphs is the text of the cell.
        if (notText(tag)) { skip++; return; }
        if (depth === cellDepth + 1 && tag.uri === TEXT && (local === 'p' || local === 'h')) {
          paragraphs++;
          inParagraph = true;
          text = '';
          return;
        }
        if (inParagraph && skip === 0 && tag.uri === TEXT) {
          if (local === 's') {
            const count = Number(attribute(tag, TEXT, 'c') ?? '1');
            add(' '.repeat(Number.isInteger(count) && count > 0 ? Math.min(count, MAX_SPACES) : 1));
          } else if (local === 'tab') add('\t');
          else if (local === 'line-break') add('\n');
        }
        return;
      }
      if (tag.uri === TABLE) {
        if (local === 'table') {
          // A sheet is a table written straight into the spreadsheet; a table inside a cell or
          // anywhere else is not a sheet.
          if (spreadsheetDepth !== 0 && depth === spreadsheetDepth + 1) {
            const name = tableAttribute(tag, 'name');
            if (name === undefined) throw damaged();
            // 14.77: the copy LibreOffice keeps of a linked workbook's sheet is no sheet. It takes
            // no position and nothing inside it is read or counted (links.ts, isLinkedSheetCopy).
            if (isLinkedSheetCopy(name)) { linkedCopyDepth = depth; return; }
            tables++;
            sheetName = name;
            sheetDepth = depth;
            areaRows = 0;
            areaColumns = 0;
            const area = areas?.[tables - 1];
            clipping = area !== undefined;
            clipRows = area?.rows ?? 0;
            clipColumns = area?.columns ?? 0;
            rowDefault = undefined;
            columnDefaults = [];
            columnsDeclared = 0;
          }
          return;
        }
        if (local === 'table-column') {
          // A column of the sheet sits in the sheet or in one of the column wrappers, and nowhere else.
          if (sheetDepth === 0 || depth <= sheetDepth) return;
          for (let at = sheetDepth; at <= depth - 2; at++) {
            if (!COLUMN_GROUPS.has(names[at]!)) return;
          }
          // 14.45: the columns are counted through their repeats and never expanded. A run of
          // columns that names one default is one entry, however many columns it covers.
          const repeat = repeatOf(tableAttribute(tag, 'number-columns-repeated') ?? '1');
          const from = columnsDeclared + 1;
          const to = columnsDeclared + repeat;
          columnsDeclared = to;
          const name = named(tableAttribute(tag, 'default-cell-style-name'));
          if (name === undefined || !keep) return;
          const last = columnDefaults[columnDefaults.length - 1];
          if (last !== undefined && last.to + 1 === from && last.name === name) last.to = to;
          else columnDefaults.push({ from, to, name });
          return;
        }
        if (local === 'table-row') {
          // A row of the sheet sits in the sheet or in one of the row wrappers, and nowhere else.
          if (sheetDepth === 0 || depth <= sheetDepth) return;
          for (let at = sheetDepth; at <= depth - 2; at++) {
            if (!ROW_GROUPS.has(names[at]!)) return;
          }
          rowDepth = depth;
          rowRepeat = repeatOf(tableAttribute(tag, 'number-rows-repeated') ?? '1');
          rowDefault = named(tableAttribute(tag, 'default-cell-style-name'));
          rowCells = 0;
          rowValues = 0;
          nextColumn = 1;
          kept = [];
          return;
        }
        if ((local === 'table-cell' || local === 'covered-table-cell') && rowDepth !== 0 && depth === rowDepth + 1) {
          openCell(tag, depth, local === 'covered-table-cell');
        }
        return;
      }
      if (tag.uri === OFFICE && local === 'spreadsheet') spreadsheetDepth = depth;
    },
    close(tag, depth) {
      feed?.close?.(tag, depth);
      names.length = depth - 1;
      if (linkedCopyDepth !== 0) {
        if (depth === linkedCopyDepth) linkedCopyDepth = 0;
        return;
      }
      if (cellDepth !== 0) {
        if (depth === cellDepth) { cellDepth = 0; finishCell(); return; }
        const local = tag.local;
        if (notText(tag)) { skip--; return; }
        if (depth === cellDepth + 1 && tag.uri === TEXT && (local === 'p' || local === 'h') && inParagraph) {
          inParagraph = false;
          if (keep) {
            // Several paragraphs are the lines of the cell.
            if (paragraphs > 1) shown += '\n';
            shown += text;
          }
        }
        return;
      }
      if (rowDepth !== 0 && depth === rowDepth && tag.uri === TABLE && tag.local === 'table-row') { finishRow(); return; }
      if (sheetDepth !== 0 && depth === sheetDepth && tag.uri === TABLE && tag.local === 'table') { finishSheet(); return; }
      if (spreadsheetDepth !== 0 && depth === spreadsheetDepth && tag.uri === OFFICE && tag.local === 'spreadsheet') spreadsheetDepth = 0;
    },
    text(piece) {
      feed?.text?.(piece);
      if (cellDepth !== 0 && inParagraph && skip === 0) add(piece);
    },
  });

  return { sheets, tables, fileCells, sheetCells, areas: found };
}
