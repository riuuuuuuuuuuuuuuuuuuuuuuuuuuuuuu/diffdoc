// The standard colour palette of a spreadsheet (Stage 14 Part D, [MS-XLS] 2.5.84 and 2.5.161, and
// the default `indexedColors` of ECMA-376 Part 1, 18.8.27, which hold the same 64 colours).
//
// A colour index 0 to 7 names one of eight colours that never change; 8 to 63 name the palette,
// which an XLS file may replace with a PALETTE record. The XLS reader keeps these tables in its
// own folder, and the XLSX reader imports them from here for its indexed colours (the owner's
// answer of 2026-12-24, 14.57: "The XLS reader already has the palette: import it, do not copy
// it"). They are in a module of their own so that the two readers' style modules, which import
// each other's rules, do not form an import cycle.

/** The eight colours a colour index names without the palette ([MS-XLS] 2.5.84, 0x00 to 0x07). */
export const BASIC_COLOURS: readonly string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
];

/** The default palette (colour indices 8 to 63), used when the file has no PALETTE record. */
export const DEFAULT_PALETTE: readonly string[] = [
  '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF',
  '#800000', '#008000', '#000080', '#808000', '#800080', '#008080', '#C0C0C0', '#808080',
  '#9999FF', '#993366', '#FFFFCC', '#CCFFFF', '#660066', '#FF8080', '#0066CC', '#CCCCFF',
  '#000080', '#FF00FF', '#FFFF00', '#00FFFF', '#800080', '#800000', '#008080', '#0000FF',
  '#00CCFF', '#CCFFFF', '#CCFFCC', '#FFFF99', '#99CCFF', '#FF99CC', '#CC99FF', '#FFCC99',
  '#3366FF', '#33CCCC', '#99CC00', '#FFCC00', '#FF9900', '#FF6600', '#666699', '#969696',
  '#003366', '#339966', '#003300', '#333300', '#993300', '#993366', '#333399', '#333333',
];
