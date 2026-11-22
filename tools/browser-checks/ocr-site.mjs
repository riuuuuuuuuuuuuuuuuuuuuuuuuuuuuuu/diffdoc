// The scanned pages read in the browser (Stage 7 Part C2b), on the built site.
//
// The site is served by `vite preview`, which sends the Content-Security-Policy as a header (Part B2),
// and the scanned pairs of the answer key go through the real site: the two files are chosen and
// Compare Files is clicked. The check looks at what the user sees:
// - the change list holds the cards the answer key expects, and nothing else;
// - the summary counts them;
// - the quiet notices are the ones the answer key expects (the scan notice, and never the temporary
//   "some pages have no text" notice, which is gone now the pages are read);
// - the markers of the cards ("Read from a scan", "Unsure") are shown as words, in the change list
//   and in the views, and a card marked "Unsure" says why (Stage 7 Part E, decision 14);
// - the site says how long the reading of the scanned pages may take, before it starts, and counts
//   the pages it reads ("Reading pages: N of M");
// - the OCR engine's files come from our own site: a digital PDF pair asks for no /tesseract/ file at
//   all, and a scanned pair asks only for ours;
// - no request leaves our origin, there is no policy violation, and no console or page error;
// - Cancel during a scan stops the comparison;
// - the time to the result and the renderer's peak memory (pdf-09 and pdf-30);
// - the same at 390 px (no sideways scroll) and in dark mode.
//
// Usage:
//   npm run build && node tools/browser-checks/ocr-site.mjs
//   npm run build && node tools/browser-checks/ocr-site.mjs --browser firefox --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s7e'));
const only = option('--only', undefined);
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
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
/**
 * The scanned pages of each pair: the pages of the two files that have no text of their own, so
 * they are read from a picture of themselves. It is the number the site says the reading will take
 * (Stage 7 Part E, decision 14), and the M of "Reading pages: N of M".
 */
const SCANNED_PAGES = {
  'pdf-09-scanned-text-edited': 2,
  'pdf-10-scanned-unchanged': 2,
  'pdf-11-scanned-vs-digital': 1,
  'pdf-27-low-confidence': 2,
  'pdf-29-scanned-page-turned': 2,
  'pdf-30-scanned-pages-added': 7,
  'pdf-32-scan-with-text-layer': 0,
};
/**
 * What the site says before the reading starts, for each pair: the number of scanned pages and
 * the measured 13.5 s a page (SPEC decision 156), rounded up to whole minutes.
 */
const TIME_NOTICE = {
  'pdf-09-scanned-text-edited': 'Reading 2 scanned pages may take about 1 minute.',
  'pdf-10-scanned-unchanged': 'Reading 2 scanned pages may take about 1 minute.',
  'pdf-11-scanned-vs-digital': 'Reading 1 scanned page may take about 1 minute.',
  'pdf-27-low-confidence': 'Reading 2 scanned pages may take about 1 minute.',
  'pdf-29-scanned-page-turned': 'Reading 2 scanned pages may take about 1 minute.',
  'pdf-30-scanned-pages-added': 'Reading 7 scanned pages may take about 2 minutes.',
};
/** The reason a card marked "Unsure" gives (SPEC decision 155 (b)). */
const UNSURE_REASON = 'This part of the scan was hard to read.';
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
async function open(browser, id, { phone = false, dark = false } = {}) {
  const dir = join(pairs, id);
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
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
  // What the progress area said while the comparison ran (Stage 7 Part E, decision 14): the time the
  // reading may take, and the line that counts the pages.
  await page.evaluate(() => {
    window.__seen = { notice: [], line: [], bar: [], noticeAt: 0 };
    const read = () => {
      const notice = document.querySelector('.progress__notice')?.textContent?.trim();
      if (notice && !window.__seen.notice.includes(notice)) {
        window.__seen.notice.push(notice);
        window.__seen.noticeAt = Date.now();
      }
      const line = document.getElementById('progress-label')?.textContent?.trim();
      if (line && !window.__seen.line.includes(line)) window.__seen.line.push(line);
      // Every line of the progress area, with the bar's percent at the time it was shown.
      const percent = document.querySelector('.progress__track')?.getAttribute('aria-valuenow') ?? '';
      if (line && window.__seen.bar.at(-1)?.line !== line) window.__seen.bar.push({ line, percent });
    };
    new MutationObserver(read).observe(document.body, { childList: true, subtree: true, characterData: true });
    read();
  });
  const inputs = page.locator('input[type=file]');
  await inputs.nth(0).setInputFiles(join(dir, 'old.pdf'));
  await inputs.nth(1).setInputFiles(join(dir, 'new.pdf'));
  return { context, page, errors, outside, requests, dialogs, ocrStarted: () => started };
}

/** The cards of the change list: their label, where they are, and their markers. */
async function listCards(page) {
  return page.locator('.changes__list > li').evaluateAll((list) => list.map((li) => ({
    label: li.querySelector('.change__label')?.textContent?.trim() ?? '',
    where: li.querySelector('.change__where')?.textContent?.trim() ?? '',
    markers: Array.from(li.querySelectorAll('.change__markers .marker')).map((m) => m.textContent?.trim() ?? ''),
    reason: li.querySelector('.change__reason')?.textContent?.trim() ?? '',
  })));
}

/** The markers the views show on the paragraphs (the words, without the order). */
async function viewMarkers(page) {
  const words = await page.locator('.para__text .marker').allTextContents();
  return [...new Set(words.map((w) => w.trim()))].sort();
}

/** The summary line and the notices of the result. */
async function readResult(page) {
  const summary = (await page.locator('.summary').count())
    ? (await page.locator('.summary').first().textContent())?.replace(/\s+/g, ' ').trim() ?? ''
    : '';
  // The engine's verdict, where the screen draws it now: the heading of the "nothing" section (a
  // result with no changes, no slider and no Ignore row) and the paragraph in the changes column (a
  // result with the Ignore row, which is every PDF). The old place alone (.nothing > h2) missed the
  // verdict of a PDF since Stage 8 Part D1 (671dc64), when the Ignore row took the "nothing" section
  // away and Part D2 (e7178e3) drew the verdict in the changes column instead.
  const verdict = [
    ...(await page.locator('.nothing > h2').allTextContents()),
    ...(await page.locator('.changes__nothing > p').allTextContents()),
  ].map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const messages = (await page.locator('.message').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const notes = (await page.locator('.info-notes li').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { summary, verdict, messages, notes };
}

const browser = await browserType.launch();
try {
  for (const id of (only ? [only] : [...SCANNED, DIGITAL])) {
    const exp = expected(id);
    const { context, page, errors, outside, requests, dialogs } = await open(browser, id);
    const before = rendererMiB();
    let peak = before;
    const sampler = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
    const started = Date.now();
    await page.getByRole('button', { name: 'Compare Files' }).click();
    if (SCANNED_PAGES[id] > 0) {
      // The reading as the user sees it: the time it may take, and the line that counts the pages.
      await page.waitForFunction(() => document.getElementById('progress-label')?.textContent?.startsWith('Reading pages:'), undefined, { timeout: 300000 }).catch(() => {});
      if (await page.locator('.progress__notice').count()) await page.screenshot({ path: join(out, 'progress.png') });
    }
    await page.waitForSelector('main.results', { timeout: 900000 });
    const shown = Date.now() - started;
    clearInterval(sampler);
    const cards = await listCards(page);
    const { summary, verdict, messages, notes } = await readResult(page);
    const got = cards.map((c) => `${c.label} ${c.where.split(' → ').pop()}`).sort();
    const wanted = (exp.changes ?? []).map((c) => `${c.label} ${c.location}`).sort();
    check(JSON.stringify(got) === JSON.stringify(wanted),
      `${id}: the change list is ${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(wanted) ? '' : `, expected ${JSON.stringify(wanted)}`}`);
    // The markers of the cards (Stage 7 Part E, decision 14): the words the answer key expects.
    const gotMarkers = cards.map((c) => `${c.label} ${c.where.split(' → ').pop()}: ${c.markers.join(', ') || 'none'}`).sort();
    const wantedMarkers = (exp.changes ?? []).map((c) => `${c.label} ${c.location}: ${(c.markers ?? []).join(', ') || 'none'}`).sort();
    check(JSON.stringify(gotMarkers) === JSON.stringify(wantedMarkers),
      `${id}: the markers are ${JSON.stringify(gotMarkers)}${JSON.stringify(gotMarkers) === JSON.stringify(wantedMarkers) ? '' : `, expected ${JSON.stringify(wantedMarkers)}`}`);
    // A card marked "Unsure" says why, in one short line; a card that is not marked does not.
    const unsure = cards.filter((c) => c.markers.includes('Unsure'));
    check(unsure.every((c) => c.reason === UNSURE_REASON), `${id}: every "Unsure" card says why (${unsure.map((c) => c.reason).join(' | ')})`);
    check(cards.filter((c) => !c.markers.includes('Unsure')).every((c) => !c.reason), `${id}: no other card says why`);
    // The views show the same markers on the paragraphs the cards are about.
    const wantedWords = [...new Set((exp.changes ?? []).flatMap((c) => c.markers ?? []))].sort();
    const sideWords = await viewMarkers(page);
    check(JSON.stringify(sideWords) === JSON.stringify(wantedWords), `${id}: the markers in Side by Side are ${JSON.stringify(sideWords)}, expected ${JSON.stringify(wantedWords)}`);
    const tabs = (await page.getByRole('tab').allTextContents()).map((t) => t.trim());
    if (tabs.includes('Redline')) {
      await page.getByRole('tab', { name: 'Redline' }).click();
      const redlineWords = await viewMarkers(page);
      check(JSON.stringify(redlineWords) === JSON.stringify(wantedWords), `${id}: the markers in Redline are ${JSON.stringify(redlineWords)}, expected ${JSON.stringify(wantedWords)}`);
      await page.getByRole('tab', { name: 'Side by Side' }).click();
    }
    // What the progress area said while the pages were read (decision 14).
    const seen = await page.evaluate(() => window.__seen);
    const pages = SCANNED_PAGES[id];
    // The bar next to every line of the reading: the bar follows the reading (Stage 7 Part E follow-up).
    const reading = seen.bar.filter((b) => b.line.startsWith('Reading pages:'));
    if (reading.length) {
      console.log(`     ${id}: the bar next to each reading line: ${reading.map((b) => `${b.line} (${b.percent}%)`).join(' | ')}`);
    }
    if (pages > 0) {
      check(seen.notice.includes(TIME_NOTICE[id]), `${id}: the site said "${seen.notice.join(' | ') || 'nothing about the time'}" (expected "${TIME_NOTICE[id]}")`);
      check(reading.length > 0 && reading.at(-1)?.line === `Reading pages: ${pages} of ${pages}`,
        `${id}: the progress line counted the pages: "${reading.map((b) => b.line).join(' | ') || 'nothing'}"`);
      // The bar is never past the half while the first scanned page is being read.
      const first = reading.find((b) => b.line === `Reading pages: 1 of ${pages}`);
      check(!!first && Number(first.percent) <= 50, `${id}: the bar is ${first?.percent}% while the first page is read (never past 50%)`);
    } else {
      check(!seen.notice.length, `${id}: no time is promised when there is nothing to read (${seen.notice.join(' | ')})`);
    }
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
      const reading = seen.noticeAt ? ((Date.now() - seen.noticeAt) / 1000).toFixed(1) : '?';
      console.log(`     ${id}: the result is on screen after ${(shown / 1000).toFixed(1)} s; the reading of the scanned pages took ${reading} s; the renderer: ${before} MiB before, ${peak} MiB at the peak`);
    }
    await page.screenshot({ path: join(out, `${id}.png`), fullPage: true });
    await context.close();
  }

  // ---- Cancel during a scan ----
  // With --only, only that pair is run: the extra checks below are for the whole run.
  if (!only) {
    // ---- the refusal of a file with too many scanned pages (Stage 7 Part F) ----
    // The limit is checked before any page is read, so no reading engine is asked for: the
    // site asks for no /tesseract/ file at all.
    {
      const id = 'pdf-28-too-many-scanned-pages';
      const { context, page, errors, outside, requests } = await open(browser, id);
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('[role=alert]', { timeout: 300000 });
      const alert = (await page.locator('[role=alert]').first().textContent())?.replace(/\s+/g, ' ').trim() ?? '';
      check(alert === 'This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages.',
        `pdf-28: the site says "${alert}"`);
      const tesseract = requests.filter((u) => u.includes('/tesseract/'));
      check(tesseract.length === 0, `pdf-28: no /tesseract/ file is asked for when the file is refused (${tesseract.length})`);
      check(!errors.length && !outside.length, `pdf-28: no console or page error, no request outside our own origin`);
      await page.screenshot({ path: join(out, `${id}.png`), fullPage: true });
      await context.close();
    }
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
  // ---- the phone and dark mode ----
  for (const [tag, opts] of [['phone', { phone: true }], ['dark', { dark: true }]]) {
    const id = 'pdf-27-low-confidence';
    const { context, page, errors, outside } = await open(browser, id, opts);
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    check(width[0] <= width[1], `${tag}: no sideways page scroll (${width[0]} <= ${width[1]})`);
    // The markers are on the screen here too.
    const markers = await viewMarkers(page);
    check(markers.includes('Unsure') && markers.includes('Read from a scan'), `${tag}: the markers are shown (${JSON.stringify(markers)})`);
    const cards = await listCards(page);
    check(cards.some((c) => c.reason === UNSURE_REASON), `${tag}: the "Unsure" card says why`);
    check(!errors.length && !outside.length, `${tag}: no console or page error, no request outside our own origin`);
    await page.screenshot({ path: join(out, `${tag}.png`), fullPage: true });
    await context.close();
  }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
