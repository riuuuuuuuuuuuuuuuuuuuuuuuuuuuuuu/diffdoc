// The forced-colours mode (Stage 11 Part F, SPEC decision 201; Stage 11 Part G, decision 202):
// Chromium's own high contrast mode, with page.emulateMedia({ forcedColors: 'active' }). The site
// draws its focus rings with box-shadow, and Windows' forced-colours mode takes them away (the
// ROADMAP's Stage 11, "Known issue, forced-colours mode").
//
// Part F only listed the controls that lose their ring. Part G fixes them: every control draws its
// ring with an outline in that mode, and this check now says so: it FAILS when a control has no
// ring. The controls without a border of their own (the links, the headings of the Known limits) are
// still listed: a link has no border by design, and the mode paints it in the system's own colours.
//
// The mode is Chromium's own (Firefox and WebKit have no such emulation), so this check runs in
// Chromium only.
//
// Usage:
//   npm run build && node tools/browser-checks/forced-colours.mjs --out review-shots/s11-g1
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
// The code pair of the syntax colours (Stage 12 Part E2), made on demand like the other pairs.
const codePairs = fileURLToPath(new URL('./pairs/code/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, passed = 0;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (ok) passed++; else failed = true; };

/** The six groups of the Text & Code card (Stage 12 Part G): the buttons of the open card. */
const GROUP_NAMES = [
  'Plain text and writing',
  'Markdown, prompts and instructions',
  'Programming',
  'Web and markup',
  'Data, settings and API',
  'Shell and project files',
];

const SCREENS = [
  { name: 'home', dir: undefined, files: [] },
  { name: 'document', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'] },
  // A code result (Stage 12 Part E2): the syntax colours give way to the system's own colours, and
  // the focus rings stay.
  { name: 'code', dir: '', files: ['old.js', 'new.js'], folder: codePairs },
  { name: 'picture', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'] },
];

async function open(browser, dir, files, folder, isHome) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(origin + '/');
  if (files.length) {
    for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(folder ?? pairs, dir, name));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
    await page.waitForTimeout(500);
  }
  // The menus are opened, so the controls inside them are measured as a user would meet them.
  for (const summary of await page.locator('details > summary').all()) {
    await summary.click().catch(() => {});
  }
  // The "Supported formats" row (Stage 12 Part G): on the HOME screen the card button and the
  // group buttons of the open card are controls of the page too, so they are measured with their
  // ring. A click that fails must fail the check: there is no catch here, on purpose (the
  // reviewer's correction of 2026-11-29). The card is opened once: a second tap on it would close
  // it again. The result screens have no card, so nothing is clicked there.
  if (isHome) {
    await page.getByRole('button', { name: /^Text & Code/ }).click();
    await page.getByRole('button', { name: 'Programming' }).click();
    await page.waitForTimeout(300);
  }
  return { context, page };
}

/** Every control of the page, and what the forced-colours mode does to its ring and its border. */
const MEASURE = () => {
  const shown = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    // The content of a closed <details> is not shown, and it cannot be focused either: the check
    // opens the menus before it measures, and what is left is really not on the screen.
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true, opacityProperty: false })) return false;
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
  const role = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'a') return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return type === 'checkbox' ? 'checkbox' : type === 'radio' ? 'radio' : type === 'file' ? 'file input' : 'textbox';
    }
    if (tag === 'textarea') return 'textbox';
    if (tag === 'select') return 'combobox';
    return tag;
  };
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
    // The ring the focus brings: the styles of the element while it has the focus. The focus is put
    // on the element itself, so the ring measured is the ring of the control that is listed (before
    // this part, the control was measured by its place in a longer list, and the two could differ).
    el.focus();
    const focused = ringOf(el);
    return {
      tag: el.tagName.toLowerCase(), role: role(el), name: name(el), cls: el.className,
      ring, border, focusRing: focused,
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
  if (!existsSync(join(codePairs, 'old.js'))) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(process.execPath, [fileURLToPath(new URL('./make-code-pair.mjs', import.meta.url))], { stdio: 'inherit' });
  }
  for (const screen of SCREENS) {
    if (only && !screen.name.startsWith(only)) continue;
    const run = await open(browser, screen.dir, screen.files, screen.folder, screen.name === 'home');
    const { page } = run;
    const controls = await page.evaluate(MEASURE);
    console.log(`\n--- ${screen.name}: ${controls.length} controls, in Chromium's forced-colours mode ---`);
    // Every control, one at a time, with the focus on it: what does the mode do to its ring?
    const withoutRing = [], withoutBorder = [];
    for (const control of controls) {
      const ring = control.focusRing;
      if (!ring) continue;
      if (!ring.outline && !ring.shadow) withoutRing.push({ ...control, ring });
      if (!control.border.drawn) withoutBorder.push(control);
    }
    // Every measured control is printed (the reviewer's correction of 2026-11-29): the list is
    // the proof that the controls that were meant to be measured really were.
    for (const c of controls) {
      const ring = c.focusRing;
      const hasRing = ring && (ring.outline || ring.shadow);
      console.log(`  ${hasRing ? 'with a ring' : 'NO RING  '}  ${c.role} "${c.name}" (${c.cls})`);
    }
    for (const c of withoutRing) console.log(`  NO RING   ${c.role} "${c.name}" (${c.cls})`);
    for (const c of withoutBorder) console.log(`  NO BORDER ${c.role} "${c.name}" (${c.cls})`);
    // The fix of Stage 11 Part G (decision 202): every control keeps a ring in this mode.
    check(withoutRing.length === 0,
      `${screen.name}: every one of the ${controls.length} controls keeps its focus ring in Chromium's forced-colours mode`
      + `${withoutRing.length ? ` (${withoutRing.length} without one, listed above)` : ''}`);
    // The six group buttons of the open card (Stage 12 Part G): every one of them must be among
    // the controls that were measured, and every one of them must have a ring.
    if (screen.name === 'home') {
      const groups = controls.filter((c) => GROUP_NAMES.includes(c.name));
      const withRing = groups.filter((c) => c.focusRing && (c.focusRing.outline || c.focusRing.shadow));
      check(groups.length === GROUP_NAMES.length,
        `${screen.name}: the six group buttons of the open card are among the measured controls (${groups.length} of 6)`);
      check(withRing.length === GROUP_NAMES.length,
        `${screen.name}: every one of the six group buttons keeps its focus ring (${withRing.length} of 6)`);
    }
    // The controls without a border of their own are listed, not failed: a link has no border by
    // design, and the mode paints the text of a link in the system's own colours.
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
console.log(failed ? 'THE FORCED-COLOURS CHECK FAILED' : 'Every control keeps its focus ring in the forced-colours mode.');
process.exit(failed ? 1 : 0);
