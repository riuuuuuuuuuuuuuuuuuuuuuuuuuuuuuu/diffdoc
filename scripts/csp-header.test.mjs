// The Content-Security-Policy is one text (apps/web/csp.ts) sent two ways: as a
// meta tag in the built page and as an HTTP header by the host. The header is
// the one that reaches the comparison worker. These tests build the site into a
// temporary folder, serve it with `vite preview`, and check that the page, the
// worker script and the other files all carry the header, equal to the meta tag,
// and that the hosting file (_headers) holds the same text.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { CONTENT_SECURITY_POLICY } from '../apps/web/csp.ts';
import { OCR_MODEL_DIR } from './fetch-ocr-model.mjs';

const WEB = fileURLToPath(new URL('../apps/web/', import.meta.url));
const CONFIG = join(WEB, 'vite.config.ts');

// The policy line of a _headers file, for the "/*" rule (Cloudflare Pages and Netlify format).
function headersFilePolicy(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === '/*');
  assert.ok(start >= 0, '_headers has no "/*" rule');
  const rule = lines.slice(start + 1).filter((l) => /^\s+\S/.test(l));
  const csp = rule.map((l) => /^\s+Content-Security-Policy:\s*(.*)$/i.exec(l)?.[1]).filter(Boolean);
  assert.equal(csp.length, 1, '_headers has one Content-Security-Policy line under "/*"');
  return csp[0].trim();
}

const metaPolicy = (html) => {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html);
  assert.ok(m, 'the built page has the policy as a meta tag');
  return m[1].replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
};

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('the hosting file _headers holds the same policy text as csp.ts', () => {
  assert.equal(headersFilePolicy(readFileSync(join(WEB, 'public/_headers'), 'utf8')), CONTENT_SECURITY_POLICY);
});

test('vite preview sends the policy as a header on every response, equal to the meta tag', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'diffdoc-csp-'));
  let server;
  try {
    await build({ root: WEB, configFile: CONFIG, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
    assert.equal(headersFilePolicy(readFileSync(join(outDir, '_headers'), 'utf8')), CONTENT_SECURITY_POLICY, '_headers is copied into the build');
    const port = await freePort();
    server = await preview({ root: WEB, configFile: CONFIG, logLevel: 'silent', build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
    const origin = `http://127.0.0.1:${port}`;

    const page = await fetch(origin + '/');
    assert.equal(page.status, 200);
    const meta = metaPolicy(await page.text());
    assert.equal(meta, CONTENT_SECURITY_POLICY);
    assert.equal(page.headers.get('content-security-policy'), meta, 'the page');

    const assets = readdirSync(join(outDir, 'assets'));
    const worker = assets.find((f) => /^compare\.worker-.*\.js$/.test(f));
    assert.ok(worker, 'the build has the comparison worker script');
    // pdf.js's standard fonts and its two no-WebAssembly fallbacks are served from our own site (SPEC Stage 6 decision 131).
    const pdfjs = ['/pdfjs/standard_fonts/FoxitSerif.pfb', '/pdfjs/standard_fonts/LiberationSans-Regular.ttf', '/pdfjs/wasm/openjpeg_nowasm_fallback.js', '/pdfjs/wasm/jbig2_nowasm_fallback.js'];
    // The OCR engine's files (Stage 7 Part B): the worker script, the three core
    // builds and the model. The model is only in the build when it has been
    // fetched (scripts/fetch-ocr-model.mjs).
    const tesseract = ['/tesseract/worker.min.js', '/tesseract/tesseract-core-lstm.wasm.js', '/tesseract/tesseract-core-simd-lstm.wasm.js', '/tesseract/tesseract-core-relaxedsimd-lstm.wasm.js'];
    if (existsSync(join(OCR_MODEL_DIR, 'eng.traineddata.gz'))) {
      tesseract.push('/tesseract/eng.traineddata.gz', '/tesseract/LICENSE.tessdata');
    }
    for (const path of [`/assets/${worker}`, ...assets.filter((f) => f !== worker).map((f) => `/assets/${f}`), '/theme.js', '/favicon.svg', ...pdfjs, ...tesseract]) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200, path);
      assert.equal(r.headers.get('content-security-policy'), meta, path);
      if (path.endsWith('.js')) assert.match(r.headers.get('content-type') ?? '', /javascript/, path);
      await r.arrayBuffer();
    }
    const files = readdirSync(outDir, { recursive: true }).map(String);
    assert.deepEqual(files.filter((f) => f.endsWith('.wasm')), [], 'no standalone WebAssembly binary is in the build');
    assert.deepEqual(
      files.filter((f) => f.endsWith('.wasm.js')).sort(),
      ['tesseract/tesseract-core-lstm.wasm.js', 'tesseract/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract/tesseract-core-simd-lstm.wasm.js'],
      'the three OCR core builds are in the build, and no other WebAssembly file',
    );
  } finally {
    if (server) await new Promise((resolve) => server.httpServer.close(resolve));
    rmSync(outDir, { recursive: true, force: true });
  }
});
