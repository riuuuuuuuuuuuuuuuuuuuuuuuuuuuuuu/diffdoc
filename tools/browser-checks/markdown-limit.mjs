// The Markdown limit on the built site (SPEC Stage 10 decision 188).
//
// Two cases, both on the real site in Chromium:
// - md-08: a megabyte of ordinary Markdown against a megabyte of ordinary Markdown. The
//   result must come, and the time and the renderer's peak are printed.
// - md-06: a megabyte of "[a]", the worst case of the CommonMark parser. The reading
//   never finishes, so the page must end the worker after 60 seconds and show
//   MESSAGES.mdTooComplex. The peak must stay under 1 GB.
// And after that: a small TXT pair must compare fine in the same context.
//
// Usage:
//   npm run build && node tools/browser-checks/markdown-limit.mjs
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer as createNetServer } from 'node:net';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { ensureHostileFiles } from '../../scripts/build-hostile-files.mjs';
import { MESSAGES } from '../../packages/engine/src/model/messages.ts';
import { LIMITS } from '../../packages/engine/src/model/limits.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const keyDir = fileURLToPath(new URL('../../answer-key/', import.meta.url));

// The files of the 1 MB pairs are built on demand, the way the answer key builds them.
ensureHostileFiles();

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

/** The wait the other checks use (csp-header.mjs). It is not raised here. */
const COMPARE_WAIT = 120_000;
/** A comparison must stay under this. */
const COMPARE_OVER = 1024;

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

/** What the screen says: the message of a refusal, or the cards of a result. */
async function screenOf(page) {
  const alert = page.locator('[role=alert]');
  if (await alert.count()) return { kind: 'refused', message: (await alert.first().textContent()) ?? '' };
  const cards = await page.locator('.changes__list [data-change]').evaluateAll((nodes) => nodes.map((n) => ({
    label: n.querySelector('.change__label')?.textContent?.trim() ?? '',
    where: n.querySelector('.change__where')?.textContent?.trim() ?? '',
  })));
  return { kind: 'result', cards };
}

/** The two files of a pair of the answer key. */
const pairFiles = (id) => {
  const dir = join(keyDir, 'pairs', id);
  const names = readdirSync(dir);
  const pick = (side) => names.find((n) => n.startsWith(`${side}.`));
  return [join(dir, pick('old')), join(dir, pick('new'))];
};

/**
 * One case: the two files are given, the comparison is started, and the result or the
 * message is waited for. The time and the renderer's peak are measured.
 */
async function runCase(page, id, { wait = COMPARE_WAIT } = {}) {
  const [oldPath, newPath] = pairFiles(id);
  await page.goto(origin + '/');
  await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
  const base = rendererMiB();
  let peak = base;
  const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
  const started = Date.now();
  await page.locator('input[type=file]').nth(0).setInputFiles(oldPath);
  await page.locator('input[type=file]').nth(1).setInputFiles(newPath);
  const compareButton = page.getByRole('button', { name: 'Compare Files' });
  const doorStart = Date.now();
  let door = '';
  while (Date.now() - doorStart < wait) {
    if (await page.locator('[role=alert]').count()) { door = 'refused'; break; }
    if (await compareButton.isEnabled().catch(() => false)) { door = 'ready'; break; }
    await page.waitForTimeout(250);
  }
  if (door === 'ready') {
    await compareButton.click({ timeout: 30_000 });
    await page.waitForSelector('main.results, [role=alert]', { timeout: wait });
  }
  const ms = Date.now() - started;
  clearInterval(timer);
  peak = Math.max(peak, rendererMiB());
  return { ...(await screenOf(page)), ms, base, peak };
}

let failed = false;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const problems = [];
  page.on('dialog', async (d) => { problems.push(`a dialog appeared: ${d.message()}`); await d.dismiss().catch(() => {}); });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text().slice(0, 160)}`); });

  // (1) A megabyte of ordinary Markdown: the result comes.
  const one = await runCase(page, 'md-08-one-mb');
  const oneCards = one.kind === 'result' ? one.cards.map((c) => `${c.label} @ ${c.where}`).join(' | ') : one.message;
  console.log(`md-08-one-mb | ${one.kind} | ${oneCards} | ${one.ms} ms | ${one.peak} MB (base ${one.base}) | limit ${COMPARE_OVER} MB`);
  if (one.kind !== 'result') { problems.push(`expected a result, the screen said "${one.message}"`); }
  else if (!one.cards.length) problems.push('the result has no cards');
  if (one.peak > COMPARE_OVER) problems.push(`memory: peak ${one.peak} MiB is over the ${COMPARE_OVER} MiB line`);

  // (2) A megabyte of "[a]": the reading never finishes, so the page stops it after the
  // limit and says why.
  const two = await runCase(page, 'md-06-too-complex-links');
  console.log(`md-06-too-complex-links | ${two.kind} | "${two.message}" | ${two.ms} ms | ${two.peak} MB (base ${two.base}) | limit ${COMPARE_OVER} MB`);
  if (two.kind !== 'refused') problems.push(`expected the message of the reading limit, the screen said "${two.kind}"`);
  else if (two.message !== MESSAGES.mdTooComplex) problems.push(`message: got "${two.message}", want "${MESSAGES.mdTooComplex}"`);
  if (two.ms < LIMITS.mdReadSeconds * 1000) problems.push(`the message came after ${two.ms} ms, before the ${LIMITS.mdReadSeconds} s limit`);
  if (two.ms > LIMITS.mdReadSeconds * 1000 + 20_000) problems.push(`the message came after ${two.ms} ms, more than 20 s past the limit`);
  if (two.peak > COMPARE_OVER) problems.push(`memory: peak ${two.peak} MiB is over the ${COMPARE_OVER} MiB line`);

  // (3) The page still works: a small TXT pair compares fine in the same context.
  const [oldPath, newPath] = pairFiles('text-01-words-edited');
  await page.goto(origin + '/');
  await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
  await page.locator('input[type=file]').nth(0).setInputFiles(oldPath);
  await page.locator('input[type=file]').nth(1).setInputFiles(newPath);
  const button = page.getByRole('button', { name: 'Compare Files' });
  const start = Date.now();
  let door = '';
  while (Date.now() - start < COMPARE_WAIT) {
    if (await page.locator('[role=alert]').count()) { door = 'refused'; break; }
    if (await button.isEnabled().catch(() => false)) { door = 'ready'; break; }
    await page.waitForTimeout(250);
  }
  if (door === 'ready') {
    await button.click({ timeout: 30_000 });
    await page.waitForSelector('main.results, [role=alert]', { timeout: COMPARE_WAIT });
  }
  const after = await screenOf(page);
  console.log(`text-01-words-edited (after the limit) | ${after.kind} | ${after.kind === 'result' ? `${after.cards.length} cards` : after.message}`);
  if (after.kind !== 'result' || !after.cards.length) problems.push('the page did not work after the message');
  if (problems.length) { failed = true; console.log(`problems: ${problems.join(' ; ')}`); }
  await context.close();
} finally {
  await browser.close();
  await server.close();
}

console.log(failed ? '\nMARKDOWN LIMIT CHECK FAILED' : '\nMARKDOWN LIMIT CHECK PASSED');
if (failed) process.exit(1);
