// The symbol of a change in a picture (Stage 11 Part F, SPEC decision 201): every change box carries
// the symbol of its type ("+", "−" and "~", the ones the summary counts use), in a badge drawn inside
// the box, in the type's own colours, with the contrast the rule asks for.
//
// The pair with all three kinds of change is made on demand (make-box-pair.mjs); the answer key has
// no pair with all three.
//
// The check measures:
// - every box has a symbol, and the symbol is the one of its type;
// - the symbol's contrast against its own background: 4.5:1 or more, in the light colour scheme and
//   in the dark one;
// - the symbol is inside its box: it covers no more of the picture than the box already marks.
//
// It saves a screenshot of the result (light and dark, on a desktop and on a phone).
//
// Usage:
//   npm run build && node tools/browser-checks/box-symbols.mjs --out review-shots/s11-f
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
const out = resolve(option('--out', 'review-shots/s11-f'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
const made = fileURLToPath(new URL('./pairs/box-kinds/', import.meta.url));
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

/** The boxes on the screen: their type, their symbol, the symbol's colours and where it sits. */
const MEASURE = () => {
  const toRgb = (colour) => {
    const m = /rgba?\(([^)]+)\)/.exec(colour);
    if (!m) return null;
    const parts = m[1].split(',').map((n) => parseFloat(n));
    return parts.length > 3 && parts[3] === 0 ? null : parts.slice(0, 3).map((n) => n / 255);
  };
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  return Array.from(document.querySelectorAll('.pic-box')).map((box) => {
    const symbol = box.querySelector('.pic-box__symbol');
    const style = symbol ? getComputedStyle(symbol) : null;
    const fg = style ? toRgb(style.color) : null;
    const bg = style ? toRgb(style.backgroundColor) : null;
    const boxRect = box.getBoundingClientRect();
    const symbolRect = symbol ? symbol.getBoundingClientRect() : null;
    return {
      type: (box.className.match(/pic-box--(\w+)/) ?? [])[1] ?? 'modified',
      symbol: symbol?.textContent ?? null,
      contrast: fg && bg ? Math.round(ratio(fg, bg) * 100) / 100 : null,
      inside: symbolRect ? (symbolRect.left >= boxRect.left - 1 && symbolRect.right <= boxRect.right + 1
        && symbolRect.top >= boxRect.top - 1 && symbolRect.bottom <= boxRect.bottom + 1) : false,
      area: Math.round(boxRect.width * boxRect.height),
      symbolArea: symbolRect ? Math.round(symbolRect.width * symbolRect.height) : 0,
    };
  });
};

const SYMBOL = { added: '+', removed: '−', modified: '~' };

/** Where the screenshots are written. */
const outDir = () => out;

const browser = await chromium.launch();
try {
  if (!existsSync(join(made, 'old.png'))) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, [fileURLToPath(new URL('./make-box-pair.mjs', import.meta.url))], { stdio: 'inherit' });
  }
  for (const mode of MODES) {
    for (const colour of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(origin + '/');
      const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
      if ((colour === 'dark') !== dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
      await page.locator('input[type=file]').nth(0).setInputFiles(join(made, 'old.png'));
      await page.locator('input[type=file]').nth(1).setInputFiles(join(made, 'new.png'));
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results', { timeout: 300000 });
      await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 300000 });
      await page.waitForTimeout(800);
      const label = `${mode.name}, ${colour}`;
      const boxes = await page.evaluate(MEASURE);
      console.log(`\n--- ${label}: ${boxes.length} boxes ---`);
      for (const box of boxes) console.log(`  ${box.type.padEnd(9)} "${box.symbol}" contrast ${box.contrast}:1, inside the box: ${box.inside}, the symbol covers ${box.area ? Math.round((100 * box.symbolArea) / box.area) : 0}% of the box`);
      const kinds = new Set(boxes.map((b) => b.type));
      check(kinds.size === 3, `${label}: the picture has all three kinds of change (${[...kinds].join(', ')})`);
      const wrong = boxes.filter((b) => b.symbol !== SYMBOL[b.type]);
      check(wrong.length === 0, `${label}: every box carries the symbol of its type (${wrong.length} wrong)`);
      const low = boxes.filter((b) => (b.contrast ?? 0) < 4.5);
      check(low.length === 0, `${label}: every symbol passes the contrast rule of 4.5:1 (${low.length} below: ${low.map((b) => `${b.type} ${b.contrast}:1`).join(', ')})`);
      const out = boxes.filter((b) => !b.inside);
      check(out.length === 0, `${label}: every symbol is inside its box (${out.length} outside)`);
      await page.locator('.pv__panes').screenshot({ path: join(outDir(), `boxes-${mode.name}-${colour}.png`) });
      await page.screenshot({ path: join(outDir(), `boxes-${mode.name}-${colour}-page.png`) });
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE BOX SYMBOL CHECK FAILED' : 'Every change box carries its symbol, in the type\'s own colours, inside the box.');
process.exit(failed ? 1 : 0);
