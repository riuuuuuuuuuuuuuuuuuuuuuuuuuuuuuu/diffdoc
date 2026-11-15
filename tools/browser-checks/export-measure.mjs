// Measures the exports on the built site (Stage 9, plan decision 10): for each pair and each export
// asked for, the time from the click on the export to the saved file, the file's size, and the
// browser's memory: the renderer processes' summed VmRSS from /proc (MiB), before the export, its
// peak while the export is made (sampled every 200 ms), and 3 s after the file is saved.
//
// Usage:
//   node tools/browser-checks/make-export-pairs.ts      # the worst-case pairs, once
//   npm run build && node tools/browser-checks/export-measure.mjs --exports json,html \
//     text-07-hundred-changes export-300-pages-text export-200-areas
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
