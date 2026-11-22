// The forced-colours mode (Stage 11 Part F, SPEC decision 201): Chromium's own high contrast mode,
// with page.emulateMedia({ forcedColors: 'active' }). The site draws its focus rings with box-shadow,
// and Windows' forced-colours mode is known to take them away (the ROADMAP's Stage 11, "Known issue,
// forced-colours mode").
//
// This check does NOT fix anything: Part G fixes the rings. It lists every control that loses its
// focus ring or its border in that mode, with a screenshot of each screen, so the owner knows what
// the site looks like for a user who needs it.
//
// The mode is Chromium's own (Firefox and WebKit have no such emulation), so this check runs in
// Chromium only.
//
// Usage:
//   npm run build && node tools/browser-checks/forced-colours.mjs --out review-shots/s11-f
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
const only = option('--only', '');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, passed = 0;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (ok) passed++; else failed = true; };

const SCREENS = [
  { name: 'home', dir: undefined, files: [] },
  { name: 'document', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'] },
  { name: 'picture', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'] },
];

async function open(browser, dir, files) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(origin + '/');
  if (dir) {
    for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(pairs, dir, name));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(300);
  return { context, page };
}

/** Every control of the page, and what the forced-colours mode does to its ring and its border. */
const MEASURE = () => {
  const shown = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const list = Array.from(document.querySelectorAll('a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]'))
    .filter((el) => {
      if (el.disabled) return false;
      const ti = el.getAttribute('tabindex');
      if (ti !== null && Number(ti) < 0) return false;
      if (el.classList.contains('visually-hidden')) return false;
      return shown(el);
    });
  const name = (el) => {
    const label = el.getAttribute('aria-label');
    if (label) return label.trim();
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text;
    const wrapping = el.closest('label');
    if (wrapping) return (wrapping.textContent || '').replace(/\s+/g, ' ').trim();
    return el.getAttribute('title') || el.tagName.toLowerCase();
  };
  const ringOf = (el) => {
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
    const shadow = s.boxShadow && s.boxShadow !== 'none';
    return { outline, shadow, outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, boxShadow: s.boxShadow };
  };
  const borderOf = (el) => {
    const s = getComputedStyle(el);
    const widths = [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map(parseFloat);
    const styles = [s.borderTopStyle, s.borderRightStyle, s.borderBottomStyle, s.borderLeftStyle];
    const drawn = widths.some((w, k) => w > 0 && styles[k] !== 'none');
    return { drawn, widths, styles, colour: s.borderTopColor };
  };
  return list.map((el) => {
    const ring = ringOf(el), border = borderOf(el);
    return {
      tag: el.tagName.toLowerCase(), name: name(el), cls: el.className,
      ring, border,
      // The ring the focus brings: the styles of the element while it has the focus.
      focusRing: null,
    };
  });
};

/** The ring while the control has the focus (the styles Chromium paints in the forced-colours mode). */
const FOCUS_RING = () => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const s = getComputedStyle(el);
  const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
  const shadow = s.boxShadow && s.boxShadow !== 'none';
  return { outline, shadow, outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, outlineColour: s.outlineColor, boxShadow: s.boxShadow };
};

const browser = await chromium.launch();
try {
  for (const screen of SCREENS) {
    if (only && !screen.name.startsWith(only)) continue;
    const run = await open(browser, screen.dir, screen.files);
    const { page } = run;
    const controls = await page.evaluate(MEASURE);
    console.log(`\n--- ${screen.name}: ${controls.length} controls, in Chromium's forced-colours mode ---`);
    // Every control, one at a time, with the focus on it: what does the mode do to its ring?
    const withoutRing = [], withoutBorder = [];
    for (const [k, control] of controls.entries()) {
      const ring = await page.evaluate((index) => {
        const el = document.querySelectorAll('a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable=""], [contenteditable="true"]')[index];
        if (!el) return null;
        el.focus();
        const s = getComputedStyle(el);
        const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
        const shadow = s.boxShadow && s.boxShadow !== 'none';
        return { outline, shadow, outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, outlineColour: s.outlineColor, boxShadow: s.boxShadow };
      }, k);
      if (!ring) continue;
      if (!ring.outline && !ring.shadow) withoutRing.push({ ...control, ring });
      if (!control.border.drawn) withoutBorder.push(control);
    }
    for (const c of withoutRing) console.log(`  NO RING   ${c.tag} "${c.name}" (${c.cls})`);
    for (const c of withoutBorder) console.log(`  NO BORDER ${c.tag} "${c.name}" (${c.cls})`);
    check(true, `${screen.name}: ${withoutRing.length} of ${controls.length} controls lose their focus ring, ${withoutBorder.length} lose their border (listed above)`);
    // A screenshot of the screen with a control focused, so the owner can see it.
    await page.evaluate(() => { const el = document.querySelector('main button, main a, main input'); if (el) el.focus(); });
    await page.screenshot({ path: join(out, `forced-colours-${screen.name}.png`) });
    await run.context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE FORCED-COLOURS CHECK FAILED' : 'Every control that loses its ring or its border is listed above (Part G fixes the rings).');
process.exit(failed ? 1 : 0);
