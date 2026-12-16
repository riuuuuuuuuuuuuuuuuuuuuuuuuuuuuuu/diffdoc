// @diffdoc/engine public surface.

export * from './model/catalogue.ts';
export * from './model/location.ts';
export type * from './model/change.ts';
export * from './model/file.ts';
export type * from './model/document.ts';
export type * from './model/picture.ts';
export type * from './model/sheet.ts';
export type * from './model/svgView.ts';
export * from './model/messages.ts';
export * from './model/limits.ts';
export * from './model/load.ts';
export * from './model/result.ts';

export { compareFiles, SWITCHES, type CompareHooks, type HiddenCounts, type Switch } from './compare.ts';
export { checkFiles, canPair, readFile, type InputFile, type Accepted, type FileSource, type ReadFile } from './intake/intake.ts';
export { detectFormat, extensionOf, type Detection } from './intake/detect.ts';
export { displayNameOf } from './intake/displayName.ts';
export { normalizeText, type CompareOptions } from './compare/options.ts';
export { SENSITIVITY, SENSITIVITY_MIN, SENSITIVITY_MAX } from './compare/pictures/settings.ts';
export { changedWords, tokenEnd, tokenStart } from './compare/words.ts';
export { isSwapGroup, swapOf, type Swap } from './compare/repeated.ts';
export { ComparisonWorker, type RunOutcome, type WorkerLike, type PagesRun, type PagesProgress, type BlobFile, type PdfPagesOptions, type EarlyResult, type PicturesProgress, type DrawnRun, type WordPicturesProgress, type CompareProgressOptions, type RecompareRun, type RegroupRun } from './worker/client.ts';
export type * from './worker/protocol.ts';
export { cardWhere } from './view/where.ts';
export { fileDetailRows, formatSize, type DetailRow } from './view/details.ts';
export {
  buildDocumentView, type DocumentView, type ViewRow, type ViewParagraph, type ParagraphMark,
  type WordView, type ViewTable, type ViewBand, type ViewTableRow, type ViewTableRowPair, type ViewCell,
} from './view/document.ts';
export type { PageRow, PdfPageMap } from './compare/pages.ts';

import type { DocumentModel } from './model/document.ts';
import type { ImageModel, SvgModel } from './model/picture.ts';

/** What a reader turns any supported file into. Comparers only ever see this. */
export type FileModel = DocumentModel | ImageModel | SvgModel;
