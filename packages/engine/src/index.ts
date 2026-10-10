// @diffdoc/engine public surface. Stage 2: the shared language only.

export * from './model/catalogue.ts';
export * from './model/location.ts';
export type * from './model/change.ts';
export * from './model/file.ts';
export type * from './model/document.ts';
export type * from './model/picture.ts';
export * from './model/messages.ts';
export * from './model/limits.ts';
export * from './model/result.ts';

import type { DocumentModel } from './model/document.ts';
import type { ImageModel, SvgModel } from './model/picture.ts';

/** What a reader turns any supported file into. Comparers only ever see this. */
export type FileModel = DocumentModel | ImageModel | SvgModel;
