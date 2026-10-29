import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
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

export default defineConfig({
  plugins: [react(), contentSecurityPolicy()],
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
