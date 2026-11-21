// The PDF page-reading service in Chromium (Stage 6 Part C1, SPEC Stage 6 decisions 139 and 142 to 145).
// Builds the page in pdf-pages/ with the web app's Vite config (so the real comparison worker, its page
// workers and the pdf.js fonts and fallbacks are built as on the site), serves it with `vite preview`, which
// sends the Content-Security-Policy as an HTTP header on every response (decision 140), and checks:
// 1. the fast path and the slow path give the same fingerprints on every fixture, in the same renderer,
//    and the fixed hash vector equals Node's (hash.test.ts); the JPEG 2000 and JBIG2 fixtures draw through
//    the served no-WebAssembly fallbacks the same as their Flate reference;
// 2. pdf-04, pdf-05, pdf-06 and pdf-08 are read by the page workers, the same with 1, 4 and the chosen
//    number of workers;
// 3. no console error, no policy violation, no request outside our origin; every worker script carries the
//    header; inside the comparison worker and a page worker, WebAssembly compiles (the reading engine is
//    WebAssembly, and the policy allows it: SPEC decision 159) while eval stays blocked;
// 4. Cancel during a long read: the read stops, and the renderer's memory comes back (measured 3 s,
//    15 s and 30 s after the cancel; the bound is judged on the 30 s reading, because the renderer
//    gives the memory back by itself at about 30 s: SPEC decision 192); a file changed on disk
//    after it was chosen ends the run with MESSAGES.fileUnreadable;
// 5. if the big scratch PDFs exist (/home/kawai/scratch-realworld/), 3 timed runs each of the 300-page text
//    pair, and the refusal of the A300 and C300 scan pairs of Part C0: they are over the limit of 50 scanned
//    pages a file (SPEC decision 161), so the site refuses them before it reads anything, with the approved
//    wording, and asks for no reading engine's files. Skipped,
//    with a message, when they are missing. They are never in the repo.
//
// Usage: node tools/browser-checks/pdf-pages.mjs [--runs 3] [--no-big] [--out file.json]
// The page is given the files as the app gets them: real disk-backed Files from an <input type=file>, set
// with Playwright's setInputFiles. Needs no `npm run build`: it builds its own page. Playwright is not a dependency of the repo: set
// PLAYWRIGHT to its index.mjs, or have "playwright" resolvable from here (README.md). Linux only for the
// memory figures (it reads /proc). Exits with code 1 when a check fails.
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build, preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const RUNS = Number(option('--runs', 3));
const BIG = !args.includes('--no-big');
const OUT = option('--out', undefined);
/**
 * The forced collection (STAGE10_PLAN decision 6): Chromium is started with `--js-flags=--expose-gc`
 * and `gc()` is called in the page and in every live worker before each reading, so a real holder is
 * told apart from memory the browser simply has not collected yet. With `--no-gc` the browser has no
 * `gc()` at all and nothing is forced: that is the "without" number.
 */
const GC = !args.includes('--no-gc');
/** How many times the Cancel is measured (each run is a fresh browser). */
const CANCEL_RUNS = Number(option('--cancel-runs', 3));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEB = join(ROOT, 'apps/web');
const HARNESS = fileURLToPath(new URL('pdf-pages/', import.meta.url));
const FIXTURES = join(ROOT, 'packages/engine/src/readers/pdf/page-fixtures');
const PAIRS = ['pdf-04-page-added', 'pdf-05-pages-reordered', 'pdf-06-image-swapped', 'pdf-08-header-footer-edited'];
const SCRATCH = '/home/kawai/scratch-realworld';
const BIG_PAIRS = [
  // The 300-page text pair: read and measured, as before.
  ['text300', `${SCRATCH}/g6a/pdf/p300.pdf`, `${SCRATCH}/g6a/pdf/p300.pdf`, [], 'read'],
  // The 300-page scan pairs: over the limit of 50 scanned pages a file (SPEC decision 161), so the site
  // refuses them before it reads anything. The check expects the refusal, its wording, and no reading
  // engine's files.
  ['A300', `${SCRATCH}/g6b/pdfs/scan300-old.pdf`, `${SCRATCH}/g6b/pdfs/scan300-new.pdf`, [100, 200], 'refused'],
  ['C300', `${SCRATCH}/g6b/pdfs/c0-C300-old.pdf`, `${SCRATCH}/g6b/pdfs/c0-C300-new.pdf`, [100, 200], 'refused'],
];
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

let failed = false;
const report = { checks: [], fixtures: null, pairs: {}, cancel: null, big: {} };
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); report.checks.push({ ok, line }); if (!ok) failed = true; };

// The page, built into a temporary folder; the check worker's fixtures are put under /files/fixtures/.
const out = mkdtempSync(join(tmpdir(), 'diffdoc-pdf-pages-'));
// The page is the harness's own index.html: the app's Vite config names the app's page as its entry,
// and the app's page cannot be built with the harness as the root (the check could not run at all
// since the config grew that entry in Stage 9 Part E1).
const BUILD = { outDir: out, emptyOutDir: true, rollupOptions: { input: { main: join(HARNESS, 'index.html') } } };
await build({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: BUILD });
cpSync(FIXTURES, join(out, 'files/fixtures'), { recursive: true });
const cancelPair = join(ROOT, 'tools/browser-checks/pairs/pdf-large-cancel');
if (!existsSync(join(cancelPair, 'old.pdf'))) execFileSync(process.execPath, [join(ROOT, 'tools/browser-checks/make-pdfs.ts')], { stdio: 'ignore' });
const bigPresent = BIG_PAIRS.filter(([, o, n]) => existsSync(o) && existsSync(n));

const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: BUILD, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;
const POLICY = (await import(pathToFileURL(join(WEB, 'csp.ts')).href)).CONTENT_SECURITY_POLICY;
const { MESSAGES } = await import(pathToFileURL(join(ROOT, 'packages/engine/src/model/messages.ts')).href);
const { LIMITS } = await import(pathToFileURL(join(ROOT, 'packages/engine/src/model/limits.ts')).href);
/**
 * The refusal of a file with more scanned pages than the limit (SPEC decision 161): the wording is the
 * owner's, and the number in it is the file's own count of scanned pages.
 */
const REFUSED_RE = new RegExp(`^(old|new): This PDF has (\\d+) scanned pages\\. DiffDoc reads up to ${LIMITS.scannedPages} scanned pages\\.$`);

// Renderer memory: the summed RSS of every Chromium renderer process under this Node process.
function processTree(root) {
  const kids = new Map();
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try { const st = readFileSync(`/proc/${d}/stat`, 'utf8'); const ppid = +st.slice(st.lastIndexOf(')') + 2).split(' ')[1]; (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)).push(+d); } catch {}
  }
  const all = []; const walk = (p) => { for (const k of kids.get(p) ?? []) { all.push(k); walk(k); } }; walk(root); return all;
}
const rendererMB = () => {
  let kb = 0;
  for (const p of processTree(process.pid)) {
    try { if (readFileSync(`/proc/${p}/cmdline`, 'utf8').includes('--type=renderer')) kb += +/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p}/status`, 'utf8'))[1]; } catch {}
  }
  return Math.round(kb / 1024);
};
const sampler = () => { const base = rendererMB(); let peak = base; const t = setInterval(() => { peak = Math.max(peak, rendererMB()); }, 25); return { base, stop: () => { clearInterval(t); return { base, peak: Math.max(peak, rendererMB()) }; } }; };

/**
 * The forced collection (STAGE10_PLAN decision 6): every isolate that may still hold memory is asked
 * to collect: the page and every worker that is still alive. A worker that is gone cannot be asked.
 * The number of isolates that collected is returned, so the report says what was asked.
 */
const collect = async (s) => {
  let asked = 0;
  const one = async (w) => {
    try {
      // A worker that is gone, or busy with a page, must not hold the run up: the answer is waited
      // for five seconds and then the isolate is left alone.
      const has = await Promise.race([
        w.evaluate(() => typeof globalThis.gc === 'function'),
        new Promise((r) => setTimeout(() => r('busy'), 5000)),
      ]);
      if (has !== true) return;
      await Promise.race([w.evaluate(() => globalThis.gc()), new Promise((r) => setTimeout(r, 5000))]);
      asked++;
    } catch { /* the worker is gone */ }
  };
  await one(s.page);
  for (const w of s.workers) await one(w);
  return asked;
};

/** One reading of the renderer's memory: the plain one, and the one after the forced collection. */
const read = async (s) => {
  const raw = rendererMB();
  const asked = GC ? await collect(s) : 0;
  const forced = GC ? rendererMB() : raw;
  return { raw, forced, asked };
};

/** The page's own JavaScript heap, in MB (what the page holds, against what the renderer holds). */
const jsHeap = async (s) => {
  try {
    const cdp = await s.context.newCDPSession(s.page);
    await cdp.send('Performance.enable');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    await cdp.detach();
    return { used: Math.round((m.JSHeapUsedSize ?? 0) / 1048576), total: Math.round((m.JSHeapTotalSize ?? 0) / 1048576) };
  } catch { return undefined; }
};

const PROBE = `(async () => {
  await new Promise((r) => setTimeout(r, 0));
  const err = (e) => e.name + ': ' + e.message.slice(0, 80);
  const out = {};
  try { out.eval = String((0, eval)('1')); } catch (e) { out.eval = err(e); }
  try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = 'compiled'; } catch (e) { out.wasm = err(e); }
  return out;
})()`;

/** A fresh browser and page, with every console error, outside request, worker and response header recorded. */
async function session() {
  const browser = await chromium.launch({ args: GC ? ['--js-flags=--expose-gc'] : [] }); // gc() only to measure what Cancel gave back
  const context = await browser.newContext();
  const page = await context.newPage();
  const s = { browser, context, page, errors: [], outside: [], headers: new Map(), workers: [], requests: [] };
  const onConsole = (where) => (m) => { if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) s.errors.push(`${where} ${m.type()}: ${m.text().slice(0, 200)}`); };
  page.on('console', onConsole('page'));
  page.on('pageerror', (e) => s.errors.push('pageerror: ' + e.message));
  page.on('worker', (w) => { s.workers.push(w); w.on('console', onConsole(`worker ${w.url().replace(origin, '')}`)); });
  context.on('request', (r) => { const u = r.url(); s.requests.push(u); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) s.outside.push(u); });
  context.on('response', (r) => { if (r.url().startsWith(origin)) s.headers.set(r.url().replace(origin, ''), r.headers()['content-security-policy'] ?? null); });
  await page.goto(origin + '/index.html');
  await page.waitForFunction(() => window.ready === true);
  return s;
}
/** Puts two files from disk in the page's file inputs, as a user choosing them would. */
const choose = async (page, oldPath, newPath) => { await page.setInputFiles('#old', oldPath); await page.setInputFiles('#new', newPath); };
const strip = (pages) => pages.map(({ slow: _, ...rest }) => rest);

const NAMES = ['one-image', 'one-image-changed', 'shared-image', 'inline-image', 'image-mask', 'two-images', 'grey-jpeg', 'colour-jpeg', 'text-only', 'textless', 'jpx', 'jbig2', 'flate'];
const NODE_SLOW = { 'shared-image': [false, true, true], 'inline-image': [true], 'image-mask': [true], 'two-images': [true] };

try {
  // 1 to 3: fixtures, small pairs, the policy.
  {
    const s = await session();
    const fx = await s.page.evaluate((names) => window.checkFixtures(names), NAMES);
    report.fixtures = fx;
    check(!fx.error, `fixtures read in a worker: ${fx.error ?? 'yes'} (ImageDecoder ${fx.ImageDecoder}, VideoFrame ${fx.VideoFrame})`);
    check(fx.vector === 'c9941ab815940ccf', `hash vector equals Node's: ${fx.vector}`);
    for (const name of NAMES) {
      const f = fx.fixtures?.[name];
      check(f?.equal && f.imagesEqual && f.thumbnailsEqual, `${name}: fast and slow path equal (images ${f?.imagesEqual}, thumbnails ${f?.thumbnailsEqual}, whole ${f?.equal}); slow path used ${JSON.stringify(f?.slowPath)}`);
      const expected = NODE_SLOW[name] ?? Array(f?.pages ?? 0).fill(false);
      check(JSON.stringify(f?.slowPath) === JSON.stringify(expected), `${name}: fallback where Node falls back (${JSON.stringify(expected)})`);
    }
    check(fx.hashes?.['one-image']?.[0] !== fx.hashes?.['one-image-changed']?.[0], 'a changed image gives another hash');
    // pdf.js's no-WebAssembly fallbacks, served from /pdfjs/wasm/ (decision 131): the JPEG 2000 and JBIG2 pages
    // draw the same as the same pattern stored as Flate, and are not blank.
    const vs = (name) => `${name} ${fx.fixtures?.[name]?.thumbHash}, flate ${fx.fixtures?.flate?.thumbHash}`;
    check(fx.fixtures?.flate?.darkest < 128, `flate reference draws its pattern (darkest thumbnail cell ${fx.fixtures?.flate?.darkest})`);
    check(fx.fixtures?.jpx?.thumbHash === fx.fixtures?.flate?.thumbHash, `JPEG 2000 drawn as the Flate reference (${vs('jpx')})`);
    check(fx.fixtures?.jbig2?.thumbHash === fx.fixtures?.flate?.thumbHash, `JBIG2 drawn as the Flate reference (${vs('jbig2')})`);

    for (const pair of PAIRS) {
      await choose(s.page, join(ROOT, 'answer-key/pairs', pair, 'old.pdf'), join(ROOT, 'answer-key/pairs', pair, 'new.pdf'));
      const runs = {};
      for (const workers of [undefined, 1, 4]) runs[workers ?? 'rule'] = await s.page.evaluate((w) => window.readPair(w ?? undefined), workers ?? null);
      const r = runs.rule;
      report.pairs[pair] = { workers: r.workers, ms: r.ms, progress: r.progress, old: r.old, new: r.new };
      check(r.kind === 'pages', `${pair}: read, ${r.old?.length} + ${r.new?.length} pages, ${r.workers} workers chosen, ${r.ms} ms, ${r.progress} progress messages`);
      for (const k of ['1', '4']) check(runs[k].kind === 'pages' && JSON.stringify(strip(runs[k].old)) === JSON.stringify(strip(r.old)) && JSON.stringify(strip(runs[k].new)) === JSON.stringify(strip(r.new)), `${pair}: the same fingerprints with ${k} worker(s)`);
    }
    // A file changed on disk after it was chosen: the browser can no longer read it.
    const tmp = mkdtempSync(join(tmpdir(), 'diffdoc-changed-'));
    const changedPath = join(tmp, 'new.pdf');
    cpSync(join(ROOT, 'answer-key/pairs', PAIRS[0], 'new.pdf'), changedPath);
    await choose(s.page, join(ROOT, 'answer-key/pairs', PAIRS[0], 'old.pdf'), changedPath);
    writeFileSync(changedPath, Buffer.concat([readFileSync(changedPath), Buffer.from('\n% changed\n')]));
    const changed = await s.page.evaluate(() => window.readPair());
    rmSync(tmp, { recursive: true, force: true });
    report.changedOnDisk = changed;
    check(changed.kind === 'refused' && changed.detail === `new: ${MESSAGES.fileUnreadable}`, `a file changed on disk after it was chosen: ${changed.kind} (${changed.detail})`);
    const compareWorker = s.workers.find((w) => /compare\.worker/.test(w.url()));
    const probe = compareWorker ? await compareWorker.evaluate(PROBE) : null;
    // The reading engine is WebAssembly, so the policy allows it to compile (SPEC decision 159).
    // eval stays blocked: the policy does not allow it.
    check(probe?.wasm === 'compiled' && probe?.eval.startsWith('EvalError'), `comparison worker: WebAssembly ${probe?.wasm}; eval ${probe?.eval}`);
    const scripts = [...s.headers.keys()].filter((u) => /worker-.*\.js$/.test(u));
    check(scripts.some((u) => /pages\.worker/.test(u)) && scripts.every((u) => s.headers.get(u) === POLICY), `worker scripts with the header: ${scripts.join(', ')}`);
    check([...s.headers.values()].every((h) => h === POLICY), `every response from our origin has the header (${s.headers.size})`);
    check(!(await s.page.evaluate(() => window.violations)).length, 'policy violations on the page: none');
    check(!s.outside.length, `requests outside our origin: ${s.outside.length}`);
    check(!s.errors.length, `console errors: ${s.errors.length ? s.errors.join(' | ') : 'none'}`);
    const pdfjsFiles = [...s.headers.keys()].filter((u) => u.startsWith('/pdfjs/'));
    for (const file of ['/pdfjs/wasm/openjpeg_nowasm_fallback.js', '/pdfjs/wasm/jbig2_nowasm_fallback.js']) {
      check(s.headers.get(file) === POLICY, `${file} loaded, with the header`);
    }
    report.fixtureSession = { errors: s.errors, scripts, pdfjsFiles };
    await s.browser.close();
  }

  // 4: Cancel during a long read (the biggest pair present), memory before, at the peak and after.
  {
    // The pair must be slow to read but within the limits. The 300-page scan pair (A300) is
    // refused now: Stage 7 Part F's limit is 50 scanned pages a file (SPEC decision 161), so
    // the 300-page text pair of make-pdfs.ts is used.
    const [name, o, n] = ['pdf-large-cancel'];
    const runs = [];
    for (let k = 0; k < CANCEL_RUNS; k++) {
      const s = await session();
      await choose(s.page, o ?? join(cancelPair, 'old.pdf'), n ?? join(cancelPair, 'new.pdf'));
      await s.page.waitForTimeout(1000);
      const mem = sampler();
      await s.page.evaluate(() => window.startLong());
      await s.page.waitForFunction(() => window.longProgress >= 20, null, { timeout: 300000, polling: 100 });
      const pageWorker = s.workers.find((w) => /pages\.worker/.test(w.url()));
      const probe = pageWorker ? await pageWorker.evaluate(PROBE).catch((e) => ({ wasm: String(e), eval: '' })) : null;
      const during = rendererMB();
      const at = Date.now();
      const outcome = await s.page.evaluate(() => window.cancel());
      const cancelMs = Date.now() - at;
      const progressAtCancel = await s.page.evaluate(() => window.longProgress);
      // The forced collection (decision 6): the reading is taken, then every isolate that may hold
      // memory is asked to collect, and the reading is taken again.
      await s.page.waitForTimeout(3000);
      const at3 = await read(s);
      await s.page.waitForTimeout(12000);
      const { base, peak } = mem.stop();
      const at15 = await read(s);
      // The renderer gives the memory back by itself at about 30 s after the Cancel (SPEC decision
      // 192), so the bound is judged on the reading 30 s after the Cancel. The 3 s and the 15 s
      // readings are printed as well, so the way the memory comes back is written down.
      await s.page.waitForTimeout(15000);
      const at30 = await read(s);
      const progressLater = await s.page.evaluate(() => window.longProgress);
      const live = s.workers.filter((w) => /pages\.worker|compare\.worker/.test(w.url())).length;
      const heap = await jsHeap(s);
      // The bound is judged on the reading 30 s after the cancel: the memory comes back with time.
      const bound = base + Math.max(60, 0.2 * (peak - base));
      // The number the bound is judged on: the forced one when the collection is forced, the plain
      // one when it is not (--no-gc). Both are written down.
      const judged = GC ? at30.forced : at30.raw;
      const run = { base, during, peak, at3, at15, at30, bound, judged, cancelMs, outcome, progressAtCancel, progressLater, live, heap };
      runs.push(run);
      report.cancel = report.cancel ?? { pair: name, runs: [] };
      report.cancel.runs.push(run);
      console.log(`     cancel run ${k + 1}: base ${base} MB, peak ${peak} MB, 3 s after ${at3.raw} MB (${at3.forced} MB after the forced collection), 15 s after ${at15.raw} MB (${at15.forced} MB after the forced collection), 30 s after ${at30.raw} MB (${at30.forced} MB after the forced collection), bound ${Math.round(bound)} MB, page JS heap ${heap ? `${heap.used} MB used of ${heap.total} MB` : 'not readable'}`);
      check(probe?.wasm === 'compiled' && probe?.eval.startsWith('EvalError'), `cancel (${name}): page worker: WebAssembly ${probe?.wasm}; eval ${probe?.eval}`);
      check(outcome === 'cancelled' && progressLater === progressAtCancel, `cancel (${name}) run ${k + 1}: outcome ${outcome} in ${cancelMs} ms at page ${progressAtCancel}; no progress after it`);
      check(judged <= bound, `cancel (${name}) run ${k + 1}: renderer memory ${base} MB before, ${peak} MB peak, ${at3.raw} MB 3 s after cancel (${at3.forced} MB with the forced collection), ${at15.raw} MB 15 s after cancel (${at15.forced} MB with the forced collection), ${at30.raw} MB 30 s after cancel (${at30.forced} MB with the forced collection) (bound ${Math.round(bound)} MB; ${live} workers seen in total)`);
      check(!s.errors.length, `cancel run ${k + 1}: console errors: ${s.errors.length ? s.errors.join(' | ') : 'none'}`);
      await s.browser.close();
    }
  }

  // 5: the big pairs, a fresh browser for every run.
  if (!BIG) console.log('skip big pairs: --no-big');
  for (const [name, oldPath, newPath, changed, expectation] of BIG_PAIRS) {
    if (!BIG) break;
    if (!bigPresent.some(([k]) => k === name)) { console.log(`skip ${name}: its files are not in ${SCRATCH}`); continue; }
    for (const forced of name === 'C300' ? [undefined, 4] : [undefined]) {
      const label = forced ? `${name} (4 workers forced)` : name;
      const runs = [];
      for (let k = 0; k < RUNS; k++) {
        const s = await session();
        await choose(s.page, oldPath, newPath);
        await s.page.waitForTimeout(1000);
        const mem = sampler();
        const r = await s.page.evaluate((w) => window.readPair(w ?? undefined), forced ?? null);
        const { base, peak } = mem.stop();
        const differ = r.kind === 'pages' ? r.old.flatMap((p, i) => (JSON.stringify(p.images.map((x) => x.split(' ').pop())) !== JSON.stringify(r.new[i].images.map((x) => x.split(' ').pop())) || p.thumb !== r.new[i].thumb ? [p.n] : [])) : null;
        // The reading engine's files: a pair that is refused asks for none.
        const tesseract = [...new Set(s.requests.filter((u) => u.includes('/tesseract/')).map((u) => u.split('/tesseract/')[1]))].sort();
        runs.push({ ms: r.ms, workers: r.workers, base, peak, differ, slowPages: r.kind === 'pages' ? r.old.filter((p) => p.slow).length + r.new.filter((p) => p.slow).length : null, errors: s.errors.length, kind: r.kind, detail: r.detail, tesseract });
        console.log(`     ${label} run ${k + 1}: ${r.kind} ${r.ms} ms, ${r.workers} workers, renderer ${base} -> ${peak} MB, differing pages ${JSON.stringify(differ)}${r.detail ? `, ${r.detail}` : ''}${tesseract.length ? `, ${tesseract.length} /tesseract/ file(s) asked for` : ', no /tesseract/ file asked for'}`);
        await s.browser.close();
      }
      const stat = (xs) => { const v = [...xs].sort((a, b) => a - b); return [v[0], v[Math.floor(v.length / 2)], v.at(-1)]; };
      report.big[label] = { runs, seconds: stat(runs.map((x) => x.ms / 1000)), peakMB: stat(runs.map((x) => x.peak)) };
      if (expectation === 'refused') {
        // Over the limit of 50 scanned pages a file (SPEC decision 161): the file is refused before it is
        // read, with the owner's wording, and no reading engine's files are asked for.
        const worded = runs.every((x) => x.kind === 'refused' && REFUSED_RE.test(x.detail) && Number(REFUSED_RE.exec(x.detail)[2]) > LIMITS.scannedPages);
        check(worded, `${label}: refused with the approved wording (${runs[0].detail})`);
        check(runs.every((x) => !x.tesseract.length), `${label}: no /tesseract/ file asked for (${runs.map((x) => x.tesseract.length).join(', ')})`);
        check(runs.every((x) => !x.errors), `${label}: no console error (${runs.map((x) => x.errors).join(', ')})`);
      } else {
        check(runs.every((x) => x.kind === 'pages' && !x.errors && JSON.stringify(x.differ) === JSON.stringify(changed)),
          `${label}: ${runs[0].workers} workers; s ${report.big[label].seconds.map((v) => v.toFixed(1)).join(' / ')}; peak MB ${report.big[label].peakMB.join(' / ')}; differing pages ${JSON.stringify(runs[0].differ)} (expected ${JSON.stringify(changed)})`);
      }
    }
  }
} finally {
  await new Promise((r) => server.httpServer.close(r));
  rmSync(out, { recursive: true, force: true });
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
}
process.exitCode = failed ? 1 : 0;
