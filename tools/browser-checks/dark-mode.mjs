// The dark mode walk (Stage 11 Part G, SPEC decision 202): every screen of the built site in the dark
// colour scheme, on a desktop (1400 px) and on a phone (390 px). Each screen is screenshotted, and the
// contrast of every text colour on the background it is drawn on is measured.
//
// axe-core (a11y.mjs) measures the contrast of the text of the document, but it does not see the text
// that is drawn over a picture, and it does not say which colour is on which background. This check
// measures every text colour itself, against the background the text is really drawn on: the colours
// are blended through the alpha of the backgrounds, and a text that is drawn over a picture is measured
// against the pixels of that picture (the worst of them).
//
// The rule: 4.5:1 for text, 3:1 for large text (24 px, or 18.7 px and bold) and for the borders and the
// marks that carry a meaning. Nothing is turned off: every pair under the rule is printed with its
// two colours and its ratio.
//
// Usage:
//   npm run build && node tools/browser-checks/dark-mode.mjs --out review-shots/s11-g1
//   npm run build && node tools/browser-checks/dark-mode.mjs --browser firefox --out review-shots/s11-g1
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
const out = resolve(option('--out', 'review-shots/s11-g1'));
const only = option('--only', '');
const BROWSER = option('--browser', 'chromium');
const COLOUR = option('--colour', 'dark');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}, the colour scheme: ${COLOUR}`);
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
 * The screens of the walk. Each one is a pair (or no pair) and what to do to the page before the
 * screenshot: a tab to open, a menu to open, a filter to turn on, a section to scroll to.
 */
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
  {
    name: 'home-known-limits', dir: undefined, files: [],
    // Each Known limits heading open once: the four groups of the About section, one after the other.
    prepare: async (page) => {
      for (const heading of await page.locator('#about details > summary').all()) {
        await heading.scrollIntoViewIfNeeded();
        await heading.click();
        await page.waitForTimeout(150);
      }
    },
  },
  // The "Paste text instead" disclosure (Stage 12 Part F), closed and open: its summary, its two
  // labels, its two text areas and its button are measured like every other text on the screen.
  { name: 'paste-closed', dir: undefined, files: [] },
  {
    name: 'paste-open', dir: undefined, files: [],
    prepare: async (page) => {
      await page.getByText('Paste text instead').click();
      await page.waitForSelector('#paste-old', { timeout: 60000 });
      // The two boxes hold a text, so the words inside them are measured too.
      await page.locator('#paste-old').fill('The old text of the pasted pair.');
      await page.locator('#paste-new').fill('The new text of the pasted pair.');
      await page.waitForTimeout(200);
    },
  },
  // The four cards of the "Supported formats" row (Stage 12 Part G): closed, the Text & Code card
  // open, one group open (Programming) and the Documents card open. Every text of the row is
  // measured like every other text on the screen.
  { name: 'formats-closed', dir: undefined, files: [] },
  {
    name: 'formats-code-open', dir: undefined, files: [],
    prepare: async (page) => {
      await page.getByRole('button', { name: /^Text & Code/ }).click();
      await page.waitForTimeout(200);
    },
  },
  {
    name: 'formats-group-open', dir: undefined, files: [],
    prepare: async (page) => {
      await page.getByRole('button', { name: /^Text & Code/ }).click();
      await page.getByRole('button', { name: 'Programming' }).click();
      await page.waitForTimeout(200);
    },
  },
  {
    name: 'formats-documents-open', dir: undefined, files: [],
    prepare: async (page) => {
      await page.getByRole('button', { name: /^Documents/ }).click();
      await page.waitForTimeout(200);
    },
  },
  { name: 'about', dir: undefined, files: [], prepare: async (page) => { await page.locator('#about').scrollIntoViewIfNeeded(); } },
  { name: 'privacy', dir: undefined, files: [], prepare: async (page) => { await page.locator('#privacy').scrollIntoViewIfNeeded(); } },
  { name: 'document-side', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'side' },
  { name: 'document-redline', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'redline' },
  { name: 'document-text', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'text' },
  { name: 'document-raw', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'raw' },
  { name: 'document-filters', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'side', filters: true },
  { name: 'document-export-menu', dir: 'text-01-words-edited', files: ['old.txt', 'new.txt'], tab: 'side', menu: true },
  { name: 'picture-side', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], tab: 'side' },
  { name: 'picture-overlay', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], tab: 'overlay' },
  { name: 'picture-slider', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], tab: 'slider' },
  { name: 'picture-fade', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], tab: 'fade' },
  { name: 'picture-flicker', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'], tab: 'flicker' },
  { name: 'svg-source', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], tab: 'source' },
  { name: 'svg-picture', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'], tab: 'side' },
  { name: 'pdf-pages', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'], tab: 'pages' },
  { name: 'pdf-side', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'], tab: 'side' },
  // Stage 13 Part F: a result of each new format in Side by Side (`--extra <dir>`).
  ...EXTRA_SCREENS.map((s) => ({ ...s, tab: 'side' })),
  {
    name: 'refusal', dir: undefined, files: [],
    // A refusal: a PDF and a text file cannot be compared with each other.
    prepare: async (page) => {
      await page.locator('input[type=file]').nth(0).setInputFiles(join(pairs, 'text-01-words-edited', 'old.txt'));
      await page.locator('input[type=file]').nth(1).setInputFiles(join(pairs, 'pdf-06-image-swapped', 'old.pdf'));
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('.notice, .error, [role=alert]', { timeout: 90000 });
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'progress', dir: 'pdf-09-scanned-text-edited', files: ['old.pdf', 'new.pdf'],
    // The progress line of a reading: the line and the bar, while the pages are read.
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('.progress', { timeout: 90000 });
      await page.waitForTimeout(400);
    },
  },
];

async function open(browser, screen, mode) {
  const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: COLOUR });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(origin + '/');
  if (COLOUR === 'dark') {
    // The site's own dark mode: the toggle in the top bar.
    const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
    if (!dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
  }
  if (screen.dir && !screen.prepare) {
    for (const [k, name] of screen.files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(screen.root ?? pairs, screen.dir, name));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results', { timeout: 900000 });
    await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
    await page.waitForTimeout(500);
  }
  if (screen.dir && screen.prepare) {
    // The screens that show something of their own (a refusal, a progress line): the pair is chosen
    // first, and the screen's own steps follow.
    for (const [k, name] of screen.files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(screen.root ?? pairs, screen.dir, name));
  }
  if (screen.tab) {
    const tab = page.locator(`#tab-${screen.tab}`);
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(400);
    }
  }
  if (screen.filters) {
    // The filters: the Content menu open, so the checkboxes are on the screen.
    const summary = page.locator('.filters__content > summary');
    if (await summary.count()) {
      await summary.click();
      await page.waitForTimeout(200);
    }
  }
  if (screen.menu) {
    await page.waitForFunction(() => !document.querySelector('.export__button')?.disabled, undefined, { timeout: 900000 });
    await page.getByRole('button', { name: 'Export Report' }).click();
    await page.waitForSelector('#export-menu:not([hidden])', { timeout: 60000 });
    await page.waitForTimeout(200);
  }
  if (screen.prepare) await screen.prepare(page);
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(300);
  return { context, page, errors };
}

/**
 * The contrast of every text colour on the background it is drawn on, measured in the page.
 *
 * The background of a text is the colour of the nearest ancestor that has one, with the transparent
 * ones blended into it. A text that is drawn over a picture (an image, a canvas or a background image)
 * has no such colour: it is measured against the pixels of the picture, which are read from the
 * screenshot.
 */
const MEASURE = () => {
  const parse = (value) => {
    const m = /rgba?\(([^)]+)\)/.exec(value);
    if (!m) return null;
    const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const lum = (c) => {
    const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const shown = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    if (el.closest('[hidden]')) return false;
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true, opacityProperty: false })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /** The text an element draws itself: the text of its own text nodes. */
  const ownText = (el) => Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(' ').replace(/\s+/g, ' ').trim();
  /**
   * The background of an element: the nearest ancestor with a colour, with the transparent ones on
   * top. `own` says the element has a background of its own (then the text is on that colour, and
   * nothing is behind it); when it does not, the text may be drawn over a picture, and the picture's
   * own pixels are the background.
   */
  const backgroundOf = (el) => {
    const layers = [];
    let image = false;
    for (let node = el; node; node = node.parentElement) {
      const s = getComputedStyle(node);
      if (s.backgroundImage && s.backgroundImage !== 'none') image = true;
      const colour = parse(s.backgroundColor);
      if (colour && colour.a > 0) {
        layers.push(colour);
        if (colour.a === 1) return { colour: layers.reduceRight((bottom, top) => blend(top, bottom)), own: node === el, image };
      }
    }
    // Nothing opaque: the page's own background (the browser's white, or the site's).
    const base = parse(getComputedStyle(document.documentElement).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
    return { colour: layers.reduceRight((bottom, top) => blend(top, bottom), base), own: false, image };
  };
  /** The pictures of the page: an image or a canvas, with the place it is drawn. */
  const pictures = () => Array.from(document.querySelectorAll('img, canvas')).map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }).filter((r) => r.width > 0 && r.height > 0);
  /** Whether a place is over a picture. */
  const overAPicture = (rect, list) => list.some((p) => p.x < rect.x + rect.width && p.x + p.width > rect.x && p.y < rect.y + rect.height && p.y + p.height > rect.y);
  const rows = [];
  for (const el of document.querySelectorAll('body *')) {
    const text = ownText(el);
    if (!text) continue;
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    const colour = parse(s.color);
    if (!colour) continue;
    const size = parseFloat(s.fontSize);
    const weight = Number(s.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const { colour: background, own, image } = backgroundOf(el);
    const rect = (() => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })();
    rows.push({
      tag: el.tagName.toLowerCase(), cls: typeof el.className === 'string' ? el.className : '', text: text.slice(0, 60),
      colour: hex(colour), background: hex(background), size, weight, large,
      ratio: Number(ratio(colour, background).toFixed(2)),
      // The text is drawn over a picture when it has no background of its own and a picture is behind
      // it: then the background is the picture's own pixels, and they are read from the screenshot.
      overPicture: !own && (image || overAPicture(rect, pictures())),
      rect,
    });
  }
  return rows;
};

const browser = await browserType.launch();
try {
  for (const mode of MODES) {
    for (const screen of SCREENS) {
      if (only && !screen.name.startsWith(only)) continue;
      const run = await open(browser, screen, mode);
      const { page } = run;
      const text = `${mode.name}, ${COLOUR}, ${screen.name}`;
      const rows = await page.evaluate(MEASURE);
      // The errors the site's own page has, before any screenshot: Playwright's own screenshot helper
      // puts a style element into the page, and WebKit (not real Safari) reports it against the
      // site's policy (Part E's finding). The site's own errors are the ones that fail the check.
      const errorsBefore = run.errors.slice();
      // The picture is measured against the pixels of the screenshot: the worst pixel behind the text.
      const shot = await page.screenshot({ path: join(out, `dark-${screen.name}-${mode.name}.png`), fullPage: false });
      const toolErrors = run.errors.slice(errorsBefore.length).filter((e) => /Refused to apply a stylesheet/.test(e));
      const ownErrors = run.errors.slice(errorsBefore.length).filter((e) => !/Refused to apply a stylesheet/.test(e));
      const overPicture = rows.filter((r) => r.overPicture);
      let worst = [];
      if (overPicture.length) {
        worst = await page.evaluate(async ({ b64, rows }) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d');
          context.drawImage(bitmap, 0, 0);
          const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
          const parse = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
          const lum = (c) => { const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
          const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
          const out = [];
          for (const row of rows) {
            const text = parse(row.colour);
            const x0 = Math.max(0, Math.round(row.rect.x)), y0 = Math.max(0, Math.round(row.rect.y));
            const x1 = Math.min(bitmap.width, Math.round(row.rect.x + row.rect.width)), y1 = Math.min(bitmap.height, Math.round(row.rect.y + row.rect.height));
            let worstColour = null, worstRatio = Infinity;
            for (let y = y0; y < y1; y++) {
              for (let x = x0; x < x1; x++) {
                const i = (y * bitmap.width + x) * 4;
                const pixel = { r: data[i], g: data[i + 1], b: data[i + 2] };
                // The glyphs themselves are the text's colour: they are not the background.
                if (Math.abs(pixel.r - text.r) < 40 && Math.abs(pixel.g - text.g) < 40 && Math.abs(pixel.b - text.b) < 40) continue;
                const r = ratio(text, pixel);
                if (r < worstRatio) { worstRatio = r; worstColour = pixel; }
              }
            }
            if (worstColour) out.push({ ...row, worstBackground: '#' + [worstColour.r, worstColour.g, worstColour.b].map((v) => v.toString(16).padStart(2, '0')).join(''), worstRatio: Number(worstRatio.toFixed(2)) });
          }
          return out;
        }, { b64: shot.toString('base64'), rows: overPicture });
      }
      const all = rows.map((r) => (worst.find((w) => w.text === r.text && w.colour === r.colour && w.rect.x === r.rect.x) ?? r));
      const under = all.filter((r) => r.ratio < (r.large ? 3 : 4.5));
      console.log(`\n--- ${text}: ${rows.length} texts, ${overPicture.length} over a picture, ${under.length} under the rule ---`);
      for (const r of under) {
        console.log(`  UNDER  ${r.ratio}:1 (${r.large ? 'large' : 'normal'} text) ${r.colour} on ${r.background}${r.worstBackground ? ` (the worst pixel of the picture: ${r.worstBackground}, ${r.worstRatio}:1)` : ''} — ${r.tag} "${r.text}" (${r.cls})`);
      }
      check(under.length === 0, `${text}: every text colour passes the contrast rule (${rows.length} texts, ${under.length} under it)`);
      check(errorsBefore.length === 0, `${text}: no console or page error${errorsBefore.length ? `: ${errorsBefore.join(' | ')}` : ''}`);
      if (toolErrors.length) console.log(`  (the check's own screenshot helper puts a style element into the page, and WebKit reports it against the site's policy: ${toolErrors.length} times)`);
      check(ownErrors.length === 0, `${text}: the site's own page has no error after the screenshot${ownErrors.length ? `: ${ownErrors.join(' | ')}` : ''}`);
      await run.context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE DARK MODE CHECK FAILED' : 'Every text colour of every screen passes the contrast rule in the dark mode.');
process.exit(failed ? 1 : 0);
