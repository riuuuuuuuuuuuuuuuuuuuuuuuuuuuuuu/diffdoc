// The OCR engine in the browser, under our own policy (Stage 7 Part B, the spike).
//
// Builds the page in ocr-spike/ with the web app's Vite config (so the OCR worker, its own worker
// inside it, and the OCR files served from /tesseract/ are built as on the site), serves it with
// `vite preview`, which sends the Content-Security-Policy as an HTTP header on every response
// (decision 140), and measures:
//  1. the reading runs at all under the policy (the core compiles, the model loads from our origin),
//     in Chromium and in Firefox;
//  2. the time per page at 200, 250 and 300 dpi, on the answer key's scanned page (pdf-09) and on a
//     scanned page with 300 words;
//  3. the renderer's peak memory while reading 1, 10 and 50 scanned pages, with one engine at a
//     time (decision 9);
//  4. the worst case: two files of 50 scanned pages each: the time and the peak memory;
//  5. that nothing is fetched from outside our origin, that the model is served from our own site,
//     and how much a first reading downloads.
//
// Usage: node tools/browser-checks/ocr-spike.mjs [--browser chromium|firefox] [--phase read,cache,memory,worst] [--out file.json]
// The phases are separate so a long one can be run on its own; the report file is written after
// every phase, so a run that is cut short still leaves its numbers.
// Needs the OCR model: node scripts/fetch-ocr-model.mjs. Needs the scratch PDFs:
// tools/answer-key/.venv/bin/python tools/browser-checks/make-ocr-pdfs.py. Playwright is not a
// dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md). The memory figures are Linux
// only (they read /proc). Exits with code 1 when a check fails.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const BROWSER = option('--browser', 'chromium');
const PHASES = option('--phase', 'read,cache,memory,worst').split(',').map((p) => p.trim());
const OUT = option('--out', undefined);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEB = join(ROOT, 'apps/web');
const HARNESS = join(ROOT, 'tools/browser-checks/ocr-spike');
const PAIRS = join(ROOT, 'answer-key/pairs');
const SCRATCH = join(ROOT, 'tools/browser-checks/pairs/ocr-spike');
const PLAYWRIGHT = process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright';
const { chromium, firefox } = await import(PLAYWRIGHT);

let failed = false;
const report = { browser: BROWSER, checks: [], readings: {}, memory: {}, worst: null, downloads: null, cache: null };
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); report.checks.push({ ok, line }); if (!ok) failed = true; };
const save = () => { if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1)); };

// The files the measurements need.
const SCAN_09 = join(PAIRS, 'pdf-09-scanned-text-edited/old.pdf');
const WORDS_300 = join(SCRATCH, 'words300-old.pdf');
const WORDS_300_NEW = join(SCRATCH, 'words300-new.pdf');
const FIFTY_OLD = join(SCRATCH, 'fifty-old.pdf');
const FIFTY_NEW = join(SCRATCH, 'fifty-new.pdf');
for (const file of [SCAN_09, WORDS_300, WORDS_300_NEW, FIFTY_OLD, FIFTY_NEW]) {
  if (!existsSync(file)) {
    console.error(`missing ${file}: run tools/answer-key/.venv/bin/python tools/browser-checks/make-ocr-pdfs.py`);
    process.exit(1);
  }
}
if (!existsSync(join(ROOT, 'answer-key/.cache/ocr/eng.traineddata.gz'))) {
  console.error('the OCR model is missing: run node scripts/fetch-ocr-model.mjs');
  process.exit(1);
}

// The page, built into a temporary folder.
const out = mkdtempSync(join(tmpdir(), 'diffdoc-ocr-spike-'));
await build({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } });

const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: out }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;
const POLICY = (await import(pathToFileURL(join(WEB, 'csp.ts')).href)).CONTENT_SECURITY_POLICY;

// The renderer's memory: the summed RSS of every Chromium renderer process under this Node process.
function processTree(root) {
  const kids = new Map();
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try { const st = readFileSync(`/proc/${d}/stat`, 'utf8'); const ppid = +st.slice(st.lastIndexOf(')') + 2).split(' ')[1]; (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)).push(+d); } catch { /* gone */ }
  }
  const all = [];
  const walk = (p) => { for (const k of kids.get(p) ?? []) { all.push(k); walk(k); } };
  walk(root);
  return all;
}
const rendererMB = () => {
  let kb = 0;
  for (const p of processTree(process.pid)) {
    try { if (readFileSync(`/proc/${p}/cmdline`, 'utf8').includes('--type=renderer')) kb += +/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p}/status`, 'utf8'))[1]; } catch { /* gone */ }
  }
  return Math.round(kb / 1024);
};
const sampler = () => { const base = rendererMB(); let peak = base; const t = setInterval(() => { peak = Math.max(peak, rendererMB()); }, 25); return { base, stop: () => { clearInterval(t); return { base, peak: Math.max(peak, rendererMB()) }; } }; };

/** A browser and page with every console error, request outside our origin and response header recorded. */
async function session(browserName = BROWSER) {
  const type = browserName === 'firefox' ? firefox : chromium;
  const browser = await type.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  const s = { browser, context, page, errors: [], outside: [], headers: new Map(), fetched: [], workers: [] };
  const onConsole = (where) => (m) => { if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) s.errors.push(`${where} ${m.type()}: ${m.text().slice(0, 200)}`); };
  page.on('console', onConsole('page'));
  page.on('pageerror', (e) => s.errors.push('pageerror: ' + e.message));
  page.on('worker', (w) => { s.workers.push(w); w.on('console', onConsole(`worker ${w.url().replace(origin, '')}`)); });
  context.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) s.outside.push(u); });
  context.on('response', (r) => { const u = r.url(); if (u.startsWith(origin)) s.headers.set(u.replace(origin, ''), r.headers()['content-security-policy'] ?? null); });
  context.on('requestfinished', (r) => { const u = r.url(); if (u.startsWith(origin)) s.fetched.push(u.replace(origin, '')); });
  await page.goto(origin + '/index.html');
  await page.waitForFunction(() => window.ready === true);
  return s;
}

const choose = async (page, oldPath, newPath) => {
  await page.setInputFiles('#old', oldPath);
  if (newPath) await page.setInputFiles('#new', newPath);
};

/** The reading, as the page's worker does it. */
const read = (page, options) => page.evaluate((o) => window.ocr(o), options);

/** What a reading tells us, without the pages' text. */
const summary = (r) => ({
  engineMs: Math.round(r.engineMs),
  totalMs: Math.round(r.totalMs),
  probe: r.probe,
  pages: r.pages.map((p) => ({ page: p.page, skipped: p.skipped, drawMs: Math.round(p.drawMs), ocrMs: Math.round(p.ocrMs), words: p.words, confidence: Math.round(p.meanWordConfidence), chars: p.chars })),
});

/** The size of the files a first reading downloads, as they are served. */
const servedSizes = (paths) => Object.fromEntries(paths.map((p) => [p, statSync(join(out, p)).size]));

try {
  if (BROWSER === 'chromium' && PHASES.includes('read')) {
    // 1 and 2: the reading runs under the policy, at three resolutions, on two pages.
    const s = await session('chromium');
    const readings = {};
    for (const [name, file] of [['pdf-09', SCAN_09], ['words300', WORDS_300]]) {
      await choose(s.page, file);
      for (const dpi of [200, 250, 300]) {
        const r = await read(s.page, { dpi });
        readings[`${name}-${dpi}`] = summary(r);
        console.log(`     ${name} at ${dpi} dpi: ${r.error ? r.error : `${r.pages.length} page(s), engine ${Math.round(r.engineMs)} ms, total ${Math.round(r.totalMs)} ms`}`);
      }
    }
    report.readings = readings;
    const pdf09 = readings['pdf-09-300'];
    const words300 = readings['words300-300'];
    check(pdf09.pages.length === 1 && pdf09.pages[0].words > 0, `pdf-09 read at 300 dpi: ${pdf09.pages[0]?.words} words, confidence ${pdf09.pages[0]?.confidence}`);
    check(words300.pages[0].words > 200, `the 300-word page read at 300 dpi: ${words300.pages[0]?.words} words, confidence ${words300.pages[0]?.confidence}`);
    check(readings['pdf-09-300'].pages[0].ocrMs < 20000, `a page at 300 dpi takes ${readings['pdf-09-300'].pages[0]?.ocrMs} ms`);
    check(!s.errors.length, `console errors: ${s.errors.length ? s.errors.join(' | ') : 'none'}`);
    check(!s.outside.length, `requests outside our origin: ${s.outside.length ? s.outside.join(' | ') : 'none'}`);
    const violations = await s.page.evaluate(() => window.violations);
    check(!violations.length, `policy violations on the page: ${violations.length ? violations.join(' | ') : 'none'}`);
    const scripts = [...s.headers.keys()].filter((u) => /worker-.*\.js$/.test(u));
    check(scripts.length > 0 && scripts.every((u) => s.headers.get(u) === POLICY), `worker scripts with the policy header: ${scripts.join(', ')}`);
    const tesseractFiles = [...s.headers.keys()].filter((u) => u.startsWith('/tesseract/'));
    check(tesseractFiles.some((u) => u.endsWith('eng.traineddata.gz')) && tesseractFiles.some((u) => /tesseract-core-.*\.wasm\.js$/.test(u)), `the model and a core build came from our own site: ${tesseractFiles.join(', ')}`);
    check(tesseractFiles.every((u) => s.headers.get(u) === POLICY), `every OCR file came with the policy header: ${tesseractFiles.length} file(s)`);
    const probe = pdf09.probe ?? {};
    check(probe.wasm === 'compiled', `in the reading's worker: WebAssembly ${probe.wasm}, eval ${probe.eval}, new Function ${probe.function}`);
    check(probe.eval !== 'allowed' && probe.function !== 'allowed', `in the reading's worker: eval and new Function stay blocked (${probe.eval}, ${probe.function})`);
    const served = servedSizes(tesseractFiles);
    const total = Object.values(served).reduce((a, b) => a + b, 0);
    report.downloads = { files: served, totalBytes: total };
    console.log(`     a first reading downloads ${(total / 1e6).toFixed(1)} MB: ${Object.entries(served).map(([k, v]) => `${k.split('/').pop()} ${(v / 1e6).toFixed(1)} MB`).join(', ')}`);
    await s.browser.close();
    save();
  }

  if (BROWSER === 'chromium' && PHASES.includes('cache')) {
    // The second reading in the same browser: the model comes from the browser's own cache.
    const s2 = await session('chromium');
    await choose(s2.page, SCAN_09);
    const first = await read(s2.page, { dpi: 300 });
    const firstFetched = [...s2.fetched];
    await s2.page.reload();
    await s2.page.waitForFunction(() => window.ready === true);
    await choose(s2.page, SCAN_09);
    const second = await read(s2.page, { dpi: 300 });
    const after = [...s2.fetched].slice(firstFetched.length);
    report.cache = {
      firstEngineMs: Math.round(first.engineMs),
      firstTotalMs: Math.round(first.totalMs),
      secondEngineMs: Math.round(second.engineMs),
      secondTotalMs: Math.round(second.totalMs),
      fetchedAfterReload: after.sort(),
    };
    console.log(`     the first reading: engine ${Math.round(first.engineMs)} ms, total ${Math.round(first.totalMs)} ms; after a reload: engine ${Math.round(second.engineMs)} ms, total ${Math.round(second.totalMs)} ms`);
    console.log(`     after the reload, the browser asked for: ${after.sort().join(', ')}`);
    check(!after.includes('/tesseract/eng.traineddata.gz'), 'the model was not fetched again after a reload (the browser kept it)');
    check(second.engineMs < first.engineMs, `the engine starts faster with the model in the browser's cache: ${Math.round(first.engineMs)} ms -> ${Math.round(second.engineMs)} ms`);
    await s2.browser.close();
    save();
  }

  if (BROWSER === 'chromium' && PHASES.includes('memory')) {
    // 3: the peak memory while reading 1, 10 and 50 pages.
    for (const pages of [1, 10, 50]) {
      const s3 = await session('chromium');
      await choose(s3.page, FIFTY_OLD);
      await s3.page.waitForTimeout(500);
      const mem = sampler();
      const r = await read(s3.page, { dpi: 300, maxPages: pages });
      const { base, peak } = mem.stop();
      report.memory[`${pages}-pages`] = { base, peak, ...summary(r) };
      console.log(`     ${pages} page(s): renderer ${base} -> ${peak} MB, ${Math.round(r.totalMs)} ms, ${r.pages.length} page(s) read`);
      check(r.pages.length === pages && r.pages.every((p) => p.words > 0), `${pages} page(s) read: ${r.pages.length} page(s), ${r.pages.length ? r.pages[0].words : 0} words on the first`);
      check(!s3.errors.length, `${pages} page(s): console errors: ${s3.errors.length ? s3.errors.join(' | ') : 'none'}`);
      await s3.browser.close();
      save();
    }
    // The same 50 pages at 200 dpi, the plan's other answer if a page takes too long.
    const s4 = await session('chromium');
    await choose(s4.page, FIFTY_OLD);
    await s4.page.waitForTimeout(500);
    const mem = sampler();
    const r = await read(s4.page, { dpi: 200, maxPages: 50 });
    const { base, peak } = mem.stop();
    report.memory['50-pages-200dpi'] = { base, peak, ...summary(r) };
    console.log(`     50 page(s) at 200 dpi: renderer ${base} -> ${peak} MB, ${Math.round(r.totalMs)} ms`);
    check(r.pages.length === 50, `50 pages at 200 dpi read: ${r.pages.length}`);
    await s4.browser.close();
    save();
  }

  if (BROWSER === 'chromium' && PHASES.includes('text')) {
    // What the reading actually read, next to the text that is in the file.
    const s6 = await session('chromium');
    await choose(s6.page, SCAN_09);
    const r = await read(s6.page, { dpi: 300 });
    report.text = { 'pdf-09': r.pages.map((p) => p.text) };
    console.log(`     pdf-09 read: ${JSON.stringify(r.pages[0]?.text)}`);
    await choose(s6.page, WORDS_300);
    const w = await read(s6.page, { dpi: 300 });
    report.text['words300'] = w.pages.map((p) => p.text);
    console.log(`     words300 read: ${JSON.stringify(w.pages[0]?.text?.slice(0, 600))}`);
    await s6.browser.close();
    save();
  }

  if (BROWSER === 'chromium' && PHASES.includes('worst')) {
    // 4: the worst case, two files of 50 scanned pages each.
    const s5 = await session('chromium');
    await choose(s5.page, FIFTY_OLD, FIFTY_NEW);
    await s5.page.waitForTimeout(500);
    const mem = sampler();
    const at = Date.now();
    const r = await read(s5.page, { dpi: 300, both: true });
    const { base, peak } = mem.stop();
    report.worst = { base, peak, wallMs: Date.now() - at, ...summary(r) };
    console.log(`     worst case: ${r.pages.length} pages, ${Math.round(r.totalMs)} ms of reading, ${Date.now() - at} ms in all, renderer ${base} -> ${peak} MB`);
    check(r.pages.length === 100 && r.pages.every((p) => p.words > 0), `the worst case read 100 pages: ${r.pages.length}`);
    check(!s5.errors.length, `worst case: console errors: ${s5.errors.length ? s5.errors.join(' | ') : 'none'}`);
    await s5.browser.close();
    save();
  }

  // The nested worker in Firefox.
  if (BROWSER === 'firefox') {
    const s = await session('firefox');
    await choose(s.page, SCAN_09);
    const r = await read(s.page, { dpi: 300 });
    report.readings = { 'pdf-09-300': summary(r) };
    check(!r.error && r.pages.length === 1 && r.pages[0].words > 0, `Firefox: pdf-09 read at 300 dpi: ${r.error ?? `${r.pages[0]?.words} words`}`);
    await choose(s.page, WORDS_300);
    const w = await read(s.page, { dpi: 300 });
    report.readings['words300-300'] = summary(w);
    check(!w.error && w.pages[0].words > 200, `Firefox: the 300-word page read at 300 dpi: ${w.error ?? `${w.pages[0]?.words} words`}`);
    check(!s.errors.length, `Firefox: console errors: ${s.errors.length ? s.errors.join(' | ') : 'none'}`);
    check(!s.outside.length, `Firefox: requests outside our origin: ${s.outside.length ? s.outside.join(' | ') : 'none'}`);
    await s.browser.close();
    save();
  }
} finally {
  await new Promise((r) => server.httpServer.close(r));
  rmSync(out, { recursive: true, force: true });
  save();
}
process.exitCode = failed ? 1 : 0;
