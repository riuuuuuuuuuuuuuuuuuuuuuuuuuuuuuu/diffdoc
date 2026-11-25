// Pictures inside Word files (Stage 6 Part G, SPEC decision 149), on the built site served by `vite preview`, which
// sends the Content-Security-Policy as a header (Part B2). Two modes:
//
// Default: builds a Word pair (synthetic pictures, no people) with one Image changed, one Image added and one Image
// removed, compares it, and checks that the three cards are listed with their locations, that the picture rows are in
// Side by Side and Redline, that a card click selects its row, with no page error, no console error, no policy
// violation and no request outside our origin. Then the same at 390 px (no sideways scroll) and in dark mode.
// Screenshots go to the folder given with --out.
//
// --measure: Word pairs with many large JPEG pictures, every picture changed, and reads the time from Compare Files to
// the whole result and the renderer peak (summed VmRSS of Chromium's renderer processes, from /proc, MiB, sampled every
// 200 ms). Pairs: 50 pictures of about 2 MB (over the 50 MB file limit, so refused before comparing), 23 pictures of
// about 2 MB, and 50 pictures of about 0.9 MB, each file under 50 MB.
//
// Usage:
//   npm run build && node tools/browser-checks/word-pictures.mjs --out review-shots/s6g
//   node tools/browser-checks/word-pictures.mjs --measure --out review-shots/s6g
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md). Exits 1 when a check fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
import sharp from 'sharp';
import { buildDocx } from '../../packages/engine/src/readers/docx/fixture.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s6g'));
const measure = flag('--measure');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
mkdirSync(out, { recursive: true });
const work = join(tmpdir(), `diffdoc-word-pictures-${process.pid}`);
mkdirSync(work, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };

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

// --- Word files -------------------------------------------------------------------------------------------------
const EMU = 12700;
const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const heading = (t) => `<w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
const drawing = (id, w, h) => '<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
  + `<wp:extent cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/>`
  + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
  + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic>`
  + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';

/** A bar chart as PNG: `bars` heights, in `colour`. */
async function chart(colour, bars) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250"><rect width="400" height="250" fill="white"/>`
    + `<path d="M30 220H380M30 20V220" stroke="black" stroke-width="2"/>`
    + bars.map((v, i) => `<rect x="${50 + i * 55}" y="${220 - v}" width="35" height="${v}" fill="${colour}"/>`).join('') + '</svg>';
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

async function writePair(dir, oldParts, newParts) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'old.docx'), buildDocx(oldParts));
  writeFileSync(join(dir, 'new.docx'), buildDocx(newParts));
  return dir;
}

async function mixedPair() {
  const [a, b, c, d] = await Promise.all([
    chart('#1e6fd9', [60, 120, 90, 160, 140, 180]), chart('#e07b00', [170, 80, 150, 60, 110, 40]),
    chart('#2e8b57', [40, 60, 80, 100, 120, 140]), chart('#8a2be2', [140, 120, 100, 80, 60, 40]),
  ]);
  const img = (id, data) => ({ id, name: `${id}.png`, data });
  const oldBody = heading('Site photos') + para('The chart shows visitors per month.') + drawing('rA', 300, 187.5)
    + heading('Plans') + para('The plan for next year is below.') + drawing('rC', 300, 187.5);
  const newBody = heading('Site photos') + para('The chart shows visitors per month.') + drawing('rB', 300, 187.5) + drawing('rD', 240, 150)
    + heading('Plans') + para('The plan for next year is below.');
  return writePair(join(work, 'mixed'), { body: oldBody, images: [img('rA', a), img('rC', c)] }, { body: newBody, images: [img('rB', b), img('rD', d)] });
}

/** A JPEG of about `bytes` bytes, different for each seed: soft noise with a shape whose place depends on the seed. */
async function photo(seed, width, height, sigma) {
  const noise = await sharp({ create: { width, height, channels: 3, noise: { type: 'gaussian', mean: 120 + (seed % 7) * 5, sigma } } }).png().toBuffer();
  const side = Math.min(200, Math.floor(width / 6));
  const mark = await sharp({ create: { width: side, height: side, channels: 3, background: { r: 230, g: 40, b: 40 } } }).png().toBuffer();
  return new Uint8Array(await sharp(noise).blur(0.6).composite([{ input: mark, left: (seed * 97) % (width - side), top: (seed * 53) % (height - side) }]).jpeg({ quality: 90 }).toBuffer());
}

/**
 * A pair of `count` JPEG pictures; the first `changed` differ between the files, the rest are the same bytes. When
 * none changed, one paragraph is edited so the files still differ.
 */
async function heavyPair(name, count, width, height, sigma, changed = count, shown = [432, 288]) {
  const same = new Map();
  const doc = async (offset) => {
    let body = heading('Photos') + para(offset && changed === 0 ? 'Photos of the site, second visit.' : 'Photos of the site.');
    const images = [];
    for (let k = 0; k < count; k++) {
      body += para(`Photo ${k + 1} of the site.`) + drawing(`r${k}`, shown[0], shown[1]);
      const data = k < changed ? await photo(k * 2 + offset, width, height, sigma)
        : same.get(k) ?? same.set(k, await photo(k * 2, width, height, sigma)).get(k);
      images.push({ id: `r${k}`, name: `p${k}.jpg`, data });
    }
    return { body, images };
  };
  const dir = await writePair(join(work, name), await doc(0), await doc(1));
  const size = (side) => readFileSync(join(dir, `${side}.docx`)).length;
  const one = (await photo(0, width, height, sigma)).length;
  console.log(`${name}: ${count} pictures of ${width} x ${height} px, about ${(one / 1e6).toFixed(2)} MB each; files ${(size('old') / 1e6).toFixed(1)} MB and ${(size('new') / 1e6).toFixed(1)} MB`);
  return dir;
}

async function open(browser, dir, { phone = false, dark = false, sample = false, wait = true } = {}) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1400, height: 1000 }, colorScheme: dark ? 'dark' : 'light' });
  const page = await context.newPage();
  const errors = [], outside = [];
  // Every worker the page starts, and whether it ended.
  const workers = [];
  page.on('worker', (w) => { const entry = { url: w.url(), closed: false }; workers.push(entry); w.on('close', () => { entry.closed = true; }); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  await page.goto(origin + '/');
  await page.locator('input[type=file]').nth(0).setInputFiles(join(dir, 'old.docx'));
  await page.locator('input[type=file]').nth(1).setInputFiles(join(dir, 'new.docx'));
  let peak = rendererMiB();
  const timer = sample ? setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200) : undefined;
  const button = page.getByRole('button', { name: 'Compare Files' });
  for (let t = 0; t < 120 && !(await button.isEnabled()) && !(await page.getByText(/DiffDoc compares files up to/).count()); t++) await page.waitForTimeout(500);
  if (!(await button.isEnabled())) {
    // The front desk refused a file before comparing (a limit, IN-5): what the upload box says.
    if (timer) clearInterval(timer);
    const said = (await page.locator('main').innerText()).split('\n').filter((l) => /MB|compare|can't|couldn't/i.test(l));
    return { context, page, errors, outside, seconds: 0, peak, refusedBeforeComparing: said };
  }
  const idle = rendererMiB(); // the page open, the files chosen, nothing compared yet
  const started = Date.now();
  await button.click();
  if (!wait) return { context, page, errors, outside, workers, started, idle };
  await page.waitForSelector('main.results, .message, [role=alert]', { timeout: 900000 });
  const seconds = (Date.now() - started) / 1000;
  if (timer) clearInterval(timer);
  return { context, page, errors, outside, seconds, peak: Math.max(peak, rendererMiB()) };
}

const cardsText = (page) => page.locator('.change').evaluateAll((cards) => cards.map((c) => c.textContent.replace(/\s+/g, ' ').trim()));

const browser = await chromium.launch();
try {
  if (!measure) {
    const dir = await mixedPair();
    const { context, page, errors, outside } = await open(browser, dir);
    const cards = await cardsText(page);
    console.log(`cards: ${cards.join(' | ')}`);
    for (const [label, heading] of [['Image changed', 'Site photos'], ['Image added', 'Site photos'], ['Image removed', 'Plans']]) {
      check(cards.some((c) => c.includes(label) && c.includes(`Under "${heading}"`)), `${label} listed Under "${heading}"`);
    }
    check(cards.length === 3, `three cards (${cards.length})`);
    check(!(await page.getByText(/Pictures inside Word files/).count()), 'no picture notice');
    const tabs = await page.getByRole('tab').allTextContents();
    // The tab row of a Word result (SPEC decision 176 (a)): "TXT, MD and Word: Side by Side,
    // Redline, Text View, Raw Changes". The picture views are for pictures only (VIEW-14).
    check(tabs.map((t) => t.trim()).join(',') === 'Side by Side,Redline,Text View,Raw Changes', `tabs: ${tabs.map((t) => t.trim()).join(', ')} (VIEW-14)`);
    const rows = await page.locator('.para--picture').allTextContents();
    console.log(`picture rows (Side by Side): ${rows.join(' | ')}`);
    check(rows.length === 4, `four picture rows in Side by Side: old and new of the change, the added, the removed (${rows.length})`);
    await page.screenshot({ path: join(out, 'word-side-by-side.png'), fullPage: true });
    await page.getByRole('button', { name: /Image removed/ }).click();
    check(await page.locator('.para--picture.para--current').count() === 1, 'the Image removed card selects its picture row');
    await page.getByRole('tab', { name: 'Redline', exact: true }).click();
    await page.getByRole('button', { name: /Image changed/ }).click();
    check(await page.locator('.para--picture.para--current').count() >= 1, 'in Redline, the Image changed card selects its picture row');
    await page.screenshot({ path: join(out, 'word-redline.png'), fullPage: true });
    check(!errors.length, `console and page errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    check(!(await page.evaluate(() => window.__v)).length, `policy violations: ${JSON.stringify(await page.evaluate(() => window.__v))}`);
    check(!outside.length, `requests outside our origin: ${outside.length ? outside.join(', ') : 0}`);
    await context.close();
    for (const [tag, opts] of [['phone', { phone: true }], ['dark', { dark: true }], ['phone-dark', { phone: true, dark: true }]]) {
      const run = await open(browser, dir, opts);
      const width = await run.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      check(width[0] <= width[1], `${tag}: no sideways page scroll (${width[0]} <= ${width[1]})`);
      check(await run.page.locator('.para--picture').count() === 4, `${tag}: four picture rows`);
      check(!run.errors.length && !(await run.page.evaluate(() => window.__v)).length && !run.outside.length, `${tag}: no errors, no policy violations, no outside requests`);
      await run.page.screenshot({ path: join(out, `word-${tag}.png`), fullPage: true });
      await run.context.close();
    }

    // Cancel in the middle of the picture step of the 23-picture pair (IN-9, PRV-6), with what the user sees then.
    // The Cancel is pressed while the picture step is STILL RUNNING, and that is decided by what the
    // screen shows (the picture line), not after a fixed number of seconds: on a fast machine the
    // comparison can be over before a fixed wait is up (the nightly of 2026-11-26 failed that way:
    // the count was 20 of 23 after 12 s, the comparison was over before the 18 s wait, and the Cancel
    // button was gone). The line is read every 100 ms, and the Cancel is pressed as soon as the
    // picture step is running, its progress has moved (the count and the bar, so that the two checks
    // below can be judged on the readings taken before the Cancel) and the step is not finished.
    // The whole wait is the same 18 s the old loop took. If the comparison ends before the Cancel can
    // be pressed, the check FAILS with a clear message: it is never skipped and it never crashes.
    const heavy = await heavyPair('cancel-23', 23, 2200, 1600, 55);
    const run = await open(browser, heavy, { wait: false });
    const before = run.idle;
    const progress = async () => run.page.evaluate(() => ({
      label: document.querySelector('#progress-label')?.textContent ?? '',
      value: document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') ?? '',
      width: document.querySelector('.progress__fill')?.style.width ?? '',
    }));
    const seen = [];
    let cancelled = false;
    let why = '';
    let during = 0;
    let firstCount = -1;
    let firstBar = -1;
    while (!cancelled && Date.now() - run.started < 18000) {
      const reading = { at: ((Date.now() - run.started) / 1000).toFixed(1), ...(await progress()), renderer: rendererMiB() };
      seen.push(reading);
      const m = /Comparing pictures: (\d+) of (\d+) done/.exec(reading.label);
      if (m) {
        const done = Number(m[1]);
        const total = Number(m[2]);
        if (firstCount < 0) { firstCount = done; firstBar = Number(reading.value); }
        if (done < total && done > firstCount && Number(reading.value) > firstBar) {
          during = rendererMiB();
          await run.page.screenshot({ path: join(out, 'word-mid-picture-step.png'), fullPage: true });
          try {
            await run.page.getByRole('button', { name: 'Cancel', exact: true }).click();
            cancelled = true;
            why = `the Cancel was pressed at ${reading.at} s, while the line read "${reading.label}" (bar ${reading.value}%)`;
          } catch (error) {
            why = `the Cancel could not be pressed at ${reading.at} s: ${String(error?.message ?? error).slice(0, 160)}`;
            break;
          }
        }
      }
      if (!cancelled && await run.page.locator('main.results').count()) { why = 'the comparison was over before the Cancel could be pressed'; break; }
      if (!cancelled) await run.page.waitForTimeout(100);
    }
    const picture = seen.filter((x) => /Comparing pictures: \d+ of \d+ done/.test(x.label));
    const shown = [...picture.slice(0, 2), ...picture.slice(-3)];
    console.log(`while comparing (every 100 ms, ${seen.length} readings in ${((Date.now() - run.started) / 1000).toFixed(1)} s, ${picture.length} of them the picture line): ${shown.map((x) => `${x.at} s "${x.label}" ${x.value}% bar ${x.width}, renderer ${x.renderer} MiB`).join(' | ')}`);
    check(cancelled, `the Cancel was pressed while the picture step was running (${why || 'the picture line never showed a progress that moved'})`);
    check(!(await run.page.locator('main.results').count()), 'still comparing when the Cancel was pressed (the picture step)');
    // Decision 149 (o): the line counts the picture pairs, and the count and the bar only go up. Both
    // are judged on the readings taken before the Cancel.
    const counted = picture.map((x) => { const m = /Comparing pictures: (\d+) of (\d+) done/.exec(x.label); return [Number(m[1]), Number(m[2])]; });
    const bars = picture.map((x) => Number(x.value));
    // The readings are printed as the values they took, one after the other (the same shape as
    // before, with the many readings of the poll folded together).
    const distinct = (xs) => xs.filter((v, i) => i === 0 || v !== xs[i - 1]);
    check(counted.length >= 2 && counted.every(([, n]) => n === 23), `the picture line shows "of 23" in ${counted.length} of ${picture.length} readings`);
    check(counted.length >= 2 && counted.every(([d], k) => k === 0 || d >= counted[k - 1][0]) && counted.at(-1)[0] > counted[0][0], `the count goes up: ${distinct(counted.map(([d]) => d)).join(', ')} (${counted.length} readings)`);
    check(bars.length >= 2 && bars.every((b, k) => k === 0 || b >= bars[k - 1]) && bars.at(-1) > bars[0], `the bar goes up: ${distinct(bars).join(', ')}% (${bars.length} readings)`);
    if (!cancelled) {
      // The Cancel was never pressed: the rest of this case cannot be judged, and the check says so.
      console.log('the Cancel was not pressed, so the rest of this case was not judged');
      await run.context.close();
    } else {
      await run.page.waitForSelector('[role=alert]', { timeout: 30000 });
      await run.page.waitForTimeout(3000);
      const after = rendererMiB();
      const message = (await run.page.locator('[role=alert]').allTextContents()).join(' ');
      check(/Comparison cancelled/.test(message), `after Cancel the page says: ${message}`);
      check(await run.page.getByRole('button', { name: 'Compare Files' }).count() === 1 && !(await run.page.locator('main.results').count()), 'after Cancel the start screen is back, with Compare Files and no result');
      check(run.workers.length > 0 && run.workers.every((w) => w.closed), `every worker ended: ${run.workers.map((w) => `${w.url.split('/').pop()} ${w.closed ? 'ended' : 'RUNNING'}`).join(', ')}`);
      check(!run.errors.length, `Cancel: console and page errors: ${run.errors.length ? run.errors.join(' | ') : 'none'}`);
      check(!(await run.page.evaluate(() => window.__v)).length && !run.outside.length, 'Cancel: no policy violations, no outside requests');
      check(after <= during - 100 && after - before <= 150, `memory falls back: ${before} MiB with the files chosen, ${during} MiB just before Cancel, ${after} MiB 3 s after`);
      await run.page.screenshot({ path: join(out, 'word-cancelled.png'), fullPage: true });
      await run.context.close();
    }
  } else {
    const jobs = [
      ['50 x 2 MB', 50, 2200, 1600, 55],
      ['23 x 2 MB', 23, 2200, 1600, 55],
      ['50 x 0.9 MB', 50, 1500, 1150, 50],
      ['200 x 50 KB, 100 changed', 200, 360, 270, 45, 100, [144, 108]],
      ['50 identical x 0.9 MB', 50, 1500, 1150, 50, 0],
    ];
    const only = option('--only', undefined);
    for (const [name, count, w, h, sigma, changed, shown] of jobs.filter(([n]) => !only || n.includes(only))) {
      const dir = await heavyPair(name.replace(/\W+/g, '-'), count, w, h, sigma, changed, shown);
      const run = await open(browser, dir, { sample: true });
      const refusal = await run.page.locator('.message, [role=alert]').allTextContents();
      const cards = await cardsText(run.page);
      const labels = {};
      for (const c of cards) { const l = /Image \w+|Text \w+|Paragraph \w+/.exec(c)?.[0] ?? c.slice(0, 30); labels[l] = (labels[l] ?? 0) + 1; }
      if (!cards.length) labels.none = (await run.page.locator('main').innerText()).includes('No differences found') ? 'No differences found' : 0;
      if (run.refusedBeforeComparing) {
        console.log(`${name}: not compared, Compare Files stays off; the page says: ${run.refusedBeforeComparing.join(' | ')}`);
        await run.page.screenshot({ path: join(out, `measure-${name.replace(/\W+/g, '-')}.png`) });
        await run.context.close();
        continue;
      }
      console.log(`${name}: ${run.seconds.toFixed(1)} s to the result, renderer peak ${run.peak} MiB; cards ${JSON.stringify(labels)}${refusal.length ? `; message: ${refusal.join(' | ')}` : ''}`);
      check(!run.errors.length, `${name}: console and page errors: ${run.errors.length ? run.errors.join(' | ') : 'none'}`);
      await run.page.screenshot({ path: join(out, `measure-${name.replace(/\W+/g, '-')}.png`) });
      await run.context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
  // The generated Word files (hundreds of MB for --measure) are removed.
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
