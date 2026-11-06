// The page views of a PDF result (Stage 6 Part F, VIEW-13, SPEC decision 148), on the built site served by
// `vite preview`, which sends the Content-Security-Policy as a header (Part B2). Two modes:
//
// Default: compares pdf-06, opens page 2 in each of the five page views (Pages, Overlay, Slider, Fade, Flicker) and
// checks each draws both pages (two canvases of page 2, each with non-white pixels, the Image changed box shown),
// with no page error, no console error, no policy violation and no request outside our origin. Screenshots of each
// view, of the picker, of a 390 px phone and of dark mode go to the folder given with --out.
//
// --memory <pair dir>: compares that pair, opens Pages, then shows 20 different pages in turn (the first 20 entries of
// the picker, or every one if fewer) and reads the renderer memory (summed VmRSS of Chromium's renderer processes,
// from /proc, MiB) 1.5 s after each page is drawn. The 20th reading must be within 100 MiB of the first.
//
// Usage:
//   npm run build && node tools/browser-checks/page-views.mjs --out review-shots/s6f
//   node tools/browser-checks/page-views.mjs --memory <dir with old.pdf and new.pdf> [--label name]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md). Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s6f'));
const memoryPair = option('--memory', undefined);
const label = option('--label', memoryPair ? 'memory' : 'views');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };

/** Summed VmRSS of Chromium's renderer processes (they hold the page and its workers), MiB. */
function rendererMiB() {
  let kb = 0;
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      if (!cmd.includes('--type=renderer') || !cmd.includes('playwright')) continue;
      const rss = /VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
      if (rss) kb += Number(rss[1]);
    } catch { /* gone */ }
  }
  return Math.round(kb / 1024);
}

async function open(browser, dir, { phone = false, dark = false } = {}) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [], outside = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  await page.goto(origin + '/');
  await page.locator('input[type=file]').nth(0).setInputFiles(join(dir, 'old.pdf'));
  await page.locator('input[type=file]').nth(1).setInputFiles(join(dir, 'new.pdf'));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results', { timeout: 600000 });
  // The whole result: no "Checking pictures and page layout" line any more.
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
  return { context, page, errors, outside };
}

/** Both canvases of a page drawn: their sizes and how many sampled pixels are not white. */
const drawnPages = (page) => page.locator('.pv canvas').evaluateAll((canvases) => canvases.map((c) => {
  const ctx = c.getContext('2d'); let ink = 0;
  if (c.width && c.height) {
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240) ink++;
  }
  return { name: c.getAttribute('aria-label'), width: c.width, height: c.height, ink };
}));

const pickRow = async (page, index) => {
  await page.locator('.page-picker select').selectOption(String(index));
  await page.waitForFunction(() => document.querySelectorAll('.pv canvas').length > 0 && !document.querySelector('.page-wait'), undefined, { timeout: 120000 });
};

const browser = await chromium.launch();
try {
  if (!memoryPair) {
    const dir = 'answer-key/pairs/pdf-06-image-swapped';
    const { context, page, errors, outside } = await open(browser, dir);
    for (const name of ['Pages', 'Overlay', 'Slider', 'Fade', 'Flicker']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await pickRow(page, 1);
      if (name === 'Flicker') await page.getByRole('button', { name: /Pause/ }).click().catch(() => {});
      const canvases = await drawnPages(page);
      const ok = canvases.length === 2 && canvases.every((c) => /page 2$/.test(c.name) && c.width > 1200 && c.height > 1600 && c.ink > 0);
      check(ok, `${name}: page 2 of both files drawn: ${canvases.map((c) => `${c.name} ${c.width}x${c.height} ink ${c.ink}`).join('; ')}`);
      check(await page.locator('.pic-box').count() >= 1, `${name}: the Image changed box is on the page (${await page.locator('.pic-box').count()} boxes)`);
      await page.screenshot({ path: join(out, `${label}-${name.toLowerCase()}.png`), fullPage: true });
    }
    // The card jumps to its box, from a text view too.
    await page.getByRole('tab', { name: 'Side by Side', exact: true }).click();
    await page.getByRole('button', { name: /Image changed/ }).click();
    await page.waitForSelector('.pic-box--current', { timeout: 30000 });
    check(await page.getByRole('tab', { name: 'Pages', exact: true }).getAttribute('aria-selected') === 'true', 'the Image changed card opens Pages at its box');
    await page.locator('.page-picker').screenshot({ path: join(out, `${label}-picker.png`) });
    check(!errors.length, `console and page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    check(!(await page.evaluate(() => window.__v)).length, `policy violations: ${JSON.stringify(await page.evaluate(() => window.__v))}`);
    check(!outside.length, `requests outside our origin: ${outside.length}`);
    await context.close();

    for (const [tag, opts] of [['phone', { phone: true }], ['dark', { dark: true }]]) {
      const run = await open(browser, dir, opts);
      await run.page.getByRole('tab', { name: 'Overlay', exact: true }).click();
      await pickRow(run.page, 1);
      const width = await run.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(width[0] <= width[1], `${tag}: no sideways page scroll (${width[0]} <= ${width[1]})`);
      const tall = await run.page.locator('.tabs--pdf .tab').evaluateAll((tabs) => tabs.map((t) => Math.round(t.getBoundingClientRect().height)));
      check(tall.every((h) => h >= 44), `${tag}: every tab at least 44 px tall (${tall.join(', ')})`);
      check(!run.errors.length && !(await run.page.evaluate(() => window.__v)).length, `${tag}: no errors, no policy violations`);
      await run.page.screenshot({ path: join(out, `${label}-${tag}.png`), fullPage: true });
      await run.context.close();
    }
  } else {
    const started = Date.now();
    const { context, page, errors } = await open(browser, memoryPair);
    console.log(`result in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    await page.getByRole('tab', { name: 'Pages', exact: true }).click();
    const entries = await page.locator('.page-picker select option').count();
    const readings = [];
    for (let k = 0; k < Math.min(20, entries); k++) {
      const t0 = Date.now();
      await pickRow(page, k);
      const ms = Date.now() - t0;
      await page.waitForTimeout(1500);
      const canvases = await drawnPages(page);
      readings.push(rendererMiB());
      console.log(`page entry ${k + 1}: ${canvases.map((c) => `${c.name} ${c.width}x${c.height}`).join('; ')}, drawn in ${ms} ms, renderer ${readings.at(-1)} MiB`);
    }
    check(readings.length === 20, `20 different pages shown (${readings.length})`);
    check(readings.at(-1) - readings[0] <= 100, `20th reading within 100 MiB of the first: ${readings[0]} -> ${readings.at(-1)} (${readings.at(-1) - readings[0]} MiB)`);
    console.log(`readings MiB: ${readings.join(', ')}`);
    check(!errors.length, `console and page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    // Closing the result lets the page go: Back, then a reading.
    await page.getByRole('button', { name: 'Back to your files' }).click();
    await page.waitForTimeout(3000);
    console.log(`after Back: renderer ${rendererMiB()} MiB`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
