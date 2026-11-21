// Text View and the search on the built site (Stage 8 Part F, SPEC decisions 176 and 177), served by
// `vite preview`, which sends the Content-Security-Policy as a header.
//
// The pairs go through the real site: the two files are chosen and Compare Files is clicked.
// - text-07 (100 changes): Text View is after Redline; N walks all 100 changes in it and each one has
//   a marked line; the current change stays when the tab changes.
// - text-08: a search for "Q1" finds the twelve changes and every place in the text (Side by Side
//   marks them all); Enter and Shift+Enter walk them; typing "n" and "p" in the box never moves the
//   current change; Esc clears; nothing matching gives the safety line.
// - pdf-03 and pdf-04: a search inside a PDF's text, and inside a Page added card's page.
// - docx-20: Text View has the header, the paragraph and the table row of the swap, all marked; a
//   search for the header text finds the Header changed card and its places.
//
// Every pair is checked on a desktop (1400 px) and on a phone (390 px), in light and in dark. The
// check looks at the policy header, at the requests that leave the origin, at the console and the
// page errors, and at the sideways scroll of the page.
//
// Usage:
//   npm run build && node tools/browser-checks/text-view-search.mjs --out review-shots/s8f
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
const out = resolve(option('--out', 'review-shots/s8f'));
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
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
  return { context, page, errors, outside, policy: () => policy };
}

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
const tabs = (page) => page.locator('[role="tab"]').allInnerTexts().then((t) => t.map((x) => x.trim()));
const activeTab = (page) => page.locator('[role="tab"][aria-selected="true"]').textContent().then((t) => t.trim());
const listed = (page) => page.$$eval('.changes__list [data-change]', (els) => els.map((e) => Number(e.dataset.change)));
const marks = (page) => page.locator('#view-panel mark.hit').count();
const currentMark = (page) => page.$$eval('#view-panel mark.hit', (els) => els.findIndex((e) => e.classList.contains('hit--current')));
const status = (page) => page.locator('.search__status').textContent();
const box = (page) => page.locator('.search input');
const pressN = async (page) => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('n'); };
const inFiles = (dir, ext, text) => ['old', 'new'].map((s) => readFileSync(join(pairs, dir, `${s}.${ext}`), 'utf8').toLowerCase().split(text.toLowerCase()).length - 1).reduce((a, b) => a + b, 0);

const browser = await chromium.launch();
try {
  for (const mode of MODES) {
    const name = mode.name;

    // ---- text-07: Text View, every change ----
    {
      const run = await open(browser, join(pairs, 'text-07-hundred-changes'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(same(await tabs(page), ['Side by Side', 'Redline', 'Text View', 'Raw Changes']), `${name}, text-07: the tabs are ${JSON.stringify(await tabs(page))}`);
      await page.locator('#tab-text').click();
      const summaryBefore = await summary(page);
      let missing = [];
      for (let k = 0; k < 100; k++) {
        await pressN(page);
        const id = await page.$eval('.changes__list [aria-current="true"]', (e) => Number(e.dataset.change));
        const marked = await page.locator('.text-view .para--current').count();
        if (!marked) missing.push(id);
      }
      check(await stepper(page) === 'Change 100 of 100', `${name}, text-07, Text View: N walks to "${await stepper(page)}"`);
      check(!missing.length, `${name}, text-07, Text View: every one of the 100 changes has a marked line${missing.length ? ` (missing ${missing.join(', ')})` : ''}`);
      const gone = await page.locator('.text-view__line--gone').first().textContent();
      check(/^− removed \(old line \d+\): .+|^moved to line \d+: .+/.test(gone), `${name}, text-07, Text View: an old-only line reads "${gone}"`);
      await page.keyboard.press('p');
      const at = await stepper(page);
      for (const t of ['redline', 'side', 'raw', 'text']) await page.locator(`#tab-${t}`).click();
      check(await stepper(page) === at && await page.locator('.text-view .para--current').count() > 0, `${name}, text-07: the current change stays across the tabs ("${at}")`);
      check(await summary(page) === summaryBefore, `${name}, text-07: the summary did not move`);
      await page.locator('.text-view .para--current').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(out, `text-07-text-view-${name}.png`) });
      await end(run, `${name}, text-07`);
    }

    // ---- text-08: search "Q1" ----
    {
      const run = await open(browser, join(pairs, 'text-08-repeated-swap'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      const before = await summary(page);
      await pressN(page); await pressN(page);
      check(await stepper(page) === 'Change 2 of 12', `${name}, text-08: N twice gives "${await stepper(page)}"`);
      await box(page).click();
      await page.keyboard.type('budget');
      await page.keyboard.press('n'); await page.keyboard.press('p');
      check(await box(page).inputValue() === 'budgetnp', `${name}, text-08: "n" and "p" went into the box ("${await box(page).inputValue()}")`);
      await box(page).fill('budget');
      // "budgetnp" hid every change for a moment, so the current change moved to none; pick it again.
      // The group's row opens by itself when the current change is one of its places (decision 174 (b)),
      // and the current change comes back when the search is shown again (decision 178), so the row may
      // already be open here: then the place inside it is clicked at once, because a click on an open
      // row closes it; only a row that is still closed is opened first. The row's own effect opens it a
      // moment after it is drawn, so the state is waited for with the check's own 30 s wait (no longer
      // wait is added).
      const head = page.locator('.change-group__head');
      const opened = await page.waitForFunction(
        () => document.querySelector('.change-group__head')?.getAttribute('aria-expanded') === 'true',
        undefined, { timeout: 30000 }).then(() => true, () => false);
      if (!opened) await head.click();
      await page.locator('.changes__list [data-change]').nth(1).click();
      const was = await page.$eval('.changes__list [aria-current="true"]', (e) => Number(e.dataset.change));
      await box(page).focus();
      // Each key goes into the box: the search becomes "budgetn", "budgetnp"... and hides every change
      // (no change is current then), but no other change ever becomes current.
      const seen = [];
      for (const key of ['n', 'p', 'N', 'P']) {
        await page.keyboard.press(key);
        seen.push(await page.$$eval('.changes__list [aria-current="true"]', (els) => els.map((e) => Number(e.dataset.change))));
      }
      check(await box(page).inputValue() === 'budgetnpNP' && seen.every((c) => c.length === 0 || (c.length === 1 && c[0] === was)),
        `${name}, text-08: typing n, p, N, P in the box only typed ("${await box(page).inputValue()}") and never made another change current (${JSON.stringify(seen)})`);
      await box(page).fill('budget');
      await box(page).fill('q1');
      const places = inFiles('text-08-repeated-swap', 'txt', 'Q1');
      check(await status(page) === `12 changes · ${places} places in the text`, `${name}, text-08, "q1": "${await status(page)}"`);
      check((await listed(page)).length === 12 && await marks(page) === places, `${name}, text-08, "q1": 12 changes listed, ${await marks(page)} places marked in Side by Side`);
      check(await summary(page) === before, `${name}, text-08, "q1": the summary did not move`);
      await box(page).press('Enter'); await box(page).press('Enter');
      check(await currentMark(page) === 1, `${name}, text-08: Enter twice goes to place 2 (${await currentMark(page) + 1})`);
      await box(page).press('Shift+Enter'); await box(page).press('Shift+Enter');
      check(await currentMark(page) === places - 1, `${name}, text-08: Shift+Enter twice wraps to the last place (${await currentMark(page) + 1} of ${places})`);
      await page.screenshot({ path: join(out, `text-08-search-${name}.png`) });
      await box(page).press('Escape');
      check(await box(page).inputValue() === '' && await marks(page) === 0, `${name}, text-08: Esc clears the box and the marks`);
      await box(page).fill('xyzzy');
      const none = await page.locator('.changes .search__none').textContent();
      check(none === 'Nothing matches “xyzzy” · Clear', `${name}, text-08: nothing matching says "${none}"`);
      check(await page.locator('.changes .nothing__icon').count() === 0 && !(await page.locator('main').textContent()).includes('No differences found.'), `${name}, text-08: no tick and never "No differences found."`);
      await page.screenshot({ path: join(out, `text-08-nothing-${name}.png`) });
      await page.locator('.changes .search__none button').click();
      check((await listed(page)).length === 12, `${name}, text-08: Clear brings the twelve back`);
      await end(run, `${name}, text-08`);
    }

    // ---- pdf-03 and pdf-04: search in a PDF's text and in a Page added card's page ----
    for (const [dir, word] of [['pdf-03-two-columns', 'millimetres'], ['pdf-04-page-added', 'temperatures']]) {
      const run = await open(browser, join(pairs, dir), ['old.pdf', 'new.pdf'], mode);
      const { page } = run;
      await box(page).fill(word);
      const labels = await page.$$eval('.changes__list [data-change] .change__label', (els) => els.map((e) => e.textContent));
      check(labels.length > 0 && (dir !== 'pdf-04-page-added' || same(labels, ['Page added'])), `${name}, ${dir}, "${word}": the list is ${JSON.stringify(labels)}; "${await status(page)}"`);
      check(await marks(page) > 0, `${name}, ${dir}, "${word}": ${await marks(page)} places marked in Side by Side`);
      await page.screenshot({ path: join(out, `${dir.slice(0, 6)}-search-${name}.png`) });
      await end(run, `${name}, ${dir}`);
    }

    // ---- docx-20: Text View and a search for the header ----
    {
      const run = await open(browser, join(pairs, 'docx-20-repeated-swap'), ['old.docx', 'new.docx'], mode);
      const { page } = run;
      await page.locator('#tab-text').click();
      const lines = await page.$$eval('.text-view__line .text-view__text', (els) => els.map((e) => e.textContent));
      check(lines[0] === 'Header (runs throughout)Acme Corp | Q4Q1 report' && lines.includes('The Q4Q1 results are ahead of plan.') && lines.includes('Q4Q1 | 1,400'), `${name}, docx-20, Text View: the lines are ${JSON.stringify(lines)}`);
      for (let k = 1; k <= 3; k++) {
        await pressN(page);
        check(await page.locator('.text-view .para--current').count() === 1, `${name}, docx-20, Text View: change ${k} of 3 has its marked line`);
      }
      await box(page).fill('Acme Corp');
      const labels = await page.$$eval('.changes__list [data-change] .change__label', (els) => els.map((e) => e.textContent));
      check(same(labels, ['Header changed']) && await status(page) === '1 change · 2 places in the text', `${name}, docx-20, "Acme Corp": ${JSON.stringify(labels)}, "${await status(page)}"`);
      await box(page).press('Enter');
      check(await activeTab(page) === 'Text View' && await currentMark(page) === 0, `${name}, docx-20: Enter goes to the header place in Text View`);
      await page.screenshot({ path: join(out, `docx-20-text-view-search-${name}.png`) });
      await page.locator('#tab-side').click();
      await page.screenshot({ path: join(out, `docx-20-side-by-side-${name}.png`) });
      await end(run, `${name}, docx-20`);
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? '\nTHE TEXT VIEW AND SEARCH CHECK FAILED' : '\nText View and the search are right, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
