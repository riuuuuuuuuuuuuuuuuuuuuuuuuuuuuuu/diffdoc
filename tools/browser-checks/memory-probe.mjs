// The memory after a Cancel: where is it held? (Stage 10 Part E, plan decision 6.)
//
// The check `tools/browser-checks/pdf-pages.mjs` measures the renderer's memory after a Cancel. This
// probe asks what holds it: it reads the memory over time, forces the collection in the page and in
// every worker that is still alive, takes a heap snapshot of the page, asks Chromium to purge the
// JavaScript memory, and finally closes the page (so the renderer's own process goes away).
//
// Usage: node tools/browser-checks/memory-probe.mjs [--pair <dir>] [--seconds 120] [--out <file>]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Linux only (it reads /proc).
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const SECONDS = Number(option('--seconds', 120));
const RUNS = Number(option('--runs', 1));
/** Without the forced collection: the browser has no gc() at all and nothing is asked of it. */
const GC = !args.includes('--no-gc');
/** With --purge: Chromium is asked to purge its JavaScript memory at the end (it ends the page). */
const PURGE = args.includes('--purge');
const OUT = option('--out', undefined);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEB = join(ROOT, 'apps/web');
const HARNESS = fileURLToPath(new URL('pdf-pages/', import.meta.url));
const PAIR = resolve(option('--pair', join(ROOT, 'tools/browser-checks/pairs/pdf-large-cancel')));
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

/** The summed RSS of every Chromium renderer process under this Node process, in MB. */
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

const out = mkdtempSync(join(tmpdir(), 'diffdoc-memory-probe-'));
const BUILD = { outDir: out, emptyOutDir: true, rollupOptions: { input: { main: join(HARNESS, 'index.html') } } };
await build({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: BUILD });
const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: HARNESS, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: BUILD, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

/** The biggest objects the page's own heap holds, by name (the snapshot's own self sizes). */
function biggest(snapshot) {
  const meta = snapshot.snapshot.meta;
  const fields = meta.node_fields;
  const typeIndex = fields.indexOf('type');
  const nameIndex = fields.indexOf('name');
  const sizeIndex = fields.indexOf('self_size');
  const nodeCount = fields.length;
  const strings = snapshot.strings;
  const nodes = snapshot.nodes;
  const byName = new Map();
  let total = 0;
  for (let i = 0; i < nodes.length; i += nodeCount) {
    if (nodes[i + typeIndex] !== 1) continue; // only the objects, not the numbers
    const name = strings[nodes[i + nameIndex]];
    const size = nodes[i + sizeIndex];
    total += size;
    byName.set(name, (byName.get(name) ?? 0) + size);
  }
  return { totalMB: Math.round(total / 1048576), biggest: [...byName.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([n, s]) => `${n}: ${Math.round(s / 1024)} kB`) };
}

const report = { pair: PAIR, gc: GC, runs: [] };
try {
  for (let run = 1; run <= RUNS; run++) {
    const browser = await chromium.launch({ args: GC ? ['--js-flags=--expose-gc'] : [] });
    const context = await browser.newContext();
    const page = await context.newPage();
    const workers = [];
    page.on('worker', (w) => workers.push(w));
    console.log(`probe run ${run}: opening the page`);
    await page.goto(origin + '/index.html');
    await page.waitForFunction(() => window.ready === true);
    await page.setInputFiles('#old', join(PAIR, 'old.pdf'));
    await page.setInputFiles('#new', join(PAIR, 'new.pdf'));
    await page.waitForTimeout(1000);
    const base = rendererMB();
    console.log(`probe run ${run}: starting the read`);
    await page.evaluate(() => window.startLong());
    await page.waitForFunction(() => window.longProgress >= 20, null, { timeout: 300000, polling: 100 });
    console.log(`probe run ${run}: cancelling`);
    await page.evaluate(() => window.cancel());
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');

    const readings = [];
    /** Asks one isolate to collect. A worker that is gone or busy must not hold the run up. */
    const ask = async (w) => {
      try {
        const has = await Promise.race([
          w.evaluate(() => typeof globalThis.gc === 'function'),
          new Promise((r) => setTimeout(() => r('busy'), 5000)),
        ]);
        if (has !== true) return false;
        await Promise.race([w.evaluate(() => globalThis.gc()), new Promise((r) => setTimeout(r, 5000))]);
        return true;
      } catch { return false; }
    };
    const reading = async (at) => {
      const raw = rendererMB();
      let asked = 0;
      if (GC) {
        for (const w of [page, ...workers]) if (await ask(w)) asked++;
      }
      const forced = GC ? rendererMB() : raw;
      const { metrics } = await cdp.send('Performance.getMetrics');
      const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
      const row = { at, raw, forced, asked, jsHeapUsedMB: Math.round((m.JSHeapUsedSize ?? 0) / 1048576), jsHeapTotalMB: Math.round((m.JSHeapTotalSize ?? 0) / 1048576) };
      readings.push(row);
      console.log(`probe run ${run}, ${at} s: renderer ${raw} MB, ${forced} MB after the forced collection (${asked} isolate(s) asked), the page's JS heap ${row.jsHeapUsedMB} MB used of ${row.jsHeapTotalMB} MB`);
    };

    let last = 0;
    for (const at of [...new Set([3, 15, 30, 60, SECONDS])]) {
      await page.waitForTimeout((at - last) * 1000);
      last = at;
      await reading(at);
      if (at === 15) {
        // The page's own heap: what does it hold after the Cancel?
        console.log('probe: taking the heap snapshot');
        const chunks = [];
        cdp.on('HeapProfiler.addHeapSnapshotChunk', (e) => chunks.push(e.chunk));
        await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, treatGlobalObjectsAsRoots: true });
        const snapshot = JSON.parse(chunks.join(''));
        const heap = biggest(snapshot);
        console.log(`the page's heap snapshot: ${heap.totalMB} MB of objects, the biggest by name: ${heap.biggest.join(', ')}`);
        report.runs[run - 1] = { base, readings, heap };
      }
      if (at === SECONDS && PURGE) {
        // Chromium's own purge of the JavaScript memory: what V8 holds that it has not given back.
        // (The command leaves the session unusable, so it is the last thing the run does.)
        try {
          console.log('probe: purging the JavaScript memory');
          await cdp.send('Memory.forciblyPurgeJavaScriptMemory');
          await page.waitForTimeout(2000);
          const purged = rendererMB();
          console.log(`after Chromium purged the JavaScript memory: ${purged} MB`);
          report.runs[run - 1].purge = purged;
        } catch (e) { console.log(`the purge is not available: ${e.message}`); report.runs[run - 1].purge = `not available: ${e.message}`; }
      }
    }
    // The page is closed: the renderer's own process goes away with it.
    try {
      await page.close({ runBeforeUnload: false });
      await new Promise((r) => setTimeout(r, 2000));
      const afterClose = rendererMB();
      console.log(`probe run ${run}: after the page was closed: ${afterClose} MB`);
      report.runs[run - 1].afterClose = afterClose;
    } catch (e) { console.log(`the page could not be closed: ${e.message}`); }
    await browser.close().catch(() => {});
  }
} finally {
  await new Promise((r) => server.httpServer.close(r));
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
  else console.log(JSON.stringify(report, null, 1));
  rmSync(out, { recursive: true, force: true });
}
