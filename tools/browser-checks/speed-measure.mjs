// Measures the switch re-compare on the built site (Stage 10 Part D): the time from the click on a
// switch to the new result, the renderer's peak memory while it runs, and how long the worker keeps
// working after a newer request or a Cancel.
//
// With --pictures it measures a picture pair instead (Stage 10 Part D2): the time from the file drop
// to the result, the renderer's peak while it runs, and the time of each move of the sensitivity
// slider (the regroup in the worker, from the click to the new list on screen).
//
// The pairs are the arguments (a folder of answer-key/pairs or of tools/browser-checks/pairs). The
// pairs of the long documents are built on demand:
//   node tools/browser-checks/make-speed-pairs.ts
//
// The load the machine was under is not printed here: read it with `uptime` before the run and
// write it next to the numbers in the report.
//
// Usage:
//   npm run build && node tools/browser-checks/speed-measure.mjs speed-300-pages-word
//   npm run build && node tools/browser-checks/speed-measure.mjs --rounds 3 speed-300-pages-pdf
//   npm run build && node tools/browser-checks/speed-measure.mjs --after 1 speed-300-pages-word
//   npm run build && node tools/browser-checks/speed-measure.mjs --cancel 1 speed-300-pages-word
//   npm run build && node tools/browser-checks/speed-measure.mjs --pictures --rounds 3 speed-12-mp-picture
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer as createNetServer } from 'node:net';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const rounds = Number(option('--rounds', '1'));
/** With --after <seconds>: a second switch is flipped that many seconds into the comparison again. */
const after = Number(option('--after', '0'));
/** With --cancel <seconds>: the comparison again is cancelled that many seconds in. */
const cancelAfter = option('--cancel', undefined) === undefined ? undefined : Number(option('--cancel', '1'));
/** With --pictures: a picture pair, and the slider's moves instead of the switches. */
const pictures = args.includes('--pictures');
const pairs = args.filter((a) => !a.startsWith('--'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const roots = [fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url)), fileURLToPath(new URL('pairs/', import.meta.url))];

/** The renderer processes' summed VmRSS, MiB. */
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

/** The renderer processes' summed CPU time, in seconds (utime + stime, 100 ticks a second). */
function rendererCpu() {
  let ticks = 0;
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      if (!cmd.includes('--type=renderer') || !cmd.includes('chrom')) continue;
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      ticks += Number(fields[11]) + Number(fields[12]); // utime, stime
    } catch { /* the process ended */ }
  }
  return ticks / 100;
}

/**
 * The CPU of everything in the renderer processes but the page's own thread, in seconds: the
 * comparison worker's thread and the browser's own threads. It tells the work in the worker from
 * the page's drawing.
 */
function workerCpu() {
  let ticks = 0;
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      if (!cmd.includes('--type=renderer') || !cmd.includes('chrom')) continue;
      for (const tid of readdirSync(`/proc/${pid}/task`)) {
        if (tid === pid) continue; // the page's own thread
        const stat = readFileSync(`/proc/${pid}/task/${tid}/stat`, 'utf8');
        const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
        ticks += Number(fields[11]) + Number(fields[12]);
      }
    } catch { /* the process ended */ }
  }
  return ticks / 100;
}

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;

const pairFiles = (dir) => {
  const names = readdirSync(dir);
  const pick = (side) => names.find((n) => n.startsWith(`${side}.`));
  return [join(dir, pick('old')), join(dir, pick('new'))];
};

/** The summary line on screen. */
const summary = async (page) => {
  const line = page.locator('.summary').first();
  return (await line.count()) ? (await line.textContent()) : '';
};
/** The names of the switches on screen, in the order they are shown. */
const switchNames = (page) => page.locator('.ignore__switch span').allInnerTexts();
/** The switch's checkbox. */
const box = (page, name) => page.getByRole('checkbox', { name });

/** Nothing is being compared: no progress line of the result, no progress line of the Ignore row. */
const idle = (page) => page.waitForFunction(
  () => document.querySelector('.ignore__pending') === null && document.querySelector('.pending') === null,
  undefined, { timeout: 900000 },
);

/**
 * Watches the round trip of a regroup: the time from the message the page sends to the worker
 * (the slider's move) to the answer the worker sends back. The page's own drawing is not in it.
 */
const watchWorker = (page) => page.addInitScript(() => {
  window.__regroupTimes = [];
  const proto = window.Worker.prototype;
  const post = proto.postMessage;
  proto.postMessage = function (message, transfer) {
    if (message && message.type === 'regroup') { this.__sentAt = performance.now(); this.__sentId = message.id; }
    return post.call(this, message, transfer);
  };
  const desc = Object.getOwnPropertyDescriptor(proto, 'onmessage');
  Object.defineProperty(proto, 'onmessage', {
    configurable: true, enumerable: desc.enumerable,
    get() { return desc.get.call(this); },
    set(handler) {
      desc.set.call(this, (event) => {
        const data = event.data;
        if (data && data.type === 'done' && this.__sentId === data.id) window.__regroupTimes.push(performance.now() - this.__sentAt);
        if (handler) handler.call(this, event);
      });
    },
  });
});

/** Moves the slider to a position and waits for the worker's answer. */
async function moveSlider(page, position) {
  const before = await page.evaluate(() => window.__regroupTimes.length);
  await page.locator('#sensitivity').evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, position);
  await page.waitForFunction((n) => window.__regroupTimes.length > n, before, { timeout: 900000 });
  return page.evaluate(() => window.__regroupTimes[window.__regroupTimes.length - 1] / 1000);
}

/**
 * Clicks a switch and waits for the new result. The switch's own state changes only when the new
 * result comes (decision 172 (b)), so the checkbox is the signal.
 */
async function turn(page, name, on) {
  let peak = rendererMiB();
  const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
  const started = Date.now();
  await box(page, name).click();
  await page.waitForFunction(
    ([name, wanted]) => {
      const input = [...document.querySelectorAll('.ignore__switch input[type=checkbox]')]
        .find((i) => i.closest('label')?.textContent?.includes(name));
      return input?.checked === wanted && document.querySelector('.ignore__pending') === null;
    },
    [name, on], { timeout: 900000 },
  );
  const seconds = (Date.now() - started) / 1000;
  clearInterval(timer);
  peak = Math.max(peak, rendererMiB());
  return { seconds, peak };
}

const browser = await chromium.launch();
try {
  for (const pair of pairs) {
    const dir = roots.map((r) => join(r, pair)).find((d) => existsSync(d));
    if (!dir) { console.log(`${pair}: not found`); continue; }
    for (let run = 1; run <= rounds; run++) {
      const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
      const page = await context.newPage();
      if (pictures) await watchWorker(page);
      const errors = [];
      page.on('pageerror', (e) => errors.push('page error: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console error: ' + m.text().slice(0, 160)); });
      await page.goto(origin + '/');
      const files = pairFiles(dir);
      for (const [k, f] of files.entries()) await page.locator('input[type=file]').nth(k).setInputFiles(f);
      const started = Date.now();
      let firstPeak = rendererMiB();
      const firstTimer = setInterval(() => { firstPeak = Math.max(firstPeak, rendererMiB()); }, 200);
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results', { timeout: 900000 });
      await idle(page);
      clearInterval(firstTimer);
      firstPeak = Math.max(firstPeak, rendererMiB());
      const compared = (Date.now() - started) / 1000;
      const base = rendererMiB();
      const names = await switchNames(page);
      console.log(`${pair} run ${run}: first comparison ${compared.toFixed(1)} s, renderer ${base} MiB (peak ${firstPeak} MiB), "${await summary(page)}", switches: ${JSON.stringify(names)}`);

      if (pictures) {
        try {
        // A picture pair: the peak while the comparison ran, then the slider's moves.
        const slider = page.getByRole('slider', { name: 'Sensitivity' });
        await slider.waitFor({ timeout: 900000 });
        const cards = () => page.locator('.changes__list [data-change]').count();
        for (const position of [0, 42, 84, 93, 100]) {
          let peak = rendererMiB();
          const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
          const seconds = await moveSlider(page, position);
          clearInterval(timer);
          peak = Math.max(peak, rendererMiB());
          console.log(`${pair} run ${run}: the slider at ${position} (the cut-off ${(0.5 - (0.45 * position) / 100).toFixed(4)}): ${seconds.toFixed(2)} s, renderer ${base} -> peak ${peak} MiB, ${await cards()} areas, "${await summary(page)}"`);
        }
        if (errors.length) console.log(`${pair} run ${run}: errors: ${errors.join(' | ')}`);
        } catch (error) {
          console.log(`${pair} run ${run}: the run failed: ${String(error).split('\n')[0]}`);
        }
        await context.close();
        continue;
      }

      if (after > 0 && names.length >= 2) {
        // A second switch is flipped while the comparison again runs: the old work must stop.
        await box(page, names[0]).click();
        await page.waitForSelector('.ignore__pending', { timeout: 60000 });
        await page.waitForTimeout(after * 1000);
        const cpuAtFlip = rendererCpu();
        const flip = Date.now();
        await box(page, names[1]).click();
        await page.waitForFunction(() => document.querySelector('.ignore__pending') === null, undefined, { timeout: 900000 });
        const answered = (Date.now() - flip) / 1000;
        // How long the worker keeps working after the answer: the CPU the renderer uses in the next
        // 20 s. The window is long enough to see the work that is left (a comparison of a 300-page
        // Word file takes about 5 s of CPU) and short enough not to be the whole run.
        const cpuStart = rendererCpu();
        const workerStart = workerCpu();
        await page.waitForTimeout(20000);
        const cpuEnd = rendererCpu();
        const workerEnd = workerCpu();
        console.log(`${pair} run ${run}: a second switch ${after} s in: the answer came in ${answered.toFixed(1)} s, the renderer's CPU in the 20 s after it ${(cpuEnd - cpuStart).toFixed(2)} s (of it ${(workerEnd - workerStart).toFixed(2)} s in the worker), before the flip ${cpuAtFlip.toFixed(2)} s of CPU in total, "${await summary(page)}"`);
        if (errors.length) console.log(`${pair} run ${run}: errors: ${errors.join(' | ')}`);
        await context.close();
        continue;
      }

      if (cancelAfter !== undefined) {
        // The comparison again is cancelled: the work must stop, not only the waiting.
        const cpu0 = rendererCpu();
        const wall0 = Date.now();
        await box(page, names[0]).click();
        await page.waitForSelector('.ignore__pending', { timeout: 60000 });
        await page.waitForTimeout(cancelAfter * 1000);
        const cpuAtCancel = rendererCpu();
        await page.locator('.ignore__pending button').click({ timeout: 30000 });
        await idle(page);
        const cancelled = (Date.now() - wall0) / 1000;
        // How long the worker keeps working after the Cancel: the CPU the renderer uses in the next
        // 20 s (the same window as the flip above), and the CPU of everything but the page's own
        // thread: that is the work in the worker.
        const cpuStart = rendererCpu();
        const workerStart = workerCpu();
        await page.waitForTimeout(20000);
        const cpuEnd = rendererCpu();
        const workerEnd = workerCpu();
        console.log(`${pair} run ${run}: cancelled ${cancelAfter} s in: the wait ended after ${cancelled.toFixed(1)} s, the renderer's CPU in the 20 s after the Cancel ${(cpuEnd - cpuStart).toFixed(2)} s (of it ${(workerEnd - workerStart).toFixed(2)} s in the worker), before the Cancel ${(cpuAtCancel - cpu0).toFixed(2)} s of CPU, "${await summary(page)}"`);
        if (errors.length) console.log(`${pair} run ${run}: errors: ${errors.join(' | ')}`);
        await context.close();
        continue;
      }

      // One switch at a time, each from the same state, and then all of them (each click asks for
      // the result's state plus the changes asked for since, decision 172 (c)).
      const on = [];
      for (const name of names) {
        const out = await turn(page, name, true);
        console.log(`${pair} run ${run}: ${name} on: ${out.seconds.toFixed(1)} s, renderer ${base} -> peak ${out.peak} MiB, "${await summary(page)}"`);
        await turn(page, name, false);
      }
      for (const name of names) {
        on.push(name);
        const out = await turn(page, name, true);
        console.log(`${pair} run ${run}: ${on.join(' + ')} on: ${out.seconds.toFixed(1)} s, renderer ${base} -> peak ${out.peak} MiB, "${await summary(page)}"`);
      }
      if (errors.length) console.log(`${pair} run ${run}: errors: ${errors.join(' | ')}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
