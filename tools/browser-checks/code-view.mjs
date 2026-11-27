// The syntax colours of a code result (Stage 12 Part E2, the owner's answer of 2026-11-27).
//
// The check proves, in a real browser:
// - the colours are ON: a .tok-keyword element is on the screen (the token classes are the site's
//   own, in styles.css);
// - the change marks are still there: the red mark (a .del) and the green mark (an .ins);
// - the search's own blue mark works inside a coloured line (a mark.hit inside a token);
// - no element of the view has a style attribute set from HTML (the colours are class names);
// - the console has no error, the policy reports no violation and no request leaves our origin;
// - the highlighter is loaded ONLY when a code result is shown: the home page and a .txt result
//   fetch no highlighter chunk, and a code result fetches it from our own origin.
//
// The pair is a real .js file and a real .py file (Part E1's pair), made on demand by
// make-code-pair.mjs.
//
// Usage:
//   npm run build && node tools/browser-checks/code-view.mjs --out review-shots/s12-e2
//   npm run build && node tools/browser-checks/code-view.mjs --browser firefox --out review-shots/s12-e2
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
const out = resolve(option('--out', 'review-shots/s12-e2'));
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const made = fileURLToPath(new URL('./pairs/code/', import.meta.url));
const textPair = fileURLToPath(new URL('../../answer-key/pairs/text-01-words-edited/', import.meta.url));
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
const PAIRS = [
  { name: 'js', old: 'old.js', new: 'new.js', query: 'formatMoney' },
  { name: 'py', old: 'old.py', new: 'new.py', query: 'total_value' },
];

/** What the view holds: the token spans, the marks, the search's mark and the style attributes. */
const MEASURE = () => ({
  tokens: document.querySelectorAll('#view-panel [class*="tok-"]').length,
  keywords: document.querySelectorAll('#view-panel .tok-keyword').length,
  red: document.querySelectorAll('#view-panel .del').length,
  green: document.querySelectorAll('#view-panel .ins').length,
  hits: document.querySelectorAll('#view-panel mark.hit').length,
  hitsInTokens: document.querySelectorAll('#view-panel [class*="tok-"] mark.hit').length,
  styled: document.querySelectorAll('#view-panel [style]').length,
  scripts: document.querySelectorAll('#view-panel script').length,
});

const browser = await browserType.launch();
try {
  if (!existsSync(join(made, 'old.js'))) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, [fileURLToPath(new URL('./make-code-pair.mjs', import.meta.url))], { stdio: 'inherit' });
  }
  for (const mode of MODES) {
    for (const colour of ['light', 'dark']) {
      for (const pair of PAIRS) {
        const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: colour });
        const page = await context.newPage();
        const errors = [];
        const violations = [];
        const outside = [];
        const scripts = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        page.on('request', (r) => { if (!r.url().startsWith(origin)) outside.push(r.url()); if (r.url().endsWith('.js')) scripts.push(r.url()); });
        await page.addInitScript(() => {
          window.__violations = [];
          document.addEventListener('securitypolicyviolation', (e) => {
            window.__violations.push({ directive: e.violatedDirective, blocked: e.blockedURI });
          });
        });
        await page.goto(origin + '/');
        const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
        if ((colour === 'dark') !== dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
        await page.locator('input[type=file]').nth(0).setInputFiles(join(made, pair.old));
        await page.locator('input[type=file]').nth(1).setInputFiles(join(made, pair.new));
        await page.getByRole('button', { name: 'Compare Files' }).click();
        await page.waitForSelector('main.results', { timeout: 300000 });
        await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 300000 });
        // The highlighter's chunk is fetched when the code result is on the screen.
        await page.waitForSelector('#view-panel .tok-keyword', { timeout: 60000 });
        await page.waitForTimeout(400);
        const label = `${mode.name}, ${colour}, the .${pair.name} pair`;
        const before = await page.evaluate(MEASURE);
        check(before.keywords > 0, `${label}: the colours are on (${before.tokens} token spans, ${before.keywords} of them keywords)`);
        check(before.red > 0 && before.green > 0, `${label}: the change marks are there (${before.red} red, ${before.green} green)`);
        check(before.styled === 0, `${label}: no element of the view has a style attribute (${before.styled})`);
        check(before.scripts === 0, `${label}: the view holds no script element (${before.scripts})`);
        // The search's own blue mark, inside a coloured line.
        await page.locator('input[type=search]').fill(pair.query);
        await page.waitForTimeout(500);
        const after = await page.evaluate(MEASURE);
        check(after.hits > 0, `${label}: the search marks the places (${after.hits} marks for "${pair.query}")`);
        check(after.hitsInTokens > 0, `${label}: the search's mark is inside a coloured line (${after.hitsInTokens})`);
        // The violations and the errors are read BEFORE the screenshot: Playwright's own screenshot
        // helper puts a style element into the page, and WebKit (not real Safari) reports it
        // against the site's policy (Stage 11 Part E's finding). The site's own errors are the ones
        // that fail the check.
        const viol = await page.evaluate(() => window.__violations);
        const ownErrors = errors.filter((e) => !/Refused to apply a stylesheet/.test(e));
        const toolErrors = errors.filter((e) => /Refused to apply a stylesheet/.test(e));
        await page.screenshot({ path: join(out, `code-${pair.name}-${mode.name}-${colour}.png`) });
        check(viol.length === 0, `${label}: the policy reports no violation (${viol.length}${viol.length ? ': ' + JSON.stringify(viol) : ''})`);
        check(ownErrors.length === 0, `${label}: the console has no error (${ownErrors.length}${ownErrors.length ? ': ' + ownErrors.join(' | ') : ''})`);
        if (toolErrors.length) console.log(`  (${label}: ${toolErrors.length} error(s) of the screenshot helper's own, ignored as in the dark mode check)`);
        check(outside.length === 0, `${label}: no request leaves our origin (${outside.length}${outside.length ? ': ' + outside.join(' | ') : ''})`);
        const chunk = scripts.filter((u) => /codeHighlight[^/]*\.js$/.test(u));
        check(chunk.length > 0 && chunk.every((u) => u.startsWith(origin)), `${label}: the highlighter's chunk was fetched from our own origin (${chunk.length})`);
        await context.close();
      }
    }
  }

  // The forced-colours mode (Chromium's own): the syntax colours give way to the system's own
  // colours, and the focus rings stay (the forced-colours check proves the rings).
  if (BROWSER === 'chromium') {
    console.log('\n--- the forced-colours mode: the colours give way to the system\'s own ---');
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(origin + '/');
    await page.locator('input[type=file]').nth(0).setInputFiles(join(made, 'old.js'));
    await page.locator('input[type=file]').nth(1).setInputFiles(join(made, 'new.js'));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 300000 });
    await page.waitForSelector('#view-panel .tok-keyword', { timeout: 60000 });
    await page.waitForTimeout(400);
    const colours = await page.evaluate(() => {
      const token = document.querySelector('#view-panel .tok-keyword');
      const plain = document.querySelector('#view-panel .para__text');
      return {
        token: token ? getComputedStyle(token).color : null,
        plain: plain ? getComputedStyle(plain).color : null,
        tokens: document.querySelectorAll('#view-panel [class*="tok-"]').length,
      };
    });
    console.log(`  the computed colour of a keyword: ${colours.token}, of the plain text: ${colours.plain}`);
    check(colours.token !== null && colours.token === colours.plain,
      `the forced-colours mode: the syntax colours give way to the system's own colour (${colours.token}, the plain text's colour is ${colours.plain})`);
    await page.screenshot({ path: join(out, 'code-forced-colours.png') });
    await context.close();
  }

  // The highlighter is loaded only when a code result is shown.
  console.log('\n--- the highlighter is loaded only when a code result is shown ---');
  for (const [name, files] of [['the home page', []], ['a .txt result', ['old.txt', 'new.txt']], ['a .js result', ['old.js', 'new.js']]]) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const scripts = [];
    page.on('request', (r) => { if (r.url().endsWith('.js')) scripts.push(r.url().replace(origin, '')); });
    await page.goto(origin + '/');
    if (files.length) {
      await page.locator('input[type=file]').nth(0).setInputFiles(join(name === 'a .txt result' ? textPair : made, files[0]));
      await page.locator('input[type=file]').nth(1).setInputFiles(join(name === 'a .txt result' ? textPair : made, files[1]));
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results', { timeout: 300000 });
      await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 300000 });
      await page.waitForTimeout(800);
    }
    const chunk = scripts.filter((u) => /codeHighlight[^/]*\.js$/.test(u));
    console.log(`  ${name}: the JavaScript files it loaded: ${scripts.join(', ')}`);
    if (name === 'a .js result') {
      check(chunk.length > 0, `${name}: the highlighter's chunk was loaded (${chunk.join(', ')})`);
      check(chunk.every((u) => u.startsWith('/assets/')), `${name}: the chunk comes from our own origin (${chunk.join(', ')})`);
    } else {
      check(chunk.length === 0, `${name}: no highlighter chunk is loaded (${chunk.length})`);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE CODE VIEW CHECK FAILED' : 'Every code result shows the syntax colours, the marks and the search, and the highlighter is loaded only when it is needed.');
process.exit(failed ? 1 : 0);
