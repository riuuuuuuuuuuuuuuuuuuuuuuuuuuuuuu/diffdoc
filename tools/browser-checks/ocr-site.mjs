// The scanned pages read in the browser (Stage 7 Part C2b), on the built site.
//
// The site is served by `vite preview`, which sends the Content-Security-Policy as a header (Part B2),
// and the scanned pairs of the answer key go through the real site: the two files are chosen and
// Compare Files is clicked. The check looks at what the user sees:
// - the change list holds the cards the answer key expects, and nothing else;
// - the summary counts them;
// - the quiet notices are the ones the answer key expects (the scan notice, and never the temporary
//   "some pages have no text" notice, which is gone now the pages are read);
// - the OCR engine's files come from our own site: a digital PDF pair asks for no /tesseract/ file at
//   all, and a scanned pair asks only for ours;
// - no request leaves our origin, there is no policy violation, and no console or page error;
// - Cancel during a scan stops the comparison;
// - the time to the result and the renderer's peak memory (pdf-09 and pdf-30).
//
// The markers on the cards ("Read from a scan", "Unsure") are not on the screen yet: Part E of the
// plan shows them. The scan notice stands in for the first of them: it is there only when a page was
// read from a scan.
//
// Usage:
//   npm run build && node tools/browser-checks/ocr-site.mjs
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s7c2b'));
const only = option('--only', undefined);
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

/** The scanned pairs of the answer key, and a digital one (which must not ask for the OCR files). */
const SCANNED = [
  'pdf-09-scanned-text-edited',
  'pdf-10-scanned-unchanged',
  'pdf-11-scanned-vs-digital',
  'pdf-27-low-confidence',
  'pdf-29-scanned-page-turned',
  'pdf-30-scanned-pages-added',
  'pdf-32-scan-with-text-layer',
];
const DIGITAL = 'pdf-01-text-edited';
/**
 * The pairs whose pages have no text of their own, so they are read and the OCR engine's files are
 * asked for. `pdf-32`'s pages have a text layer under the picture: they are not read again (plan
 * decision 10), so nothing of the OCR engine is fetched for that pair.
 */
const READ = new Set(SCANNED.filter((id) => id !== 'pdf-32-scan-with-text-layer'));
/** The pairs whose time to the result and peak memory are reported. */
const MEASURED = ['pdf-09-scanned-text-edited', 'pdf-30-scanned-pages-added'];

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

/** The answer key's expectation for a pair. */
const expected = (id) => JSON.parse(readFileSync(join(pairs, id, 'expected.json'), 'utf8'));

/** Open the site with two files chosen. `compare` clicks Compare Files. */
async function open(browser, id) {
  const dir = join(pairs, id);
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const errors = [], outside = [], requests = [], dialogs = [];
  /** Set when the OCR engine's files are asked for: the reading has started. */
  let started = false;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  page.on('request', (r) => {
    const u = r.url();
    requests.push(u);
    if (u.includes('/tesseract/')) started = true;
    if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u);
  });
  await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  await page.goto(origin + '/');
  const inputs = page.locator('input[type=file]');
  await inputs.nth(0).setInputFiles(join(dir, 'old.pdf'));
  await inputs.nth(1).setInputFiles(join(dir, 'new.pdf'));
  return { context, page, errors, outside, requests, dialogs, ocrStarted: () => started };
}

/** The cards of the change list: their label and where they are. */
async function listCards(page) {
  return page.locator('.changes__list > li').evaluateAll((list) => list.map((li) => ({
    label: li.querySelector('.change__label')?.textContent?.trim() ?? '',
    where: li.querySelector('.change__where')?.textContent?.trim() ?? '',
  })));
}

/** The summary line and the notices of the result. */
async function readResult(page) {
  const summary = (await page.locator('.summary').count())
    ? (await page.locator('.summary').first().textContent())?.replace(/\s+/g, ' ').trim() ?? ''
    : '';
  const verdict = (await page.locator('.nothing > h2').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const messages = (await page.locator('.message').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const notes = (await page.locator('.info-notes li').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { summary, verdict, messages, notes };
}

const browser = await chromium.launch();
try {
  for (const id of (only ? [only] : [...SCANNED, DIGITAL])) {
    const exp = expected(id);
    const { context, page, errors, outside, requests, dialogs } = await open(browser, id);
    const before = rendererMiB();
    let peak = before;
    const sampler = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
    const started = Date.now();
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    const shown = Date.now() - started;
    clearInterval(sampler);
    const cards = await listCards(page);
    const { summary, verdict, messages, notes } = await readResult(page);
    const got = cards.map((c) => `${c.label} ${c.where.split(' → ').pop()}`).sort();
    const wanted = (exp.changes ?? []).map((c) => `${c.label} ${c.location}`).sort();
    check(JSON.stringify(got) === JSON.stringify(wanted),
      `${id}: the change list is ${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(wanted) ? '' : `, expected ${JSON.stringify(wanted)}`}`);
    const total = exp.summary?.total ?? 0;
    // A result with changes has a summary line; a result without them says what the engine says.
    check(total === 0
      ? verdict.includes('No differences found.')
      : summary.includes(`${total} change${total === 1 ? '' : 's'} detected`),
      `${id}: the screen says "${summary || verdict.join(' ')}" (${total} change(s) expected)`);
    // The notices: the scan notice when a page was read from a scan, and never the temporary one.
    const scanNotice = 'This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors.';
    const wantsScan = (exp.notices ?? []).includes(scanNotice);
    const hasScan = [...messages, ...notes].includes(scanNotice);
    check(hasScan === wantsScan, `${id}: the scan notice is ${hasScan ? 'there' : 'not there'} (the answer key says ${wantsScan ? 'there' : 'not there'})`);
    const temporary = 'Some pages in these files have no text to read, so they may be scans.';
    check(![...messages, ...notes].some((m) => m.startsWith(temporary)),
      `${id}: the temporary notice about pages without text is gone`);
    // The OCR engine's files: ours, and only for a pair with a scanned page.
    const tesseract = [...new Set(requests.filter((u) => u.includes('/tesseract/')).map((u) => u.split('/tesseract/')[1]))].sort();
    const wantsFiles = READ.has(id);
    check(wantsFiles ? tesseract.length > 0 : tesseract.length === 0,
      `${id}: the OCR files asked for: ${tesseract.length ? tesseract.join(', ') : 'none'}${wantsFiles ? '' : ' (nothing is read, so nothing is fetched)'}`);
    check(!dialogs.length, `${id}: no dialog (${dialogs.join(' | ')})`);
    check(!outside.length, `${id}: no request outside our own origin (${outside.length})`);
    check(!errors.length, `${id}: no console or page error (${errors.join(' | ')})`);
    const violations = await page.evaluate(() => window.__v);
    check(!violations.length, `${id}: no policy violation (${JSON.stringify(violations)})`);
    if (MEASURED.includes(id)) {
      console.log(`     ${id}: the result is on screen after ${(shown / 1000).toFixed(1)} s; the renderer: ${before} MiB before, ${peak} MiB at the peak`);
    }
    await page.screenshot({ path: join(out, `${id}.png`), fullPage: true });
    await context.close();
  }

  // ---- Cancel during a scan ----
  {
    const id = 'pdf-30-scanned-pages-added';
    const { context, page, errors, outside, requests, ocrStarted } = await open(browser, id);
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.getByRole('button', { name: 'Cancel' }).waitFor({ timeout: 60000 });
    // The reading has started when the OCR engine's files are asked for.
    while (!ocrStarted()) await page.waitForTimeout(100);
    await page.waitForTimeout(300);
    const t = Date.now();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.waitForSelector('[role=alert]', { timeout: 30000 });
    const alert = (await page.locator('[role=alert]').first().textContent())?.replace(/\s+/g, ' ').trim() ?? '';
    console.log(`     the cancel took ${Date.now() - t} ms`);
    check(alert === 'Comparison cancelled. Nothing was uploaded.', `cancel during a scan: the site says "${alert}"`);
    check(!errors.length && !outside.length, `cancel during a scan: no console or page error, no request outside our own origin`);
    console.log(`     the OCR engine was loading when the cancel was clicked (${requests.filter((u) => u.includes('/tesseract/')).length} file(s) asked for)`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
