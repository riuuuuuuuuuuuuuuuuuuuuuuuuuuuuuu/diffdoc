// Word structural layout (Stage 6 Part H, SPEC decision 150), on the built site
// served by `vite preview`, which sends the Content-Security-Policy as an HTTP
// header (Part B2). A portrait-to-landscape Word pair must show its one
// Page layout changed card at "Section 1", with no console or page error, no
// policy violation and no request outside our origin; then the same at 390 px
// (no sideways scroll) and in dark mode. Screenshots go to --out.
//
//   npm run build && node tools/browser-checks/word-layout.mjs --out review-shots/s6h
//
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs
// (README.md), or have "playwright" resolvable. Exits 1 when a check fails.

import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { buildDocx } from '../../packages/engine/src/readers/docx/fixture.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s6h'));
if (!existsSync(join(dist, 'index.html'))) { console.error('No built site. Run npm run build first.'); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
mkdirSync(out, { recursive: true });

// A hand-built Word pair: one section, A4 portrait to A4 landscape.
const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const MARGINS = '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>';
const body = (pgSz) => para('The visitor centre opens in the spring.') + `<w:sectPr>${pgSz}${MARGINS}</w:sectPr>`;
const work = join(tmpdir(), `diffdoc-s6h-${process.pid}`);
mkdirSync(work, { recursive: true });
writeFileSync(join(work, 'old.docx'), buildDocx({ body: body('<w:pgSz w:w="11906" w:h="16838"/>') }));
writeFileSync(join(work, 'new.docx'), buildDocx({ body: body('<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>') }));

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

console.log(`CSP HTTP header on / : ${(await fetch(origin + '/')).headers.get('content-security-policy') ? 'present' : 'MISSING'}`);

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const browser = await chromium.launch();

async function open({ phone = false, dark = false, tag }) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [], outside = [];
  let workerHeader = 'not seen';
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  page.on('response', (r) => { if (/worker.*\.js/.test(r.url())) workerHeader = r.headers()['content-security-policy'] ? 'present' : 'MISSING'; });
  await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  await page.goto(origin + '/');
  await page.locator('input[type=file]').nth(0).setInputFiles(join(work, 'old.docx'));
  await page.locator('input[type=file]').nth(1).setInputFiles(join(work, 'new.docx'));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results, [role=alert]', { timeout: 120000 });
  const cards = (await page.locator('.changes__list button').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());
  const summary = (await page.locator('.summary').allTextContents()).map((s) => s.trim()).filter(Boolean);
  const tabs = (await page.locator('[role=tab]').allTextContents()).map((s) => s.trim());
  const violations = await page.evaluate(() => window.__v || []);
  const sideways = await page.evaluate(() => document.scrollingElement.scrollWidth > window.innerWidth + 1);
  await page.screenshot({ path: join(out, `word-layout-${tag}.png`), fullPage: true });
  return { context, cards, summary, tabs, errors, outside, violations, sideways, workerHeader };
}

try {
  const main = await open({ tag: 'desktop' });
  console.log(`summary: ${main.summary.join(' | ')}`);
  console.log(`cards: ${main.cards.join(' ; ')}`);
  console.log(`tabs: ${main.tabs.join(', ')}`);
  check(main.cards.some((c) => c.includes('Page layout changed') && c.includes('Section 1') && c.includes('Portrait') && c.includes('Landscape')),
    'the Page layout changed card at Section 1 with "Portrait / Landscape" is shown');
  check(main.cards.length === 1, `exactly one card (${main.cards.length})`);
  // The tab row of a Word result (SPEC decision 176 (a)): "TXT, MD and Word: Side by Side,
  // Redline, Text View, Raw Changes". The picture views are for pictures only (VIEW-14).
  check(JSON.stringify(main.tabs) === JSON.stringify(['Side by Side', 'Redline', 'Text View', 'Raw Changes']), 'Word keeps the document views only (VIEW-14)');
  check(main.errors.length === 0, `console and page errors: ${main.errors.length ? main.errors.join(' | ') : 'none'}`);
  check(main.violations.length === 0, `policy violations: ${main.violations.length ? main.violations.join(' | ') : 'none'}`);
  check(main.outside.length === 0, `requests outside our origin: ${main.outside.length ? main.outside.join(' | ') : 'none'}`);
  check(main.workerHeader === 'present', `worker CSP header: ${main.workerHeader}`);
  await main.context.close();

  for (const [tag, opts] of [['phone', { phone: true }], ['dark', { dark: true }], ['phone-dark', { phone: true, dark: true }]]) {
    const r = await open({ ...opts, tag });
    check(!r.sideways, `${tag}: no sideways scroll`);
    check(r.cards.some((c) => c.includes('Page layout changed')), `${tag}: the card is shown`);
    check(r.errors.length === 0 && r.violations.length === 0 && r.outside.length === 0,
      `${tag}: no errors, violations or outside requests`);
    await r.context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
