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
// One pair of each format: TXT, MD, Word, PDF, PNG, JPG, WEBP, SVG and a scanned PDF. Every pair on a
// desktop (1400 px) and a phone (390 px), in light and in dark. The check looks at the policy header,
// at the requests that leave the origin, at the policy violations, at the console and the page
// errors, at the sideways scroll of the page, and that the open menu fits the screen.
//
// Usage:
//   npm run build && node tools/browser-checks/exports.mjs --out review-shots/s9b
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s9b'));
const only = option('--only', undefined);
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
const goldenDir = fileURLToPath(new URL('../../apps/web/src/export/golden/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, count = 0;
const check = (ok, line) => { count++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutDate = ({ date: _date, ...rest }) => rest;

const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 }, dark: false, keyboard: true },
  { name: 'phone', viewport: { width: 390, height: 844 }, dark: false },
  { name: 'dark', viewport: { width: 1400, height: 1000 }, dark: true },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, dark: true, keyboard: true },
];

/** One pair of each format. `golden`: the golden file the export must equal (without its date). */
const PAIRS = [
  { label: 'TXT text-07', dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'], golden: 'text-07-hundred-changes' },
  { label: 'MD md-03', dir: 'md-03-bold-added', files: ['old.md', 'new.md'], golden: 'md-03-bold-added' },
  { label: 'Word docx-20', dir: 'docx-20-repeated-swap', files: ['old.docx', 'new.docx'], golden: 'docx-20-repeated-swap' },
  { label: 'PDF pdf-06', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'], golden: 'pdf-06-image-swapped' },
  { label: 'scanned PDF pdf-09', dir: 'pdf-09-scanned-text-edited', files: ['old.pdf', 'new.pdf'], golden: 'pdf-09-scanned-text-edited' },
  { label: 'PNG img-02', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], golden: 'img-02-several-areas-edited' },
  { label: 'JPG img-12', dir: 'img-12-camera-data-edited', files: ['old.jpg', 'new.jpg'], golden: 'img-12-camera-data-edited' },
  { label: 'WEBP img-09', dir: 'img-09-png-vs-webp', files: ['old.png', 'new.webp'] },
  { label: 'SVG svg-08', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], golden: 'svg-08-moved-and-changed' },
].filter((p) => !only || p.dir.startsWith(only));

/** The site with two files chosen and Compare Files clicked, and the whole result on screen. */
async function open(browser, dir, files, mode) {
  const context = await browser.newContext({ viewport: mode.viewport, colorScheme: mode.dark ? 'dark' : 'light', acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], outside = [];
  let policy = null;
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  page.on('response', (r) => { if (r.url() === origin + '/') policy = r.headers()['content-security-policy'] ?? null; });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(origin + '/');
  for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(dir, name));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results', { timeout: 600000 });
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
  return { context, page, errors, outside, policy: () => policy };
}

/** The checks every run ends with: the origin, the console, the policy and the sideways scroll. */
async function end(run, label) {
  const { page } = run;
  check(run.policy() !== null && run.policy().includes("default-src 'self'"), `${label}: the page came with the Content-Security-Policy header`);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(width[0] <= width[1], `${label}: no sideways page scroll (${width[0]} <= ${width[1]})`);
  const violations = await page.evaluate(() => window.__violations ?? []);
  check(!violations.length, `${label}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
  check(!run.errors.length && !run.outside.length, `${label}: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
  await run.context.close();
}

/** Opens the menu (by keyboard: focus and Enter; else a click) and returns what it lists and says. */
async function openMenu(page, keyboard) {
  const button = page.locator('.export__button');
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
async function choose(page, id, keyboard) {
  const wait = page.waitForEvent('download');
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

/** The JSON export of the result on screen, checked against the screen. */
async function jsonChecks(page, label, mode, pair, goldenName) {
  const menu = await openMenu(page, mode.keyboard);
  check(menu.expanded === 'true' && same(menu.names, ['JSON']), `${label}: the menu is open and lists ${JSON.stringify(menu.names)}`);
  check(menu.privacy[0] === 'Exports hold the words and pictures of your files. They are made on your device.' && menu.privacy.length === 1,
    `${label}: the menu's foot says ${JSON.stringify(menu.privacy)}`);
  const width = mode.viewport.width;
  check(menu.box && menu.box.x >= 0 && menu.box.x + menu.box.width <= width, `${label}: the open menu fits the screen (${Math.round(menu.box?.x ?? -1)} to ${Math.round((menu.box?.x ?? 0) + (menu.box?.width ?? 0))} of ${width})`);
  await page.screenshot({ path: join(out, `${pair.dir}-${goldenName === pair.golden ? '' : `${goldenName}-`}menu-${mode.name}.png`) });
  const file = await choose(page, 'json', mode.keyboard);
  check(/^diffdoc-new-\d{4}-\d{2}-\d{2}\.json$/.test(file.name), `${label}: the file is named ${file.name}`);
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

const browser = await chromium.launch();
try {
  for (const mode of MODES) {
    for (const pair of PAIRS) {
      const label = `${mode.name}, ${pair.label}`;
      const run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      const json = await jsonChecks(run.page, label, mode, pair, pair.golden);
      check(same(json.leftOut, { everythingIncluded: true, lines: ['Every change is included.'] }), `${label}: the "Left out" block says ${JSON.stringify(json.leftOut.lines)}`);
      await end(run, label);
    }
    if (!only || 'text-07-hundred-changes'.startsWith(only)) {
      // text-07 with Modified off, then with a search: the export holds what the list shows.
      const label = `${mode.name}, text-07 Modified off`;
      const pair = PAIRS.find((p) => p.dir === 'text-07-hundred-changes') ?? { dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'] };
      let run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      await run.page.locator('.filters__types .filter--modified').click();
      let json = await jsonChecks(run.page, label, mode, pair, 'text-07-modified-off');
      check(same(json.leftOut.lines, ['Modified changes are left out by a filter.']) && json.shown.line === 'Showing 40 of 100 changes',
        `${label}: "Left out" says ${JSON.stringify(json.leftOut.lines)}, "${json.shown.line}"`);
      await end(run, label);
      const label2 = `${mode.name}, text-07 search "tower"`;
      run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      await run.page.locator('.search input').fill('tower');
      await run.page.evaluate(() => document.activeElement?.blur?.());
      json = await jsonChecks(run.page, label2, mode, pair, 'text-07-search');
      check(same(json.leftOut.lines, ['Only the changes that match the search “tower” are included.']), `${label2}: "Left out" says ${JSON.stringify(json.leftOut.lines)}`);
      await end(run, label2);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`\n${count} checks, ${failed ? 'some FAILED' : 'all passed'}.`);
if (!failed) console.log('Every export matches the screen, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
