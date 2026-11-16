// The PDF reports of the pairs the owner reads (Stage 9 Part E2a): the report is made on the built
// site, saved as it is, and the first pages of it are drawn as pictures, so the owner can look at
// the report without a PDF reader.
//
// The pairs are the answer key's own: text-07 (a hundred changes) and img-34 (a real photograph
// with three edits). No pair is added.
//
// Usage:
//   npm run build && node tools/browser-checks/pdf-samples.mjs --out review-shots/s9e2a
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s9e2a'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
const pdfjs = fileURLToPath(new URL('../../node_modules/pdfjs-dist/legacy/build/', import.meta.url));
mkdirSync(out, { recursive: true });

/** The pairs the owner reads. */
const PAIRS = [
  { dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'] },
  { dir: 'img-34-real-market', files: ['old.jpg', 'new.jpg'] },
];

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

// pdf.js, served by a server of the check's own: the site is never asked for anything but its own files.
const types = { '.mjs': 'text/javascript', '.map': 'application/json', '.html': 'text/html' };
const pdfPort = await freePort();
const pdfServer = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/' || path === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><title>pdf</title><script type="module">import * as pdfjs from "/pdf.mjs"; window.pdfjs = pdfjs;</script>');
    return;
  }
  const file = join(pdfjs, path.replace(/^\//, ''));
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(pdfPort, '127.0.0.1');

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(origin + '/');
  const reader = await context.newPage();
  await reader.goto(`http://127.0.0.1:${pdfPort}/`);
  await reader.waitForFunction(() => window.pdfjs !== undefined);

  for (const pair of PAIRS) {
    // The home screen, with the two file inputs.
    await page.goto(origin + '/');
    for (const [k, file] of pair.files.entries()) {
      await page.locator('input[type=file]').nth(k).setInputFiles(join(pairs, pair.dir, file));
    }
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 600000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
    // The Export Report menu, and the PDF report.
    await page.waitForFunction(() => !document.querySelector('.export__button')?.disabled, undefined, { timeout: 600000 });
    await page.locator('.export__button').click();
    await page.waitForSelector('#export-menu:not([hidden])');
    const wait = page.waitForEvent('download', { timeout: 300000 });
    await page.locator('[data-export="pdf"]').click();
    const download = await wait;
    const bytes = await download.path();
    const name = `${pair.dir}.pdf`;
    writeFileSync(join(out, name), readFileSync(bytes));
    console.log(`${name}: ${readFileSync(bytes).length.toLocaleString('en')} bytes`);
    // The first two pages, as pictures.
    const pngs = await reader.evaluate(async (data) => {
      const pdfjs = window.pdfjs;
      pdfjs.GlobalWorkerOptions.workerSrc = `${location.origin}/pdf.worker.mjs`;
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const pdf = await pdfjs.getDocument({ data: bytes }).promise;
      const out = [];
      for (let number = 1; number <= Math.min(2, pdf.numPages); number++) {
        const page = await pdf.getPage(number);
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        const viewport = page.getViewport({ scale: 2 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: context, viewport }).promise;
        out.push(canvas.toDataURL('image/png'));
      }
      return { pngs: out, numPages: pdf.numPages };
    }, readFileSync(bytes).toString('base64'));
    pngs.pngs.forEach((png, k) => writeFileSync(join(out, `${pair.dir}-page-${k + 1}.png`), Buffer.from(png.split(',')[1], 'base64')));
    console.log(`  ${pngs.numPages} pages; the first ${pngs.pngs.length} are drawn beside it`);
  }
  if (errors.length) console.log(`console or page errors: ${errors.join(' | ')}`);
  await context.close();
} finally {
  await browser.close();
  await server.close();
  await new Promise((r) => pdfServer.close(r));
}
console.log('The reports are in', out);
