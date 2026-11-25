// The filters, the row of a repeated swap and Raw Changes on the built site (Stage 8 Part E, SPEC
// decisions 173, 174 and 175), served by `vite preview`, which sends the Content-Security-Policy as a
// header.
//
// The pairs go through the real site: the two files are chosen and Compare Files is clicked.
// - text-07 (100 changes): a type filter cuts the list, "Showing N of 100 changes · Show all" shows,
//   the summary never moves, N walks only the changes shown, the filters off give the safety line
//   (no tick, never "No differences found."), and Show all brings everything back. Raw Changes
//   holds one row per change in list order, follows the filters, and a row click jumps to the
//   change and goes back to the view; on a phone the table scrolls inside its own box.
// - text-08: the row of the swap, closed and open, and N walks all twelve places.
// - docx-20: the row names each label; N walks the three places.
// - pdf-33: the row of three pages; N walks them; the tab row has Raw Changes after Redline.
//
// Every pair is checked on a desktop (1400 px) and on a phone (390 px), in light and in dark. The
// check looks at the policy header, at the requests that leave the origin, at the console and the
// page errors, and at the sideways scroll of the page.
//
// Usage:
//   npm run build && node tools/browser-checks/filters.mjs --out review-shots/s8e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s8e'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 }, dark: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, dark: false },
  { name: 'dark', viewport: { width: 1400, height: 1000 }, dark: true },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, dark: true },
];

/** The site with two files chosen and Compare Files clicked, and the whole result on screen. */
async function open(browser, dir, files, mode) {
  const context = await browser.newContext({ viewport: mode.viewport, colorScheme: mode.dark ? 'dark' : 'light' });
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
  // A PDF's pages are still drawn after the first result: wait for the whole result.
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

const summary = (page) => page.locator('.summary').first().textContent();
const stepper = (page) => page.locator('.stepper__where').first().textContent();
const showing = (page) => page.locator('.filters__showing').count().then((n) => (n ? page.locator('.filters__showing').textContent() : null));
const listed = (page) => page.$$eval('.changes__list [data-change]', (els) => els.map((e) => Number(e.dataset.change)));
const rawOrder = (page) => page.$$eval('.raw__table tbody tr', (els) => els.map((e) => Number(e.dataset.raw)));
const toggle = (page, type) => page.locator(`.filters__types .filter--${type.toLowerCase()}`);
const activeTab = (page) => page.locator('[role="tab"][aria-selected="true"]').textContent().then((t) => t.trim());
const head = (page) => page.locator('.change-group__head').first();
const headText = (page) => page.$eval('.change-group__head', (h) => ({
  label: h.querySelector('.change__label')?.textContent, swap: h.querySelector('.change-group__swap')?.textContent,
  where: h.querySelector('.change__where')?.textContent, expanded: h.getAttribute('aria-expanded'),
}));
/** N, with the focus on the page (never in a box the user types in). */
const pressN = async (page) => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('n'); };

const browser = await chromium.launch();
try {
  for (const mode of MODES) {
    const name = mode.name;
    const SUMMARY_07 = '100 changes detected · 20 added · 20 removed · 60 modified';

    // ---- text-07: the filters ----
    {
      const run = await open(browser, join(pairs, 'text-07-hundred-changes'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(await summary(page) === SUMMARY_07, `${name}, text-07: the summary is "${await summary(page)}"`);
      const pressed = await page.$$eval('.filters__types .filter', (els) => els.map((e) => `${e.textContent.trim()}=${e.getAttribute('aria-pressed')}`));
      check(same(pressed, ['+ Added=true', '− Removed=true', '~ Modified=true']), `${name}, text-07: the toggles are ${JSON.stringify(pressed)}`);
      await page.locator('.filters__content summary').click();
      const menu = await page.locator('.filters__check span').allInnerTexts();
      check(same(menu, ['Text (100)']), `${name}, text-07: the Content menu lists ${JSON.stringify(menu)}`);
      await page.locator('.filters__content summary').click();

      await toggle(page, 'Modified').click();
      check((await listed(page)).length === 40, `${name}, text-07, Modified off: the list holds ${(await listed(page)).length} changes`);
      check(await showing(page) === 'Showing 40 of 100 changes · Show all', `${name}, text-07, Modified off: "${await showing(page)}"`);
      check(await summary(page) === SUMMARY_07, `${name}, text-07, Modified off: the summary did not move`);
      await pressN(page); await pressN(page);
      check(await stepper(page) === 'Change 2 of 40', `${name}, text-07, Modified off: N twice gives "${await stepper(page)}"`);
      const now = await page.$eval('.changes__list [aria-current="true"]', (e) => e.querySelector('.change__label')?.textContent);
      check(now !== 'Text changed' && now !== 'Paragraph moved', `${name}, text-07, Modified off: the current change is shown (${now})`);
      await page.screenshot({ path: join(out, `text-07-filter-${name}.png`) });

      await toggle(page, 'Added').click();
      await toggle(page, 'Removed').click();
      const none = await page.locator('.changes .filters__none').textContent();
      check(none === 'No changes match the filters · Show all', `${name}, text-07, all off: the list says "${none}"`);
      check(await page.locator('.changes .nothing__icon').count() === 0, `${name}, text-07, all off: there is no tick`);
      check(!(await page.locator('main').textContent()).includes('No differences found.'), `${name}, text-07, all off: it does not say there are no differences`);
      check(await summary(page) === SUMMARY_07, `${name}, text-07, all off: the summary did not move`);
      await page.screenshot({ path: join(out, `text-07-safety-${name}.png`) });
      await page.locator('.changes .filters__none button').click();
      check((await listed(page)).length === 100 && await showing(page) === null, `${name}, text-07, Show all: the hundred changes are back`);

      // ---- text-07: Raw Changes ----
      await page.locator('#tab-raw').click();
      check(same(await rawOrder(page), await listed(page)), `${name}, text-07, Raw Changes: ${(await rawOrder(page)).length} rows, in list order`);
      const heads = await page.$$eval('.raw__table thead th', (els) => els.map((e) => `${e.textContent}:${e.getAttribute('scope')}`));
      check(heads.length === 7 && heads.every((h) => h.endsWith(':col')), `${name}, text-07, Raw Changes: real table heads ${JSON.stringify(heads)}`);
      await toggle(page, 'Modified').click();
      check((await rawOrder(page)).length === 40 && same(await rawOrder(page), await listed(page)), `${name}, text-07, Raw Changes, Modified off: 40 rows, as the list`);
      await toggle(page, 'Modified').click();
      const box = await page.$eval('.raw', (e) => [e.scrollWidth, e.clientWidth]);
      if (name.startsWith('phone')) check(box[0] > box[1], `${name}, text-07, Raw Changes: the table scrolls inside its own box (${box[0]} > ${box[1]})`);
      const pageWidth = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(pageWidth[0] <= pageWidth[1], `${name}, text-07, Raw Changes: no sideways page scroll (${pageWidth[0]} <= ${pageWidth[1]})`);
      await page.locator('.raw').scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(out, `text-07-raw-${name}.png`) });
      const pick = (await rawOrder(page))[12];
      await page.locator('.raw__table tbody tr').nth(12).click();
      check(await activeTab(page) === 'Side by Side', `${name}, text-07, Raw Changes: a row click goes back to "${await activeTab(page)}"`);
      const current = await page.$eval('.changes__list [aria-current="true"]', (e) => Number(e.dataset.change));
      check(current === pick, `${name}, text-07, Raw Changes: the row click made change ${pick} current (${current})`);
      await page.locator('#tab-raw').click();
      await page.locator('.raw__table tbody tr').nth(3).focus();
      await page.keyboard.press('Enter');
      check(await activeTab(page) === 'Side by Side', `${name}, text-07, Raw Changes: Enter on a row goes back to the view`);
      await end(run, `${name}, text-07`);
    }

    // ---- text-08: the row of the swap ----
    {
      const run = await open(browser, join(pairs, 'text-08-repeated-swap'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      const closed = await headText(page);
      check(same(closed, { label: 'Text changed · 12 places', swap: '“Q4” → “Q1”', where: 'Line 1', expanded: 'false' }), `${name}, text-08: the closed row is ${JSON.stringify(closed)}`);
      await page.screenshot({ path: join(out, `text-08-closed-${name}.png`) });
      await head(page).click();
      check((await headText(page)).expanded === 'true' && await stepper(page) === 'Change 1 of 12', `${name}, text-08: a click on the closed row opens it at the first place ("${await stepper(page)}")`);
      await page.screenshot({ path: join(out, `text-08-open-${name}.png`) });
      await head(page).click();
      check((await headText(page)).expanded === 'false', `${name}, text-08: a click on the open row closes it`);
      for (let k = 0; k < 11; k++) await pressN(page);
      check(await stepper(page) === 'Change 12 of 12' && (await headText(page)).expanded === 'true', `${name}, text-08: N walks to "${await stepper(page)}" with the row open`);
      check(await summary(page) === '12 changes detected · 0 added · 0 removed · 12 modified', `${name}, text-08: the summary counts every place`);
      await end(run, `${name}, text-08`);
    }

    // ---- docx-20: three labels in one row ----
    {
      const run = await open(browser, join(pairs, 'docx-20-repeated-swap'), ['old.docx', 'new.docx'], mode);
      const { page } = run;
      const closed = await headText(page);
      check(same(closed, { label: 'Header changed, Text changed, Table row changed · 3 places', swap: '“Q4” → “Q1”', where: 'Header (runs throughout)', expanded: 'false' }), `${name}, docx-20: the closed row is ${JSON.stringify(closed)}`);
      await pressN(page);
      // The row opens a moment after the N (the row's own effect opens it), so the state is
      // waited for with the check's own 30 s wait (the pattern of text-view-search.mjs:152,
      // decision 197). If the wait runs out the check still fails: it is never skipped.
      const opened = await page.waitForFunction(
        () => document.querySelector('.change-group__head')?.getAttribute('aria-expanded') === 'true',
        undefined, { timeout: 30000 }).then(() => true, () => false);
      const state = await headText(page);
      const where = await stepper(page);
      check(opened && state.expanded === 'true' && where === 'Change 1 of 3', `${name}, docx-20: N opens the row at "${where}" (aria-expanded: "${state.expanded}")`);
      await pressN(page); await pressN(page);
      check(await stepper(page) === 'Change 3 of 3', `${name}, docx-20: N walks to "${await stepper(page)}"`);
      await page.screenshot({ path: join(out, `docx-20-${name}.png`) });
      await end(run, `${name}, docx-20`);
    }

    // ---- pdf-33: three pages ----
    {
      const run = await open(browser, join(pairs, 'pdf-33-repeated-swap'), ['old.pdf', 'new.pdf'], mode);
      const { page } = run;
      const tabs = (await page.locator('[role="tab"]').allInnerTexts()).map((t) => t.trim());
      // The tab row of a PDF (SPEC decision 176 (a)): "PDF: Side by Side, Redline, Text View, Raw
      // Changes, Pages, Overlay, Slider, Fade, Flicker, five to a row (three on a phone)".
      check(same(tabs, ['Side by Side', 'Redline', 'Text View', 'Raw Changes', 'Pages', 'Overlay', 'Slider', 'Fade', 'Flicker']), `${name}, pdf-33: the tabs are ${JSON.stringify(tabs)}`);
      const closed = await headText(page);
      check(same(closed, { label: 'Text changed · 3 places', swap: '“Q4” → “Q1”', where: 'Page 1', expanded: 'false' }), `${name}, pdf-33: the closed row is ${JSON.stringify(closed)}`);
      await head(page).click();
      await pressN(page); await pressN(page);
      check(await stepper(page) === 'Change 3 of 3' && (await headText(page)).expanded === 'true', `${name}, pdf-33: a click and N twice walk to "${await stepper(page)}"`);
      await page.locator('#tab-raw').click();
      const where = await page.$$eval('.raw__table tbody tr', (els) => els.map((e) => e.cells[2].textContent));
      check(same(where, ['Page 1', 'Page 2', 'Page 3']), `${name}, pdf-33, Raw Changes: the rows are ${JSON.stringify(where)}`);
      await page.screenshot({ path: join(out, `pdf-33-raw-${name}.png`) });
      await end(run, `${name}, pdf-33`);
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? '\nTHE FILTERS CHECK FAILED' : '\nThe filters, the swap rows and Raw Changes are right, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
