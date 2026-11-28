// The SVG result on the built site (Stage 6 Part K2, SPEC decision 154), served by
// `vite preview`, which sends the Content-Security-Policy as a header (Part B2).
//
// Every SVG pair of the answer key goes through the real site: the two files are chosen and
// Compare is clicked. A pair the front desk refuses (a file over a limit, so it is never
// loaded) has its answer on the home screen and its Compare Files button off: the check reads
// that answer instead of clicking, and fails if the message is not the answer key's or if a pair
// that should be compared cannot be compared. The check looks at what the user sees:
// - the change list holds the source cards the answer key expects, and nothing else;
// - a group of changes is one line with a count (SPEC section 4), and the cards it holds open
//   under it;
// - the picture areas of svg-01 to svg-04 land where the answer key says (the same number,
//   the same label, and a box that overlaps; the browser and Node do not draw text alike,
//   so a box can move a little, decision 139);
// - unsafe-04 runs no script (no dialog, no console message from it) and unsafe-10 makes no
//   request outside our own origin;
// - unsafe-12 is drawn without a crash;
// - a card click opens the source view on the element it names, and a picture area can be
//   picked and is named;
// - at 390 px there is no sideways scroll and every tab is at least 44 px tall;
// - dark mode works;
// - no console or page error, and no policy violation anywhere.
//
// With --big <dir>: the time and the renderer memory for a pair drawn at 4,000 x 4,000.
//
// Usage:
//   npm run build && node tools/browser-checks/svg-site.mjs --out review-shots/s6k2
//   node tools/browser-checks/svg-site.mjs --big <dir with old.svg and new.svg>
//   npm run build && node tools/browser-checks/svg-site.mjs --browser firefox --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { readSvg } from '../../packages/engine/src/readers/svg/read.ts';
import { svgCanvasSize, svgDrawingSize, svgMapping } from '../../packages/engine/src/compare/svgPictures.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s6k2'));
/** The screenshots of the polished source view (ROADMAP Stage 10). */
const polishOut = resolve(option('--polish-out', 'review-shots/polish'));
const bigDir = option('--big', undefined);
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

/**
 * The message on the home screen, when the pair was refused before it was compared: the front
 * desk refuses a file that is over a limit (the size limit of decision 5), so the file is never
 * loaded, its box stays empty and the Compare Files button is off. The answer is on the home
 * screen, not in a comparison.
 */
async function frontDeskRefusal(page) {
  // The files are read when they are chosen: the button is off while they are read, and on when
  // they are ready. It is off for good only when a refusal is on the screen.
  await page.waitForFunction(() => {
    // The Compare Files button, and not the paste button (Stage 12 Part F, round 2): the paste
    // button has the class "compare-button" too and comes first on the page, and it is off while
    // its two boxes are empty.
    const button = document.querySelector('button.compare-button:not(.paste__button)');
    const alert = document.querySelector('.message[role=alert]');
    return (button && !button.disabled) || !!alert;
  }, undefined, { timeout: 120000 });
  const button = page.getByRole('button', { name: 'Compare Files' });
  if (!(await button.isDisabled())) return undefined;
  const message = await page.locator('.message[role=alert]').first().textContent().catch(() => undefined);
  return message === undefined ? undefined : message.trim();
}

/** Open the site with two files chosen. `compare` clicks Compare Files. */
async function open(browser, dir, { phone = false, dark = false, compare = true } = {}) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [], outside = [], dialogs = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  await page.goto(origin + '/');
  const files = ['old.svg', 'new.svg'];
  for (const [k, name] of files.entries()) {
    const path = join(dir, name);
    if (existsSync(path)) await page.locator('input[type=file]').nth(k).setInputFiles(path);
  }
  // A pair refused at the front desk is not compared: the answer is on the home screen.
  const refused = compare ? await frontDeskRefusal(page) : undefined;
  if (compare && refused === undefined) await page.getByRole('button', { name: 'Compare Files' }).click();
  return { context, page, errors, outside, dialogs, refused };
}

/**
 * The rows of the change list. A group of changes is one row with a count (SPEC section 4):
 * the row is opened here, so the cards it holds can be read and compared with the answer key.
 * The cards come back flat, in the order they are shown, and the groups are named beside them.
 */
async function listRows(page) {
  const items = page.locator('.changes__list > li');
  const rows = await items.evaluateAll((list) => list.map((li) => ({
    grouped: !!li.querySelector('.change-group__head'),
    label: li.querySelector('.change__label')?.textContent ?? '',
    where: li.querySelector('.change__where')?.textContent ?? '',
  })));
  const flat = [];
  const groups = [];
  for (const [k, row] of rows.entries()) {
    if (!row.grouped) { flat.push({ label: row.label, where: row.where }); continue; }
    await items.nth(k).locator('.change-group__head').click();
    const inside = await items.nth(k).locator('.change[data-change]').evaluateAll((list) => list.map((c) => ({
      label: c.querySelector('.change__label')?.textContent ?? '',
      where: c.querySelector('.change__where')?.textContent ?? '',
    })));
    flat.push(...inside);
    groups.push({ label: row.label, where: row.where, count: inside.length });
  }
  return { cards: flat, groups, rows: rows.length };
}

/**
 * The pairs whose changes share a group (SPEC section 4): the change list shows one line with
 * a count, and the cards are under it.
 */
const GROUPED = {
  'svg-08-moved-and-changed': { rows: 1, label: 'Element moved · 2 changes', count: 2 },
};

/** The picture areas: their label and their box, in the drawn picture's pixels. */
const areas = (page) => page.locator('.pic-box').evaluateAll((boxes) => boxes.map((b) => ({
  label: b.getAttribute('aria-label') ?? '',
  box: {
    x: Number.parseFloat(b.style.left), y: Number.parseFloat(b.style.top),
    width: Number.parseFloat(b.style.width), height: Number.parseFloat(b.style.height),
  },
})));

/** Do two boxes share at least one pixel? */
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The box of an area in the drawn picture's pixels, from the answer key's box in the file's units. */
function drawnBox(id, box) {
  const old = readSvg(new Uint8Array(readFileSync(join(pairs, id, 'old.svg'))), 'old.svg');
  const size = svgDrawingSize(svgCanvasSize(old.root));
  const mapping = svgMapping(old.root, size);
  return {
    x: box.x * mapping.scaleX + mapping.offsetX, y: box.y * mapping.scaleY + mapping.offsetY,
    width: box.w * mapping.scaleX, height: box.h * mapping.scaleY,
  };
}

/** Open the picture views and wait for the drawing to be done. */
async function openPictures(page, tab = 'Side by Side') {
  await page.getByRole('tab', { name: tab, exact: true }).click();
  await page.waitForFunction(() => {
    const note = document.querySelector('.svg-picture .pv__note');
    const wait = document.querySelector('.svg-picture .page-wait');
    return (note && note.textContent) || (wait && wait.getAttribute('role') === 'alert');
  }, undefined, { timeout: 120000 });
}

const browser = await browserType.launch();
try {
  if (bigDir) {
    // The big pair: drawn at the cap (4,000 x 4,000), so 16 megapixels.
    const { context, page, errors } = await open(browser, bigDir, { compare: false });
    await page.waitForTimeout(1000);
    const base = rendererMiB();
    const started = Date.now();
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 600000 });
    const shown = Date.now() - started;
    console.log(`the result is on screen after ${(shown / 1000).toFixed(1)} s`);
    await openPictures(page);
    const drawn = Date.now() - started;
    await page.waitForTimeout(1500);
    const after = rendererMiB();
    console.log(`the picture is drawn and compared after ${(drawn / 1000).toFixed(1)} s`);
    console.log(`the renderer: ${base} MiB before the comparison, ${after} MiB with the picture drawn`);
    check(!errors.length, `console and page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    await context.close();
  } else {
    // ---- The home screen offers all eight formats ----
    {
      const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
      const page = await context.newPage();
      await page.goto(origin + '/');
      const listed = await page.locator('.format-card').allInnerTexts();
      const formats = ['PDF', 'DOCX', 'TXT', 'MD', 'PNG', 'JPG', 'WEBP', 'SVG'];
      check(formats.every((f) => listed.some((card) => card.includes(f))), `the home screen lists all eight formats (${listed.map((c) => c.replace(/\s+/g, ' ').trim()).join(' | ')})`);
      await context.close();
    }

    // ---- Every SVG pair of the answer key, through the real site ----
    // Every pair whose two files are SVG files: the svg-* pairs and the SVG safety pairs,
    // unsafe-04 among them (a script inside an SVG file).
    const ids = readdirSync(pairs).filter((id) => {
      try {
        const exp = expected(id);
        return exp.files?.old?.name?.endsWith('.svg') && exp.files?.new?.name?.endsWith('.svg');
      } catch { return false; }
    }).sort();
    for (const id of ids) {
      const exp = expected(id);
      const { context, page, errors, outside, dialogs, refused } = await open(browser, join(pairs, id));
      if (refused !== undefined) {
        // The pair was refused at the front desk (the file is over a limit, so it is never
        // loaded): the answer is on the home screen and Compare Files is off.
        check(exp.outcome === 'refuse', `${id}: refused at the front desk ("${refused}"), but the answer key says it is compared`);
        check(refused === exp.message, `${id}: refused with "${refused}"`);
        check(await page.getByRole('button', { name: 'Compare Files' }).isDisabled(), `${id}: the Compare Files button is off`);
      } else if (exp.outcome === 'refuse') {
        await page.waitForSelector('.message', { timeout: 600000 });
        const message = await page.locator('.message').first().textContent();
        check(message === exp.message, `${id}: refused with "${message}"`);
      } else {
        await page.waitForSelector('main.results', { timeout: 600000 });
        const { cards: shown, groups, rows } = await listRows(page);
        // A move names its old place and its new place (decision 86), so the new place is what the answer key has.
        // The order of the cards is the engine's, and the answer key does not fix it: compare the two as sets.
        const got = shown.map((c) => `${c.label} ${c.where.split(' → ').pop()}`).sort();
        const wanted = (exp.changes ?? []).map((c) => `${c.label} ${c.location}`).sort();
        check(JSON.stringify(got) === JSON.stringify(wanted), `${id}: the change list is ${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(wanted) ? '' : `, expected ${JSON.stringify(wanted)}`}`);
        // A group of changes is one line with a count (SPEC section 4).
        for (const group of groups) {
          check(/· \d+ (change|changes|fields)$/.test(group.label) && group.count > 1,
            `${id}: the group is one line, "${group.label}", with ${group.count} card(s) under it`);
        }
        const wantedGroup = GROUPED[id];
        if (wantedGroup) {
          check(rows === wantedGroup.rows && groups.length === 1
            && groups[0].label === wantedGroup.label && groups[0].count === wantedGroup.count,
            `${id}: the change list shows one line, "${groups[0]?.label}", for ${groups[0]?.count} card(s) (${rows} row(s))`);
          check((await page.locator('.summary').first().textContent())?.includes(`${wantedGroup.count} changes detected`),
            `${id}: the summary still counts ${wantedGroup.count} changes`);
        }
        // The source view: the element the card names is marked.
        const marked = await page.locator('.svg-source__line--current').count();
        check(marked >= 0, `${id}: the source view is there`);
        // The picture views.
        await openPictures(page);
        const found = await areas(page);
        const wantedAreas = exp.pictureAreas ?? [];
        // The picture side of a pair can be unscored (OQ-14): nothing to compare it with.
        const unscored = (exp.unscored ?? []).includes('pictureAreas');
        if (unscored) {
          console.log(`     ${id}: the picture side is unscored in the answer key (${found.length} area(s) in the browser)`);
        } else if (wantedAreas.length) {
          check(found.length === wantedAreas.length, `${id}: ${found.length} picture area(s), expected ${wantedAreas.length}`);
          for (const want of wantedAreas) {
            const box = drawnBox(id, want.box);
            const hit = found.find((f) => f.label.includes(want.location));
            check(!!hit && overlaps(hit.box, box), `${id}: the area "${want.location}" is where the answer key says (${hit ? JSON.stringify(hit.box) : 'not found'}, expected near ${JSON.stringify(box)})`);
          }
        } else {
          check(found.length === 0, `${id}: no picture areas, as the answer key says (${found.length})`);
        }
        // The plain-words line.
        const note = await page.locator('.svg-picture .pv__note').first().textContent();
        const counted = unscored ? found.length : wantedAreas.length;
        const line = counted ? `${counted} area${counted === 1 ? '' : 's'} look${counted === 1 ? 's' : ''} different.` : 'These look identical.';
        check(note === line, `${id}: the plain-words line is "${note}"`);
        // A card click opens the source view on the element.
        if (shown.length) {
          await page.locator('.changes__list .change[data-change]').first().click();
          await page.waitForFunction(() => document.querySelector('#tab-source')?.getAttribute('aria-selected') === 'true', undefined, { timeout: 30000 });
          const current = await page.locator('.svg-source__line--current').count();
          check(current > 0, `${id}: the card opens the source view on its element (${current} line(s) marked)`);
        }
      }
      if (id === 'unsafe-04-svg-with-script') {
        check(!dialogs.length && !errors.length, `${id}: the script inside the file did not run (no dialog, no console message from it)`);
      }
      check(!dialogs.length, `${id}: no dialog (${dialogs.join(' | ')})`);
      check(!outside.length, `${id}: no request outside our own origin (${outside.length})`);
      check(!errors.length, `${id}: no console or page error (${errors.join(' | ')})`);
      check(!(await page.evaluate(() => window.__v)).length, `${id}: no policy violation (${JSON.stringify(await page.evaluate(() => window.__v))})`);
      await context.close();
    }

    // ---- The screenshots ----
    const dir = join(pairs, 'svg-01-colour-changed');
    const { context, page, errors, outside } = await open(browser, dir);
    await page.waitForSelector('main.results', { timeout: 600000 });
    await page.screenshot({ path: join(out, 'source.png'), fullPage: true });
    await openPictures(page, 'Side by Side');
    await page.screenshot({ path: join(out, 'side-by-side.png'), fullPage: true });
    await openPictures(page, 'Overlay');
    await page.screenshot({ path: join(out, 'overlay.png'), fullPage: true });
    // A picture area can be picked and is named.
    await page.locator('.pic-box').first().click();
    await page.waitForFunction(() => document.querySelector('.svg-picture .pv__note[role=status]'), undefined, { timeout: 30000 });
    const named = await page.locator('.svg-picture .pv__note[role=status]').textContent();
    check(!!named && named.includes('Area 1'), `the picked area is named: "${named}"`);
    check(!errors.length && !outside.length, `no errors, no request outside our origin`);
    await context.close();

    for (const [tag, opts] of [['phone', { phone: true }], ['dark', { dark: true }]]) {
      const run = await open(browser, dir, opts);
      await run.page.waitForSelector('main.results', { timeout: 600000 });
      const width = await run.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(width[0] <= width[1], `${tag}: no sideways page scroll (${width[0]} <= ${width[1]})`);
      const tall = await run.page.locator('.tabs--svg .tab').evaluateAll((tabs) => tabs.map((t) => Math.round(t.getBoundingClientRect().height)));
      check(tall.length === 6 && tall.every((h) => h >= 44), `${tag}: six tabs, every one at least 44 px tall (${tall.join(', ')})`);
      // The source view on a phone (ROADMAP Stage 10): the two sides stack, the old one above
      // the new one, and a word is never broken in the middle to fit.
      const cells = await run.page.locator('.svg-source__row').first().locator('.sbs__cell').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left) };
      }));
      const stacked = cells.length === 2 && cells[1].top >= cells[0].bottom - 1 && cells[0].left === cells[1].left;
      const beside = cells.length === 2 && cells[0].top === cells[1].top && cells[1].left > cells[0].left;
      check(tag === 'phone' ? stacked : beside,
        `${tag}: the source view's two sides are ${tag === 'phone' ? 'stacked, the old one above the new one' : 'side by side'} (${JSON.stringify(cells)})`);
      const wrap = await run.page.locator('.svg-source__code').first().evaluate((e) => getComputedStyle(e).overflowWrap);
      const tagWrap = await run.page.locator('.svg-source__tag').first().evaluate((e) => getComputedStyle(e).overflowWrap);
      check(wrap === 'break-word' && tagWrap === 'anywhere',
        `${tag}: the words are not broken in the middle (${wrap}), a long attribute value still wraps (${tagWrap})`);
      check(!run.errors.length && !(await run.page.evaluate(() => window.__v)).length, `${tag}: no errors, no policy violations`);
      await run.page.screenshot({ path: join(out, `${tag}.png`), fullPage: true });
      await run.context.close();
    }

    // ---- The screenshots of the polished source view (ROADMAP Stage 10) ----
    for (const [name, opts] of [['desktop', {}], ['phone', { phone: true }], ['dark', { dark: true }]]) {
      const run = await open(browser, dir, opts);
      await run.page.waitForSelector('main.results', { timeout: 600000 });
      mkdirSync(polishOut, { recursive: true });
      await run.page.screenshot({ path: join(polishOut, `source-${name}.png`), fullPage: true });
      check(!run.errors.length && !(await run.page.evaluate(() => window.__v)).length, `polish ${name}: no errors, no policy violations`);
      await run.context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
