// The Ignore switches on the built site (Stage 8 Part D2, SPEC decision 172), served by
// `vite preview`, which sends the Content-Security-Policy as a header.
//
// Four pairs go through the real site, the two files are chosen and Compare Files is clicked:
// - text-10: Ignore spacing hides nine of the ten changes, the hidden line names the switch and
//   its count, and "Show them" brings the ten changes back;
// - text-12: the same with Ignore capitals;
// - svg-01: an SVG result has only the two text switches (no Ignore spacing);
// - img-35: the image slider at Low hides the one change, the hidden line says so, and "Show
//   them" puts the slider back to the default.
//
// While a comparison again runs, the progress line names what was asked for; the check watches
// the page for it, so the line is proved in the real site and not only in a screen test.
//
// Every pair is checked on a desktop (1400 px) and on a phone (390 px), in light and in dark.
// The check looks at the policy header, at the requests that leave the origin, at the console
// and the page errors, and at the sideways scroll on the phone.
//
// Usage:
//   npm run build && node tools/browser-checks/switches.mjs --out review-shots/s8d2
//   npm run build && node tools/browser-checks/switches.mjs --browser firefox --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s8d2'));
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };

/** The screen sizes and colour schemes the check runs in. */
const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 }, dark: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, dark: false },
  { name: 'dark', viewport: { width: 1400, height: 1000 }, dark: true },
  { name: 'phone-dark', viewport: { width: 390, height: 844 }, dark: true },
];

/**
 * The site with two files chosen and Compare Files clicked. The page watches itself for the
 * progress line of a comparison again, so the check can see it even when it is there for a
 * moment.
 */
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
    window.__pending = [];
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          const line = node.classList?.contains('ignore__pending') ? node : node.querySelector?.('.ignore__pending');
          if (line) window.__pending.push(line.textContent);
        }
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(origin + '/');
  for (const [k, name] of files.entries()) {
    await page.locator('input[type=file]').nth(k).setInputFiles(join(dir, name));
  }
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results', { timeout: 600000 });
  return { context, page, errors, outside, policy: () => policy };
}

/** The summary line of the result on screen. */
const summary = (page) => page.locator('.summary').first().textContent();
/** The names of the switches on screen, in the order they are shown. */
const switchNames = (page) => page.locator('.ignore__switch span').allInnerTexts();
/** The hidden line under the Ignore row. */
const hiddenLine = (page) => page.locator('.ignore__hidden').first().textContent();

/** The progress lines the page showed while a comparison again ran. */
const pendingLines = (page) => page.evaluate(() => window.__pending ?? []);

/**
 * A pair big enough for its comparison again to take long enough to be cancelled in the browser:
 * 3,000 paragraphs, every tenth one with a spacing change, and one of them with a real word change.
 * The first comparison finds 300 changes; with Ignore spacing on, one.
 */
function slowPair() {
  const dir = mkdtempSync(join(tmpdir(), 'diffdoc-switches-'));
  const lines = [];
  for (let k = 0; k < 3000; k++) lines.push(`Line ${k} of the document says something about the weather and the time.`);
  const oldText = lines.join('\n\n') + '\n';
  const newText = lines.map((line, k) => (k === 1500 ? ` ${line.replace('weather', 'climate')}` : (k % 10 === 0 ? ` ${line}` : line))).join('\n\n') + '\n';
  writeFileSync(join(dir, 'old.txt'), oldText);
  writeFileSync(join(dir, 'new.txt'), newText);
  return dir;
}

const browser = await browserType.launch();
try {
  for (const mode of MODES) {
    const name = mode.name;

    // ---- text-10: Ignore spacing ----
    {
      const run = await open(browser, join(pairs, 'text-10-spacing-and-real-edit'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(await summary(page) === '10 changes detected · 0 added · 0 removed · 10 modified',
        `${name}, text-10: the summary is "${await summary(page)}"`);
      check(JSON.stringify(await switchNames(page)) === JSON.stringify(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']),
        `${name}, text-10: the switches are ${JSON.stringify(await switchNames(page))}`);

      await page.getByRole('checkbox', { name: 'Ignore spacing' }).click();
      await page.waitForFunction(() => document.querySelector('.summary')?.textContent?.startsWith('1 change detected'), undefined, { timeout: 60000 });
      check(await summary(page) === '1 change detected · 0 added · 0 removed · 1 modified',
        `${name}, text-10, Ignore spacing on: the summary is "${await summary(page)}"`);
      check(await hiddenLine(page) === '9 changes hidden by Ignore spacing · Show them',
        `${name}, text-10, Ignore spacing on: the hidden line is "${await hiddenLine(page)}"`);
      // The progress line named what was asked, while the comparison again ran.
      const lines = await pendingLines(page);
      check(lines.some((l) => l.includes('Comparing again with Ignore spacing on…')),
        `${name}, text-10: the progress line named what was asked (${JSON.stringify(lines)})`);
      check(await page.getByRole('button', { name: 'Show them' }).isVisible(), `${name}, text-10: "Show them" is there`);

      await page.getByRole('button', { name: 'Show them' }).click();
      await page.waitForFunction(() => document.querySelector('.summary')?.textContent?.startsWith('10 changes detected'), undefined, { timeout: 60000 });
      check(await summary(page) === '10 changes detected · 0 added · 0 removed · 10 modified',
        `${name}, text-10, "Show them": the ten changes are back ("${await summary(page)}")`);
      check(await page.locator('.ignore__hidden').count() === 0, `${name}, text-10, "Show them": the hidden line is gone`);
      check(await page.getByRole('checkbox', { name: 'Ignore spacing' }).isChecked() === false,
        `${name}, text-10, "Show them": the switch is off again`);
      await page.screenshot({ path: join(out, `text-10-${name}.png`), fullPage: true });
      check(!run.errors.length && !run.outside.length, `${name}, text-10: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
      await run.context.close();
    }

    // ---- text-12: Ignore capitals ----
    {
      const run = await open(browser, join(pairs, 'text-12-capitals-and-real-edit'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(await summary(page) === '10 changes detected · 0 added · 0 removed · 10 modified',
        `${name}, text-12: the summary is "${await summary(page)}"`);
      await page.getByRole('checkbox', { name: 'Ignore capitals' }).click();
      await page.waitForFunction(() => document.querySelector('.summary')?.textContent?.startsWith('1 change detected'), undefined, { timeout: 60000 });
      check(await summary(page) === '1 change detected · 0 added · 0 removed · 1 modified',
        `${name}, text-12, Ignore capitals on: the summary is "${await summary(page)}"`);
      check(await hiddenLine(page) === '9 changes hidden by Ignore capitals · Show them',
        `${name}, text-12, Ignore capitals on: the hidden line is "${await hiddenLine(page)}"`);
      const lines = await pendingLines(page);
      check(lines.some((l) => l.includes('Comparing again with Ignore capitals on…')),
        `${name}, text-12: the progress line named what was asked (${JSON.stringify(lines)})`);
      await page.getByRole('button', { name: 'Show them' }).click();
      await page.waitForFunction(() => document.querySelector('.summary')?.textContent?.startsWith('10 changes detected'), undefined, { timeout: 60000 });
      check(await summary(page) === '10 changes detected · 0 added · 0 removed · 10 modified',
        `${name}, text-12, "Show them": the ten changes are back ("${await summary(page)}")`);
      check(await page.locator('.ignore__hidden').count() === 0, `${name}, text-12, "Show them": the hidden line is gone`);
      await page.screenshot({ path: join(out, `text-12-${name}.png`), fullPage: true });
      check(!run.errors.length && !run.outside.length, `${name}, text-12: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
      await run.context.close();
    }

    // ---- text-04: a switch that hides every change ----
    {
      const run = await open(browser, join(pairs, 'text-04-spacing-only'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(await summary(page) === '3 changes detected · 0 added · 0 removed · 3 modified',
        `${name}, text-04: the summary is "${await summary(page)}"`);
      await page.getByRole('checkbox', { name: 'Ignore spacing' }).click();
      await page.waitForFunction(() => document.querySelector('.changes__list') === null, undefined, { timeout: 60000 });
      check(await hiddenLine(page) === '3 changes hidden by Ignore spacing · Show them',
        `${name}, text-04, Ignore spacing on: the hidden line is "${await hiddenLine(page)}"`);
      // The list is empty because the switch hid the changes: the screen does not say there are no
      // differences.
      const empty = await page.locator('.changes__nothing').textContent();
      check(empty?.trim() === 'No changes shown with these switches on.', `${name}, text-04, Ignore spacing on: the list says "${empty?.trim()}"`);
      check(await page.locator('.changes__nothing .nothing__icon').count() === 0, `${name}, text-04, Ignore spacing on: there is no tick`);
      check(await page.locator('.changes__nothing').filter({ hasText: 'No differences found.' }).count() === 0,
        `${name}, text-04, Ignore spacing on: it does not say there are no differences`);
      await page.screenshot({ path: join(out, `text-04-${name}.png`), fullPage: true });
      check(!run.errors.length && !run.outside.length, `${name}, text-04: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
      await run.context.close();
    }

    // ---- svg-01: only the two text switches ----
    {
      const run = await open(browser, join(pairs, 'svg-01-colour-changed'), ['old.svg', 'new.svg'], mode);
      const { page } = run;
      const names = await switchNames(page);
      check(JSON.stringify(names) === JSON.stringify(['Ignore capitals', 'Ignore punctuation']),
        `${name}, svg-01: the switches are ${JSON.stringify(names)} (no Ignore spacing)`);
      check(await page.getByRole('checkbox', { name: 'Ignore spacing' }).count() === 0,
        `${name}, svg-01: there is no Ignore spacing switch`);
      check(await summary(page) === '1 change detected · 0 added · 0 removed · 1 modified',
        `${name}, svg-01: the summary is "${await summary(page)}"`);
      await page.screenshot({ path: join(out, `svg-01-${name}.png`), fullPage: true });
      check(!run.errors.length && !run.outside.length, `${name}, svg-01: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
      await run.context.close();
    }

    // ---- img-35: the slider's hidden line ----
    {
      const run = await open(browser, join(pairs, 'img-35-noise-and-small-edit'), ['old.jpg', 'new.jpg'], mode);
      const { page } = run;
      const slider = page.getByRole('slider', { name: 'Sensitivity' });
      await slider.waitFor({ timeout: 60000 });
      check(await summary(page) === '1 change detected · 0 added · 0 removed · 1 modified',
        `${name}, img-35: the summary is "${await summary(page)}"`);
      check(await page.locator('.sensitivity__hidden').count() === 0, `${name}, img-35: at the default there is no hidden line`);

      // Low: the cut-off hides the one change, and the hidden line says so.
      await slider.focus();
      await page.keyboard.press('Home');
      await page.waitForFunction(() => document.querySelector('.sensitivity__hidden') !== null, undefined, { timeout: 60000 });
      const line = await page.locator('.sensitivity__hidden').textContent();
      check(line?.startsWith('1 change hidden at this sensitivity'), `${name}, img-35, slider at Low: the hidden line is "${line}"`);
      check(await page.locator('.changes__list [data-change]').count() === 0, `${name}, img-35, slider at Low: no change is shown`);
      // The list is empty because the change is hidden: the screen does not say there are no differences.
      const empty = await page.locator('.changes__nothing').textContent();
      check(empty?.trim() === 'No changes shown at this sensitivity.', `${name}, img-35, slider at Low: the list says "${empty?.trim()}"`);
      check(await page.locator('.changes__nothing .nothing__icon').count() === 0, `${name}, img-35, slider at Low: there is no tick`);
      check(await page.locator('.changes__nothing').filter({ hasText: 'No differences found.' }).count() === 0, `${name}, img-35, slider at Low: it does not say there are no differences`);
      await page.screenshot({ path: join(out, `img-35-${name}.png`), fullPage: true });

      // "Show them" puts the slider back to the default, and the change is back.
      await page.locator('.sensitivity__hidden button').click();
      await page.waitForFunction(() => document.querySelector('.sensitivity__hidden') === null, undefined, { timeout: 60000 });
      check(await slider.inputValue() === '84', `${name}, img-35, "Show them": the slider is back at the default (${await slider.inputValue()})`);
      check(await page.locator('.changes__list [data-change]').count() === 1, `${name}, img-35, "Show them": the change is back`);
      check(!run.errors.length && !run.outside.length, `${name}, img-35: no console or page error, no request outside our origin${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}${run.outside.length ? `: ${run.outside.join(', ')}` : ''}`);
      await run.context.close();
    }

    // ---- the page itself: the policy, the origin, the sideways scroll ----
    {
      const run = await open(browser, join(pairs, 'text-10-spacing-and-real-edit'), ['old.txt', 'new.txt'], mode);
      const { page } = run;
      check(run.policy() !== null && run.policy().includes("default-src 'self'"), `${name}: the page came with the Content-Security-Policy header`);
      const width = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(width[0] <= width[1], `${name}: no sideways page scroll (${width[0]} <= ${width[1]})`);
      const violations = await page.evaluate(() => window.__violations ?? []);
      check(!violations.length, `${name}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
      check(!run.errors.length && !run.outside.length, `${name}: no console or page error, no request outside our origin`);
      await run.context.close();
    }
  }

  // ---- Cancel of a comparison again, on a pair big enough to be cancelled ----
  {
    const run = await open(browser, slowPair(), ['old.txt', 'new.txt'], MODES[0]);
    const { page } = run;
    const first = await summary(page);
    check(first?.startsWith('300 changes detected'), `cancel: the first comparison found ${first}`);

    // The comparison again runs: the line names what was asked, and Cancel stops it.
    await page.getByRole('checkbox', { name: 'Ignore spacing' }).click();
    await page.waitForSelector('.ignore__pending', { timeout: 30000 });
    // The screenshot and the click happen together, and the click is a mouse click at the button's
    // place. The progress line is on screen for about half a second (it ends when the comparison
    // again ends), and a whole-page screenshot in Firefox takes longer than that on its own, so a
    // screenshot first and a click after it would find the button gone. The button's place is read
    // with one evaluation, not with Playwright's own wait for the element to be stable, because
    // the progress line is redrawn while the comparison runs and the button is never still.
    // Nothing is weakened: the same button is clicked, at the same place, while the line is up.
    const place = await page.evaluate(() => {
      const r = document.querySelector('.ignore__pending button').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    await Promise.all([
      page.screenshot({ path: join(out, 'comparing-again-desktop.png') }),
      page.mouse.click(place.x + place.width / 2, place.y + place.height / 2),
    ]);
    await page.waitForFunction(() => document.querySelector('.ignore__pending') === null, undefined, { timeout: 30000 });
    check(await summary(page) === first, `cancel: the result on screen is the old one ("${await summary(page)}")`);
    check(await page.getByRole('checkbox', { name: 'Ignore spacing' }).isChecked() === false,
      'cancel: the switch is as the result on screen, so it is off');
    check(await page.locator('.ignore__hidden').count() === 0, 'cancel: there is no hidden line');
    const lines = await pendingLines(page);
    check(lines.some((l) => l.includes('Comparing again with Ignore spacing on…')), `cancel: the progress line named what was asked (${JSON.stringify(lines)})`);
    await page.screenshot({ path: join(out, 'cancel-desktop.png') });

    // The files the worker kept are still there: the switch works again.
    await page.getByRole('checkbox', { name: 'Ignore spacing' }).click();
    await page.waitForFunction(() => document.querySelector('.summary')?.textContent?.startsWith('1 change detected'), undefined, { timeout: 60000 });
    check(await summary(page) === '1 change detected · 0 added · 0 removed · 1 modified',
      `cancel: the switch works again ("${await summary(page)}")`);
    check(await page.getByRole('checkbox', { name: 'Ignore spacing' }).isChecked() === true,
      'cancel: the switch is on, as the new result');
    check(!run.errors.length && !run.outside.length, 'cancel: no console or page error, no request outside our origin');
    await run.context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? '\nTHE SWITCHES CHECK FAILED' : '\nThe switches, the hidden lines and the slider’s hidden line are right, on every screen and in both colours.');
process.exit(failed ? 1 : 0);
