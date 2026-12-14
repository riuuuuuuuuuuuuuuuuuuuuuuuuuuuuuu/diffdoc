// The exports on the built site (Stage 9, plan decision 11), served by `vite preview`, which sends
// the Content-Security-Policy as a header. Started in Part B (the JSON export); Parts C, D and E add
// the HTML, the PNG and the PDF report.
//
// The pairs go through the real site: the two files are chosen and Compare Files is clicked. Then
// the Export Report button is opened (by mouse, and by keyboard in one mode) and JSON is chosen; the
// file the browser downloads is read back and checked against the screen:
// - its name is diffdoc-<new file name>-<date>.json;
// - its summary line is the summary on screen, and its count of changes is the number of cards in
//   the list (the cards inside a group too), in the same order: the first and the last card's
//   label and location are the screen's;
// - for the pairs with a golden file (apps/web/src/export/golden/), the file without its date is
//   the golden file without its date: this is how each golden file was checked against the screen;
// - text-07 with Modified off and with a search: the "Left out" block names them, and the file is
//   that golden file.
// One pair of each format: TXT, MD, Word, PDF, PNG, JPG, WEBP, SVG and a scanned PDF, and the code
// family; ODT, RTF and DOC (Stage 13 Part J) go through it too. Every pair on a
// desktop (1400 px) and a phone (390 px), in light and in dark. The check looks at the policy header,
// at the requests that leave the origin, at the policy violations, at the console and the page
// errors, at the sideways scroll of the page, and that the open menu fits the screen.
//
// Usage:
//   npm run build && node tools/browser-checks/exports.mjs --out review-shots/s9b
//   npm run build && node tools/browser-checks/exports.mjs --browser firefox --only img-02 --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
// The geometry of the PNG export (apps/web/src/export/pngLayout.ts): where the pictures are drawn
// and how big they are. The check says what the drawing should hold; the layout's own test says
// what the layout holds.
import { PNG_COLUMN, PNG_GAP, PNG_MARGIN, pngPictureSize } from '../../apps/web/src/export/pngLayout.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s9b'));
const only = option('--only', undefined);
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
/** This check's own scratch folder: the pairs made on demand (make-export-pairs.ts). */
const scratch = fileURLToPath(new URL('pairs/', import.meta.url));
const goldenDir = fileURLToPath(new URL('../../apps/web/src/export/golden/', import.meta.url));
const fixtures = fileURLToPath(new URL('../../apps/web/src/export/fixtures/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

// The PDF report is read back with pdf.js (the engine's own PDF library), served by a second
// server of the check's own: the site itself is never asked for anything but its own files.
const pdfjsDir = fileURLToPath(new URL('../../node_modules/pdfjs-dist/legacy/build/', import.meta.url));
const pdfTypes = { '.mjs': 'text/javascript', '.map': 'application/json', '.html': 'text/html' };
const pdfPort = await freePort();
const pdfServer = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/' || path === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><title>pdf</title><script type="module">import * as pdfjs from "/pdf.mjs"; window.pdfjs = pdfjs;</script>');
    return;
  }
  const file = join(pdfjsDir, path.replace(/^\//, ''));
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': pdfTypes[extname(file)] ?? 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(pdfPort, '127.0.0.1');
const pdfOrigin = `http://127.0.0.1:${pdfPort}`;

let failed = false, count = 0;
let currentStep = 'start';
const check = (ok, line) => { count++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutDate = ({ date: _date, ...rest }) => rest;

/** The exports the menu lists: the ones built so far (Part B: JSON; Part C: HTML; Part D: PNG; Part E2a: the PDF report). */
const BUILT = ['JSON', 'HTML', 'PNG', 'PDF report'];
/** The policy inside every HTML export (export/html.ts, plan decision 5); the report is also served under it. */
const HTML_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 }, dark: false, keyboard: true },
  { name: 'phone', viewport: { width: 390, height: 844 }, dark: false },
  { name: 'dark', viewport: { width: 1400, height: 1000 }, dark: true },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, dark: true, keyboard: true },
];

/**
 * The two texts of the paste path (Stage 12 Part F): the old text and the new text, pasted into
 * the two boxes of the "Paste text instead" disclosure. They are prose with a change in them, so
 * the comparison has a card to show. The screen shows them as "Pasted old text" and
 * "Pasted new text" (the plan's section 8), and so does every export.
 */
const PASTE_OLD = [
  'The Silver Tower stands at the harbour.',
  'It was built in 1889, and it has been the',
  'landmark of the town ever since.',
  '',
  'The clock on its north face was made in',
  'Edinburgh, and it still keeps the time.',
  '',
  'Visitors can climb the stairs to the top',
  'for the view over the docks.',
].join('\n');
const PASTE_NEW = [
  'The Silver Tower stands at the harbour.',
  'It was built in 1889, and it has been the',
  'landmark of the town ever since.',
  '',
  'The clock on its north face was made in',
  'Glasgow, and it still keeps the time.',
  '',
  'Visitors can climb the stairs to the top',
  'for the view over the docks and the sea.',
].join('\n');

/**
 * One pair of each format. `golden`: the golden file the export must equal (without its date).
 * `root`: where the pair's folder is (the answer key, or this check's own scratch folder).
 * `modes`: the modes the pair runs in (every mode, when it is not named).
 * `paste`: the pair is two pasted texts, and no file is chosen.
 */
const PAIRS = [
  { label: 'TXT text-07', dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'], golden: 'text-07-hundred-changes' },
  { label: 'MD md-03', dir: 'md-03-bold-added', files: ['old.md', 'new.md'], golden: 'md-03-bold-added' },
  { label: 'Word docx-20', dir: 'docx-20-repeated-swap', files: ['old.docx', 'new.docx'], golden: 'docx-20-repeated-swap' },
  { label: 'PDF pdf-06', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'], golden: 'pdf-06-image-swapped', html: { pictures: 2 } },
  { label: 'scanned PDF pdf-09', dir: 'pdf-09-scanned-text-edited', files: ['old.pdf', 'new.pdf'], golden: 'pdf-09-scanned-text-edited' },
  { label: 'PNG img-02', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], golden: 'img-02-several-areas-edited', html: { pictures: 8, boxes: 3 } },
  { label: 'JPG img-12', dir: 'img-12-camera-data-edited', files: ['old.jpg', 'new.jpg'], golden: 'img-12-camera-data-edited', html: { pictures: 2, boxes: 0 } },
  { label: 'WEBP img-09', dir: 'img-09-png-vs-webp', files: ['old.png', 'new.webp'], html: { pictures: 2, boxes: 0 } },
  // Real photographs, not drawn shapes (Stage 9 Part D): a noise picture with one small edit, and a
  // market stall with three edits. The answer key's own pairs; no pair is added.
  { label: 'JPG img-35 (a real photo, noise and a small edit)', dir: 'img-35-noise-and-small-edit', files: ['old.jpg', 'new.jpg'], html: { pictures: 2, boxes: 1 } },
  { label: 'JPG img-34 (a real photo, three edits)', dir: 'img-34-real-market', files: ['old.jpg', 'new.jpg'], html: { pictures: 2, boxes: 3 } },
  // The same real photograph as a PNG and as a WEBP (Stage 9 Part F): the answer key's real photos are
  // JPEGs, so the other two picture formats are walked on the same photograph, made by
  // make-export-pairs.ts (the scratch folder, not the answer key). The edits are the market's own.
  { label: 'PNG a real photograph (the market, as a PNG)', dir: 'export-real-photo-png', files: ['old.png', 'new.png'], root: scratch, html: { pictures: 2, boxes: 3 } },
  { label: 'WEBP a real photograph (the market, as a WEBP)', dir: 'export-real-photo-webp', files: ['old.webp', 'new.webp'], root: scratch, html: { pictures: 2, boxes: 3 } },
  { label: 'SVG svg-08', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], golden: 'svg-08-moved-and-changed', html: { pictures: 2 } },
  // The code family (Stage 12 Part K): a .js pair, a mixed pair (.txt against .py) and a
  // whole-name pair (Dockerfile and dockerfile). The answer key's own pairs; no pair is added.
  { label: 'code code-01', dir: 'code-01-js-word-changed', files: ['old.js', 'new.js'] },
  { label: 'code mix-01 (.txt against .py)', dir: 'mix-01-txt-vs-py', files: ['old.txt', 'new.py'] },
  { label: 'code shell-02 (Dockerfile)', dir: 'shell-02-dockerfile-line-changed', files: ['Dockerfile', 'dockerfile'] },
  // The paste path (Stage 12 Part F): two texts typed into the boxes of the "Paste text instead"
  // disclosure. No file is chosen, so the export is made of two in-memory files.
  { label: 'pasted text', dir: 'pasted-text', paste: true, modes: ['desktop'] },
  // A code result over the window's size (Stage 12 Part J, 12.37: the window is 3,000 lines): the
  // views of the screen draw a window, and the exports hold every change and every line. The pair
  // is made on demand by make-export-pairs.ts (the scratch folder, not the answer key).
  { label: 'code a result over the window (3,001 lines)', dir: 'export-big-code', files: ['old.js', 'new.js'], root: scratch, modes: ['desktop'] },
  // Stage 13 Part J: ODT, RTF and DOC, the answer key's own table-row pair of each: the four
  // exports of each, with no golden file (none is added to the protected folder). No find-it pair
  // of the three formats holds more than one card.
  { label: 'ODT odt-07', dir: 'odt-07-table-row-changed', files: ['old.odt', 'new.odt'] },
  { label: 'RTF rtf-05', dir: 'rtf-05-table-row-changed', files: ['old.rtf', 'new.rtf'] },
  { label: 'DOC doc-05', dir: 'doc-05-table-row-changed', files: ['old.doc', 'new.doc'] },
].filter((p) => !only || p.dir.startsWith(only));

/** The site with two files chosen and Compare Files clicked, and the whole result on screen. */
async function open(browser, dir, files, mode, pair = {}) {
  const context = await browser.newContext({ viewport: mode.viewport, colorScheme: mode.dark ? 'dark' : 'light', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], outside = [], failedRequests = [];
  let policy = null;
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  page.on('requestfailed', (r) => { failedRequests.push(`${r.url().startsWith('blob:') ? 'a blob URL' : r.url()} (${r.failure()?.errorText})`); });
  page.on('response', (r) => { if (r.url() === origin + '/') policy = r.headers()['content-security-policy'] ?? null; });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(origin + '/');
  if (pair.paste) {
    // The paste path: two texts in the boxes of the "Paste text instead" disclosure, and no file
    // is chosen at all.
    await page.getByText('Paste text instead').click();
    await page.waitForSelector('#paste-old', { timeout: 600000 });
    await page.locator('#paste-old').fill(PASTE_OLD);
    await page.locator('#paste-new').fill(PASTE_NEW);
    await page.getByRole('button', { name: 'Compare pasted text' }).click();
  } else {
    // A file is a name in the pair's folder, or { path, name } to choose it under another name.
    for (const [k, f] of files.entries()) {
      await page.locator('input[type=file]').nth(k).setInputFiles(typeof f === 'string' ? join(dir, f)
        : { name: f.name, mimeType: f.mime, buffer: readFileSync(join(dir, f.path)) });
    }
    await page.getByRole('button', { name: 'Compare Files' }).click();
  }
  await page.waitForSelector('main.results', { timeout: 600000 });
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
  return { context, page, errors, outside, failedRequests, policy: () => policy };
}

/** The checks every run ends with: the origin, the console, the policy and the sideways scroll. */
async function end(run, label) {
  const { page } = run;
  check(run.policy() !== null && run.policy().includes("default-src 'self'"), `${label}: the page came with the Content-Security-Policy header`);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(width[0] <= width[1], `${label}: no sideways page scroll (${width[0]} <= ${width[1]})`);
  const violations = await page.evaluate(() => window.__violations ?? []);
  check(!violations.length, `${label}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
  check(!run.errors.length && !run.outside.length && !run.failedRequests.length, `${label}: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}${run.failedRequests.length ? `: FAILED ${run.failedRequests.join(', ')}` : ''}`);
  await run.context.close();
}

/** Opens the menu (by keyboard: focus and Enter; else a click) and returns what it lists and says. */
async function openMenu(page, keyboard) {
  const button = page.locator('.export__button');
  // The button is off while the pictures are drawn (a PDF's pages, an SVG's drawings): the wait is
  // for the button, not a longer one for anything else.
  await page.waitForFunction(() => !document.querySelector('.export__button')?.disabled, undefined, { timeout: 600000 });
  if (keyboard) { await button.focus(); await page.keyboard.press('Enter'); } else await button.click();
  await page.waitForSelector('#export-menu:not([hidden])');
  return {
    expanded: await button.getAttribute('aria-expanded'),
    names: await page.locator('.export__choice .export__name').allInnerTexts(),
    privacy: await page.locator('.export__privacy').allInnerTexts(),
    box: await page.locator('#export-menu').boundingBox(),
  };
}

/** Chooses an export from the open menu (by keyboard: Tab to it and Enter) and returns the saved file. */
async function choose(page, id, keyboard, timeout = 30_000) {
  const wait = page.waitForEvent('download', { timeout });
  if (keyboard) {
    // The entries follow the button: Tab until the entry has the focus.
    for (let k = 0; k < 6; k++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((x) => document.activeElement?.getAttribute('data-export') === x, id)) break;
    }
    await page.keyboard.press('Enter');
  } else await page.locator(`[data-export="${id}"]`).click();
  const download = await wait;
  return { name: download.suggestedFilename(), path: await download.path() };
}

/** What the screen's list holds, in list order: label and location of every card (in a group too). */
const screenList = (page) => page.$$eval('.changes__list [data-change]', (els) => els.map((e) => ({
  label: e.querySelector('.change__label')?.textContent, where: e.querySelector('.change__where')?.textContent,
})));
const summaryText = (page) => page.locator('.summary').count().then((n) => (n ? page.locator('.summary').first().textContent() : null));

/** The cards the screen's list shows. */
const cardCount = (page) => page.locator('.changes__list [data-change]').count();
/** The line under the filters: "Showing 12 of 40 changes · Show all", or the safety line. */
const showingLine = (page) => page.locator('.filters__showing, .filters__none').first().textContent();

/**
 * Waits until the list stops changing: the worker's answer (a regrouped result, a comparison again)
 * is there when the screen settles. The wait is at least `min` milliseconds, so a fast answer is
 * not mistaken for a finished one.
 */
async function settle(page, selector = '.changes__list', min = 1500) {
  const started = Date.now();
  let last = null, same = 0;
  for (let k = 0; k < 200; k++) {
    const now = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? '', selector);
    if (now === last) same++; else { same = 0; last = now; }
    if (same >= 3 && Date.now() - started >= min) return now;
    await page.waitForTimeout(400);
  }
  return last;
}

/**
 * Turns a type filter off: the first one that hides something here, or the first one there is. The
 * filter is client-side, so the list follows at once (decision 173).
 */
async function turnAFilterOff(page) {
  for (const type of ['Added', 'Removed', 'Modified']) {
    const selector = `.filters__types .filter--${type.toLowerCase()}`;
    const button = page.locator(selector);
    if (!(await button.count())) continue;
    const before = await cardCount(page);
    await button.click();
    await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-pressed') === 'false', selector, { timeout: 60000 });
    const after = await cardCount(page);
    if (after < before) return { type, hidden: before - after };
    // This filter hides nothing here: put it back on and try the next one.
    await button.click();
    await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute('aria-pressed') === 'true', selector, { timeout: 60000 });
  }
  return undefined;
}

/** Puts every filter back on ("Show all"). */
async function showAll(page) {
  const button = page.locator('.filters__showing .ignore__show, .filters__none .ignore__show');
  if (await button.count()) {
    await button.click();
    await page.waitForFunction(() => !document.querySelector('.filters__showing') && !document.querySelector('.filters__none'), undefined, { timeout: 60000 });
  }
}

/**
 * Turns a switch on: the first one that hides something here, or the first one there is. The files
 * are compared again, and the hidden line (the engine's own count) is what says the answer has
 * come (decision 172).
 */
async function turnASwitchOn(page) {
  const names = await page.locator('.ignore__switch span').allInnerTexts();
  let first;
  for (const name of names) {
    await page.getByRole('checkbox', { name }).click();
    await page.waitForFunction(() => document.querySelector('.ignore__hidden') !== null, undefined, { timeout: 600000 });
    const line = (await page.locator('.ignore__hidden').first().textContent()) ?? '';
    const hidden = Number(/^(\d+)\s+changes? hidden/.exec(line)?.[1] ?? 0);
    if (hidden > 0) return { name, hidden, line };
    if (!first) first = { name, hidden, line };
    // This switch hides nothing here: turn it off and try the next one.
    await page.getByRole('checkbox', { name }).click();
    await page.waitForFunction(() => document.querySelector('.ignore__hidden') === null, undefined, { timeout: 600000 });
  }
  // No switch hides anything here: the first one is turned on anyway, so the export names a switch.
  if (first) {
    await page.getByRole('checkbox', { name: first.name }).click();
    await page.waitForFunction(() => document.querySelector('.ignore__hidden') !== null, undefined, { timeout: 600000 });
  }
  return first;
}

/**
 * Moves the image slider to Low, where the cut-off hides the most (a picture result has no switch:
 * the slider is what it has, decision 172).
 */
async function turnTheSliderDown(page) {
  const slider = page.getByRole('slider', { name: 'Sensitivity' });
  if (!(await slider.count())) return undefined;
  await slider.focus();
  await page.keyboard.press('Home');
  await settle(page, '.changes__list', 3000);
  const label = (await page.locator('.sensitivity__note').allInnerTexts()).join(' ');
  const percent = Number(/under (\d+)%/.exec(label)?.[1] ?? '0');
  const line = (await page.locator('.sensitivity__hidden').count()) ? ((await page.locator('.sensitivity__hidden').first().textContent()) ?? '') : '';
  const hidden = Number(/^(\d+)\s+changes? hidden/.exec(line)?.[1] ?? 0);
  return { percent, hidden, line };
}

/** The JSON export of the result on screen, checked against the screen. */
async function jsonChecks(page, label, mode, pair, goldenName) {
  const menu = await openMenu(page, mode.keyboard);
  check(menu.expanded === 'true' && same(menu.names, BUILT), `${label}: the menu is open and lists ${JSON.stringify(menu.names)}`);
  check(menu.privacy[0] === 'Exports hold the words and pictures of your files. They are made on your device.' && menu.privacy.length === 1,
    `${label}: the menu's foot says ${JSON.stringify(menu.privacy)}`);
  const width = mode.viewport.width;
  check(menu.box && menu.box.x >= 0 && menu.box.x + menu.box.width <= width, `${label}: the open menu fits the screen (${Math.round(menu.box?.x ?? -1)} to ${Math.round((menu.box?.x ?? 0) + (menu.box?.width ?? 0))} of ${width})`);
  await page.screenshot({ path: join(out, `${pair.dir}-${goldenName ?? 'state'}menu-${mode.name}.png`) });
  const file = await choose(page, 'json', mode.keyboard);
  check(/^diffdoc-.+-\d{4}-\d{2}-\d{2}\.json$/.test(file.name), `${label}: the file is named ${file.name}`);
  const json = JSON.parse(readFileSync(file.path, 'utf8'));
  const list = await screenList(page);
  const summary = await summaryText(page);
  check(json.format === 'diffdoc-result' && json.version === 1, `${label}: format ${json.format}, version ${json.version}`);
  check(summary === null ? json.summary.total === 0 : json.summary.line === summary, `${label}: the summary is "${json.summary.line}" (screen: "${summary}")`);
  check(json.changes.length === list.length && json.shown.count === list.length, `${label}: ${json.changes.length} changes in the file, ${list.length} in the list`);
  const pick = (c) => c && { label: c.label, where: c.where };
  check(same(pick(json.changes[0]), list[0]) && same(pick(json.changes.at(-1)), list.at(-1)),
    `${label}: the first and last change are the screen's (${JSON.stringify(list[0])} … ${JSON.stringify(list.at(-1))})`);
  check(same(json.changes.map(pick), list), `${label}: every change is in the screen's order`);
  if (goldenName) {
    const golden = JSON.parse(readFileSync(join(goldenDir, `${goldenName}.json`), 'utf8'));
    const ok = same(withoutDate(json), withoutDate(golden));
    check(ok, `${label}: the file without its date is the golden file ${goldenName}.json`);
    if (!ok) {
      const a = JSON.stringify(withoutDate(json), null, 1).split('\n'), b = JSON.stringify(withoutDate(golden), null, 1).split('\n');
      const at = a.findIndex((line, k) => line !== b[k]);
      console.log(`     first difference at line ${at}: site ${a[at]} | golden ${b[at]}`);
    }
  }
  return json;
}


/** The list, row by row, as words: a card's words, or a group row's words and then each of its cards. */
const LIST_TEXTS = `(() => {
  const norm = (t) => (t ?? '').replace(/\\s+/g, ' ').trim();
  const out = [];
  for (const li of document.querySelectorAll('.changes__list > li')) {
    const head = li.querySelector('.change-group__head');
    if (head) out.push('group: ' + norm(head.textContent));
    for (const card of li.querySelectorAll('[data-change]')) out.push(norm(card.textContent));
  }
  return out;
})()`;

/**
 * Opens an HTML export as a reader would, under the strict policy (sent as a header as well as the
 * file's own meta tag) and watches it: every request but the file's own, every dialog (a script
 * that ran would open one: the fixtures call alert), every console or page error and every policy
 * violation.
 */
async function openReport(browser, html, mode) {
  const context = await browser.newContext({ viewport: mode.viewport, colorScheme: mode.dark ? 'dark' : 'light', javaScriptEnabled: true });
  const page = await context.newPage();
  const watch = { requests: [], dialogs: [], errors: [] };
  const url = 'http://export.invalid/report.html';
  await context.route('**/*', (route) => {
    if (route.request().url() === url) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': HTML_POLICY }, body: html });
    watch.requests.push(route.request().url());
    return route.abort();
  });
  page.on('request', (r) => { if (r.url() !== url && !r.url().startsWith('data:')) watch.requests.push(r.url()); });
  page.on('dialog', (d) => { watch.dialogs.push(d.message()); void d.dismiss(); });
  page.on('console', (m) => { if (m.type() === 'error') watch.errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => watch.errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(url);
  await page.waitForLoadState('load');
  return { context, page, watch };
}

/** The HTML export of the result on screen, opened under the strict policy and checked against the screen and the JSON. */
async function htmlChecks(browser, page, label, mode, json, pair, extra = {}) {
  await openMenu(page, mode.keyboard);
  const file = await choose(page, 'html', mode.keyboard);
  check(/^diffdoc-.+-\d{4}-\d{2}-\d{2}\.html$/.test(file.name), `${label}: the HTML file is named ${file.name}`);
  const html = readFileSync(file.path, 'utf8');
  const screenRows = await page.evaluate(LIST_TEXTS);
  const report = await openReport(browser, html, mode);
  const r = report.page;
  const rows = await r.evaluate(LIST_TEXTS);
  check(same(rows, screenRows), `${label}: the HTML's list says what the screen's list says (${rows.length} rows)${same(rows, screenRows) ? '' : `: ${JSON.stringify(rows.slice(0, 3))} against ${JSON.stringify(screenRows.slice(0, 3))}`}`);
  const facts = await r.evaluate(() => ({
    scripts: document.scripts.length,
    policy: Array.from(document.querySelectorAll('meta[http-equiv]')).map((m) => `${m.getAttribute('http-equiv')}: ${m.getAttribute('content')}`),
    leftOut: Array.from(document.querySelectorAll('.left-out li')).map((l) => l.textContent),
    summary: document.querySelector('.summary')?.textContent ?? null,
    hrefs: Array.from(document.querySelectorAll('[href]')).map((a) => a.getAttribute('href')),
    broken: Array.from(document.querySelectorAll('a[href^="#"]')).filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).length,
    srcs: Array.from(document.querySelectorAll('[src]')).map((i) => i.getAttribute('src').slice(0, 22)),
    drawn: Array.from(document.images).filter((i) => i.complete && i.naturalWidth > 0).length,
    widest: Math.max(0, ...Array.from(document.images).map((i) => Math.max(i.naturalWidth, i.naturalHeight))),
    // A PDF's page pictures are at most 1,200 px (plan decision 15 (a)); the others at most 2,000.
    pageWidest: Math.max(0, ...Array.from(document.querySelectorAll('.pics--page img')).map((i) => Math.max(i.naturalWidth, i.naturalHeight))),
    otherWidest: Math.max(0, ...Array.from(document.images).filter((i) => !i.closest('.pics--page')).map((i) => Math.max(i.naturalWidth, i.naturalHeight))),
    pagePairs: document.querySelectorAll('.pics--page').length,
    changes: document.querySelectorAll('.changes__list [data-change]').length,
    links: document.querySelectorAll('a.change').length,
    boxes: document.querySelectorAll('.box').length,
    events: Array.from(document.querySelectorAll('*')).flatMap((el) => Array.from(el.attributes).filter((a) => a.name.startsWith('on')).map((a) => a.name)),
    width: [document.documentElement.scrollWidth, window.innerWidth],
  }));
  check(facts.scripts === 0 && !facts.events.length, `${label}: the HTML has no script and no event attribute`);
  check(same(facts.policy, [`Content-Security-Policy: ${HTML_POLICY}`]), `${label}: the HTML carries its own policy ${JSON.stringify(facts.policy)}`);
  // The HTML's "Left out" block is the JSON's, plus the HTML's own lines (the page pictures that are cut).
  const own = facts.leftOut.slice(json.leftOut.lines.length);
  check(same(facts.leftOut.slice(0, json.leftOut.lines.length), json.leftOut.lines)
    && own.every((l) => l.startsWith('Page pictures are shown for the first')),
    `${label}: the HTML's "Left out" block is the JSON's plus its own ${JSON.stringify(facts.leftOut)}`);
  check(json.summary.total === 0 ? facts.summary === null : facts.summary === json.summary.line, `${label}: the HTML's summary is "${facts.summary}"`);
  check(facts.hrefs.every((h) => h.startsWith('#')) && facts.broken === 0, `${label}: every link is a # link to a place in the file (${facts.hrefs.length} links, ${facts.broken} broken)`);
  check(facts.srcs.every((s) => s.startsWith('data:image/png;base64')) && facts.drawn === facts.srcs.length, `${label}: every picture is PNG data and drawn (${facts.drawn} of ${facts.srcs.length})`);
  check(facts.otherWidest <= 2000, `${label}: no picture is over 2,000 px on its longer side (${facts.otherWidest})`);
  check(facts.pageWidest <= 1200, `${label}: no page picture is over 1,200 px on its longer side (${facts.pageWidest}, ${facts.pagePairs} page pairs)`);
  if (extra.pictures !== undefined) check(facts.srcs.length >= extra.pictures, `${label}: the HTML holds the pictures (${facts.srcs.length}, at least ${extra.pictures})`);
  if (extra.boxes !== undefined) check(facts.boxes === extra.boxes, `${label}: the pictures carry ${facts.boxes} numbered boxes (screen: ${extra.boxes})`);
  if (extra.texts) {
    const body = await r.evaluate(() => document.body.textContent);
    for (const t of extra.texts) check(body.includes(t), `${label}: the HTML shows ${JSON.stringify(t)} as plain text`);
  }
  // The first link jumps with no script.
  const first = await r.locator('a.change').first();
  if (await first.count()) {
    const href = await first.getAttribute('href');
    await first.click();
    check(await r.evaluate(() => location.hash) === href, `${label}: a click on the first change goes to ${href}`);
  }
  check(facts.width[0] <= facts.width[1], `${label}: the HTML has no sideways page scroll (${facts.width[0]} <= ${facts.width[1]})`);
  await r.screenshot({ path: join(out, `${pair}-html-${mode.name}.png`) });
  const violations = await r.evaluate(() => window.__violations ?? []);
  check(!report.watch.dialogs.length && !report.watch.requests.length && !report.watch.errors.length && !violations.length,
    `${label}: opening the HTML ran no script (no dialog), made no request, no error, no policy violation${report.watch.dialogs.length ? ` DIALOGS ${report.watch.dialogs}` : ''}${report.watch.requests.length ? ` REQUESTS ${report.watch.requests}` : ''}${report.watch.errors.length ? ` ERRORS ${report.watch.errors}` : ''}${violations.length ? ` VIOLATIONS ${violations}` : ''}`);
  await report.context.close();
  return { bytes: html.length };
}

/**
 * The PNG export (Stage 9 Part D, plan decision 6): the file the browser saves is decoded and its size
 * and its boxes are checked.
 *
 * - the picture is within the limit of decision 6: the whole PNG at most 16 megapixels;
 * - the numbered boxes are where the screen draws them: the boxes of the screen's picture view (the
 *   old pane's and the new pane's, in the picture's own pixels) and the boxes found in the picture,
 *   compared after the scale of the drawing is taken out.
 *
 * The boxes are found in the picture by their colour (the screen's own box colours): the top and the
 * bottom edge of a box are the only long runs of that colour, and the middle of a box is not.
 */
const BOX_COLOURS = { Added: [22, 163, 74], Removed: [220, 38, 38], Modified: [245, 181, 10] };

/** The screen's picture view: each pane's picture (its own size) and the boxes on it (its own pixels). */
const screenBoxes = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.pv__panes .pv__pane')).map((pane) => {
  const picture = pane.querySelector('img, canvas');
  return {
    size: picture ? { width: Number(picture.getAttribute('width')), height: Number(picture.getAttribute('height')) } : undefined,
    // The ghost of the selected change is not a box of the result: the export does not draw it.
    boxes: Array.from(pane.querySelectorAll('.pic-box:not(.pic-box--ghost)')).map((el) => ({
      x: parseFloat(el.style.left), y: parseFloat(el.style.top),
      width: parseFloat(el.style.width), height: parseFloat(el.style.height),
      type: (el.className.match(/pic-box--(\w+)/)?.[1] ?? 'modified'),
    })),
  };
}));

/** The middle of a list of numbers. */
const median = (numbers) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/**
 * The PNG export of the result on screen, decoded and checked against the screen.
 *
 * `exact`: every box the screen shows is in the PNG too. That is so when the export holds every
 * change; with a filter on, the export holds the changes the list shows, so it draws fewer boxes
 * than the screen's picture view (the view is not filtered, decision 173 (d)).
 */
async function pngChecks(page, label, mode, pair, exact = true) {
  await openMenu(page, mode.keyboard);
  const file = await choose(page, 'png', mode.keyboard);
  check(/^diffdoc-.+-\d{4}-\d{2}-\d{2}\.png$/.test(file.name), `${label}: the PNG file is named ${file.name}`);
  const b64 = readFileSync(file.path).toString('base64');
  /**
   * The screen's picture view: a document has none, and its PNG holds the changed places and not
   * boxes, so the boxes of a document's PNG are not looked for (Stage 9 Part D, decision 6). A
   * picture result and an SVG have one: it is opened, so the boxes can be compared with it.
   */
  let panes = await screenBoxes(page);
  if (panes.length === 0) {
    for (const tab of ['pages', 'side']) {
      if (!(await page.locator(`#tab-${tab}`).count())) continue;
      await page.locator(`#tab-${tab}`).click();
      await page.waitForSelector('.pv__panes .pv__pane', { timeout: 60000 }).catch(() => {});
      panes = await screenBoxes(page);
      if (panes.length) break;
    }
  }
  const lookForBoxes = panes.length === 2;
  // The picture is decoded by the browser that made it.
  const facts = await page.evaluate(async ({ b64, colours, lookForBoxes }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const width = bitmap.width, height = bitmap.height;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, width, height).data;
    // The pixels are kept, so a box too small to be found by the search can be looked for in them.
    window.__png = { data, width, height };
    const isColour = (i, colour) => data[i] === colour[0] && data[i + 1] === colour[1] && data[i + 2] === colour[2] && data[i + 3] > 200;
    const boxes = [];
    for (const [name, colour] of lookForBoxes ? Object.entries(colours) : []) {
      // The long runs of the colour: the top and the bottom edge of a box.
      const runs = [];
      for (let y = 0; y < height; y++) {
        let start = -1;
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const hit = isColour((row + x) * 4, colour);
          if (hit && start < 0) start = x;
          else if (!hit && start >= 0) { if (x - start >= 8) runs.push({ y, start, end: x }); start = -1; }
        }
        if (start >= 0 && width - start >= 8) runs.push({ y, start, end: width });
      }
      // The runs of the same line are one edge (a stroke is a few pixels thick).
      const edges = [];
      for (const run of runs.sort((a, b) => a.y - b.y)) {
        const last = edges[edges.length - 1];
        if (last && last.start === run.start && last.end === run.end && run.y <= last.y1 + 1) { last.y1 = run.y; continue; }
        edges.push({ y0: run.y, y1: run.y, start: run.start, end: run.end });
      }
      // The top edge of a box and its bottom edge: the same line, further down.
      const used = new Set();
      for (const top of edges) {
        let bottom = null;
        for (const other of edges) {
          if (other === top || other.y0 <= top.y1 || used.has(other)) continue;
          if (Math.abs(other.end - top.end) > 2 || Math.abs(other.start - top.start) > 2) continue;
          if (!bottom || other.y0 < bottom.y0) bottom = other;
        }
        if (!bottom) continue;
        used.add(bottom);
        const x = Math.min(top.start, bottom.start), y = top.y0;
        // A box has its sides too, all the way down: a line of that colour (a struck word in a
        // document) is not a box.
        const side = (xx, yy) => {
          const row = yy * width;
          for (let d = -3; d <= 3; d++) if (isColour((row + xx + d) * 4, colour)) return true;
          return false;
        };
        let sides = true;
        for (let n = 0; n <= 4; n++) {
          const yy = Math.floor(y + ((bottom.y0 - y) * n) / 4);
          if (!side(x, yy) || !side(top.end - 1, yy)) { sides = false; break; }
        }
        if (!sides) continue;
        // A box is on a picture, and a picture in the PNG is at most 4,000 px on its longer side.
        if (top.end - x > 4000 || bottom.y1 - y > 4000) continue;
        // A box is hollow: its middle is not the colour (a shape of that colour is not a box). The
        // middle is looked at between the two sides: the sides are as thick as the top edge, and the
        // same on the left and on the right (Stage 13 Part I2). The search used to start 5 px in from
        // the left and stop 3 px in from the right, so on a box 9 px wide its one look at the middle
        // was the 6th pixel, which is the right side when WebKit draws that side 4 px thick (img-35's
        // box in the PNG: 3 px on the left, 2 px empty, 4 px on the right), and the box was not seen.
        const stroke = top.y1 - top.y0 + 1;
        let inside = 0, total = 0;
        for (let yy = y + 5; yy < bottom.y0 - 3; yy += 4) {
          const inside_row = yy * width;
          for (let xx = x + stroke; xx < top.end - stroke; xx += 4) { total++; if (isColour((inside_row + xx) * 4, colour)) inside++; }
        }
        if (total && inside / total > 0.4) continue;
        boxes.push({ name, x, y, width: top.end - x, height: bottom.y1 - y });
      }
    }
    return { width, height, boxes };
  }, { b64, colours: BOX_COLOURS, lookForBoxes });
  check(facts.width * facts.height <= 16_000_000, `${label}: the PNG is within 16 megapixels (${facts.width} × ${facts.height} = ${(facts.width * facts.height / 1e6).toFixed(1)} MP)`);
  check(facts.width <= 4000, `${label}: no picture in the PNG is over 4,000 px wide (the PNG is ${facts.width} px wide)`);
  const left = facts.boxes.filter((b) => b.x < facts.width / 2);
  const right = facts.boxes.filter((b) => b.x >= facts.width / 2);
  if (panes.length === 2) {
    const screen = panes[0].boxes.length + panes[1].boxes.length;
    check(exact ? facts.boxes.length === screen : facts.boxes.length <= screen,
      `${label}: the PNG has ${facts.boxes.length} boxes, the screen ${screen}${exact ? '' : ' (the export holds the changes the list shows)'}`);
    // The old picture is on the left, the new one on the right, as on the screen. Every box of the
    // screen is drawn in the PNG: the ones the search finds are where the screen draws them, and a
    // box too small to be found by the search is proved by its own pixels.
    for (const [side, found, pane, at] of [['old', left, panes[0], PNG_MARGIN], ['new', right, panes[1], PNG_MARGIN + PNG_COLUMN + PNG_GAP]]) {
      const boxes = pane.boxes;
      if (!boxes.length || !pane.size) continue;
      // The picture is drawn in its column, at the size the layout gives it.
      const drawn = pngPictureSize(pane.size, PNG_COLUMN);
      const scale = drawn.width / pane.size.width;
      // The boxes of the screen and the boxes found in the picture are matched by their left edge
      // (the drawing keeps it), and the picture's place in the PNG follows from them.
      const pairs = [];
      for (const f of found) {
        for (const b of boxes) {
          if (Math.abs(f.x - (at + b.x * scale)) > 3) continue;
          pairs.push({ f, b, pictureY: f.y - b.y * scale });
        }
      }
      const pictureY = pairs.length ? median(pairs.map((p) => p.pictureY)) : undefined;
      // Every box found in the picture is a box of the screen.
      const extra = found.filter((f) => !pairs.some((p) => p.f === f));
      check(extra.length === 0, `${label}: the PNG draws no box the screen does not show (${extra.length})`);
      for (const [k, b] of boxes.entries()) {
        const pair = pairs.find((p) => p.b === b);
        if (pair && pictureY !== undefined) {
          // The middle of the box: the stroke of a box is the same on both sides, so the middle is
          // where the screen draws it.
          const dx = (pair.f.x + pair.f.width / 2) - (at + (b.x + b.width / 2) * scale);
          const dy = (pair.f.y + pair.f.height / 2) - (pictureY + (b.y + b.height / 2) * scale);
          const dw = pair.f.width - b.width * scale;
          check(Math.abs(dx) <= 2 && Math.abs(dy) <= 2 && Math.abs(dw) <= 5,
            `${label}: the ${side} box ${k + 1} is where the screen draws it (${Math.round(dx)} px to the side, ${Math.round(dy)} px down, ${Math.round(dw)} px wide off)`);
          continue;
        }
        if (!exact) {
          // The change this box belongs to is not in the export (a filter hid it): the export draws
          // the changes the list shows, and the picture view is not filtered (decision 173 (d)).
          continue;
        }
        if (pictureY === undefined) {
          check(false, `${label}: the ${side} box ${k + 1} is not in the PNG at all (${b.width} × ${b.height} px in the picture)`);
          continue;
        }
        // A box too small to be found by the search (its run is under eight pixels): the PNG must
        // draw it all the same, so its own pixels are looked for where the screen draws it.
        const colour = BOX_COLOURS[b.type[0].toUpperCase() + b.type.slice(1)] ?? BOX_COLOURS.Modified;
        const expected = {
          x: at + b.x * scale, y: (pictureY ?? 0) + b.y * scale,
          width: Math.max(1, b.width * scale), height: Math.max(1, b.height * scale),
        };
        const drawn2 = await page.evaluate(({ x, y, width, height, colour }) => {
          const png = window.__png;
          if (!png) return false;
          const { data, width: w } = png;
          const isColour = (i, c) => data[i] === c[0] && data[i + 1] === c[1] && data[i + 2] === c[2] && data[i + 3] > 200;
          // The top edge of the box, and the left edge: the stroke of a box is a few pixels thick.
          for (const dy of [-2, -1, 0, 1, 2]) {
            const row = Math.round(y) + dy;
            if (row < 0 || row >= png.height) continue;
            for (let xx = Math.round(x); xx < Math.round(x + width); xx++) {
              if (xx < 0 || xx >= w) continue;
              if (isColour((row * w + xx) * 4, colour)) return true;
            }
          }
          return false;
        }, { ...expected, colour });
        check(drawn2,
          `${label}: the ${side} box ${k + 1} is drawn where the screen draws it (${b.width} × ${b.height} px in the picture, too small for the search to find)`);
      }
    }
  } else {
    // A document: its PNG holds the changed places, and no box (Part D's decision 6).
    check(facts.boxes.length === 0, `${label}: the PNG has no box (the screen shows no picture)`);
  }
  return facts;
}

/**
 * The rows of the screen's list, in order: a group's row, then the cards of the group. Each row is
 * the card's symbol, its label and its location, the three things the report writes for every
 * change.
 */
const screenRows = (page) => page.evaluate(() => {
  const norm = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
  const out = [];
  for (const li of document.querySelectorAll('.changes__list > li')) {
    const head = li.querySelector('.change-group__head');
    if (head) out.push({ group: true, symbol: norm(head.querySelector('.symbol')?.textContent), label: norm(head.querySelector('.change__label')?.textContent), where: norm(head.querySelector('.change__where')?.textContent) });
    for (const card of li.querySelectorAll('[data-change]')) out.push({ group: false, symbol: norm(card.querySelector('.symbol')?.textContent), label: norm(card.querySelector('.change__label')?.textContent), where: norm(card.querySelector('.change__where')?.textContent) });
  }
  return out;
});

/**
 * The PDF report (Stage 9 Part E2a, plan decisions 1, 7 and 8): the file the browser saves is read
 * back with pdf.js, and
 * - its text says, in order, what the screen's list says;
 * - its summary page holds the summary on screen;
 * - its link to the first change points at that change's entry.
 *
 * pdf.js is served by a server of the check's own: the site itself is never asked for anything but
 * its own files.
 */
async function pdfChecks(readerPage, page, label, mode, pair, json) {
  await openMenu(page, mode.keyboard);
  const file = await choose(page, 'pdf', mode.keyboard, 180_000);
  check(/^diffdoc-.+-\d{4}-\d{2}-\d{2}\.pdf$/.test(file.name), `${label}: the PDF file is named ${file.name}`);
  const bytes = readFileSync(file.path);
  check(bytes.length > 1000, `${label}: the PDF report is ${bytes.length.toLocaleString('en')} bytes`);
  const read = await readerPage.evaluate(async (data) => {
    const pdfjs = window.pdfjs;
    pdfjs.GlobalWorkerOptions.workerSrc = `${location.origin}/pdf.worker.mjs`;
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const annotations = await page.getAnnotations();
      const links = [];
      for (const annotation of annotations) {
        if (annotation.subtype !== 'Link') continue;
        let dest = -1;
        try { if (annotation.dest && annotation.dest[0]) dest = await pdf.getPageIndex(annotation.dest[0]); } catch (e) { dest = -1; }
        links.push({ dest, rect: annotation.rect });
      }
      pages.push({ text: content.items.map((item) => item.str).join(' '), links });
    }
    return { pages, numPages: pdf.numPages };
  }, bytes.toString('base64'));
  const norm = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  // The report writes the arrow of the screen's own wording as the word "to" (the report's font
  // has no glyph for the arrow), so the screen's arrow is written as the word here too: nothing is
  // dropped from the comparison.
  const asReport = (text) => norm(norm(text).replace(/\s*→\s*/g, ' to '));
  const whole = norm(read.pages.map((p) => p.text).join(' '));
  // The screen's list, row by row, and the report's text: the same rows, in the same order.
  const rows = await screenRows(page);
  let at = 0;
  let missing = null;
  for (const row of rows) {
    const label = asReport(row.label);
    const where = asReport(row.where);
    const labelAt = whole.indexOf(label, at);
    if (labelAt < 0) { missing = `the label "${row.label}"`; break; }
    const whereAt = label ? whole.indexOf(where, labelAt + label.length) : labelAt;
    if (whereAt < 0) { missing = `the location "${row.where}" of "${row.label}"`; break; }
    at = whereAt + where.length;
  }
  check(missing === null, `${label}: the report says, in order, what the screen's list says (${rows.length} rows)${missing ? `: ${missing} is missing` : ''}`);
  // The moved cards: the report's line shows both places and the word that joins them.
  const moved = rows.filter((row) => row.where.includes('→'));
  const missingMoved = moved.find((row) => !whole.includes(asReport(row.where)));
  check(moved.length === 0 || missingMoved === undefined,
    `${label}: every moved card shows both places and the word "to" (${moved.length} moved cards)${missingMoved ? `: "${missingMoved.where}" is missing` : ''}`);
  for (const row of moved) console.log(`     moved: ${asReport(row.where)}`);
  // The summary page: the summary on screen.
  const summary = await summaryText(page);
  check(summary === null || whole.includes(asReport(summary)), `${label}: the report's summary is "${summary}"`);
  // The markers of the screen's cards ("Read from a scan", "Unsure") and a group's swap: the report
  // writes them too.
  const markers = await page.evaluate(() => Array.from(document.querySelectorAll('.changes__list .marker')).map((m) => m.textContent));
  const missingMarker = markers.find((marker) => !whole.includes(asReport(marker)));
  check(markers.length === 0 || missingMarker === undefined,
    `${label}: the report holds the markers of the cards (${JSON.stringify([...new Set(markers)])})${missingMarker ? `: "${missingMarker}" is missing` : ''}`);
  const swap = await page.evaluate(() => Array.from(document.querySelectorAll('.changes__list .change-group__swap')).map((m) => m.textContent));
  const missingSwap = swap.find((text) => !whole.includes(asReport(text)));
  check(swap.length === 0 || missingSwap === undefined,
    `${label}: the report holds the swap of the group${swap.length ? ` (${JSON.stringify(swap)})` : ''}${missingSwap ? `: "${missingSwap}" is missing` : ''}`);
  // The "Left out" block is at the top of the report (decision 1): every line of it is in the report.
  const leftOut = json?.leftOut?.lines ?? [];
  const missingLeftOut = leftOut.find((line) => !whole.includes(asReport(line)));
  check(leftOut.length === 0 || missingLeftOut === undefined,
    `${label}: the report holds the "Left out" block${leftOut.length ? ` (${JSON.stringify(leftOut)})` : ''}${missingLeftOut ? `: "${missingLeftOut}" is missing` : ''}`);
  // The link to the first change: it points at the page the first change's entry is on. The entry
  // is the change's number, its symbol and its label ("1. − Paragraph removed"). A group's row is
  // not a change: the link points at the first card of the group.
  const cards = rows.filter((row) => !row.group);
  const first = cards[0];
  const entry = first ? asReport(`${cards.indexOf(first) + 1}. ${first.symbol} ${first.label}`) : '';
  const pageOfFirst = entry ? read.pages.findIndex((p) => asReport(p.text).includes(entry)) : -1;
  const link = read.pages[0]?.links[0];
  if (cards.length === 0) {
    // Nothing is shown, so the report has no first change to link to.
    check(!link, `${label}: the summary page has no link, because the list is empty`);
  } else {
    check(!!link && link.dest === pageOfFirst,
      `${label}: the summary page's link points at the first change (page ${(link?.dest ?? -1) + 1} of ${read.numPages}; the first change is on page ${pageOfFirst + 1})`);
  }
  await page.screenshot({ path: join(out, `${pair}-pdf-menu-${mode.name}.png`) });
  return read;
}

/**
 * The four exports of the result on screen, each checked against the screen: the JSON (its counts
 * and its list), the HTML (its list, opened under the strict policy), the PNG (its size and its
 * boxes) and the PDF report (its text, read back with pdf.js).
 */
async function exportsOf(browser, readerPage, page, label, mode, pair, goldenName, html, exact = true) {
  currentStep = `${label}: json`;
  await page.evaluate((s) => { window.__step = s; }, currentStep);
  const json = await jsonChecks(page, label, mode, pair, goldenName);
  currentStep = `${label}: html`;
  await page.evaluate((s) => { window.__step = s; }, currentStep);
  await htmlChecks(browser, page, label, mode, json, pair.dir, html ?? {});
  currentStep = `${label}: png`;
  await page.evaluate((s) => { window.__step = s; }, currentStep);
  await pngChecks(page, label, mode, pair, exact);
  currentStep = `${label}: pdf`;
  await page.evaluate((s) => { window.__step = s; }, currentStep);
  await pdfChecks(readerPage, page, label, mode, pair.dir, json);
  return json;
}

const browser = await browserType.launch();
try {
  // The reader that reads the PDF reports back with pdf.js.
  const readerContext = await browser.newContext();
  const readerPage = await readerContext.newPage();
  await readerPage.goto(pdfOrigin + '/');
  await readerPage.waitForFunction(() => window.pdfjs !== undefined);
  for (const mode of MODES) {
    for (const pair of PAIRS) {
      // A pair that names its modes runs in those modes only (the heavy ones).
      if (pair.modes && !pair.modes.includes(mode.name)) continue;
      // The big code pair is made on demand (make-export-pairs.ts): without it the check says so
      // and goes on to the next pair, as it does for the 300 changed pages below.
      if (!pair.paste && !existsSync(join(pair.root ?? pairs, pair.dir))) {
        console.log(`${mode.name}, ${pair.label}: the pair is not built: node tools/browser-checks/make-export-pairs.ts`);
        continue;
      }
      const label = `${mode.name}, ${pair.label}`;
      const run = await open(browser, pair.paste ? '' : join(pair.root ?? pairs, pair.dir), pair.files ?? [], mode, pair);
      // 1. Nothing left out: the four exports are the screen's.
      const json = await exportsOf(browser, readerPage, run.page, label, mode, pair, pair.golden, pair.html ?? {});
      check(same(json.leftOut, { everythingIncluded: true, lines: ['Every change is included.'] }), `${label}: the "Left out" block says ${JSON.stringify(json.leftOut.lines)}`);
      // 2. A filter on: the export holds what the list shows, and the block names the filter.
      const filter = await turnAFilterOff(run.page);
      if (filter) {
        const label2 = `${label}, a filter on (${filter.type})`;
        const json2 = await exportsOf(browser, readerPage, run.page, label2, mode, pair, undefined, {}, false);
        check(json2.leftOut.lines.includes(`${filter.type} changes are left out by a filter.`),
          `${label2}: the "Left out" block says ${JSON.stringify(json2.leftOut.lines)}`);
        // The export's "Showing N of M changes" is the screen's: N cards are shown, M are there.
        const shown = await cardCount(run.page);
        const total = Number(/^(\d+) changes? detected/.exec((await summaryText(run.page)) ?? '')?.[1] ?? '0');
        check(json2.shown.line === `Showing ${shown} of ${total} ${total === 1 ? 'change' : 'changes'}`,
          `${label2}: the export says "${json2.shown.line}", the screen shows ${shown} of ${total}`);
        await showAll(run.page);
      } else {
        check(false, `${label}: the result has no type filter to turn off`);
      }
      // 3. A switch on (or the slider, for a picture): the export names the switch and its count.
      const switched = await turnASwitchOn(run.page);
      if (switched) {
        const label2 = `${label}, a switch on (${switched.name})`;
        const json2 = await exportsOf(browser, readerPage, run.page, label2, mode, pair, undefined, {}, false);
        const line = switched.hidden > 0 ? `${switched.hidden} ${switched.hidden === 1 ? 'change' : 'changes'} hidden by ${switched.name}.` : `${switched.name} hides nothing here.`;
        check(json2.leftOut.lines.includes(line), `${label2}: the "Left out" block says ${JSON.stringify(json2.leftOut.lines)}`);
        check(json2.hidden.switches.some((s) => s.name === switched.name && s.count === switched.hidden),
          `${label2}: the export holds the switch's hidden count (${JSON.stringify(json2.hidden.switches)})`);
      } else {
        // A picture result has no switch: the slider is what it has (decision 172).
        const slider = await turnTheSliderDown(run.page);
        if (slider) {
          const label2 = `${label}, the slider at Low`;
          const json2 = await exportsOf(browser, readerPage, run.page, label2, mode, pair, undefined, {}, false);
          check(json2.leftOut.lines.some((l) => l.startsWith(`Sensitivity set to ignore colour differences under ${slider.percent}%`)),
            `${label2}: the "Left out" block says ${JSON.stringify(json2.leftOut.lines)}`);
          check(json2.hidden.slider === slider.hidden, `${label2}: the export holds the slider's hidden count (${json2.hidden.slider}, the screen ${slider.hidden})`);
        } else {
          check(false, `${label}: the result has neither a switch nor a slider`);
        }
      }
      await end(run, label);
    }
    if (!only || 'safety'.startsWith(only)) {
      // The HTML safety test (plan decision 11 (b)): files whose text holds a script, an onerror
      // attribute and a javascript: link, an SVG with a script inside, the answer key's
      // unsafe-04-svg-with-script (read only) and a file name made of markup. The HTML is opened
      // under the strict policy: no dialog (no script ran), no request, the markup shown as text.
      const SAFETY = [
        { label: 'safety TXT', dir: join(fixtures, 'markup-txt'), files: ['old.txt', 'new.txt'],
          texts: ['<script>alert(1)</script>', '<img src=x onerror="alert(1)">', '<a href="javascript:alert(1)">click me</a>', '</textarea><svg onload=alert(1)>'] },
        { label: 'safety MD', dir: join(fixtures, 'markup-md'), files: ['old.md', 'new.md'], texts: ['<script>alert(2)</script>', 'onerror="alert(1)"', 'javascript:alert(1)'] },
        { label: 'safety SVG', dir: join(fixtures, 'script-svg'), files: ['old.svg', 'new.svg'], texts: ['<script>alert(1)</script>'] },
        { label: 'safety unsafe-04', dir: join(pairs, 'unsafe-04-svg-with-script'), files: ['old.svg', 'new.svg'], texts: [] },
        { label: 'safety file name', dir: join(fixtures, 'markup-txt'),
          files: ['old.txt', { path: 'new.txt', name: '<img src=x onerror=alert(3)>.txt', mime: 'text/plain' }], texts: ['<img src=x onerror=alert(3)>.txt'] },
      ];
      for (const pair of SAFETY) {
        const label = `${mode.name}, ${pair.label}`;
        const run = await open(browser, pair.dir, pair.files, mode);
        const json = await jsonChecks(run.page, label, mode, { dir: pair.label.replace(/ /g, '-') }, undefined);
        await htmlChecks(browser, run.page, label, mode, json, pair.label.replace(/ /g, '-'), { texts: pair.texts });
        await end(run, label);
      }
    }
    if (!only || 'text-07-hundred-changes'.startsWith(only)) {
      // text-07 with Modified off, then with a search: the export holds what the list shows.
      const label = `${mode.name}, text-07 Modified off`;
      const pair = PAIRS.find((p) => p.dir === 'text-07-hundred-changes') ?? { dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'] };
      let run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      await run.page.locator('.filters__types .filter--modified').click();
      let json = await jsonChecks(run.page, label, mode, pair, 'text-07-modified-off');
      await htmlChecks(browser, run.page, label, mode, json, 'text-07-modified-off');
      if (mode.name === 'desktop') await pdfChecks(readerPage, run.page, label, mode, 'text-07-modified-off', json);
      check(same(json.leftOut.lines, ['Modified changes are left out by a filter.']) && json.shown.line === 'Showing 40 of 100 changes',
        `${label}: "Left out" says ${JSON.stringify(json.leftOut.lines)}, "${json.shown.line}"`);
      await end(run, label);
      const label2 = `${mode.name}, text-07 search "tower"`;
      run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      await run.page.locator('.search input').fill('tower');
      await run.page.evaluate(() => document.activeElement?.blur?.());
      json = await jsonChecks(run.page, label2, mode, pair, 'text-07-search');
      await htmlChecks(browser, run.page, label2, mode, json, 'text-07-search');
      if (mode.name === 'desktop') await pdfChecks(readerPage, run.page, label2, mode, 'text-07-search', json);
      check(same(json.leftOut.lines, ['Only the changes that match the search “tower” are included.']), `${label2}: "Left out" says ${JSON.stringify(json.leftOut.lines)}`);
      await end(run, label2);
    }
  }
  if (!only || 'export-300-pages-size'.startsWith(only)) {
    // The HTML export's page pictures (plan decision 15): a PDF with 300 changed pages holds 50 page
    // pairs with pictures (the first 50 in list order), each at most 1,200 px on its longer side;
    // the other 250 pages keep their changes in the list, and the "Left out" block at the top says
    // how many are without a picture. The pair is built on demand (make-export-pairs.ts).
    const dir = join(fileURLToPath(new URL('pairs/', import.meta.url)), 'export-300-pages-size');
    if (!existsSync(dir)) console.log('the 300-page pair is not built: node tools/browser-checks/make-export-pairs.ts');
    else {
      const label = 'desktop, 300 changed pages';
      const mode = MODES[0];
      const run = await open(browser, dir, ['old.pdf', 'new.pdf'], mode);
      await openMenu(run.page, false);
      // The export of 300 changed pages draws 50 page pairs: it takes a while (17 s measured alone).
      // The wait is 60 s: the export itself takes 17 s alone, and the 30 s the check waited for by
      // default ran out when the machine was busy. The time the export took is printed below.
      const started = Date.now();
      const file = await choose(run.page, 'html', false, 60_000);
      const seconds = (Date.now() - started) / 1000;
      console.log(`     the export of the 300-page pair took ${seconds.toFixed(1)} s`);
      const html = readFileSync(file.path, 'utf8');
      const report = await openReport(browser, html, mode);
      const facts = await report.page.evaluate(() => ({
        leftOut: Array.from(document.querySelectorAll('.left-out li')).map((l) => l.textContent),
        pagePairs: document.querySelectorAll('.pics--page').length,
        changes: document.querySelectorAll('.changes__list [data-change]').length,
        links: document.querySelectorAll('a.change').length,
        widest: Math.max(0, ...Array.from(document.querySelectorAll('.pics--page img')).map((i) => Math.max(i.naturalWidth, i.naturalHeight))),
        scripts: document.scripts.length,
      }));
      check(facts.pagePairs === 50, `${label}: the HTML holds 50 page pairs with pictures (${facts.pagePairs})`);
      check(facts.widest <= 1200, `${label}: no page picture is over 1,200 px on its longer side (${facts.widest})`);
      check(facts.changes === 300, `${label}: the HTML's list holds all 300 changes (${facts.changes})`);
      check(facts.links === 50, `${label}: only the 50 pages with a picture are links (${facts.links})`);
      check(same(facts.leftOut, ['Page pictures are shown for the first 50 changed pages; the other 250 are listed without a picture.']),
        `${label}: the "Left out" block says ${JSON.stringify(facts.leftOut)}`);
      check(facts.scripts === 0 && !report.watch.dialogs.length && !report.watch.requests.length && !report.watch.errors.length,
        `${label}: the HTML ran no script, made no request, no error`);
      await report.context.close();
      // The PNG export of the same pair: the page pairs it draws, and the changes it leaves out.
      await openMenu(run.page, false);
      const png = await choose(run.page, 'png', false, 120_000);
      const size = await run.page.evaluate(async ({ b64 }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        return { width: bitmap.width, height: bitmap.height };
      }, { b64: readFileSync(png.path).toString('base64') });
      check(size.width * size.height <= 16_000_000, `${label}: the PNG is within 16 megapixels (${size.width} × ${size.height} = ${(size.width * size.height / 1e6).toFixed(1)} MP)`);
      // The PDF report of the same pair: the 300 changes, and the 50 page pairs it draws.
      const started2 = Date.now();
      await pdfChecks(readerPage, run.page, `${label}, the PDF report`, mode, 'export-300-pages-size');
      console.log(`     the PDF report of the 300-page pair took ${((Date.now() - started2) / 1000).toFixed(1)} s`);
      await end(run, label);
    }
  }
} finally {
  await browser.close();
  await server.close();
  await new Promise((r) => pdfServer.close(r));
}
console.log(`\n${count} checks, ${failed ? 'some FAILED' : 'all passed'}.`);
if (!failed) console.log('Every export matches the screen, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
