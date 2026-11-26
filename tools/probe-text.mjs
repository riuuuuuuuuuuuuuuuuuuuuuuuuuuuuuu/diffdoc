// Stage 12 Part B2: the probes of section 3 of docs/STAGE12_PLAN.md, kept in the repository.
//
// The plan's section 3 was written from a run of the engine on 2026-11-24, in a
// throwaway folder outside the repository. This script is that run, so anyone can
// re-run it and see the same numbers.
//
// IMPORTANT for the parts after this one: Parts C and D change the results of
// probes 7, 8 and 9 on purpose (a .js file stops being refused, a .py file stops
// being refused, and the code file is read by the line reader, so the card's line
// is the changed line and not the paragraph's first line). The part that makes
// those changes updates this script's expectations, and says so at the top.
//
// DONE: after Part D (2026-11-26). The expectations of probes 7, 8 and 9 are the
// ones Part D's line reader gives, and the rest of the script is untouched.
//
// Rules this script keeps:
//   - every pair is written into a NEW temporary folder (os.tmpdir() + mkdtemp),
//     never into the repository, and the folder is deleted at the end, also when
//     the script fails;
//   - the engine is called exactly as packages/engine/src/compare/txt-golden.test.ts
//     calls it: compareFiles({ name, bytes }, { name, bytes }, options);
//   - nothing is written into the repository and nothing in the engine is changed.
//
// Usage:
//   node tools/probe-text.mjs            the nine probes of section 3
//   node tools/probe-text.mjs --shape    the line reader's shape, measured
//
// The --shape mode is a PROXY, and says so in its own output: the line reader
// (Part D) does not exist yet, so the shape is measured with today's engine on a
// .txt file whose lines are separated by blank lines. Today's TXT reader makes one
// paragraph per run of non-blank lines, so a blank line between every line gives
// ONE BLOCK PER LINE, which is the shape the line reader will have. The numbers
// are therefore the shape's numbers, not the line reader's own numbers.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareFiles } from '../packages/engine/src/compare.ts';
import { formatLocation } from '../packages/engine/src/model/location.ts';

const HERE = fileURLToPath(import.meta.url);
const enc = (text) => new TextEncoder().encode(text);

/** A small seeded random generator, the same shape as the one in the engine's own tests. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- the probes of section 3

// The bytes of section 3. Probe 7 is a real 15-line JavaScript file and the changed
// word is on line 12; probe 8 is 2,000 random bytes from a FIXED seed, so the run is
// the same every time. The first bytes of probe 8 are the ones section 3 shows; the
// rest of the file is a fixed-seed stream, because the bytes themselves are not the
// point of the probe (the refusal is).
const P7_LINES = [
  "'use strict';",
  'const DEFAULTS = {',
  "  locale: 'en',",
  "  fallback: 'Hello',",
  '};',
  '',
  'export function greet(name) {',
  '  return `Hello, ${name}!`;',
  '}',
  '',
  '// The default greeting.',
  "export const greeting = 'Hello';",
  '',
  'export default greeting;',
  '// The end of the module.',
];

const P8_BYTES = (() => {
  const prefix = [0x7f, 0x1f, 0xc4, 0x59, 0x33, 0x74, 0x35, 0x21, 0x1f, 0x0d, 0xb1, 0x72, 0xde];
  const r = random(20261124);
  const rest = Array.from({ length: 2000 - prefix.length }, () => Math.floor(r() * 256));
  return new Uint8Array([...prefix, ...rest]);
})();

const DAMAGED = 'This file is damaged and couldn\'t be opened.';
const IDENTICAL = 'These two files are identical.';

/** What section 3 says each probe gives. The script compares the run to this. */
const PROBES = [
  {
    n: 1,
    what: 'one blank line added between two lines',
    old: { name: 'p1-old.txt', bytes: enc('Alpha line one.\nBeta line two.\n') },
    new: { name: 'p1-new.txt', bytes: enc('Alpha line one.\n\nBeta line two.\n') },
    runs: [
      {
        options: {},
        expected: {
          kind: 'result',
          cards: [
            { type: 'Added', label: 'Paragraph added', significance: 'Major', location: 'Line 1', newValue: 'Alpha line one.' },
            {
              type: 'Modified', label: 'Text changed', significance: 'Major', location: 'Line 3',
              oldValue: 'Alpha line one.\nBeta line two.', newValue: 'Beta line two.',
            },
          ],
          notices: [],
        },
      },
      {
        options: { ignoreSpacing: true },
        expected: {
          kind: 'result',
          cards: [
            { type: 'Added', label: 'Paragraph added', significance: 'Major', location: 'Line 1', newValue: 'Alpha line one.' },
            {
              type: 'Modified', label: 'Text changed', significance: 'Major', location: 'Line 3',
              oldValue: 'Alpha line one.\nBeta line two.', newValue: 'Beta line two.',
            },
          ],
          notices: [],
        },
      },
    ],
  },
  {
    n: 2,
    what: 'two spaces of indentation -> four spaces',
    old: { name: 'p2-old.txt', bytes: enc('  alpha first\n') },
    new: { name: 'p2-new.txt', bytes: enc('    alpha first\n') },
    runs: [
      {
        options: {},
        expected: {
          kind: 'result',
          cards: [
            {
              type: 'Modified', label: 'Text changed', significance: 'Minor', location: 'Line 1',
              words: [{ op: 'removed', text: '  ' }, { op: 'added', text: '    ' }, { op: 'same', text: 'alpha first' }],
            },
          ],
          notices: [],
        },
      },
      {
        options: { ignoreSpacing: true },
        expected: { kind: 'result', cards: [], notices: ['No differences found.'] },
      },
    ],
  },
  {
    n: 3,
    what: 'a tab -> four spaces',
    old: { name: 'p3-old.txt', bytes: enc('\talpha first\n') },
    new: { name: 'p3-new.txt', bytes: enc('    alpha first\n') },
    runs: [
      {
        options: {},
        expected: {
          kind: 'result',
          cards: [
            {
              type: 'Modified', label: 'Text changed', significance: 'Minor', location: 'Line 1',
              words: [{ op: 'removed', text: '\t' }, { op: 'added', text: '    ' }, { op: 'same', text: null }],
            },
          ],
          notices: [],
        },
      },
      {
        options: { ignoreSpacing: true },
        expected: { kind: 'result', cards: [], notices: ['No differences found.'] },
      },
    ],
  },
  {
    n: 4,
    what: 'two trailing spaces added',
    old: { name: 'p4-old.txt', bytes: enc('alpha first\n') },
    new: { name: 'p4-new.txt', bytes: enc('alpha first  \n') },
    runs: [
      {
        options: {},
        expected: {
          kind: 'result',
          cards: [
            {
              type: 'Modified', label: 'Text changed', significance: 'Minor', location: 'Line 1',
              words: [{ op: 'same', text: 'alpha first' }, { op: 'added', text: '  ' }],
            },
          ],
          notices: [],
        },
      },
      {
        options: { ignoreSpacing: true },
        expected: { kind: 'result', cards: [], notices: ['No differences found.'] },
      },
    ],
  },
  {
    n: 5,
    what: 'LF -> CRLF',
    old: { name: 'p5-old.txt', bytes: enc('Alpha line one.\nBeta line two.\n') },
    new: { name: 'p5-new.txt', bytes: enc('Alpha line one.\r\nBeta line two.\r\n') },
    runs: [{ options: {}, expected: { kind: 'result', cards: [], notices: ['No differences found.'] } }],
  },
  {
    n: 6,
    what: 'the final newline removed',
    old: { name: 'p6-old.txt', bytes: enc('Alpha line one.\nBeta line two.\n') },
    new: { name: 'p6-new.txt', bytes: enc('Alpha line one.\nBeta line two.') },
    runs: [{ options: {}, expected: { kind: 'result', cards: [], notices: ['No differences found.'] } }],
  },
  {
    n: 7,
    what: "a real 15-line JavaScript file, one word changed ('Hello' -> 'Goodbye' on line 12)",
    old: { name: 'p7-old.js', bytes: enc(P7_LINES.join('\n') + '\n') },
    new: { name: 'p7-new.js', bytes: enc(P7_LINES.map((l) => (l === "export const greeting = 'Hello';" ? "export const greeting = 'Goodbye';" : l)).join('\n') + '\n') },
    runs: [
      {
        // after Part D (2026-11-26): the .js file is read by the line reader, so the
        // card names the changed line (line 12) and not the paragraph's first line.
        options: {},
        expected: {
          kind: 'result',
          cards: [
            {
              type: 'Modified', label: 'Line changed', significance: 'Major', location: 'Line 12',
              oldValue: "export const greeting = 'Hello';",
              newValue: "export const greeting = 'Goodbye';",
              words: [
                { op: 'same', text: "export const greeting = '" },
                { op: 'removed', text: 'Hello' },
                { op: 'added', text: 'Goodbye' },
                { op: 'same', text: "';" },
              ],
            },
          ],
          notices: [],
        },
      },
      {
        // The same bytes named .txt: the engine reads them as text.
        oldName: 'p7-old.txt',
        newName: 'p7-new.txt',
        options: {},
        expected: {
          kind: 'result',
          cards: [
            {
              type: 'Modified', label: 'Text changed', significance: 'Major', location: 'Line 11',
              oldValue: "// The default greeting.\nexport const greeting = 'Hello';",
              newValue: "// The default greeting.\nexport const greeting = 'Goodbye';",
              words: [
                { op: 'same', text: null },
                { op: 'removed', text: 'Hello' },
                { op: 'added', text: 'Goodbye' },
                { op: 'same', text: "';" },
              ],
            },
          ],
          notices: [],
        },
      },
    ],
  },
  {
    n: 8,
    what: '2,000 random bytes from a fixed seed, named .py',
    old: { name: 'fake.py', bytes: P8_BYTES },
    new: { name: 'fake.py', bytes: P8_BYTES },
    // after Part D (2026-11-26): .py is one of ours now, and bytes that are not text
    // are a damaged file (the rule of probe 8b).
    runs: [{ options: {}, expected: { kind: 'refused', file: 'old', message: DAMAGED } }],
  },
  {
    n: '8b',
    what: 'the same 2,000 bytes, named .txt',
    old: { name: 'fake.txt', bytes: P8_BYTES },
    new: { name: 'fake.txt', bytes: P8_BYTES },
    runs: [{ options: {}, expected: { kind: 'refused', file: 'old', message: DAMAGED } }],
  },
  {
    n: 9,
    what: 'a real Python file, named .py',
    old: { name: 'code.py', bytes: enc('def add(a, b):\n    return a + b\n') },
    new: { name: 'code.py', bytes: enc('def add(a, b):\n    return a + b\n') },
    // after Part D (2026-11-26): the .py file is read by the line reader, and the two
    // files hold the same bytes, so there is no change.
    runs: [{ options: {}, expected: { kind: 'result', cards: [], notices: [IDENTICAL] } }],
  },
];

/** The engine's result, written out the way section 3 writes it. */
function describe(outcome) {
  if (outcome.kind === 'refused') {
    return { kind: 'refused', file: outcome.file, message: outcome.message };
  }
  return {
    kind: 'result',
    cards: outcome.changes.map((card) => ({
      type: card.type,
      label: card.label,
      significance: card.significance,
      location: formatLocation(card.location),
      oldValue: 'oldValue' in card ? card.oldValue : undefined,
      newValue: 'newValue' in card ? card.newValue : undefined,
      words: 'detail' in card && card.detail && 'words' in card.detail
        ? card.detail.words.map((w) => ({ op: w.op, text: w.text }))
        : undefined,
    })),
    notices: [...outcome.notices],
  };
}

/** What is different between the run and what section 3 says. Empty when they agree. */
function differences(actual, expected) {
  const out = [];
  if (actual.kind !== expected.kind) {
    out.push(`kind: run says "${actual.kind}", section 3 says "${expected.kind}"`);
    return out;
  }
  if (actual.kind === 'refused') {
    if (actual.file !== expected.file) out.push(`file: run says "${actual.file}", section 3 says "${expected.file}"`);
    if (actual.message !== expected.message) out.push(`message: run says "${actual.message}", section 3 says "${expected.message}"`);
    return out;
  }
  const cards = actual.cards;
  const want = expected.cards;
  if (cards.length !== want.length) {
    out.push(`cards: run says ${cards.length}, section 3 says ${want.length}`);
  }
  for (let i = 0; i < Math.max(cards.length, want.length); i++) {
    const a = cards[i];
    const e = want[i];
    if (!a || !e) continue;
    for (const key of ['type', 'label', 'significance', 'location']) {
      if (a[key] !== e[key]) out.push(`card ${i + 1} ${key}: run says "${a[key]}", section 3 says "${e[key]}"`);
    }
    if (e.oldValue !== undefined && a.oldValue !== e.oldValue) {
      out.push(`card ${i + 1} oldValue: run says ${JSON.stringify(a.oldValue)}, section 3 says ${JSON.stringify(e.oldValue)}`);
    }
    if (e.newValue !== undefined && a.newValue !== e.newValue) {
      out.push(`card ${i + 1} newValue: run says ${JSON.stringify(a.newValue)}, section 3 says ${JSON.stringify(e.newValue)}`);
    }
    if (e.words !== undefined) {
      const aw = a.words ?? [];
      if (aw.length !== e.words.length) {
        out.push(`card ${i + 1} words: run says ${aw.length} parts, section 3 says ${e.words.length}`);
      }
      for (let k = 0; k < Math.min(aw.length, e.words.length); k++) {
        if (aw[k].op !== e.words[k].op) out.push(`card ${i + 1} word ${k + 1} op: run says "${aw[k].op}", section 3 says "${e.words[k].op}"`);
        if (e.words[k].text !== null && aw[k].text !== e.words[k].text) {
          out.push(`card ${i + 1} word ${k + 1} text: run says ${JSON.stringify(aw[k].text)}, section 3 says ${JSON.stringify(e.words[k].text)}`);
        }
      }
    }
  }
  const notices = actual.notices.join(' | ');
  const wantNotices = expected.notices.join(' | ');
  if (notices !== wantNotices) out.push(`notices: run says "${notices}", section 3 says "${wantNotices}"`);
  return out;
}

/** The bytes of a file, as od -c writes them. */
function od(file) {
  const run = spawnSync('od', ['-c', file], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`od failed on ${file}: ${run.stderr}`);
  return run.stdout.replace(/\n$/, '');
}

async function runProbes() {
  const dir = mkdtempSync(join(tmpdir(), 'diffdoc-probe-'));
  console.log(`temporary folder: ${dir}`);
  let runs = 0;
  let matched = 0;
  try {
    for (const probe of PROBES) {
      console.log('');
      console.log(`--- probe ${probe.n}: ${probe.what}`);
      const oldPath = join(dir, probe.old.name);
      const newPath = join(dir, probe.new.name);
      writeFileSync(oldPath, probe.old.bytes);
      writeFileSync(newPath, probe.new.bytes);
      console.log(`old file: ${probe.old.name} (${probe.old.bytes.length} bytes)`);
      console.log(od(oldPath));
      console.log(`new file: ${probe.new.name} (${probe.new.bytes.length} bytes)`);
      console.log(od(newPath));
      for (const run of probe.runs) {
        runs += 1;
        const oldName = run.oldName ?? probe.old.name;
        const newName = run.newName ?? probe.new.name;
        const options = run.options ?? {};
        console.log('');
        console.log(`probe ${probe.n}, run with options ${JSON.stringify(options)}, files ${oldName} and ${newName}`);
        const outcome = await compareFiles(
          { name: oldName, bytes: readFileSync(oldPath) },
          { name: newName, bytes: readFileSync(newPath) },
          options,
        );
        const actual = describe(outcome);
        console.log(`raw result: ${JSON.stringify(actual, null, 2)}`);
        const diff = differences(actual, run.expected);
        if (diff.length === 0) {
          matched += 1;
          console.log('matches section 3: yes');
        } else {
          console.log('matches section 3: NO');
          for (const d of diff) console.log(`  differs: ${d}`);
        }
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    console.log('');
    console.log(`temporary folder deleted: ${dir} (still there: ${existsSync(dir)})`);
  }
  console.log('');
  console.log(`${matched} of ${runs} probe runs match section 3 (${PROBES.length} probes: 1-7, 8, 8b and 9;`
    + ' probes 1-4 run a second time with Ignore spacing on, and probe 7 run a second time with the same bytes named .txt)');
  if (matched !== runs) {
    console.log('a probe does not match section 3: the plan and the script are not changed to make it match; the owner is told.');
    process.exitCode = 1;
  }
  return matched === runs;
}

// ---------------------------------------------------------------- the line reader's shape

/**
 * Realistic code lines, deterministic: the same file every run.
 */
function codeLines(count) {
  const r = random(20261126);
  const lines = [];
  for (let i = 0; i < count; i++) {
    const kind = i % 5;
    const a = Math.floor(r() * 900) + 100;
    const b = Math.floor(r() * 90) + 10;
    if (kind === 0) lines.push(`const value${i} = compute(${a}, ${b});`);
    else if (kind === 1) lines.push(`function helper${i}(value) {`);
    else if (kind === 2) lines.push(`  return value * ${a};`);
    else if (kind === 3) lines.push('}');
    else lines.push(`// step ${i}: keep the value ${a} and the offset ${b}`);
  }
  return lines;
}

/**
 * The edited copy: one word changed on every 100th line, one line added at the
 * middle and one line removed near the end.
 */
function editLines(lines) {
  const out = lines.map((line, at) => {
    if ((at + 1) % 100 !== 0) return line;
    return line.replace(/\d+/, (n) => String(Number(n) + 7));
  });
  const removedAt = out.length - 3;
  const removed = out.splice(removedAt, 1)[0];
  out.splice(Math.floor(out.length / 2), 0, '// a line added by the probe');
  return { lines: out, removed, removedAt };
}

const SHAPE_SIZES = [1000, 5000, 10000];

/** One comparison in its own fresh node process: the time and the memory. */
async function shapeChild(oldPath, newPath) {
  const oldBytes = new Uint8Array(readFileSync(oldPath));
  const newBytes = new Uint8Array(readFileSync(newPath));
  let peakRss = 0;
  let peakHeap = 0;
  const sample = () => {
    const m = process.memoryUsage();
    if (m.rss > peakRss) peakRss = m.rss;
    if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
  };
  const timer = setInterval(sample, 20);
  timer.unref?.();
  sample();
  const started = process.hrtime.bigint();
  const outcome = await compareFiles(
    { name: oldPath.split('/').pop(), bytes: oldBytes },
    { name: newPath.split('/').pop(), bytes: newBytes },
    {},
  );
  const timeMs = Number(process.hrtime.bigint() - started) / 1e6;
  clearInterval(timer);
  sample();
  const after = process.memoryUsage();
  const cards = outcome.kind === 'result' ? outcome.changes.length : 0;
  const labels = outcome.kind === 'result' ? outcome.changes.map((c) => c.label) : [];
  process.stdout.write(`SHAPE-RUN ${JSON.stringify({
    cards, labels, timeMs, peakRss: peakRss / 1048576, peakHeap: peakHeap / 1048576,
    afterRss: after.rss / 1048576, afterHeap: after.heapUsed / 1048576,
    kind: outcome.kind,
  })}\n`);
}

async function runShape() {
  const dir = mkdtempSync(join(tmpdir(), 'diffdoc-shape-'));
  console.log(`temporary folder: ${dir}`);
  console.log('PROXY: the line reader (Part D) does not exist yet. The shape is measured with');
  console.log("today's engine on a .txt file whose lines are separated by blank lines: today's TXT");
  console.log('reader makes one paragraph per run of non-blank lines, so a blank line between');
  console.log('every line gives ONE BLOCK PER LINE, which is the shape the line reader will have.');
  console.log('These are the shape\'s numbers, not the line reader\'s own numbers.');
  const rows = [];
  try {
    for (const size of SHAPE_SIZES) {
      const lines = codeLines(size);
      const edited = editLines(lines);
      const cases = [
        { pair: 'a', what: 'the file against an exact copy with a different name', oldText: lines.join('\n\n') + '\n', newText: lines.join('\n\n') + '\n', oldName: `shape-${size}.txt`, newName: `shape-${size}-copy.txt` },
        { pair: 'b', what: 'the file against an edited copy (one word on every 100th line, one line added, one line removed)', oldText: lines.join('\n\n') + '\n', newText: edited.lines.join('\n\n') + '\n', oldName: `shape-${size}.txt`, newName: `shape-${size}-edited.txt` },
        { pair: 'c', what: 'the same edit without the blank lines (one big paragraph)', oldText: lines.join('\n') + '\n', newText: edited.lines.join('\n') + '\n', oldName: `shape-${size}-flat.txt`, newName: `shape-${size}-flat-edited.txt` },
      ];
      for (const c of cases) {
        const oldPath = join(dir, c.oldName);
        const newPath = join(dir, c.newName);
        writeFileSync(oldPath, c.oldText);
        writeFileSync(newPath, c.newText);
        const times = [];
        let cards = 0;
        let labels = [];
        let peakRss = 0;
        let peakHeap = 0;
        const loads = [];
        for (let run = 1; run <= 3; run++) {
          const loadBefore = osLoadavg();
          loads.push(loadBefore);
          const started = Date.now();
          const child = spawnSync(process.execPath, [HERE, '--shape-run', oldPath, newPath], { encoding: 'utf8' });
          const wall = Date.now() - started;
          if (child.status !== 0) {
            console.log(`shape run failed: ${child.stderr}`);
            throw new Error('a shape run failed');
          }
          const line = child.stdout.split('\n').find((l) => l.startsWith('SHAPE-RUN '));
          const parsed = JSON.parse(line.slice('SHAPE-RUN '.length));
          times.push(parsed.timeMs);
          cards = parsed.cards;
          labels = parsed.labels;
          peakRss = Math.max(peakRss, parsed.peakRss);
          peakHeap = Math.max(peakHeap, parsed.peakHeap);
          console.log(`size ${size}, pair ${c.pair}, run ${run}: load(1m) ${loadBefore.toFixed(2)} | cards ${parsed.cards} | compareFiles ${parsed.timeMs.toFixed(1)} ms | wall ${wall} ms | peak RSS ${parsed.peakRss.toFixed(1)} MB | peak heapUsed ${parsed.peakHeap.toFixed(1)} MB | after RSS ${parsed.afterRss.toFixed(1)} MB | after heapUsed ${parsed.afterHeap.toFixed(1)} MB`);
        }
        const sorted = [...times].sort((x, y) => x - y);
        const median = sorted[1];
        rows.push({
          size, pair: c.pair, what: c.what, cards, labels: [...labels],
          median, peakRss, peakHeap, loads: loads.map((l) => l.toFixed(2)), times: times.map((t) => t.toFixed(1)),
        });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    console.log('');
    console.log(`temporary folder deleted: ${dir} (still there: ${existsSync(dir)})`);
  }
  console.log('');
  console.log('The table: size x pair');
  console.log('size | pair | cards | labels | median time (ms) | highest peak RSS (MB) | highest peak heapUsed (MB) | loads before each run (1m) | all times (ms)');
  for (const r of rows) {
    const counts = new Map();
    for (const l of r.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
    const labelText = [...counts].map(([l, n]) => `${l} x${n}`).join(', ') || '-';
    console.log(`${r.size} | ${r.pair} | ${r.cards} | ${labelText} | ${r.median.toFixed(1)} | ${r.peakRss.toFixed(1)} | ${r.peakHeap.toFixed(1)} | ${r.loads.join(', ')} | ${r.times.join(', ')}`);
  }
  console.log('');
  console.log('The cards of pair b, by label:');
  for (const r of rows) {
    if (r.pair !== 'b') continue;
    const counts = new Map();
    for (const l of r.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
    console.log(`  size ${r.size}: ${[...counts].map(([l, n]) => `${l} x${n}`).join(', ')}`);
  }
}

// The 1-minute load average, read from the operating system.
function osLoadavg() {
  const raw = readFileSync('/proc/loadavg', 'utf8');
  return Number(raw.trim().split(/\s+/)[0]);
}

// ---------------------------------------------------------------- the entry point

const args = process.argv.slice(2);
if (args.includes('--shape-run')) {
  const at = args.indexOf('--shape-run');
  await shapeChild(args[at + 1], args[at + 2]);
} else if (args.includes('--shape')) {
  await runShape();
} else {
  await runProbes();
}
