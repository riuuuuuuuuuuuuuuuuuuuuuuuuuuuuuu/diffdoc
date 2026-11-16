// The PDF report's maker (Stage 9 Part E1, plan decision 7), on the built site.
//
// The site is served by `vite preview`, which sends the Content-Security-Policy as a header (as
// the host does from apps/web/public/_headers). The check opens the spike page
// (apps/web/pdf-maker.html: the maker, the font and the sample report), puts real answer-key
// pairs through the site's own comparison worker, and makes the sample report. It checks:
// - the page came with the policy header, equal to the meta tag and to the one text (apps/web/csp.ts);
// - the PDF is made under that policy: no policy violation, no console or page error, and no
//   request outside our own origin;
// - no eval: a probe inside the page (after a timer, so it is not a DevTools evaluation) and a
//   DevTools evaluation with Chromium's allowUnsafeEvalBlockedByCSP off, as SPEC decision 140 did;
// - the font came from our own origin, and its licence is served in full next to it;
// - the report's text: Latin, Greek and Cyrillic are real text in the PDF (read back with pdf.js),
//   and the scripts the font does not hold are pictures in it;
// - the size of the report, and the size the font adds to it (the same report made with jsPDF's
//   own font, with no font embedded);
// - every page of the report, as a PNG picture.
//
// The pictures of the pages are made with pdf.js (the engine's own PDF library), served from a
// second server of the check's own: the site itself is never asked for anything but its own
// files.
//
// Usage:
//   npm run build && node tools/browser-checks/pdf-maker.mjs --out review-shots/s9e1
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs, or have
// "playwright" resolvable from here. See README.md. Exits with code 1 when a check fails.
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { CONTENT_SECURITY_POLICY } from '../../apps/web/csp.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s9e1'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
const pdfjs = fileURLToPath(new URL('../../node_modules/pdfjs-dist/legacy/build/', import.meta.url));
mkdirSync(out, { recursive: true });

/** The pairs the sample is made of: the answer key's own pairs, no pair is added. */
const PAIRS = [
  { dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], wants: 'Text changed' },
  { dir: 'text-02-paragraph-added-removed', files: ['old.txt', 'new.txt'], wants: 'Paragraph added and Paragraph removed' },
  { dir: 'text-03-paragraph-moved', files: ['old.txt', 'new.txt'], wants: 'Paragraph moved' },
  { dir: 'docx-20-repeated-swap', files: ['old.docx', 'new.docx'], wants: 'the table row' },
  { dir: 'img-34-real-market', files: ['old.jpg', 'new.jpg'], wants: 'the picture card' },
];

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, count = 0;
const check = (ok, line) => { count++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const errors = [], outside = [], asked = [];
  let policy = null;
  page.on('request', (r) => {
    const url = r.url();
    asked.push(url);
    if (!url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:')) outside.push(url);
  });
  page.on('response', (r) => { if (r.url() === origin + '/pdf-maker.html') policy = r.headers()['content-security-policy'] ?? null; });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(origin + '/pdf-maker.html');
  await page.waitForFunction(() => window.spike !== undefined);

  // 1. The policy: the header, the meta tag and the one text are the same.
  const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  check(policy !== null && policy === CONTENT_SECURITY_POLICY, `the page came with the policy header (${policy === CONTENT_SECURITY_POLICY ? 'unchanged' : 'different'})`);
  check(meta === CONTENT_SECURITY_POLICY, 'the meta tag is the same policy text');

  // 2. The pairs: the site's own comparison worker, in the browser.
  for (const pair of PAIRS) {
    await page.locator('#old').setInputFiles(join(pairs, pair.dir, pair.files[0]));
    await page.locator('#new').setInputFiles(join(pairs, pair.dir, pair.files[1]));
    const said = await page.evaluate(() => window.spike.compare());
    check(/changes/.test(said), `${pair.dir}: compared in the browser (${said})`);
  }
  const sample = await page.evaluate(() => window.spike.sample());
  check(sample.changes.length >= 5, `the sample holds ${sample.changes.length} changes`);
  check(sample.changes.some((c) => c.symbol === '+'), 'the sample holds an added change');
  check(sample.changes.some((c) => c.symbol === '−'), 'the sample holds a removed change');
  check(sample.changes.some((c) => c.symbol === '~'), 'the sample holds a modified change');
  check(sample.changes.some((c) => c.label === 'Paragraph moved'), 'the sample holds a moved change');
  const row = sample.tableRow ? [...sample.tableRow.old, ...sample.tableRow.new].map((w) => w.text).join('') : '';
  check(sample.tableRow !== undefined && row.includes('Q4 | 1,400') && row.includes('Q1 | 1,400'),
    `the sample's table row reads "Q4 | 1,400" and "Q1 | 1,400" (${row})`);
  check(sample.picture !== undefined && sample.picture.old !== undefined && sample.picture.new !== undefined,
    'the sample holds the picture card of the real photograph');

  // 3. The report.
  const base64 = await page.evaluate(() => window.spike.make());
  const bytes = Buffer.from(base64, 'base64');
  writeFileSync(join(out, 'sample.pdf'), bytes);
  const standardBase64 = await page.evaluate(() => window.spike.makeStandard());
  const standardBytes = Buffer.from(standardBase64, 'base64');
  check(bytes.length > 1000, `the report is ${bytes.length.toLocaleString('en')} bytes`);
  check(bytes.length > standardBytes.length, `the font adds ${(bytes.length - standardBytes.length).toLocaleString('en')} bytes to the report (without it: ${standardBytes.length.toLocaleString('en')})`);

  // 4. The font: from our own origin, with its licence beside it.
  const fontAsked = asked.some((url) => url === origin + '/fonts/NotoSans-Regular.ttf');
  check(fontAsked, 'the font came from our own origin');
  const licence = await page.evaluate(async () => (await fetch('/fonts/OFL-NotoSans.txt')).text());
  check(licence.includes('SIL OPEN FONT LICENSE') && licence.includes('Copyright 2022 The Noto Project Authors'),
    `the licence is served in full next to the font (${licence.length.toLocaleString('en')} characters)`);

  // 5. The page under the policy: no violation, no console or page error, nothing outside our
  //    origin. This is read before the eval probes, which violate the policy on purpose.
  const violations = await page.evaluate(() => window.__violations ?? []);
  check(!violations.length, `no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
  check(!errors.length && !outside.length, `no console or page error, no request outside our origin${errors.length ? `: ${errors.join(' | ')}` : ''}${outside.length ? `: ${outside.join(', ')}` : ''}`);

  // 6. No eval: a probe in the page (after a timer, so it is not a DevTools evaluation) and a
  //    DevTools evaluation with Chromium's allowUnsafeEvalBlockedByCSP off (SPEC decision 140).
  //    The probes violate the policy on purpose: that they do is the proof.
  const probe = await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 0));
    const err = (e) => e.name + ': ' + String(e.message).slice(0, 60);
    const out = {};
    try { out.eval = String((0, eval)('1')); } catch (e) { out.eval = err(e); }
    try { out.newFunction = String(new Function('return 1')()); } catch (e) { out.newFunction = err(e); }
    return out;
  });
  check(probe.eval.startsWith('EvalError'), `eval is blocked in the page: ${probe.eval}`);
  check(probe.newFunction.startsWith('EvalError'), `new Function is blocked in the page: ${probe.newFunction}`);
  const client = await context.newCDPSession(page);
  const devtools = await client.send('Runtime.evaluate', { expression: 'eval("1")', allowUnsafeEvalBlockedByCSP: false });
  const detail = devtools.exceptionDetails?.exception?.description ?? devtools.result?.description ?? '';
  check(/EvalError/.test(detail), `eval is blocked with Chromium's allowUnsafeEvalBlockedByCSP off: ${detail.split('\n')[0]}`);

  // 7. The report read back with pdf.js: its text, and a picture of every page.
  const pdfPort = await freePort();
  const types = { '.mjs': 'text/javascript', '.map': 'application/json', '.html': 'text/html' };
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
  const pdfOrigin = `http://127.0.0.1:${pdfPort}`;
  const reader = await context.newPage();
  const readerErrors = [];
  reader.on('pageerror', (e) => readerErrors.push(String(e.message)));
  await reader.goto(pdfOrigin + '/');
  await reader.waitForFunction(() => window.pdfjs !== undefined);
  const read = await reader.evaluate(async (data) => {
    const pdfjs = window.pdfjs;
    pdfjs.GlobalWorkerOptions.workerSrc = `${location.origin}/pdf.worker.mjs`;
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const text = (await page.getTextContent()).items.map((item) => item.str).join(' ');
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      const viewport = page.getViewport({ scale: 2 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: context, viewport }).promise;
      pages.push({ text, png: canvas.toDataURL('image/png') });
    }
    return { pages, numPages: pdf.numPages };
  }, bytes.toString('base64'));
  check(!readerErrors.length, `the report was read back with pdf.js (${read.numPages} pages)${readerErrors.length ? `: ${readerErrors.join(' | ')}` : ''}`);
  const text = read.pages.map((p) => p.text).join(' ').replace(/\s+/g, ' ');
  check(text.includes('The quick brown fox jumps over the lazy dog'), 'the Latin line is real text in the PDF');
  check(/γρήγορη/.test(text), 'the Greek line is real text in the PDF');
  check(/Съешь/.test(text), 'the Cyrillic line is real text in the PDF');
  check(!text.includes('敏捷的棕色狐狸'), 'the Chinese line is a picture in the PDF, not text');
  check(!text.includes('素早い茶色'), 'the Japanese line is a picture in the PDF, not text');
  check(!text.includes('الثعلب'), 'the Arabic line is a picture in the PDF, not text');
  check(!text.includes('तेज़'), 'the Hindi line is a picture in the PDF, not text');
  check(text.includes('Q4 | 1,400') && text.includes('Q1 | 1,400'), 'the table row reads "Q4 | 1,400" in the PDF');
  for (const [k, page] of read.pages.entries()) {
    const png = Buffer.from(page.png.split(',')[1], 'base64');
    writeFileSync(join(out, `sample-page-${k + 1}.png`), png);
  }
  check(read.pages.every((page) => page.png.startsWith('data:image/png;base64,')), `every page was drawn (${read.pages.length})`);
  await reader.close();
  await new Promise((r) => pdfServer.close(r));
  await context.close();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log('');
console.log(`${count} checks, ${failed ? 'some failed' : 'all passed'}.`);
console.log('The PDF report is made under our policy, with our own font, and nothing leaves our origin.');
process.exitCode = failed ? 1 : 0;
