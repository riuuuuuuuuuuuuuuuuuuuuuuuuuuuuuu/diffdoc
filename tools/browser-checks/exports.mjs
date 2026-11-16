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
const fixtures = fileURLToPath(new URL('../../apps/web/src/export/fixtures/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, count = 0;
const check = (ok, line) => { count++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const withoutDate = ({ date: _date, ...rest }) => rest;

/** The exports the menu lists: the ones built so far (Part B: JSON; Part C: HTML). */
const BUILT = ['JSON', 'HTML'];
/** The policy inside every HTML export (export/html.ts, plan decision 5); the report is also served under it. */
const HTML_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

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
  { label: 'PDF pdf-06', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'], golden: 'pdf-06-image-swapped', html: { pictures: 2 } },
  { label: 'scanned PDF pdf-09', dir: 'pdf-09-scanned-text-edited', files: ['old.pdf', 'new.pdf'], golden: 'pdf-09-scanned-text-edited' },
  { label: 'PNG img-02', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], golden: 'img-02-several-areas-edited', html: { pictures: 8, boxes: 3 } },
  { label: 'JPG img-12', dir: 'img-12-camera-data-edited', files: ['old.jpg', 'new.jpg'], golden: 'img-12-camera-data-edited', html: { pictures: 2, boxes: 0 } },
  { label: 'WEBP img-09', dir: 'img-09-png-vs-webp', files: ['old.png', 'new.webp'], html: { pictures: 2, boxes: 0 } },
  { label: 'SVG svg-08', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], golden: 'svg-08-moved-and-changed', html: { pictures: 2 } },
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
  // A file is a name in the pair's folder, or { path, name } to choose it under another name.
  for (const [k, f] of files.entries()) {
    await page.locator('input[type=file]').nth(k).setInputFiles(typeof f === 'string' ? join(dir, f)
      : { name: f.name, mimeType: f.mime, buffer: readFileSync(join(dir, f.path)) });
  }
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

/** The JSON export of the result on screen, checked against the screen. */
async function jsonChecks(page, label, mode, pair, goldenName) {
  const menu = await openMenu(page, mode.keyboard);
  check(menu.expanded === 'true' && same(menu.names, BUILT), `${label}: the menu is open and lists ${JSON.stringify(menu.names)}`);
  check(menu.privacy[0] === 'Exports hold the words and pictures of your files. They are made on your device.' && menu.privacy.length === 1,
    `${label}: the menu's foot says ${JSON.stringify(menu.privacy)}`);
  const width = mode.viewport.width;
  check(menu.box && menu.box.x >= 0 && menu.box.x + menu.box.width <= width, `${label}: the open menu fits the screen (${Math.round(menu.box?.x ?? -1)} to ${Math.round((menu.box?.x ?? 0) + (menu.box?.width ?? 0))} of ${width})`);
  await page.screenshot({ path: join(out, `${pair.dir}-${goldenName === pair.golden ? '' : `${goldenName}-`}menu-${mode.name}.png`) });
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

const browser = await chromium.launch();
try {
  for (const mode of MODES) {
    for (const pair of PAIRS) {
      const label = `${mode.name}, ${pair.label}`;
      const run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      const json = await jsonChecks(run.page, label, mode, pair, pair.golden);
      await htmlChecks(browser, run.page, label, mode, json, pair.dir, pair.html ?? {});
      check(same(json.leftOut, { everythingIncluded: true, lines: ['Every change is included.'] }), `${label}: the "Left out" block says ${JSON.stringify(json.leftOut.lines)}`);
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
      check(same(json.leftOut.lines, ['Modified changes are left out by a filter.']) && json.shown.line === 'Showing 40 of 100 changes',
        `${label}: "Left out" says ${JSON.stringify(json.leftOut.lines)}, "${json.shown.line}"`);
      await end(run, label);
      const label2 = `${mode.name}, text-07 search "tower"`;
      run = await open(browser, join(pairs, pair.dir), pair.files, mode);
      await run.page.locator('.search input').fill('tower');
      await run.page.evaluate(() => document.activeElement?.blur?.());
      json = await jsonChecks(run.page, label2, mode, pair, 'text-07-search');
      await htmlChecks(browser, run.page, label2, mode, json, 'text-07-search');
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
      await end(run, label);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`\n${count} checks, ${failed ? 'some FAILED' : 'all passed'}.`);
if (!failed) console.log('Every export matches the screen, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
