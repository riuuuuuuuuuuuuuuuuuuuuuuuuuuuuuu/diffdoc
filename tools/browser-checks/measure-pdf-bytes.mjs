// Measures the page's own copy of a PDF pair's bytes (Stage 10 Part E): the renderer's memory after
// the files are chosen, its peak while the pair is compared, and what is left after the garbage is
// collected. Run it against two builds to see the difference.
//
// Usage: node measure-pdf-bytes.mjs --web <the app's directory> --pair <dir with old.pdf and new.pdf>
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const WEB = resolve(option('--web', 'apps/web'));
const PAIR = resolve(option('--pair', '/tmp/opencode/big300'));
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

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

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const { createServer: createNetServer } = await import('node:net');
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: join(WEB, 'dist') }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ args: ['--js-flags=--expose-gc'] });
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin + '/');
  const before = rendererMiB();
  const names = readdirSync(PAIR);
  const pick = (side) => names.find((n) => n.startsWith(`${side}.`));
  for (const [k, name] of [pick('old'), pick('new')].entries()) await page.locator('input[type=file]').nth(k).setInputFiles(join(PAIR, name));
  await page.waitForTimeout(3000);
  const chosen = rendererMiB();
  let peak = chosen;
  const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
  const started = Date.now();
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.waitForSelector('main.results', { timeout: 900000 });
  await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 900000 });
  const seconds = (Date.now() - started) / 1000;
  clearInterval(timer);
  peak = Math.max(peak, rendererMiB());
  const afterCompare = rendererMiB();
  await page.evaluate(() => globalThis.gc?.());
  await page.waitForTimeout(2000);
  const afterGc = rendererMiB();
  const summary = await page.locator('.summary').first().textContent().catch(() => '');
  console.log(`renderer: ${before} MiB empty, ${chosen} MiB with the two files chosen, peak ${peak} MiB, ${afterCompare} MiB after the comparison, ${afterGc} MiB after the forced collection; the comparison took ${seconds.toFixed(1)} s; "${summary?.trim()}"${errors.length ? `; errors: ${errors.join(' | ')}` : ''}`);
  await context.close();
} finally {
  await browser.close();
  await server.httpServer.close();
}
