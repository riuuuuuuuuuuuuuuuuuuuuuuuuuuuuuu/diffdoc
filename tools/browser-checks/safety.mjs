// The browser safety check (Stage 10 Part C2, plan decision 4 and the owner's answers).
//
// Every scored unsafe-* pair of the answer key (and pdf-28) goes through the built site in
// Chromium, and the screen must give the answer key's answer: the exact message for a pair that
// must be refused, or the correct result for a pair that must be compared.
//
// For every pair the check measures:
// - the time: the result or the message must be on the screen within COMPARE_WAIT (120,000 ms);
// - the memory: the renderer processes' summed VmRSS, sampled every 200 ms as export-measure.mjs
//   does. A pair that must REFUSE must stay under base + 60 MiB (the rule of pdf-pages.mjs, the
//   owner's answer of 2026-11-17); a pair that must COMPARE must stay under 1 GB;
// - that nothing went wrong: no dialog, no request outside our own origin, no policy violation,
//   no console message and no page error, no crash;
// - that the page still works afterwards: a small TXT pair is compared right after, in the same
//   context.
//
// Usage:
//   npm run build && node tools/browser-checks/safety.mjs
//   npm run build && node tools/browser-checks/safety.mjs --self-test   # the check must fail
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a pair fails.
import { createServer as createNetServer } from 'node:net';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { ensureHostileFiles } from '../../scripts/build-hostile-files.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
/** The self-test: one pair with a deliberately wrong expected message must FAIL. */
const selfTest = args.includes('--self-test');
/** One pair only: `--pair unsafe-18-md-deep-nesting`. */
const only = option('--pair', undefined);
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const keyDir = fileURLToPath(new URL('../../answer-key/', import.meta.url));

// The files of the big hostile pairs are built on demand, the way the answer key builds them.
ensureHostileFiles();

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

/** The wait the other checks already use (csp-header.mjs). It is not raised here. */
const COMPARE_WAIT = 120_000;
/** A refusal must not hold more than this above the renderer's memory before the file is given. */
const REFUSAL_OVER = 60;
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

const index = JSON.parse(readFileSync(join(keyDir, 'index.json'), 'utf8'));
const scored = JSON.parse(readFileSync(join(keyDir, 'scored.json'), 'utf8')).pairs;

/** Every scored unsafe-* pair, and pdf-28 (the scanned pages limit). */
const wanted = index.pairs
  .filter((p) => scored.includes(p.id))
  .filter((p) => p.id.startsWith('unsafe-') || p.id.startsWith('pdf-28'))
  .filter((p) => !only || p.id === only)
  .map((p) => {
    const exp = JSON.parse(readFileSync(join(keyDir, p.expected), 'utf8'));
    return { id: p.id, dir: join(keyDir, 'pairs', p.id), expected: exp };
  });

/** The small TXT pair that must still compare after every hostile pair. */
const AFTER = { id: 'text-01-words-edited', dir: join(keyDir, 'pairs', 'text-01-words-edited') };

/**
 * What the screen says for a pair: the message of a refusal, or the cards of a result.
 * The cards are the label and the place of every card on the screen, in the order of the list.
 */
async function screenOf(page) {
  const alert = page.locator('[role=alert]');
  if (await alert.count()) {
    return { kind: 'refused', message: (await alert.first().textContent()) ?? '' };
  }
  const cards = await page.locator('.changes__list [data-change]').evaluateAll((nodes) => nodes.map((n) => ({
    label: n.querySelector('.change__label')?.textContent?.trim() ?? '',
    where: n.querySelector('.change__where')?.textContent?.trim() ?? '',
  })));
  return { kind: 'result', cards };
}

/**
 * The answer key's answer against what the screen says. Returns the problems, empty when the
 * screen agrees with the answer key.
 */
function judge(expected, screen) {
  const problems = [];
  if (expected.outcome === 'refuse') {
    if (screen.kind !== 'refused') problems.push(`expected the refusal "${expected.message}", the screen showed a result`);
    else if (screen.message !== expected.message) problems.push(`message: got "${screen.message}", want "${expected.message}"`);
    return problems;
  }
  if (screen.kind === 'refused') { problems.push(`expected a result, the screen refused: "${screen.message}"`); return problems; }
  const want = expected.changes.map((c) => `${c.label} @ ${c.location}`);
  const got = screen.cards.map((c) => `${c.label} @ ${c.where}`);
  const missing = want.filter((w) => !got.includes(w));
  const extra = got.filter((g) => !want.includes(g));
  for (const m of missing) problems.push(`MISSED ${m}`);
  for (const e of extra) problems.push(`FALSE ALARM ${e}`);
  if (missing.length === 0 && extra.length === 0 && want.length !== got.length) {
    problems.push(`the screen shows ${got.length} cards, the answer key has ${want.length}`);
  }
  return problems;
}

let failed = false;
const browser = await chromium.launch();
try {
  for (const pair of wanted) {
    const exp = pair.expected;
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
    const page = await context.newPage();
    const problems = [];
    page.on('dialog', async (d) => { problems.push(`a dialog appeared: ${d.message()}`); await d.dismiss().catch(() => {}); });
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text().slice(0, 200)}`); });
    page.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) problems.push(`request outside our origin: ${u}`);
    });

    await page.goto(origin + '/');
    await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
    const base = rendererMiB();
    let peak = base;
    const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
    const started = Date.now();
    let screen = { kind: 'none', message: '' };
    let crashed = false;
    try {
      await page.locator('input[type=file]').nth(0).setInputFiles(join(pair.dir, exp.files.old.name));
      await page.locator('input[type=file]').nth(1).setInputFiles(join(pair.dir, exp.files.new.name));
      // The front desk may refuse a file when it is chosen: the message is on the screen then, and
      // the Compare Files button stays off (the Stage 7 polish). So the wait is for one of the two.
      const compareButton = page.getByRole('button', { name: 'Compare Files' });
      const doorStart = Date.now();
      let door = '';
      while (Date.now() - doorStart < COMPARE_WAIT) {
        if (await page.locator('[role=alert]').count()) { door = 'refused'; break; }
        if (await compareButton.isEnabled().catch(() => false)) { door = 'ready'; break; }
        await page.waitForTimeout(250);
      }
      if (door === 'ready') {
        await compareButton.click({ timeout: 30_000 });
        await page.waitForSelector('main.results, [role=alert]', { timeout: COMPARE_WAIT });
      }
      screen = await screenOf(page);
    } catch (error) {
      crashed = true;
      problems.push(`the comparison did not finish: ${String(error).split('\n')[0].slice(0, 160)}`);
    }
    const ms = Date.now() - started;
    clearInterval(timer);
    peak = Math.max(peak, rendererMiB());

    // The page must still work after the hostile file.
    let after = 'not tried';
    try {
      await page.goto(origin + '/');
      await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
      await page.locator('input[type=file]').nth(0).setInputFiles(join(AFTER.dir, 'old.txt'));
      await page.locator('input[type=file]').nth(1).setInputFiles(join(AFTER.dir, 'new.txt'));
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results, [role=alert]', { timeout: COMPARE_WAIT });
      const s = await screenOf(page);
      after = s.kind === 'result' ? `ok (${s.cards.length} cards)` : `refused: ${s.message}`;
      if (s.kind !== 'result') problems.push(`the page did not work afterwards: ${s.message}`);
    } catch (error) {
      after = `failed: ${String(error).split('\n')[0].slice(0, 120)}`;
      problems.push(`the page did not work afterwards: ${after}`);
    }

    const limit = exp.outcome === 'refuse' ? base + REFUSAL_OVER : COMPARE_OVER;
    if (peak > limit) problems.push(`memory: peak ${peak} MiB is over the ${limit} MiB line (base ${base} MiB)`);
    if (ms > COMPARE_WAIT) problems.push(`time: ${ms} ms is over the ${COMPARE_WAIT} ms line`);

    const expected = selfTest ? { ...exp, message: 'A message that is deliberately wrong' } : exp;
    const judgeProblems = judge(expected, screen);
    const all = [...problems, ...judgeProblems];
    const ok = all.length === 0;
    if (!ok) failed = true;
    const shown = screen.kind === 'refused'
      ? `"${screen.message}"`
      : screen.kind === 'result' ? `${screen.cards.length} cards: ${screen.cards.map((c) => `${c.label} @ ${c.where}`).join(' | ')}` : 'nothing';
    console.log(`${pair.id} | ${screen.kind}${crashed ? ' (crash)' : ''} | ${shown} | ${ms} ms | ${peak} MB | ${limit} MB | ${ok ? 'OK' : 'FAIL'}${all.length ? ` | ${all.join(' ; ')}` : ''}`);
    console.log(`   the page afterwards: ${after}`);
    if (pair.id === 'unsafe-39-pdf-deep-nesting') {
      console.log(`   the browser refused it: ${screen.kind === 'refused' ? 'yes' : 'no'}; the message: "${screen.message}"`);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

console.log(failed ? '\nSAFETY CHECK FAILED' : '\nSAFETY CHECK PASSED');
if (failed) process.exit(1);
