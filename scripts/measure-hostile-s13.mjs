// Measures the hostile pairs of ODT, RTF and DOC (Stage 13 Part I; docs/STAGE13_PLAN.md, section 9 and Part I).
//
// Every pair is compared in its own process, through the engine's own entry point (the front desk
// first, then compareFiles), and four things are printed: the answer (refused with which message,
// or read with how many cards), the time, the heap before and after (after a forced collection,
// so the number is what the comparison still holds), and whether the answer is the answer key's.
// A pair that does not finish inside the time limit is killed and is a failure: the limit is the
// stress suite's own 120 seconds (tools/stress/run.mjs).
//
// Usage:
//   node scripts/measure-hostile-s13.mjs
//   node scripts/measure-hostile-s13.mjs --only unsafe-55-rtf-huge-bin
//   node scripts/measure-hostile-s13.mjs --seconds 120
// The child mode (`--one <pair>`) is how each pair is run; it is not meant to be run by hand.
// Exits 1 when a pair hangs, dies, or answers differently from the answer key.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pairsDir = join(ROOT, 'answer-key', 'pairs');
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const only = option('--only', undefined);
const seconds = Number(option('--seconds', '120'));
const one = option('--one', undefined);

if (one) {
  const { compareFiles } = await import(join(ROOT, 'packages/engine/src/compare.ts'));
  const { checkFiles } = await import(join(ROOT, 'packages/engine/src/index.ts'));
  const expected = JSON.parse(readFileSync(join(pairsDir, one, 'expected.json'), 'utf8'));
  const file = (side) => ({ name: expected.files[side].name, bytes: new Uint8Array(readFileSync(join(pairsDir, one, expected.files[side].name))) });
  const collect = () => { if (typeof globalThis.gc === 'function') globalThis.gc(); };
  try {
    const oldFile = file('old');
    const newFile = file('new');
    collect();
    const heapBefore = process.memoryUsage().heapUsed;
    const started = performance.now();
    const intake = checkFiles(oldFile, newFile);
    let answer;
    if (intake.kind === 'refused') {
      answer = { outcome: 'refused', where: 'the front desk', message: intake.message };
    } else {
      const result = await compareFiles(oldFile, newFile, {});
      answer = result.kind === 'refused'
        ? { outcome: 'refused', where: 'the reader', message: result.message }
        : { outcome: 'result', cards: result.changes.length };
    }
    const ms = performance.now() - started;
    collect();
    console.log(JSON.stringify({ id: one, ...answer, ms, heapBefore, heapAfter: process.memoryUsage().heapUsed }));
  } catch (error) {
    console.log(JSON.stringify({ id: one, outcome: 'error', detail: `${error?.constructor?.name ?? 'Error'}: ${String(error?.message ?? error).slice(0, 200)}` }));
  }
} else {
  const scored = JSON.parse(readFileSync(join(ROOT, 'answer-key', 'scored.json'), 'utf8')).pairs;
  const ids = scored.filter((id) => /^unsafe-(4[6-9]|5\d|6[01])-/.test(id)).filter((id) => !only || id === only);

  const runOne = (id) => new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, ['--expose-gc', '--max-old-space-size=1024', fileURLToPath(import.meta.url), '--one', id], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, seconds * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const wall = Date.now() - started;
      let result = null;
      try { result = JSON.parse(out.trim().split('\n').at(-1)); } catch { /* not a JSON line: reported below */ }
      if (!result) result = { id, outcome: 'error', detail: `the process ended with code ${code} and no answer: ${err.split('\n').filter((l) => l.trim()).slice(0, 2).join(' ').slice(0, 200)}` };
      if (wall > seconds * 1000) result = { ...result, outcome: 'hang', detail: `no answer within ${seconds} s` };
      done(result);
    });
  });

  const mib = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
  const rows = [];
  for (const id of ids) {
    const result = await runOne(id);
    const expected = JSON.parse(readFileSync(join(pairsDir, id, 'expected.json'), 'utf8'));
    const asKey = result.outcome === 'refused'
      ? expected.outcome === 'refuse' && result.message === expected.message
      : result.outcome === 'result' ? expected.outcome === 'compare' && result.cards === expected.changes.length : false;
    const answer = result.outcome === 'refused' ? `refused at ${result.where}: "${result.message}"`
      : result.outcome === 'result' ? `read: ${result.cards} card${result.cards === 1 ? '' : 's'}`
        : `${result.outcome}: ${result.detail}`;
    rows.push({ id, answer, ms: result.ms, heapBefore: result.heapBefore, heapAfter: result.heapAfter, asKey, outcome: result.outcome });
  }

  const width = Math.max(...rows.map((row) => row.id.length), 4);
  console.log(`${'pair'.padEnd(width)} | answer | time ms | heap before | heap after | the answer key's answer`);
  for (const row of rows) {
    console.log(`${row.id.padEnd(width)} | ${row.answer} | ${row.ms === undefined ? '-' : row.ms.toFixed(1)} | ${row.heapBefore === undefined ? '-' : mib(row.heapBefore)} | ${row.heapAfter === undefined ? '-' : mib(row.heapAfter)} | ${row.asKey ? 'yes' : 'NO'}`);
  }
  const finished = rows.filter((row) => row.ms !== undefined);
  const slowest = finished.reduce((a, row) => (row.ms > a.ms ? row : a), { ms: 0, id: 'none' });
  const largest = finished.reduce((a, row) => (row.heapAfter > a.heapAfter ? row : a), { heapAfter: 0, id: 'none' });
  const failed = rows.filter((row) => !row.asKey);
  console.log(`\n${rows.length} pairs, ${finished.length} finished in a measured time, ${rows.length - finished.length} did not finish (the limit is ${seconds} s).`);
  console.log(`The slowest: ${slowest.id} at ${slowest.ms.toFixed(1)} ms. The largest heap after: ${largest.id} at ${mib(largest.heapAfter)}.`);
  console.log(failed.length ? `FAILED: ${failed.map((row) => row.id).join(', ')}` : 'Every pair answered the answer key\'s answer, and none hung.');
  if (failed.length) process.exit(1);
}
