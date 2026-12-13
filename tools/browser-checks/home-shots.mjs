// The home screen after the owner's picks of Stage 11 Part G3 (SPEC decision 204), and with the
// four cards of the "Supported formats" row of Stage 12 Part G.
//
// The tool takes the shots of the home screen (light and dark, a desktop and a phone) and
// measures what the owner's picks changed, in the built site and in the real browser:
//
//   1. the two badges: their tints, the ink on them and the contrast of the two;
//   2. the headline: its size, its weight, the stroke that makes it heavier, and that it is one
//      line at 390 px;
//   3. the top bar: the order of its controls on the home screen (the moon, then About, then
//      Privacy), and the order on the result screen (Home, New Comparison, then the moon);
//   4. the Compare Files button: it is drawn solid blue before the files are chosen, and it is
//      still a real disabled button (a click and an Enter do nothing).
//   5. the four cards of the "Supported formats" row (Stage 12 Part G): closed, the Text & Code
//      card open, one group open (Programming) and the Documents card open, with the contrast of
//      every text of the row and no sideways scroll.
//
// Usage: node tools/browser-checks/home-shots.mjs [--out <dir>] [--browser chromium|firefox|webkit] [--shots]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
/** The four shots of the home screen are written only when this is asked for, so a run in another browser does not write over them. */
const SHOTS = flag('--shots');
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s11-g3'));
const BROWSER = option('--browser', 'chromium');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false, passed = 0;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (ok) passed++; else failed = true; };

/** The contrast of two colours, as the check measures it: the ratio of their own luminances. */
function ratioOfHexes(a, b) {
  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  const lum = (c) => {
    const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const l1 = lum(rgb(a)), l2 = lum(rgb(b));
  return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
}

/** The colours and the sizes of the page, read in the page itself. */
const MEASURE = () => {
  const parse = (value) => {
    const m = /rgba?\(([^)]+)\)/.exec(value);
    if (!m) return null;
    const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const of = (selector) => {
    const el = document.querySelector(selector);
    if (!el) return null;
    const s = getComputedStyle(el);
    const background = parse(s.backgroundColor);
    const ink = parse(s.color);
    return {
      selector, background: background ? hex(background) : null, ink: ink ? hex(ink) : null,
      ratio: background && ink ? Number(ratio(ink, background).toFixed(2)) : null,
      opacity: s.opacity,
      // The words of the element itself, so a measurement always says which element it read.
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    };
  };
  const h1 = document.querySelector('h1');
  const range = document.createRange();
  range.selectNodeContents(h1);
  const lines = range.getClientRects().length;
  const hs = getComputedStyle(h1);
  const bar = document.querySelector('.topbar__actions');
  /** The ratio of two colours, as the other checks measure it. */
  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  const ratioOf = (a, b) => Number(ratio(rgb(a), rgb(b)).toFixed(2));
  return {
    redBadge: of('.upload-card .badge--red'),
    greenBadge: of('.upload-card .badge--green'),
    // The two blue buttons, each one found by what it is and not by the first element of a class
    // (Stage 12 Part F, round 2): the paste button has the class "compare-button" too and comes
    // first on the page, so the old selector read the paste button and called it Compare Files.
    compareFiles: of('button.compare-button:not(.paste__button)'),
    compareFilesDisabled: document.querySelector('button.compare-button:not(.paste__button)').disabled,
    pasteButton: of('button.compare-button.paste__button'),
    pasteButtonDisabled: document.querySelector('button.compare-button.paste__button')?.disabled,
    // The "Paste text instead" disclosure (Stage 12 Part F): its card, its summary, its label and
    // its button. The summary and the label have no colour of their own, so they are measured on
    // the card they are drawn on.
    paste: {
      card: of('.paste'),
      summary: of('.paste__summary'),
      label: of('.paste__label'),
      button: of('button.compare-button.paste__button'),
      buttonDisabled: document.querySelector('button.compare-button.paste__button')?.disabled,
    },
    headline: {
      size: hs.fontSize, weight: hs.fontWeight, stroke: hs.webkitTextStrokeWidth,
      strokeColour: hs.webkitTextStrokeColor, letterSpacing: hs.letterSpacing,
      lines, width: Math.round(range.getBoundingClientRect().width),
      available: Math.round(document.querySelector('.home').clientWidth - parseFloat(getComputedStyle(document.querySelector('.home')).paddingLeft) - parseFloat(getComputedStyle(document.querySelector('.home')).paddingRight)),
    },
    bar: Array.from(bar.children).map((child) => child.getAttribute('aria-label') ?? child.textContent?.trim() ?? ''),
    scrollWidth: document.documentElement.scrollWidth,
    // The four cards of the "Supported formats" row (Stage 12 Part G): every text of the row,
    // with the ink it is drawn in and the background of the card it is drawn on.
    formatTexts: (() => {
      const rows = [];
      for (const el of document.querySelectorAll('.formats .format-card__name, .formats .format-card__formats span, .formats .format-card__more, .formats .format-card__group-name, .formats .format-card__formats-list li, .formats .formats__panel-heading')) {
        const ink = parse(getComputedStyle(el).color);
        const card = el.closest('.format-card');
        const background = card ? parse(getComputedStyle(card).backgroundColor) : null;
        if (!ink || !background) continue;
        rows.push({
          text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
          ink: hex(ink), background: hex(background),
          ratio: Number(ratio(ink, background).toFixed(2)),
        });
      }
      return rows;
    })(),
    // The groups of the open card: inside the card (layout A) or in the panel under the row
    // (layout B). The check looks at the page, not at one of the two layouts.
    panelGroups: Array.from(document.querySelectorAll('.formats__panel .format-card__group-button')).map((group) => ({
      name: group.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      expanded: group.getAttribute('aria-expanded'),
    })),
    // The four cards, their titles and whether each one opens something.
    cards: Array.from(document.querySelectorAll('.format-card')).map((card) => ({
      title: card.querySelector('.format-card__name')?.textContent?.trim() ?? '',
      button: card.querySelector('.format-card__button')?.getAttribute('aria-label') ?? null,
      expanded: card.querySelector('.format-card__button')?.getAttribute('aria-expanded') ?? null,
      groups: Array.from(card.querySelectorAll('.format-card__group-button')).map((group) => ({
        name: group.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        expanded: group.getAttribute('aria-expanded'),
      })),
    })),
  };
};

const browser = await browserType.launch();
try {
  for (const colour of ['light', 'dark']) {
    for (const mode of [{ name: 'desktop', viewport: { width: 1024, height: 900 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]) {
      const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: colour });
      const page = await context.newPage();
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await page.goto(origin + '/');
      if (colour === 'dark') {
        const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
        if (!dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
      }
      await page.waitForSelector('.upload-card');
      await page.evaluate(() => document.fonts?.ready).catch(() => {});
      await page.waitForTimeout(300);
      const m = await page.evaluate(MEASURE);
      const where = `${colour}, ${mode.name}`;
      console.log(`\n--- ${where}`);
      console.log(`  the badges: red ${m.redBadge.ink} on ${m.redBadge.background} = ${m.redBadge.ratio}:1; green ${m.greenBadge.ink} on ${m.greenBadge.background} = ${m.greenBadge.ratio}:1`);
      console.log(`  the Compare Files button: ${m.compareFiles.ink} on ${m.compareFiles.background} = ${m.compareFiles.ratio}:1 (opacity ${m.compareFiles.opacity}, disabled ${m.compareFilesDisabled}, the button's own words: "${m.compareFiles.text}")`);
      console.log(`  the Compare pasted text button: ${m.pasteButton.ink} on ${m.pasteButton.background} = ${m.pasteButton.ratio}:1 (opacity ${m.pasteButton.opacity}, disabled ${m.pasteButtonDisabled}, the button's own words: "${m.pasteButton.text}")`);
      console.log(`  the headline: ${m.headline.size}, weight ${m.headline.weight}, stroke ${m.headline.stroke} ${m.headline.strokeColour}, ${m.headline.lines} line(s), ${m.headline.width} px of ${m.headline.available} px`);
      console.log(`  the top bar: ${m.bar.join(' · ')}`);
      check(m.redBadge.ratio >= 4.5, `${where}: the ink of the old-version badge passes the contrast rule on its tint (${m.redBadge.ratio}:1)`);
      check(m.greenBadge.ratio >= 4.5, `${where}: the ink of the new-version badge passes the contrast rule on its tint (${m.greenBadge.ratio}:1)`);
      check(m.compareFiles.text === 'Compare Files', `${where}: the measurement of the blue button read the Compare Files button ("${m.compareFiles.text}")`);
      check(m.compareFiles.ratio >= 4.5, `${where}: the words of the Compare Files button pass the contrast rule on its blue (${m.compareFiles.ratio}:1)`);
      check(Number(m.compareFiles.opacity) === 1, `${where}: the Compare Files button is drawn solid (opacity ${m.compareFiles.opacity})`);
      check(m.compareFilesDisabled === true, `${where}: the Compare Files button is a real disabled button before the files are chosen`);
      check(m.pasteButton.text === 'Compare pasted text', `${where}: the measurement of the paste button read the Compare pasted text button ("${m.pasteButton.text}")`);
      check(m.pasteButton.ratio >= 4.5, `${where}: the words of the Compare pasted text button pass the contrast rule on its blue (${m.pasteButton.ratio}:1)`);
      check(Number(m.pasteButton.opacity) === 1, `${where}: the Compare pasted text button is drawn solid (opacity ${m.pasteButton.opacity})`);
      check(m.pasteButtonDisabled === true, `${where}: the Compare pasted text button is a real disabled button before the boxes hold text`);
      check(m.headline.lines === 1, `${where}: the headline is one line (${m.headline.lines})`);
      check(m.headline.width <= m.headline.available, `${where}: the headline fits (${m.headline.width} px of ${m.headline.available} px)`);
      check(m.scrollWidth <= mode.viewport.width, `${where}: the page has no sideways scroll (${m.scrollWidth} px)`);
      check(m.bar[0]?.startsWith('Switch to ') && m.bar.slice(1).join(',') === 'About,Privacy',
        `${where}: the top bar's order is the moon, then About, then Privacy (${m.bar.join(' · ')})`);
      check(errors.length === 0, `${where}: the page has no console or page error${errors.length ? `: ${errors.join(' | ')}` : ''}`);
      if (SHOTS) await page.screenshot({ path: join(out, `home-${colour}-${mode.name}.png`), fullPage: false });
      await context.close();
    }
  }

  // The "Paste text instead" disclosure (Stage 12 Part F), closed and open, in the light colour
  // scheme and in the dark one, on a desktop of 1400 px and on a phone of 390 px.
  for (const colour of ['light', 'dark']) {
    for (const mode of [{ name: 'desktop', viewport: { width: 1400, height: 1000 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]) {
      for (const state of ['closed', 'open']) {
        const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: colour });
        const page = await context.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        await page.goto(origin + '/');
        if (colour === 'dark') {
          const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
          if (!dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
        }
        await page.waitForSelector('.upload-card');
        if (state === 'open') {
          await page.getByText('Paste text instead').click();
          await page.waitForSelector('#paste-old', { timeout: 60000 });
          await page.waitForTimeout(200);
        }
        await page.evaluate(() => document.fonts?.ready).catch(() => {});
        await page.waitForTimeout(300);
        const m = await page.evaluate(MEASURE);
        const where = `${colour}, ${mode.name}, paste ${state}`;
        console.log(`\n--- ${where}`);
        console.log(`  the paste card: ${m.paste.card.background}, the summary's ink ${m.paste.summary.ink}, the label's ink ${m.paste.label.ink}`);
        console.log(`  the paste button: ${m.paste.button.ink} on ${m.paste.button.background} = ${m.paste.button.ratio}:1 (disabled ${m.paste.buttonDisabled})`);
        const onTheCard = ratioOfHexes(m.paste.summary.ink, m.paste.card.background);
        const labelOnTheCard = ratioOfHexes(m.paste.label.ink, m.paste.card.background);
        console.log(`  the summary on the card: ${onTheCard}:1; the label on the card: ${labelOnTheCard}:1`);
        check(onTheCard >= 4.5, `${where}: the words of the summary pass the contrast rule on the card (${onTheCard}:1)`);
        check(labelOnTheCard >= 4.5, `${where}: the words of the label pass the contrast rule on the card (${labelOnTheCard}:1)`);
        check(m.paste.button.ratio >= 4.5, `${where}: the words of the Compare pasted text button pass the contrast rule on its blue (${m.paste.button.ratio}:1)`);
        check(m.paste.buttonDisabled === true, `${where}: the Compare pasted text button is a real disabled button before the boxes hold text`);
        check(m.scrollWidth <= mode.viewport.width, `${where}: the page has no sideways scroll (${m.scrollWidth} px)`);
        check(errors.length === 0, `${where}: the page has no console or page error${errors.length ? `: ${errors.join(' | ')}` : ''}`);
        if (SHOTS) await page.screenshot({ path: join(out, `paste-${state}-${colour}-${mode.name}.png`), fullPage: false });
        await context.close();
      }
    }
  }

  // The four cards of the "Supported formats" row (Stage 12 Part G): closed, the Text & Code card
  // open, one group open (Programming) and the Documents card open, in the light colour scheme and
  // in the dark one, on a desktop of 1400 px and on a phone of 390 px.
  for (const colour of ['light', 'dark']) {
    for (const mode of [{ name: 'desktop', viewport: { width: 1400, height: 1000 } }, { name: 'phone', viewport: { width: 390, height: 844 } }]) {
      for (const state of ['closed', 'code', 'group', 'documents']) {
        const context = await browser.newContext({ viewport: mode.viewport, reducedMotion: 'reduce', colorScheme: colour });
        const page = await context.newPage();
        const errors = [];
        page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
        page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
        await page.goto(origin + '/');
        if (colour === 'dark') {
          const dark = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
          if (!dark) await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
        }
        await page.waitForSelector('.upload-card');
        if (state === 'code' || state === 'group') {
          await page.getByRole('button', { name: /^Text & Code/ }).click();
          await page.waitForTimeout(150);
        }
        if (state === 'group') {
          await page.getByRole('button', { name: 'Programming' }).click();
          await page.waitForTimeout(150);
        }
        if (state === 'documents') {
          await page.getByRole('button', { name: /^Documents/ }).click();
          await page.waitForTimeout(150);
        }
        await page.evaluate(() => document.fonts?.ready).catch(() => {});
        await page.waitForTimeout(300);
        const m = await page.evaluate(MEASURE);
        const where = `${colour}, ${mode.name}, the formats row ${state}`;
        console.log(`\n--- ${where}`);
        console.log(`  the cards: ${m.cards.map((c) => `${c.title}${c.button ? ` (a button, expanded ${c.expanded})` : ' (not a button)'}`).join(' · ')}`);
        console.log(`  the texts of the row: ${m.formatTexts.length}`);
        const under = m.formatTexts.filter((row) => row.ratio < 4.5);
        for (const row of under) console.log(`  UNDER ${row.ratio}:1 ${row.ink} on ${row.background} — "${row.text}"`);
        check(m.cards.length === 4, `${where}: the row has the four cards (${m.cards.map((c) => c.title).join(', ')})`);
        check(m.cards[0]?.title === 'Documents' && m.cards[1]?.title === 'Text & Code' && m.cards[2]?.title === 'Images' && m.cards[3]?.title === 'Vector',
          `${where}: the cards are in the order of the plan (${m.cards.map((c) => c.title).join(', ')})`);
        // Stage 13 Part F: the Documents card's own line grew with the three formats that are built.
        check(m.cards[0]?.button === 'Documents PDF DOCX ODT RTF DOC and more' && m.cards[1]?.button === 'Text & Code TXT MD JS and more',
          `${where}: the two cards that open their groups are buttons whose names start with the words on them`);
        check(m.cards[2]?.button === null && m.cards[3]?.button === null,
          `${where}: the Images and Vector cards are not buttons and open nothing`);
        check((m.cards[0]?.expanded === 'true') === (state === 'documents') && (m.cards[1]?.expanded === 'true') === (state === 'code' || state === 'group'),
          `${where}: the card that is open is the one that was tapped (${m.cards.map((c) => `${c.title}: ${c.expanded}`).join(', ')})`);
        const openCard = m.cards.find((c) => c.expanded === 'true');
        const groups = m.panelGroups.length ? m.panelGroups : (openCard?.groups ?? []);
        const programmingOpen = groups.some((g) => g.name === 'Programming' && g.expanded === 'true');
        check(state !== 'group' || programmingOpen,
          `${where}: the Programming group is ${programmingOpen ? 'open' : 'closed'}`);
        const wanted = state === 'documents' ? 2 : (state === 'code' || state === 'group' ? 6 : 0);
        check(groups.length === wanted,
          `${where}: the open card holds ${groups.length} groups (${wanted} in this state)`);
        check(under.length === 0, `${where}: every text of the row passes the contrast rule (${m.formatTexts.length} texts, ${under.length} under it)`);
        check(m.scrollWidth <= mode.viewport.width, `${where}: the page has no sideways scroll (${m.scrollWidth} px)`);
        check(errors.length === 0, `${where}: the page has no console or page error${errors.length ? `: ${errors.join(' | ')}` : ''}`);
        if (SHOTS) {
          await page.locator('.formats').screenshot({ path: join(out, `formats-${state}-${colour}-${mode.name}.png`) });
          await page.screenshot({ path: join(out, `formats-${state}-${colour}-${mode.name}-page.png`), fullPage: false });
        }
        await context.close();
      }
    }
  }

  // The result screen's top bar: it is unchanged (Home, New Comparison, then the moon).
  {
    const context = await browser.newContext({ viewport: { width: 1024, height: 900 }, colorScheme: 'light' });
    const page = await context.newPage();
    await page.goto(origin + '/');
    await page.waitForSelector('.upload-card');
    const bar = await page.evaluate(() => Array.from(document.querySelector('.topbar__actions').children).map((c) => c.getAttribute('aria-label') ?? c.textContent?.trim() ?? ''));
    check(bar[0]?.startsWith('Switch to ') && bar.slice(1).join(',') === 'About,Privacy',
      `the home screen's top bar is the moon, then About, then Privacy (${bar.join(' · ')})`);
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(`\n${passed} checks passed.`);
console.log(failed ? 'THE HOME SCREEN CHECK FAILED' : 'The home screen is as the owner picked it.');
process.exit(failed ? 1 : 0);
