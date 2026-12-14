// The walk (Stage 8 Part G, plan Part G and decision 10): the built site, served by `vite preview`
// (which sends the Content-Security-Policy as a header), walked change by change with N and P.
//
// - text-07 (100 changes): in Side by Side, Redline, Text View and Raw Changes, the first change is
//   made current, then N walks to 100 and P walks back to 1. At every step "Change N of 100" counts
//   one on, and the current change is marked in the open view and on screen. Then the same with a
//   filter on (Modified off: 40 changes) and with a switch on (Ignore spacing).
// - One pair of each format, walked end to end in every tab it has: PDF (pdf-33), Word (docx-20),
//   TXT (text-08), MD (md-01), SVG (svg-08), PNG (img-02), JPG (img-29), WEBP (img-09, a PNG against
//   a WEBP), and a scanned PDF (pdf-29, read in the browser).
// - The code family (Stage 12 Part K): code-01 (a .js pair), mix-01 (a .txt against a .py) and a
//   result over the window's size (3,099 lines), whose views are drawn as a window. For that pair
//   one more line in Side by Side, Redline and Text View (Stage 13 Part I2, 13.35): after N to the
//   last change the page is left until its scroll has settled, and the change must still be on
//   screen.
// - ODT (odt-07), RTF (rtf-05) and DOC (doc-05) (Stage 13 Part J), each a table row changed.
//
// On a desktop (1400 px) and a phone (390 px). Every run checks the policy header, policy violations,
// console and page errors, requests outside our origin and the sideways scroll of the page. The
// motion is reduced, so a jump lands at once and "on screen" is read right after the key.
//
// Usage:
//   npm run build && node tools/browser-checks/walk.mjs --out review-shots/s8g
//   npm run build && node tools/browser-checks/walk.mjs --browser firefox --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s8g'));
const only = option('--only', '');
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
/** This check's own scratch folder: the pairs made on demand (make-export-pairs.ts). */
const scratch = fileURLToPath(new URL('pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, passed = 0;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (ok) passed++; else failed = true; };

const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
];

async function open(browser, dir, files, mode, root = pairs) {
  const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce' });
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
  for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(root, dir, name));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results', { timeout: 900000 });
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
  return { context, page, errors, outside, policy: () => policy };
}

async function end(run, label, mode) {
  const { page } = run;
  check(run.policy() !== null && run.policy().includes("default-src 'self'"), `${label}: the page came with the Content-Security-Policy header`);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(width[0] <= width[1], `${label}: no sideways page scroll (${width[0]} <= ${width[1]})`);
  // A phone's result page has one scroll: the page's own. A box inside it that scrolls by itself
  // (the change list did, before Stage 11 Part E) is a second scroll, and a drag on it moves the
  // box instead of the page (SPEC decision 200).
  if (mode?.name === 'phone') {
    const boxes = await page.evaluate(() => Array.from(document.querySelectorAll('*'))
      .filter((el) => { const s = getComputedStyle(el); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1; })
      .map((el) => `${el.tagName}.${el.className}`));
    check(!boxes.length, `${label}: the page has one scroll, not a scroll box inside it${boxes.length ? `: ${boxes.join(', ')}` : ''}`);
  }
  const violations = await page.evaluate(() => window.__violations ?? []);
  check(!violations.length, `${label}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
  check(!run.errors.length && !run.outside.length, `${label}: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
  await run.context.close();
}

/** What marks the current change in each view. Undefined: the view does not draw this change (only the count is checked). */
const MARK = {
  side: '.sbs .para--current, .svg-source__line--current',
  redline: '.redline .para--current',
  text: '.text-view .para--current, .text-view__absent',
  raw: '.raw__row--current',
  source: '.svg-source__line--current',
};
const PICTURE = ['overlay', 'slider', 'fade', 'flicker'];

const stepper = (page) => page.locator('.stepper__where').first().textContent().catch(() => null);
const blurThenPress = async (page, key) => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press(key); };

/** One step's state: the stepper, whether the current change is marked in the view, and whether that mark is on screen. */
const state = (page, view, pictureLike) => page.evaluate(({ selector, pictureLike }) => {
  const step = document.querySelector('.stepper__where')?.textContent ?? '';
  const sel = pictureLike ? '#view-panel .pic-box--current' : selector;
  const all = sel ? Array.from(document.querySelectorAll(`#view-panel :is(${sel})`)) : [];
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.width > 0 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0; };
  const card = document.querySelector('.changes [aria-current="true"][data-change]');
  return { step, marked: all.length, onScreen: all.some(seen), where: card?.querySelector('.change__where')?.textContent ?? '', pageOf: document.querySelector('.page-picker__of')?.textContent ?? '' };
}, { selector: MARK[view], pictureLike });

/** To change 1: P back from where the stepper is, or N once when no change is current. */
async function toFirst(page) {
  const s = await stepper(page);
  const m = /^Change (\d+) of/.exec(s ?? '');
  if (!m) { await blurThenPress(page, 'n'); return; }
  for (let k = Number(m[1]); k > 1; k--) await blurThenPress(page, 'p');
}

/**
 * Walk one view: change 1, then N to the last and P back to 1. `strict`: the current change must be
 * marked and on screen at every step. Returns the number of steps that failed each test.
 */
async function walkView(page, view, total, { strict = true, pictureLike = false, pageViews = false } = {}) {
  await page.locator(`#tab-${view}`).click();
  await toFirst(page);
  const bad = { count: [], marked: [], screen: [], page: [] };
  const look = async (k) => {
    const want = `Change ${k} of ${total}`;
    try { await page.waitForFunction((w) => (document.querySelector('.stepper__where')?.textContent ?? '').startsWith(w), want, { timeout: 5000 }); } catch { /* reported below */ }
    // A PDF page view follows the current change one render later: wait for its page (reported below when it never comes).
    if (pageViews) {
      try {
        await page.waitForFunction(() => {
          const where = document.querySelector('.changes [aria-current="true"][data-change] .change__where')?.textContent ?? '';
          const p = /^Page (\d+)/.exec(where);
          return !p || (document.querySelector('.page-picker__of')?.textContent ?? '').startsWith(`${p[1]} of`);
        }, undefined, { timeout: 10000 });
      } catch { /* reported below */ }
    }
    const s = await state(page, view, pictureLike);
    if (!s.step.startsWith(want)) bad.count.push(`${k}:"${s.step}"`);
    if (strict && !s.marked) bad.marked.push(k);
    if (strict && s.marked && !s.onScreen) bad.screen.push(k);
    // A PDF page view shows the page of the current change (decision 148).
    if (pageViews) { const p = /^Page (\d+)/.exec(s.where); if (p && !s.pageOf.startsWith(`${p[1]} of`)) bad.page.push(`${k}:${s.where}/${s.pageOf}`); }
  };
  await look(1);
  for (let k = 2; k <= total; k++) { await blurThenPress(page, 'n'); await look(k); }
  for (let k = total - 1; k >= 1; k--) { await blurThenPress(page, 'p'); await look(k); }
  return bad;
}

function report(label, bad, total, strict) {
  check(!bad.count.length, `${label}: N counts 1 to ${total} and P back to 1${bad.count.length ? ` (wrong at ${bad.count.slice(0, 5).join(', ')})` : ''}`);
  if (strict) {
    check(!bad.marked.length, `${label}: every step's current change is marked${bad.marked.length ? ` (not at ${bad.marked.slice(0, 8).join(', ')})` : ''}`);
    check(!bad.screen.length, `${label}: every step's current change is on screen${bad.screen.length ? ` (off at ${bad.screen.slice(0, 8).join(', ')})` : ''}`);
  }
  if (bad.page.length) check(false, `${label}: the page view shows the change's page (wrong at ${bad.page.slice(0, 5).join(', ')})`);
}

const totalOf = async (page) => {
  await page.evaluate(() => document.activeElement?.blur?.());
  const s = await stepper(page);
  const m = /^(\d+) changes?$|of (\d+)/.exec(s ?? '');
  return m ? Number(m[1] ?? m[2]) : 0;
};

/** A short name for screenshots: "pdf-33", "text-08". */
const short = (dir) => dir.split('-').slice(0, 2).join('-');

const PER_FORMAT = [
  { label: 'PDF pdf-33', dir: 'pdf-33-repeated-swap', files: ['old.pdf', 'new.pdf'], tabs: ['side', 'redline', 'text', 'raw'], pages: ['pages', ...PICTURE] },
  { label: 'Word docx-20', dir: 'docx-20-repeated-swap', files: ['old.docx', 'new.docx'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'TXT text-08', dir: 'text-08-repeated-swap', files: ['old.txt', 'new.txt'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'MD md-01', dir: 'md-01-list-reordered', files: ['old.md', 'new.md'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'SVG svg-08', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], tabs: ['source'], svgPictures: ['side', ...PICTURE] },
  { label: 'PNG img-02', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], pictures: ['side', ...PICTURE] },
  { label: 'JPG img-29', dir: 'img-29-real-street', files: ['old.jpg', 'new.jpg'], pictures: ['side', ...PICTURE] },
  { label: 'WEBP img-09', dir: 'img-09-png-vs-webp', files: ['old.png', 'new.webp'], pictures: ['side', ...PICTURE], wholeFile: true },
  { label: 'scanned PDF pdf-29', dir: 'pdf-29-scanned-page-turned', files: ['old.pdf', 'new.pdf'], tabs: ['side', 'redline', 'text', 'raw'], pages: ['pages', ...PICTURE] },
  // The code family (Stage 12 Part K): a .js pair, a mixed pair (.txt against .py) and a result
  // over the window's size (the views draw a window, the owner's answer of 2026-12-02, 12.37: the
  // window is 3,000 lines). The pair over the window's size is made on demand by
  // make-export-pairs.ts (the scratch folder, not the answer key).
  { label: 'code code-01', dir: 'code-01-js-word-changed', files: ['old.js', 'new.js'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'code mix-01 (.txt against .py)', dir: 'mix-01-txt-vs-py', files: ['old.txt', 'new.py'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'code a result over the window (3,001 lines)', dir: 'export-big-code', files: ['old.js', 'new.js'], root: scratch, tabs: ['side', 'redline', 'text', 'raw'], settle: ['side', 'redline', 'text'] },
  // Stage 13 Part J: ODT, RTF and DOC, each with the four document tabs. No find-it pair of the
  // three formats holds more than one card, so each format's table-row pair is the one walked:
  // a table row is a place in every view (the row, the line of cells, the row of Raw Changes).
  { label: 'ODT odt-07', dir: 'odt-07-table-row-changed', files: ['old.odt', 'new.odt'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'RTF rtf-05', dir: 'rtf-05-table-row-changed', files: ['old.rtf', 'new.rtf'], tabs: ['side', 'redline', 'text', 'raw'] },
  { label: 'DOC doc-05', dir: 'doc-05-table-row-changed', files: ['old.doc', 'new.doc'], tabs: ['side', 'redline', 'text', 'raw'] },
];

const browser = await browserType.launch();
try {
  for (const mode of MODES) {
    const name = mode.name;

    // ---- text-07: all 100 changes in the four document views, then with a filter, then with a switch ----
    if (!only || 'text-07-hundred-changes'.startsWith(only)) {
      const run = await open(browser, 'text-07-hundred-changes', ['old.txt', 'new.txt'], mode);
      const { page } = run;
      const before = await page.locator('.summary').first().textContent();
      for (const view of ['side', 'redline', 'text', 'raw']) {
        const bad = await walkView(page, view, 100);
        report(`${name}, text-07, ${view}`, bad, 100, true);
        // A screenshot in the middle of the walk: change 37 current.
        for (let k = 1; k < 37; k++) await blurThenPress(page, 'n');
        await page.screenshot({ path: join(out, `walk-text-07-${view}-${name}.png`) });
        await toFirst(page);
      }
      // A filter on: Modified off.
      await page.locator('.filters__types .filter--modified').click();
      const filtered = await totalOf(page);
      check(filtered === 40, `${name}, text-07, Modified off: ${filtered} changes to walk`);
      for (const view of ['side', 'redline', 'text', 'raw']) report(`${name}, text-07, Modified off, ${view}`, await walkView(page, view, filtered), filtered, true);
      await page.screenshot({ path: join(out, `walk-text-07-filter-${name}.png`) });
      await page.locator('.filters__types .filter--modified').click();
      // A switch on: Ignore spacing (a comparison again from the kept files).
      const spacing = page.locator('.ignore__switch', { hasText: 'Ignore spacing' }).locator('input');
      await spacing.click();
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.ignore__switch')).some((l) => l.textContent === 'Ignore spacing' && l.querySelector('input').checked), undefined, { timeout: 120000 });
      const switched = await totalOf(page);
      check(switched > 0 && switched <= 100, `${name}, text-07, Ignore spacing on: ${switched} changes to walk`);
      for (const view of ['side', 'redline', 'text', 'raw']) report(`${name}, text-07, Ignore spacing on, ${view}`, await walkView(page, view, switched), switched, true);
      await page.screenshot({ path: join(out, `walk-text-07-switch-${name}.png`) });
      check(await page.locator('.summary').first().textContent() !== null && before !== null, `${name}, text-07: the summary is on screen ("${(await page.locator('.summary').first().textContent())}")`);
      await end(run, `${name}, text-07`, mode);
    }

    // ---- One pair of each format, end to end in every tab ----
    for (const p of PER_FORMAT) {
      if (only && !p.dir.startsWith(only)) continue;
      // The pair over the window's size is made on demand (make-export-pairs.ts): without it the
      // check says so and goes on to the next pair.
      if (!existsSync(join(p.root ?? pairs, p.dir))) {
        console.log(`${name}, ${p.label}: the pair is not built: node tools/browser-checks/make-export-pairs.ts`);
        continue;
      }
      const run = await open(browser, p.dir, p.files, mode, p.root ?? pairs);
      const { page } = run;
      const total = await totalOf(page);
      check(total > 0, `${name}, ${p.label}: ${total} changes to walk`);
      for (const view of p.tabs ?? []) report(`${name}, ${p.label}, ${view}`, await walkView(page, view, total), total, true);
      // A result drawn as a window (Stage 13 Part I2, the owner's answer 13.35): the jump to the last
      // change, then the page is left until its scroll has not moved for half a second, and only then
      // is the mark looked at. In WebKit the window's own redraw after the jump moved the scroll to the
      // greatest scroll of a page that was briefly much shorter, a little after the key, so the mark
      // was on screen right after the key and off it once the page had settled.
      for (const view of p.settle ?? []) {
        await page.locator(`#tab-${view}`).click();
        await toFirst(page);
        for (let k = 2; k <= total; k++) {
          await blurThenPress(page, 'n');
          await page.waitForFunction((w) => (document.querySelector('.stepper__where')?.textContent ?? '').startsWith(w), `Change ${k} of ${total}`, { timeout: 5000 }).catch(() => {});
        }
        const settled = await page.evaluate(async () => {
          let last = window.scrollY, still = performance.now();
          const start = performance.now();
          while (performance.now() - still < 500 && performance.now() - start < 10000) {
            await new Promise((r) => requestAnimationFrame(r));
            if (window.scrollY !== last) { last = window.scrollY; still = performance.now(); }
          }
          return performance.now() - still >= 500;
        });
        const s = await state(page, view, false);
        const where = await page.evaluate((sel) => {
          const m = document.querySelector(`#view-panel :is(${sel})`)?.getBoundingClientRect();
          return { top: m ? Math.round(m.top) : null, y: Math.round(window.scrollY), max: document.documentElement.scrollHeight - window.innerHeight };
        }, MARK[view]);
        check(settled && s.step.startsWith(`Change ${total} of ${total}`) && s.marked > 0 && s.onScreen,
          `${name}, ${p.label}, ${view}: N to change ${total}, and once the scroll has settled the change is still on screen ("${s.step}", mark top ${where.top} on a screen of ${mode.viewport.height}, scroll ${where.y} of ${where.max}${settled ? '' : ', the scroll never settled'})`);
      }
      // A PDF's page views: the count, and the page of the change (its boxes are drawn on the picture).
      for (const view of p.pages ?? []) {
        report(`${name}, ${p.label}, ${view}`, await walkView(page, view, total, { strict: false, pageViews: true }), total, false);
        if (view === 'pages') await page.waitForFunction(() => !document.querySelector('.page-wait'), undefined, { timeout: 60000 }).catch(() => {});
        if (view === 'pages') await page.screenshot({ path: join(out, `walk-${short(p.dir)}-pages-${name}.png`) });
      }
      // A picture: every view marks the current area's box; a whole-file card has no box, so only the count.
      for (const view of p.pictures ?? []) {
        report(`${name}, ${p.label}, ${view}`, await walkView(page, view, total, { strict: !p.wholeFile, pictureLike: true }), total, !p.wholeFile);
      }
      // An SVG's picture views: a step from one of them opens Source on the change (decision 154).
      for (const view of p.svgPictures ?? []) {
        await toFirst(page);
        await page.locator(`#tab-${view}`).click();
        await blurThenPress(page, 'n');
        await page.waitForFunction((w) => (document.querySelector('.stepper__where')?.textContent ?? '').startsWith(w), `Change 2 of ${total}`, { timeout: 5000 }).catch(() => {});
        await page.waitForFunction(() => document.querySelector('#view-panel .svg-source__line--current') !== null, undefined, { timeout: 5000 }).catch(() => {});
        const s = await state(page, 'source', false);
        const active = await page.locator('[role="tab"][aria-selected="true"]').textContent();
        check(s.step.startsWith(`Change 2 of ${total}`) && active.trim() === 'Source' && s.marked > 0 && s.onScreen,
          `${name}, ${p.label}, from ${view}: N opens Source on the change ("${s.step}", ${active.trim()}, ${s.marked} marked, on screen ${s.onScreen})`);
      }
      // The picture of a PDF page is drawn after a tab change: the screenshot waits for it.
      await page.waitForFunction(() => !document.querySelector('.page-wait'), undefined, { timeout: 60000 }).catch(() => {});
      await page.screenshot({ path: join(out, `walk-${short(p.dir)}-${name}.png`) });
      await end(run, `${name}, ${p.label}`, mode);
    }

    // ---- The ROADMAP "done when": no switch hides a real change by accident ----
    // With its switch on, each pair keeps exactly its answer-key changes, and the hidden line names the
    // switch and what it hid. img-35: the edit is found at the default; only the slider at Low hides it,
    // and the hidden line says so.
    for (const [dir, label] of [['text-10-spacing-and-real-edit', 'Ignore spacing'], ['text-12-capitals-and-real-edit', 'Ignore capitals'], ['text-13-punctuation-between-digits', 'Ignore punctuation']]) {
      if (only && !dir.startsWith(only)) continue;
      const expected = JSON.parse(readFileSync(join(pairs, dir, 'expected.json'), 'utf8'));
      const run = await open(browser, dir, ['old.txt', 'new.txt'], mode);
      const { page } = run;
      const before = await totalOf(page);
      await page.locator('.ignore__switch', { hasText: label }).locator('input').click();
      await page.waitForFunction((l) => Array.from(document.querySelectorAll('.ignore__switch')).some((s) => s.textContent === l && s.querySelector('input').checked), label, { timeout: 120000 });
      const listed = await page.$$eval('.changes__list [data-change]', (els) => els.map((e) => `${e.querySelector('.change__label').textContent} @ ${e.querySelector('.change__where').textContent}`));
      const want = expected.changes.map((c) => `${c.label} @ ${c.location}`);
      check(JSON.stringify(listed) === JSON.stringify(want), `${name}, ${short(dir)}, ${label} on: the list is ${JSON.stringify(listed)} (answer key ${JSON.stringify(want)})`);
      const line = await page.locator('.ignore__hidden').first().textContent();
      const hidden = before - listed.length;
      check(line?.startsWith(`${hidden} change${hidden === 1 ? '' : 's'} hidden by ${label}`), `${name}, ${short(dir)}: the hidden line says "${line}"`);
      await page.locator('.ignore').scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(out, `done-${short(dir)}-${name}.png`) });
      await end(run, `${name}, ${short(dir)}`, mode);
    }
    if (!only || 'img-35'.startsWith(only)) {
      const run = await open(browser, 'img-35-noise-and-small-edit', ['old.jpg', 'new.jpg'], mode);
      const { page } = run;
      const slider = page.getByRole('slider', { name: 'Sensitivity' });
      await slider.waitFor({ timeout: 60000 });
      const atDefault = await page.$$eval('.changes__list [data-change] .change__label', (els) => els.map((e) => e.textContent));
      check(JSON.stringify(atDefault) === '["Area changed"]' && await page.locator('.sensitivity__hidden').count() === 0,
        `${name}, img-35: at the default the list is ${JSON.stringify(atDefault)} and there is no hidden line`);
      await page.screenshot({ path: join(out, `done-img-35-default-${name}.png`) });
      await slider.focus();
      await page.keyboard.press('Home');
      await page.waitForFunction(() => document.querySelector('.sensitivity__hidden') !== null, undefined, { timeout: 60000 });
      const line = await page.locator('.sensitivity__hidden').textContent();
      check(line?.startsWith('1 change hidden at this sensitivity') && await page.locator('.changes__list [data-change]').count() === 0,
        `${name}, img-35, slider at Low: the hidden line says "${line}" and the list is empty`);
      await page.locator('.sensitivity__hidden').scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(out, `done-img-35-low-${name}.png`) });
      await end(run, `${name}, img-35`, mode);
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE WALK CHECK FAILED' : 'Every change is walked end to end, in every view, on a desktop and a phone.');
process.exit(failed ? 1 : 0);
