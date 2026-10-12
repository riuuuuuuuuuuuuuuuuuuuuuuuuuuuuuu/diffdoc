import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// PRV-1 and PRV-2: the built site may only load code, styles, fonts and data
// from its own origin, and may not send file content anywhere. Added to the
// production build only, because the dev server injects inline scripts.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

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
});
