// The names and the colours (Stage 11 Part F, SPEC decision 201): axe-core on the built site, on the
// home screen and on three result screens (a document, a picture and an SVG), in the light colour
// scheme and in the dark one.
//
// axe-core is a development dependency of the repository, never part of the built site: the check
// reads its file and gives it to the page before the page's own code runs (Playwright's own way of
// adding a script, which the site's Content-Security-Policy does not see).
//
// Every violation is printed: the rule, how serious it is, what the rule says, and which elements
// break it (the selector and the reason). Nothing is turned off to make the check pass.
//
// Usage:
//   npm run build && node tools/browser-checks/a11y.mjs --out review-shots/s11-f
//   npm run build && node tools/browser-checks/a11y.mjs --browser firefox --out review-shots/s11-f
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
const out = resolve(option('--out', 'review-shots/s11-f'));
const only = option('--only', '');
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
const AXE = readFileSync(fileURLToPath(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');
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
const COLOURS = ['light', 'dark'];

/**
 * Stage 13 Part F: the three new formats as screens (`--extra <dir>` holds an `odt/`, an `rtf/`
 * and a `doc/` folder, each with `old.<ext>` and `new.<ext>`). Without the option the check runs
 * exactly as it did before.
 */
const extra = option('--extra', '');
const EXTRA_SCREENS = extra ? [
  { name: 's13-odt', dir: 's13-odt', files: ['old.odt', 'new.odt'], root: extra },
  { name: 's13-rtf', dir: 's13-rtf', files: ['old.rtf', 'new.rtf'], root: extra },
  { name: 's13-doc', dir: 's13-doc', files: ['old.doc', 'new.doc'], root: extra },
] : [];

const SCREENS = [
  { name: 'home', dir: undefined, files: [] },
  // The home screen with the "Paste text instead" disclosure open (Stage 12 Part F): its labels,
  // its two text areas and its button are named and coloured like every other control.
  { name: 'home paste', dir: undefined, files: [], paste: true },
  // The home screen with the four cards of the "Supported formats" row open (Stage 12 Part G): the
  // card buttons, the group buttons and the list of an open group are named and coloured too.
  { name: 'home cards', dir: undefined, files: [], cards: true },
  { name: 'document', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'] },
  { name: 'picture', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'] },
  { name: 'svg', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'] },
  // Stage 13 Part F: a result of each new format (`--extra <dir>`).
  ...EXTRA_SCREENS,
];

async function open(browser, dir, files, mode, colour, paste, cards, root = pairs) {
  const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: colour });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(AXE);
  await page.goto(origin + '/');
  if (colour === 'dark') {
    // The site's own dark mode: the toggle in the top bar (the button's name follows the theme).
    const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
    if (!dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
  }
  if (paste) {
    // The "Paste text instead" disclosure (Stage 12 Part F), open. The two boxes hold a text, so
    // the button is on, as it is when the user has pasted something.
    await page.getByText('Paste text instead').click();
    await page.waitForSelector('#paste-old', { timeout: 60000 });
    await page.locator('#paste-old').fill('The old text of the pasted pair.');
    await page.locator('#paste-new').fill('The new text of the pasted pair.');
    await page.waitForTimeout(200);
  }
  if (cards) {
    // The four cards of the "Supported formats" row (Stage 12 Part G): the card button, the
    // group buttons and the list of an open group are on the screen, so axe sees them.
    await page.getByRole('button', { name: /^Text & Code/ }).click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Programming' }).click();
    await page.waitForTimeout(200);
  }
  if (dir) {
    for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(root, dir, name));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
    await page.waitForTimeout(500);
  }
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(300);
  return { context, page, errors };
}

/** axe-core's own answer: every rule it broke, and how. */
async function runAxe(page) {
  return page.evaluate(async () => {
    const result = await window.axe.run(document, { resultTypes: ['violations', 'incomplete'] });
    const of = (list) => list.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, tags: v.tags,
      nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 300), summary: (n.any[0]?.message ?? n.all[0]?.message ?? n.none[0]?.message ?? '').replace(/\s+/g, ' '), data: n.any[0]?.data ?? n.all[0]?.data ?? n.none[0]?.data })),
    }));
    return { violations: of(result.violations), incomplete: of(result.incomplete), passes: result.passes.length, version: window.axe.version };
  });
}

const browser = await browserType.launch();
try {
  for (const mode of MODES) {
    for (const colour of COLOURS) {
      for (const screen of SCREENS) {
        if (only && !screen.name.startsWith(only)) continue;
        const run = await open(browser, screen.dir, screen.files, mode, colour, screen.paste, screen.cards, screen.root ?? pairs);
        const { page } = run;
        const text = `${mode.name}, ${colour}, ${screen.name}`;
        const result = await runAxe(page);
        console.log(`\n--- ${text}: ${result.violations.length} violations, ${result.incomplete.length} to review, ${result.passes} rules passed (axe ${result.version}) ---`);
        for (const v of result.violations) {
          console.log(`  VIOLATION ${v.id} (${v.impact}): ${v.help}`);
          console.log(`    ${v.helpUrl}`);
          for (const n of v.nodes) console.log(`    - ${JSON.stringify(n.target)}: ${n.summary}\n      ${n.html}\n      ${JSON.stringify(n.data ?? {})}`);
        }
        for (const v of result.incomplete) {
          console.log(`  to review ${v.id} (${v.impact}): ${v.help}`);
          for (const n of v.nodes) console.log(`    - ${JSON.stringify(n.target)}: ${n.summary}`);
        }
        check(result.violations.length === 0, `${text}: axe-core finds no violation (${result.violations.length}: ${result.violations.map((v) => v.id).join(', ')})`);
        check(run.errors.length === 0, `${text}: no console or page error${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}`);
        await run.context.close();
      }
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE A11Y CHECK FAILED' : 'Every control has a name, every label is there, and every colour passes the contrast rule.');
process.exit(failed ? 1 : 0);
