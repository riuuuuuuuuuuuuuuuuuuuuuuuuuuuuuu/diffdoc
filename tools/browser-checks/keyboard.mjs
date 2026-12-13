// The keyboard walk (Stage 11 Part F, SPEC decision 201): the built site, served by `vite preview`
// (which sends the Content-Security-Policy as a header), walked with Tab and Shift+Tab only.
//
// The screens: the home screen, and three result screens (a document, a picture and an SVG), on a
// desktop (1400 px) and on a phone (390 px).
//
// For every stop the walk prints the element's role and its name, and whether its focus ring is
// visible. The ring is measured, not assumed: the outline and the box-shadow of the element, of its
// ancestors, of its children and of its siblings are read before the walk and again at the stop, and
// only a ring that the focus itself brought counts (a card's own shadow is not a focus ring).
//
// It fails on: a control that Tab never reaches, a focus that goes to something hidden, a stop with
// no visible ring, and a focus trap (the walk goes round a part of the page, or never leaves it).
//
// Usage:
//   npm run build && node tools/browser-checks/keyboard.mjs --out review-shots/s11-f
//   npm run build && node tools/browser-checks/keyboard.mjs --browser firefox --out review-shots/s11-f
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
const out = resolve(option('--out', 'review-shots/s11-f'));
const only = option('--only', '');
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

let failed = false, passed = 0;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (ok) passed++; else failed = true; };

const MODES = [
  { name: 'desktop', viewport: { width: 1400, height: 1000 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
];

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
  // The home screen with the "Paste text instead" disclosure open (Stage 12 Part F): its summary,
  // its two text areas and its button are controls of the page too.
  { name: 'home paste', dir: undefined, files: [], paste: true },
  // The home screen with the four cards of the "Supported formats" row (Stage 12 Part G): the
  // card buttons, the group buttons and the formats of an open group are controls of the page too.
  { name: 'home cards', dir: undefined, files: [], cards: 'code' },
  { name: 'home cards group', dir: undefined, files: [], cards: 'group' },
  { name: 'home cards documents', dir: undefined, files: [], cards: 'documents' },
  { name: 'document', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'] },
  { name: 'picture', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'] },
  { name: 'svg', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'] },
  // The export menu, open: its four exports are controls too.
  { name: 'export menu', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], menu: true },
  // Stage 13 Part F: a result of each new format (`--extra <dir>`).
  ...EXTRA_SCREENS,
];

/**
 * The measuring that runs in the page: the role and the name of an element, whether it is on the
 * screen, and whether the focus has brought a ring with it.
 *
 * The role and the name are read the way a screen reader reads them: the explicit role first, then
 * the element's own; the name from `aria-labelledby`, then `aria-label`, then the label of a form
 * control, then the text of the element.
 */
const HELPERS = `
window.__kbd = (() => {
  const ids = new WeakMap();
  let next = 1;
  const idOf = (el) => { if (!ids.has(el)) ids.set(el, next++); return ids.get(el); };
  const shown = (el) => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.closest('[hidden]')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    // The content of a closed <details> is not on the screen, and the browser does not put the focus
    // on it: the browser's own answer is the right one (the three browsers hide it in their own ways).
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkVisibilityCSS: true })) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const textOf = (el) => collect(el).replace(/\\s+/g, ' ').trim();
  /** The text of an element, as a screen reader reads it: the text of its own children, with a space between the block-level ones. */
  const collect = (el) => {
    let out = '';
    for (const node of el.childNodes) {
      if (node.nodeType === 3) { out += node.nodeValue; continue; }
      if (node.nodeType !== 1) continue;
      const child = /** @type {HTMLElement} */ (node);
      if (child.getAttribute && child.getAttribute('aria-hidden') === 'true') continue;
      out += collect(child);
      if (blockish(child)) out += ' ';
    }
    return out;
  };
  const blockish = (el) => {
    const d = getComputedStyle(el).display;
    return d === 'block' || d === 'flex' || d === 'grid' || d === 'list-item' || d === 'flow-root' || d === 'table' || d === 'table-row';
  };
  const roleOf = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.trim().split(/\\s+/)[0];
    const tag = el.tagName.toLowerCase();
    if (tag === 'a') return el.hasAttribute('href') ? 'link' : 'generic';
    if (tag === 'button') return 'button';
    if (tag === 'summary') return 'button';
    if (tag === 'select') return 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'input') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'range') return 'slider';
      if (t === 'number') return 'spinbutton';
      if (t === 'search') return 'searchbox';
      if (t === 'button' || t === 'submit' || t === 'reset') return 'button';
      if (t === 'file') return 'file input';
      return 'textbox';
    }
    if (tag === 'img') return 'img';
    if (tag === 'ul' || tag === 'ol') return 'list';
    if (tag === 'li') return 'listitem';
    if (tag === 'table') return 'table';
    if (tag === 'form') return 'form';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'main') return 'main';
    if (tag === 'nav') return 'navigation';
    if (tag === 'aside') return 'complementary';
    if (tag === 'header') return 'banner';
    if (tag === 'footer') return 'contentinfo';
    if (tag === 'section') return el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') ? 'region' : 'generic';
    if (tag === 'div' || tag === 'span') return 'generic';
    return tag;
  };
  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const named = by.split(/\\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(textOf).join(' ').trim();
      if (named) return named;
    }
    const label = el.getAttribute('aria-label');
    if (label && label.trim()) return label.trim();
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') {
      if (el.id) {
        const forLabel = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (forLabel) { const t = textOf(forLabel); if (t) return t; }
      }
      const wrapping = el.closest('label');
      if (wrapping) { const t = textOf(wrapping); if (t) return t; }
      if (el.getAttribute('title')) return el.getAttribute('title');
      if (el.getAttribute('placeholder')) return el.getAttribute('placeholder');
      return '';
    }
    if (tag === 'img') return el.getAttribute('alt') || '';
    const own = textOf(el);
    if (own) return own;
    return el.getAttribute('title') || '';
  };
  const styleOf = (el) => {
    const s = getComputedStyle(el);
    return { o: s.outlineStyle, w: s.outlineWidth, c: s.outlineColor, b: s.boxShadow };
  };
  const clear = (colour) => !colour || colour === 'transparent' || /rgba\\([^)]*,\\s*0\\s*\\)$/.test(colour);
  const near = (el) => {
    const list = [el];
    for (let n = el.parentElement; n; n = n.parentElement) list.push(n);
    for (const c of el.querySelectorAll('*')) list.push(c);
    if (el.parentElement) for (const s of el.parentElement.children) if (s !== el) list.push(s);
    return list;
  };
  return {
    idOf, shown, roleOf, nameOf,
    /** Every control the browser can put the focus on: the ones a Tab press can reach. */
    focusables: () => Array.from(document.querySelectorAll('a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable=""], [contenteditable="true"]'))
      .filter((el) => {
        if (el.disabled) return false;
        const ti = el.getAttribute('tabindex');
        if (ti !== null && Number(ti) < 0) return false;
        if (el.classList.contains('visually-hidden')) return false;
        return shown(el);
      })
      .map((el) => ({ id: idOf(el), role: roleOf(el), name: nameOf(el), tag: el.tagName.toLowerCase() })),
    /** The styles of every element, read before the walk: a ring that was already there is not a focus ring. */
    snapshot: () => { const map = new Map(); for (const el of document.querySelectorAll('*')) map.set(el, styleOf(el)); return map; },
    /** The stop: what has the focus, and the ring the focus brought with it. */
    stop: (base) => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return { gone: true };
      const now = styleOf(el);
      const before = base.get(el);
      const changed = !before || before.b !== now.b || before.o !== now.o || before.w !== now.w || before.c !== now.c;
      const inView = (() => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; })();
      let ring = { on: 'none' };
      for (const n of near(el)) {
        const s = styleOf(n);
        const outline = s.o !== 'none' && parseFloat(s.w) > 0 && !clear(s.c);
        const shadow = s.b && s.b !== 'none' && !clear(s.b);
        const was = base.get(n);
        const moved = !was || was.b !== s.b || was.o !== s.o || was.w !== s.w || was.c !== s.c;
        if (outline) { ring = { on: n === el ? 'the element' : 'near it', how: 'an outline' }; break; }
        if (shadow && moved) { ring = { on: n === el ? 'the element' : 'near it', how: 'a box-shadow' }; break; }
      }
      return {
        id: idOf(el), role: roleOf(el), name: nameOf(el), tag: el.tagName.toLowerCase(),
        shown: shown(el), inView, ring, changed,
        // A box the browser itself makes focusable (Firefox makes a scrollable box focusable): it is
        // not one of the site's controls, but it is a stop of the walk.
        scrollable: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
      };
    },
  };
})();
`;

async function open(browser, dir, files, mode, menu, paste, cards, root = pairs) {
  const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(HELPERS);
  await page.goto(origin + '/');
  if (cards) {
    // The four cards of the "Supported formats" row (Stage 12 Part G): the card buttons, the
    // group buttons and the list of an open group are on the screen, so the walk reaches them.
    if (cards === 'code' || cards === 'group') {
      await page.getByRole('button', { name: /^Text & Code/ }).click();
      await page.waitForTimeout(200);
    }
    if (cards === 'group') {
      await page.getByRole('button', { name: 'Programming' }).click();
      await page.waitForTimeout(200);
    }
    if (cards === 'documents') {
      await page.getByRole('button', { name: /^Documents/ }).click();
      await page.waitForTimeout(200);
    }
  }
  if (paste) {
    // The "Paste text instead" disclosure (Stage 12 Part F), open: the two text areas and the
    // button are on the screen, so the walk reaches them. The two boxes hold a text, so the
    // button is on (a disabled button is not a stop of the walk, as it should be).
    await page.getByText('Paste text instead').click();
    await page.waitForSelector('#paste-old', { timeout: 60000 });
    await page.locator('#paste-old').fill('The old text of the pasted pair.');
    await page.locator('#paste-new').fill('The new text of the pasted pair.');
    await page.waitForTimeout(200);
  }
  if (dir) {
    for (const [k, name] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(root, dir, name));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
    // The picture views draw their boxes once the pictures are on the screen.
    await page.waitForTimeout(500);
    // The Export Report button is off while the pictures are drawn (an SVG's drawings, decision 200
    // (c2)): the walk starts when the button is on, so that every control of the screen is in the
    // list the walk compares the stops with. (In Firefox and WebKit the drawings were sometimes
    // still being made when the list was read, and the button came on during the walk.)
    await page.waitForFunction(() => {
      const button = document.querySelector('.export__button');
      return !button || !button.disabled;
    }, undefined, { timeout: 600000 });
    if (menu) {
      // The export menu, open: its four exports are controls of the result screen.
      await page.getByRole('button', { name: 'Export Report' }).click();
      await page.waitForSelector('#export-menu:not([hidden])', { timeout: 30000 });
    }
  }
  // The page is settled before the walk starts: the fonts are in and the layout has its sizes.
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  return { context, page, errors };
}

/**
 * The walk: Tab forwards until the focus comes back to a control it has already been on (or leaves the
 * page), then Shift+Tab back to the start.
 *
 * The three browsers end the walk in different ways: Chromium takes the focus out of the page when it
 * runs past the last control, and Firefox keeps it on the last control (the browser's own chrome is
 * not reachable with a key press from a page). The walk therefore stops at whichever comes first: the
 * focus leaving the page, or a control the walk has already been on.
 */
async function walk(page) {
  const base = await page.evaluate(() => { window.__base = window.__kbd.snapshot(); return window.__kbd.focusables(); });
  const limit = base.length + 15;
  const stop = () => page.evaluate(() => window.__kbd.stop(window.__base));
  /** Press a key until the walk has come to its end: the focus left the page, or it came round. */
  const until = async (key, seen) => {
    const stops = [];
    for (let k = 0; k < limit; k++) {
      await page.keyboard.press(key);
      const now = await stop();
      if (now.gone) return { stops, end: 'the focus left the page' };
      if (stops.length && now.id === stops[stops.length - 1].id) return { stops, end: 'the focus stayed on the same control' };
      if (seen && seen.some((s) => s.id === now.id)) return { stops, end: 'the focus came round' };
      stops.push(now);
    }
    return { stops, end: 'the walk reached its limit' };
  };

  // The result screen puts the focus on its heading (a screen reader reads it from there), so the walk
  // is rewound to the top of the page first.
  const rewind = await until('Shift+Tab', []);
  let first;
  if (rewind.end === 'the focus left the page') {
    await page.keyboard.press('Tab');
    first = await stop();
  } else {
    first = rewind.stops[rewind.stops.length - 1]; // the focus is on the first control
  }
  // Forwards, from the first control to the last.
  const forward = [first];
  const ahead = await until('Tab', forward);
  forward.push(...ahead.stops);
  // And back again, from the last control to the first.
  const backward = [];
  const behind = await until('Shift+Tab', []);
  backward.push(...behind.stops);
  return { expected: base, forward, backward, ends: { forward: ahead.end, backward: behind.end, rewind: rewind.end } };
}

const label = (stop) => `${stop.role}${stop.name ? ` "${stop.name}"` : ' (no name)'}`;

function report(labelText, run) {
  const { expected, forward, backward } = run;
  console.log(`\n--- ${labelText}: ${expected.length} controls, ${forward.length} stops ---`);
  forward.forEach((stop, k) => {
    console.log(`  ${String(k + 1).padStart(2)}. ${label(stop).padEnd(52)} ring: ${stop.ring.on === 'none' ? 'NONE' : `${stop.ring.how} on ${stop.ring.on}`}`);
  });
  // Every control is reached.
  const reached = new Set(forward.map((s) => s.id));
  const missing = expected.filter((e) => !reached.has(e.id));
  check(missing.length === 0, `${labelText}: Tab reaches every control (${expected.length} controls, ${missing.length} missed${missing.length ? `: ${missing.map((m) => `${m.role} "${m.name}"`).join(', ')}` : ''})`);
  // A stop that the control list did not have: the focus went somewhere the list did not see. A box
  // the browser itself makes focusable (Firefox makes a scrollable box focusable) is allowed.
  const known = new Set(expected.map((e) => e.id));
  const extra = forward.filter((s) => !known.has(s.id) && !s.scrollable);
  const scrollable = forward.filter((s) => !known.has(s.id) && s.scrollable);
  check(extra.length === 0, `${labelText}: every stop is a control of the page (${extra.length} not in the list${extra.length ? `: ${extra.map((e) => label(e)).join(', ')}` : ''}; ${scrollable.length} scrollable boxes the browser makes focusable)`);
  // Every stop shows a ring.
  const dark = forward.filter((s) => s.ring.on === 'none');
  check(dark.length === 0, `${labelText}: every stop shows a focus ring (${dark.length} without one${dark.length ? `: ${dark.map((d) => label(d)).join(', ')}` : ''})`);
  // Every stop is on the screen.
  const hidden = forward.filter((s) => !s.shown || !s.inView);
  check(hidden.length === 0, `${labelText}: every stop is on the screen (${hidden.length} hidden${hidden.length ? `: ${hidden.map((d) => label(d)).join(', ')}` : ''})`);
  // No trap: the walk goes through every control and comes back to the first one.
  const order = forward.map((s) => s.id);
  check(new Set(order).size === order.length, `${labelText}: the walk does not go round a part of the page (${order.length} stops, ${new Set(order).size} different)`);
  // Shift+Tab walks the same way back: the same controls in the reverse order. A focus that is trapped
  // somewhere breaks this.
  const back = backward.map((s) => s.id);
  // The same controls in the reverse order. Chromium's forward walk ends with the focus out of the
  // page, so the walk back starts at the last control; Firefox's ends on the last control, so the
  // walk back starts at the one before it.
  const same = back.length === order.length || back.length === order.length - 1;
  const mirrored = same && back.every((id, k) => id === order[back.length - 1 - k]);
  check(mirrored, `${labelText}: Shift+Tab walks the same way back (${back.length} stops back, ${mirrored ? 'the same order' : 'a different order'})`);
  return { missing, dark, hidden, order, back };
}

const browser = await browserType.launch();
try {
  for (const mode of MODES) {
    for (const screen of SCREENS) {
      if (only && !screen.name.startsWith(only)) continue;
      const run = await open(browser, screen.dir, screen.files, mode, screen.menu, screen.paste, screen.cards, screen.root ?? pairs);
      const text = `${mode.name}, ${screen.name}`;
      const result = report(text, await walk(run.page));
      check(run.errors.length === 0, `${text}: no console or page error${run.errors.length ? `: ${run.errors.join(' | ')}` : ''}`);
      await run.context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE KEYBOARD CHECK FAILED' : 'Every control is reached with Tab, every stop shows a ring, and nothing traps the focus.');
process.exit(failed ? 1 : 0);
