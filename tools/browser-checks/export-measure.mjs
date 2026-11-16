// Measures the exports on the built site (Stage 9, plan decision 10): for each pair and each export
// asked for, the time from the click on the export to the saved file, the file's size, and the
// browser's memory: the renderer processes' summed VmRSS from /proc (MiB), before the export, its
// peak while the export is made (sampled every 200 ms), and 3 s after the file is saved.
//
// With --cancel the export is stopped half-way instead: the Cancel is pressed when the progress
// line says half the work is done, and the memory is measured 3 s and 15 s after the Cancel. Nothing
// may be saved when an export is cancelled (plan decision 10).
//
// Usage:
//   node tools/browser-checks/make-export-pairs.ts      # the worst-case pairs, once
//   npm run build && node tools/browser-checks/export-measure.mjs --exports json,html \
//     text-07-hundred-changes export-300-pages-text export-200-areas
//   npm run build && node tools/browser-checks/export-measure.mjs --exports html --cancel \
//     export-300-pages-size
// A pair is looked for in answer-key/pairs, then in tools/browser-checks/pairs. Prints one line per
// export. Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer as createNetServer } from 'node:net';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const exportsAsked = option('--exports', 'json').split(',');
const runs = Number(option('--runs', '1'));
const cancel = args.includes('--cancel');
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const roots = [fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url)), fileURLToPath(new URL('pairs/', import.meta.url))];

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

/** The renderer processes' summed VmRSS, MiB (every Chromium process whose command line says --type=renderer). */
function rendererMiB() {
  let kb = 0;
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      if (!cmd.includes('--type=renderer') || !cmd.includes('chrom')) continue;
      const m = /VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
      if (m) kb += Number(m[1]);
    } catch { /* the process ended */ }
  }
  return Math.round(kb / 1024);
}

const pairFiles = (dir) => {
  const names = readdirSync(dir);
  const pick = (side) => names.find((n) => n.startsWith(`${side}.`));
  return [join(dir, pick('old')), join(dir, pick('new'))];
};

/**
 * Stops an export half-way: the Cancel is pressed when the progress line says half the work is
 * done, and the memory is measured 3 s and 15 s after. Nothing may be saved.
 */
async function cancelExport(page, id) {
  const started = Date.now();
  let saved = false;
  page.on('download', () => { saved = true; });
  await page.locator('.export__button').click();
  await page.locator(`[data-export="${id}"]`).click();
  const button = page.locator('.export__cancel');
  // The Cancel appears after about a second: an export that is over before that cannot be stopped.
  const appeared = await button.waitFor({ timeout: 15_000 }).then(() => true).catch(() => false);
  if (!appeared) {
    await page.waitForTimeout(1000);
    return { cancelled: false, saved, seconds: (Date.now() - started) / 1000, line: await page.locator('#export-off').textContent().catch(() => '') };
  }
  // Half-way: the progress line says how far the export is ("Making the HTML export: 20 of 50 pictures").
  const line = page.locator('#export-off');
  let atHalf = '';
  for (let k = 0; k < 1200; k++) {
    const text = (await line.textContent().catch(() => '')) ?? '';
    const m = /: (\d+) of (\d+)/.exec(text);
    if (m && Number(m[1]) >= Number(m[2]) / 2) { atHalf = text; break; }
    await page.waitForTimeout(100);
  }
  const atCancel = (Date.now() - started) / 1000;
  const before = rendererMiB();
  await button.click();
  await page.waitForTimeout(3000);
  const after3 = rendererMiB();
  await page.waitForTimeout(12000);
  const after15 = rendererMiB();
  return { cancelled: true, saved, atCancel, after3, after15, line: atHalf, before };
}

const browser = await chromium.launch();
try {
  for (const pair of args) {
    const dir = roots.map((r) => join(r, pair)).find((d) => existsSync(d));
    if (!dir) { console.log(`${pair}: not found`); continue; }
    for (let run = 1; run <= runs; run++) {
      const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
      const page = await context.newPage();
      const outside = [];
      page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
      await page.goto(origin + '/');
      const files = pairFiles(dir);
      for (const [k, f] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(f);
      const started = Date.now();
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results', { timeout: 900000 });
      await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
      const compared = (Date.now() - started) / 1000;
      const cards = await page.locator('.changes__list [data-change]').count();
      for (const id of exportsAsked) {
        await page.waitForTimeout(2000);
        if (cancel) {
          const before = rendererMiB();
          const out = await cancelExport(page, id);
          if (!out.cancelled) {
            console.log(`${pair} run ${run}: ${id} was over before the Cancel appeared (${out.seconds.toFixed(1)} s, "${out.line}"): nothing to stop, nothing saved (${out.saved ? 'BUT SOMETHING WAS SAVED' : 'nothing saved'}), renderer ${before} -> ${rendererMiB()} MiB`);
          } else {
            console.log(`${pair} run ${run}: ${id} cancelled half-way (${out.atCancel.toFixed(1)} s, "${out.line}"), renderer ${before} -> ${out.after3} MiB 3 s after -> ${out.after15} MiB 15 s after, saved: ${out.saved ? 'SOMETHING WAS SAVED' : 'nothing'}${outside.length ? `, OUTSIDE REQUESTS: ${outside.join(', ')}` : ''}`);
          }
          continue;
        }
        const before = rendererMiB();
        let peak = before;
        const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
        const t0 = Date.now();
        const wait = page.waitForEvent('download', { timeout: 900000 });
        await page.locator('.export__button').click();
        await page.locator(`[data-export="${id}"]`).click();
        const download = await wait;
        const path = await download.path();
        const seconds = (Date.now() - t0) / 1000;
        await page.waitForTimeout(3000);
        clearInterval(timer);
        const after = rendererMiB();
        const bytes = statSync(path).size;
        console.log(`${pair} run ${run}: ${id} ${seconds.toFixed(1)} s, ${(bytes / 1e6).toFixed(2)} MB, renderer ${before} -> peak ${peak} -> ${after} MiB 3 s after (${cards} cards, compared in ${compared.toFixed(1)} s)${outside.length ? `, OUTSIDE REQUESTS: ${outside.join(', ')}` : ''}`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
