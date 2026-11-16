import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONTENT_SECURITY_POLICY } from './csp.ts';

// PRV-1 and PRV-2 (csp.ts). The meta tag goes into the production build only,
// and the header is sent by `vite preview` only: the dev server (`npm run dev`)
// gets neither, because its hot reload injects inline scripts.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'diffdoc-content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
    ],
  };
}

// The Markdown parser decodes "&amp;" and the like with decode-named-character-reference,
// whose browser build writes into a DOM element. The comparison runs in a worker, which
// has no DOM, and file content must never meet innerHTML (PRV-7), so every build uses
// its plain lookup-table version.
const ENTITY_DECODER = fileURLToPath(new URL('../../node_modules/decode-named-character-reference/index.js', import.meta.url));

// pdf.js's standard fonts and its two plain-JavaScript fallbacks for JPEG 2000
// and JBIG2 images, served from our own site at /pdfjs/ (PRV-2, SPEC Stage 6
// decision 131): the build copies them into dist/pdfjs/, and the dev server
// serves them from node_modules. No .wasm file is served. The page-reading
// service finds them through standardFontDataUrl and wasmUrl.
const PDFJS = fileURLToPath(new URL('../../node_modules/pdfjs-dist/', import.meta.url));
const PDFJS_FILES: ReadonlyMap<string, string> = new Map([
  ...readdirSync(PDFJS + 'standard_fonts').map((f) => [`standard_fonts/${f}`, `${PDFJS}standard_fonts/${f}`] as const),
  ...['openjpeg_nowasm_fallback.js', 'jbig2_nowasm_fallback.js', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_OPENJPEG', 'LICENSE_JBIG2', 'LICENSE_PDFJS_JBIG2']
    .map((f) => [`wasm/${f}`, `${PDFJS}wasm/${f}`] as const),
]);

function pdfjsFiles(): Plugin {
  return {
    name: 'diffdoc-pdfjs-files',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = /^\/pdfjs\/([^?#]+)/.exec(request.url ?? '')?.[1];
        const file = path && PDFJS_FILES.get(path);
        if (!file) return next();
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        response.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [name, file] of PDFJS_FILES) this.emitFile({ type: 'asset', fileName: `pdfjs/${name}`, source: readFileSync(file) });
    },
  };
}

// The OCR engine's files, served from our own site at /tesseract/ (PRV-2,
// Stage 7 Part B): tesseract.js's worker script, the three LSTM core builds
// (the browser picks the one its WebAssembly supports), and the English model
// with the licence that comes with it. Nothing is fetched from a CDN.
//
// The model is not in the repository: scripts/fetch-ocr-model.mjs fetches it
// (SHA-256 checked) into answer-key/.cache/ocr/, the same place the Node
// answer key reads it from. Without it the build says so and leaves it out;
// scripts/eval.mjs and the browser checks fetch it first.
const OCR_MODEL_DIR = fileURLToPath(new URL('../../answer-key/.cache/ocr/', import.meta.url));
const TESSERACT = fileURLToPath(new URL('../../node_modules/tesseract.js/dist/', import.meta.url));
const TESSERACT_CORE = fileURLToPath(new URL('../../node_modules/tesseract.js-core/', import.meta.url));
const TESSERACT_FILES: ReadonlyMap<string, string> = new Map([
  // The worker script tesseract.js starts (workerPath).
  ['worker.min.js', `${TESSERACT}worker.min.js`],
  // The three core builds (corePath): the browser's WebAssembly support picks one.
  ['tesseract-core-lstm.wasm.js', `${TESSERACT_CORE}tesseract-core-lstm.wasm.js`],
  ['tesseract-core-simd-lstm.wasm.js', `${TESSERACT_CORE}tesseract-core-simd-lstm.wasm.js`],
  ['tesseract-core-relaxedsimd-lstm.wasm.js', `${TESSERACT_CORE}tesseract-core-relaxedsimd-lstm.wasm.js`],
  // The licences of the files we ship: the two packages and the model.
  ['LICENSE.tesseract.js.md', fileURLToPath(new URL('../../node_modules/tesseract.js/LICENSE.md', import.meta.url))],
  ['LICENSE.tesseract.js-core', fileURLToPath(new URL('../../node_modules/tesseract.js-core/LICENSE', import.meta.url))],
]);

function tesseractFiles(): Plugin {
  return {
    name: 'diffdoc-tesseract-files',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = /^\/tesseract\/([^?#]+)/.exec(request.url ?? '')?.[1];
        const file = path && TESSERACT_FILES.get(path);
        if (!file) return next();
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        response.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [name, file] of TESSERACT_FILES) this.emitFile({ type: 'asset', fileName: `tesseract/${name}`, source: readFileSync(file) });
      // The model and its licence, when they have been fetched. The licence
      // file is the Tesseract project's COPYING file; it is served next to the
      // model under a name that says what it is.
      const model = `${OCR_MODEL_DIR}eng.traineddata.gz`;
      if (!existsSync(model)) {
        this.warn(`The OCR model is missing: run "node scripts/fetch-ocr-model.mjs" before the build.`);
      } else {
        this.emitFile({ type: 'asset', fileName: 'tesseract/eng.traineddata.gz', source: readFileSync(model) });
      }
      const licence = `${OCR_MODEL_DIR}COPYING`;
      if (existsSync(licence)) {
        this.emitFile({ type: 'asset', fileName: 'tesseract/LICENSE.tessdata', source: readFileSync(licence) });
      }
    },
  };
}

// The font of the PDF report (Stage 9 Part E1, plan decision 7 and the owner's answer of
// 2026-11-16): Noto Sans Regular, one TTF file, fetched by scripts/fetch-pdf-font.mjs (SHA-256
// checked) into answer-key/.cache/pdf-font/. The site serves it from our own origin at /fonts/,
// with the SIL Open Font License in full next to it, as the OCR model's licence is served.
//
// The font is not in the repository: without it the build says so and leaves it out;
// scripts/fetch-pdf-font.mjs fetches it first.
const PDF_FONT_DIR = fileURLToPath(new URL('../../answer-key/.cache/pdf-font/', import.meta.url));
const PDF_FONT_FILES: ReadonlyMap<string, string> = new Map([
  // The font itself, and the licence that comes with it (the OFL, in full).
  ['NotoSans-Regular.ttf', 'NotoSans-Regular.ttf'],
  ['OFL-NotoSans.txt', 'OFL.txt'],
]);

function pdfFontFiles(): Plugin {
  return {
    name: 'diffdoc-pdf-font-files',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = /^\/fonts\/([^?#]+)/.exec(request.url ?? '')?.[1];
        const file = path && PDF_FONT_FILES.get(path);
        if (!file) return next();
        const type = file.endsWith('.ttf') ? 'font/ttf' : 'text/plain; charset=utf-8';
        response.setHeader('Content-Type', type);
        response.end(readFileSync(`${PDF_FONT_DIR}${file}`));
      });
    },
    generateBundle() {
      for (const [name, file] of PDF_FONT_FILES) {
        const path = `${PDF_FONT_DIR}${file}`;
        if (!existsSync(path)) {
          this.warn(`The PDF report's font is missing: run "node scripts/fetch-pdf-font.mjs" before the build.`);
          continue;
        }
        this.emitFile({ type: 'asset', fileName: `fonts/${name}`, source: readFileSync(path) });
      }
    },
  };
}

// jsPDF's optional extras (Stage 9 Part E1, plan decision 7): html2canvas, dompurify, canvg and
// core-js are optional dependencies of jsPDF, and its ES build imports the first three of them by
// name. We never use the parts that need them, so those imports are pointed at a stub: none of
// the four libraries is in the site, and scripts/check-build.mjs fails the build if one ever is.
const PDF_EXTRAS = fileURLToPath(new URL('./src/export/pdfExtras.ts', import.meta.url));

export default defineConfig({
  plugins: [react(), contentSecurityPolicy(), pdfjsFiles(), tesseractFiles(), pdfFontFiles()],
  resolve: {
    alias: [
      { find: /^decode-named-character-reference$/, replacement: ENTITY_DECODER },
      { find: /^(html2canvas|dompurify|canvg|core-js)$/, replacement: PDF_EXTRAS },
    ],
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        // The PDF maker's spike page (Stage 9 Part E1): the maker, the font and the sample report,
        // in the browser, on the built site. Part E2 removes it: the PDF report then comes from the
        // Export Report menu, with the report itself.
        'pdf-maker': fileURLToPath(new URL('./pdf-maker.html', import.meta.url)),
      },
    },
  },
  // The comparison worker is an ES module, so code it imports on demand (pdf.js,
  // only for PDFs: PERF-4) becomes separate files fetched from our own site.
  worker: { format: 'es' },
  // The same policy as an HTTP header on every response (page, worker script,
  // assets), as the host sends it from public/_headers. `server` (dev) is left
  // without it on purpose: see above.
  preview: { headers: { 'Content-Security-Policy': CONTENT_SECURITY_POLICY } },
});
