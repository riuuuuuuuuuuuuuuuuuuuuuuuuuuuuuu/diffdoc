// Node only (tests): pdf.js's standard fonts and no-WebAssembly fallbacks
// straight from node_modules. pdf.js's own Node factories read fonts with
// fs (a path) and load the fallbacks with import() (a file URL).

import { fileURLToPath } from 'node:url';
import type { PageEnvironment } from './pages.ts';

const root = new URL('../../', import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'));

export const nodeEnvironment = (): PageEnvironment => ({
  assets: { standardFontDataUrl: fileURLToPath(new URL('standard_fonts/', root)), wasmUrl: new URL('wasm/', root).href },
});
