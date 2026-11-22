// The image sensitivity slider keeps keyboard focus (Stage 8 Part B, plan decision 11), on the
// built site served by `vite preview`, which sends the Content-Security-Policy as a header.
//
// The real img-04 pair is compared by the site. The slider is focused and moved with the keyboard
// (End, ArrowLeft, Home), so the result goes from no card to many and back: at position 84 (the
// default) img-04 has 0 cards, at 100 (High) 29, at 98 39, at 0 (Low) 0. After every move the
// check looks at what the user has: the number of cards, the slider's value, and that focus is
// still on the same slider element (never a new one). At 1400 px and at 390 px (a phone).
// It also checks that the page sent the policy as a header, that no request left our origin, and
// that there was no policy violation and no console or page error.
//
// Usage:
//   npm run build && node tools/browser-checks/slider-focus.mjs [--out review-shots/s8b]
//   npm run build && node tools/browser-checks/slider-focus.mjs --browser firefox --out review-shots/s11-e
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// --browser takes chromium (the default), firefox or webkit.
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s8b'));
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pair = fileURLToPath(new URL('../../answer-key/pairs/img-04-resaved-jpg/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };

// The keys pressed and what img-04 gives after each (measured 2026-11-14, Stage 8 Part B).
const STEPS = [
  { keys: [], value: '84', cards: 0, what: 'start (the default)' },
  { keys: ['End'], value: '100', cards: 29, what: 'End' },
  { keys: Array(2).fill('ArrowLeft'), value: '98', cards: 39, what: '2 x ArrowLeft' },
  { keys: Array(14).fill('ArrowLeft'), value: '84', cards: 0, what: '14 x ArrowLeft' },
  { keys: ['End'], value: '100', cards: 29, what: 'End again' },
  { keys: ['Home'], value: '0', cards: 0, what: 'Home' },
];

const browser = await browserType.launch();
try {
  for (const phone of [false, true]) {
    const name = phone ? 'phone 390 px' : 'desktop 1400 px';
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 } });
    const page = await context.newPage();
    const outside = [], errors = [];
    let policy = null;
    page.on('request', (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) outside.push(r.url()); });
    page.on('response', (r) => { if (r.url() === origin + '/') policy = r.headers()['content-security-policy'] ?? null; });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
    await page.goto(origin + '/');
    await page.locator('input[type=file]').nth(0).setInputFiles(join(pair, 'old.jpg'));
    await page.locator('input[type=file]').nth(1).setInputFiles(join(pair, 'new.jpg'));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    const slider = page.getByRole('slider', { name: 'Sensitivity' });
    await slider.waitFor({ timeout: 30000 });
    const element = await slider.elementHandle();
    await slider.focus();
    const cards = () => page.locator('.changes__list [data-change]').count();
    for (const step of STEPS) {
      for (const key of step.keys) await page.keyboard.press(key);
      // The worker regroups after each move; wait until the list shows the count the step gives.
      let n = -1;
      for (let t = 0; t < 100; t++) { n = await cards(); if (n === step.cards && (await slider.inputValue()) === step.value) break; await page.waitForTimeout(100); }
      await page.waitForTimeout(300);
      n = await cards();
      const value = await slider.inputValue();
      const focus = await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName);
      const same = await page.evaluate((el) => el.isConnected && document.activeElement === el, element);
      check(value === step.value && n === step.cards && same,
        `${name}, ${step.what}: value ${value}, cards ${n} (want ${step.cards}), focus on ${focus}, same slider element ${same}`);
      if (!phone && step.what === 'End') await page.screenshot({ path: join(out, 'slider-focus-high-29-cards.png') });
    }
    if (phone) await page.screenshot({ path: join(out, 'slider-focus-low-phone.png'), fullPage: true });
    check(policy !== null && policy.includes("default-src 'self'"), `${name}: the page came with the Content-Security-Policy header`);
    const violations = await page.evaluate(() => window.__v);
    check(outside.length === 0, `${name}: no request outside our origin${outside.length ? `: ${outside.join(', ')}` : ''}`);
    check(violations.length === 0, `${name}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
    check(errors.length === 0, `${name}: no console or page error${errors.length ? `: ${errors.join('; ')}` : ''}`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? '\nSLIDER FOCUS CHECK FAILED' : '\nSlider focus kept on every move, desktop and phone.');
process.exit(failed ? 1 : 0);
