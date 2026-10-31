import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync } from 'node:fs';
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

export default defineConfig({
  plugins: [react(), contentSecurityPolicy(), pdfjsFiles()],
  resolve: { alias: [{ find: /^decode-named-character-reference$/, replacement: ENTITY_DECODER }] },
  build: { target: 'es2022' },
  // The comparison worker is an ES module, so code it imports on demand (pdf.js,
  // only for PDFs: PERF-4) becomes separate files fetched from our own site.
  worker: { format: 'es' },
  // The same policy as an HTTP header on every response (page, worker script,
  // assets), as the host sends it from public/_headers. `server` (dev) is left
  // without it on purpose: see above.
  preview: { headers: { 'Content-Security-Policy': CONTENT_SECURITY_POLICY } },
});
