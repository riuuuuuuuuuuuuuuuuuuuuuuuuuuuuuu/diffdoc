// Drives the built site in a real browser: one fresh browser context per pair.
// Prints what the screen says, the File details panel, and what was fetched,
// and saves a screenshot of each result (and of Redline when it exists).
//
// Usage: node tools/browser-checks/run.mjs [options] <out dir> <dir::pair> ...
//   --dist <dir>    the built site (default apps/web/dist)
//   --label <name>  added to every screenshot name (default "shot")
//   --phone         a 390 px wide phone screen instead of 1400 px
//   --dark          dark colour scheme
//   prefix a job with "cancel:" to click Cancel while the files are read.
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs,
// or have "playwright" resolvable from here. See README.md.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const label = option('--label', 'shot');
const phone = flag('--phone');
const dark = flag('--dark');
const [out, ...jobs] = args;
if (!out || jobs.length === 0) { console.error('Usage: node tools/browser-checks/run.mjs [--dist d] [--label l] [--phone] [--dark] <out dir> <dir::pair> ...'); process.exit(2); }
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
mkdirSync(out, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
let failed = false;
for (const job of jobs) {
  const cancel = job.startsWith('cancel:');
  const [dir, pair] = job.replace(/^cancel:/, '').split('::');
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const requests = []; const errors = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => { (window.__v ||= []).push(`${e.violatedDirective} ${e.blockedURI}`); }));
  await page.goto(origin + '/');
  const files = readdirSync(join(dir, pair));
  const pick = (side) => join(dir, pair, files.find((f) => f.startsWith(side + '.') || f.includes(`_${side}.`)));
  const inputs = page.locator('input[type=file]');
  await inputs.nth(0).setInputFiles(pick('old'));
  await inputs.nth(1).setInputFiles(pick('new'));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  if (cancel) {
    await page.getByRole('button', { name: 'Cancel' }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const t = Date.now();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.waitForSelector('[role=alert]', { timeout: 10000 });
    console.log(`${pair}: cancel shown after ${Date.now() - t} ms`);
  }
  await page.waitForSelector('main.results, [role=alert]', { timeout: 60000 });
  // A PDF's result so far shows while its pages are drawn (Stage 6 Part E): read the whole result, after it.
  const early = await page.locator('.pending').count() > 0;
  if (early) await page.waitForSelector('.pending', { state: 'detached', timeout: 600000 });
  await page.waitForTimeout(400);
  if (early) console.log(`${pair}: the result so far showed first, with its picture progress line`);
  const name = `${pair}-${label}`;
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  const text = async (sel) => (await page.locator(sel).allTextContents()).map((s) => s.trim()).filter(Boolean);
  const summary = await text('.summary'); const nothing = await text('.nothing > h2'); const alert = await text('[role=alert]');
  const cards = (await page.locator('.changes__list button').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());
  console.log(`${pair}: ${[...summary, ...nothing, ...alert].join(' | ')}`);
  if (cards.length) console.log(`  cards: ${cards.join(' ; ')}`);
  const info = await text('.info-notes li'); if (info.length) console.log(`  notices: ${info.join(' / ')}`);
  const panel = page.locator('.file-details');
  if (await panel.count()) {
    const rows = (await panel.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join(' | '))));
    const box = await panel.boundingBox();
    const fits = box !== null && box.x >= 0 && box.x + box.width <= page.viewportSize().width + 0.5;
    const inList = await page.locator('.changes__list .file-details').count();
    console.log(`  file details: ${rows.join(' ; ')}; fits the screen: ${fits ? 'yes' : 'NO'}; inside the change list: ${inList ? 'YES' : 'no'}`);
    if (!fits || inList) failed = true;
  }
  if (await page.getByRole('tab', { name: 'Redline' }).count()) {
    await page.getByRole('tab', { name: 'Redline' }).click(); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${name}-redline.png`), fullPage: true });
  }
  // The picture view (Part F1): both pictures loaded from blob URLs and fitted to their panes.
  const pictures = page.locator('.pv__pane img, .pv__pane canvas');
  const n = await pictures.count();
  if (n) {
    const shown = await pictures.evaluateAll((imgs) => imgs.map((i) => { const r = i.getBoundingClientRect(), p = i.closest('.pv__pane').getBoundingClientRect();
      return { src: i.tagName === 'CANVAS' ? 'canvas' : i.src.slice(0, 5), natural: `${i.naturalWidth ?? i.width} × ${i.naturalHeight ?? i.height}`, shown: `${Math.round(r.width)} wide`, inside: r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1 }; }));
    const fitted = shown.every((x) => x.inside && x.natural !== '0 × 0');
    const page_h = await page.evaluate(() => document.scrollingElement.scrollHeight);
    console.log(`  pictures: ${shown.map((x) => `${x.src} ${x.natural} shown ${x.shown}`).join(' ; ')}; fitted: ${fitted ? 'yes' : 'NO'}; page height ${page_h}`);
    if (!fitted) failed = true;
  }
  const assets = [...new Set(requests.filter((u) => u.includes('/assets/')).map((u) => u.split('/assets/')[1]))];
  const outside = requests.filter((u) => !u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')).length;
  const violations = await page.evaluate(() => window.__v || []);
  console.log(`  outside origin: ${outside}; violations: ${JSON.stringify(violations)}; console errors: ${errors.length ? errors.join(' | ') : 'none'}; pdf.js fetched: ${assets.some((a) => a.startsWith('pdf')) ? 'yes' : 'no'}`);
  if (outside || violations.length || errors.length) failed = true;
  await context.close();
}
{
  const p2 = await browser.newPage(); await p2.goto(origin + '/');
  console.log('CSP:', await p2.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'));
}
await browser.close(); server.close();
process.exitCode = failed ? 1 : 0;
