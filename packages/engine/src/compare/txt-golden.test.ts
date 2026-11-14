// Plain TXT must not change at all in Stage 4 (ROADMAP Stage 4: "The comparer
// and result page from Stage 3 stay the same"). txt-golden.json holds the
// cards and the document view the Stage 3 comparer wrote for every answer-key
// text pair and for a fixed set of generated files, under every switch. This
// test checks the comparer still writes exactly those, byte for byte.
//
// The file was written once, by the Stage 3 code, with
// `UPDATE_TXT_GOLDEN=1 node --test packages/engine/src/compare/txt-golden.test.ts`.
// Never rewrite it to make this test pass: a difference is a change in TXT behaviour.
// The answer-key pairs it covers are the ones it holds (goldenPairs); text pairs added
// after it (Stage 8: text-07 to text-13) are scored by the eval instead.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { compareFiles } from '../compare.ts';
import { readTxt } from '../readers/txt/read.ts';
import { buildDocumentView } from '../view/document.ts';
import type { CompareOptions } from './options.ts';

const GOLDEN = new URL('./txt-golden.json', import.meta.url);
const PAIRS = new URL('../../../../answer-key/pairs/', import.meta.url);

const SWITCHES: CompareOptions[] = [
  {}, { ignoreSpacing: true }, { ignoreCapitals: true }, { ignorePunctuation: true },
  { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true },
];

/** A small seeded random generator, so the generated files are the same every run. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['alpha', 'Beta', 'gamma,', 'delta.', 'echo', 'Fox', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', '-', '  '];

/** Two related text files: paragraphs edited, moved, added, removed, duplicated, re-spaced and re-cased. */
function generated(seed: number): [string, string] {
  const r = random(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const para = () => Array.from({ length: 1 + Math.floor(r() * 8) }, () => pick(WORDS)).join(' ');
  const old = Array.from({ length: 2 + Math.floor(r() * 10) }, () => (r() < 0.2 ? `${para()}\n${para()}` : para()));
  const neu = [...old];
  for (let k = Math.floor(r() * 5); k >= 0; k--) {
    const at = Math.floor(r() * (neu.length + 1));
    const roll = r();
    if (roll < 0.2) neu.splice(at, 1);
    else if (roll < 0.4) neu.splice(at, 0, para());
    else if (roll < 0.6 && neu.length) neu.splice(at, 0, neu.splice(Math.floor(r() * neu.length), 1)[0]!);
    else if (roll < 0.75 && neu[at]) neu[at] = neu[at]!.replace(pick(WORDS).trim() || 'alpha', pick(WORDS));
    else if (roll < 0.85 && neu[at]) neu[at] = neu[at]!.toUpperCase();
    else if (roll < 0.95 && neu[at]) neu[at] = neu[at]!.replace(/ /g, '  ');
    else if (neu[at]) neu.splice(at, 0, neu[at]!);
  }
  const join = (ps: string[]) => (r() < 0.3 ? ps.join('\r\n\r\n') : ps.join('\n\n')) + (r() < 0.5 ? '\n' : '');
  return [join(old), join(neu)];
}

/**
 * The answer-key text pairs the golden file holds. The set is frozen (Stage 8 Part B, the owner's
 * choice): a text pair added later is scored by `npm run eval`, not here, so this test keeps
 * checking exactly the behaviour it recorded. A pair of the set that is gone makes the key check fail.
 */
function goldenPairs(): Set<string> {
  if (!existsSync(GOLDEN)) return new Set(readdirSync(PAIRS).filter((d) => d.startsWith('text-')));
  return new Set(Object.keys(JSON.parse(readFileSync(GOLDEN, 'utf8'))).map((k) => k.split(' ')[0]!).filter((id) => id.startsWith('text-')));
}

function cases(): { id: string; old: Uint8Array; new: Uint8Array }[] {
  const out: { id: string; old: Uint8Array; new: Uint8Array }[] = [];
  const frozen = goldenPairs();
  for (const id of readdirSync(PAIRS).filter((d) => frozen.has(d)).sort()) {
    out.push({ id, old: readFileSync(new URL(`${id}/old.txt`, PAIRS)), new: readFileSync(new URL(`${id}/new.txt`, PAIRS)) });
  }
  const encode = (s: string) => new TextEncoder().encode(s);
  for (let seed = 1; seed <= 60; seed++) {
    const [a, b] = generated(seed);
    out.push({ id: `generated-${seed}`, old: encode(a), new: encode(b) });
  }
  return out;
}

async function snapshot(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const c of cases()) {
    for (const options of SWITCHES) {
      const key = `${c.id} ${JSON.stringify(options)}`;
      const outcome = await compareFiles({ name: 'old.txt', bytes: c.old }, { name: 'new.txt', bytes: c.new }, options);
      if (outcome.kind !== 'result') { out[key] = outcome; continue; }
      const view = buildDocumentView(readTxt(c.old, 'old.txt'), readTxt(c.new, 'new.txt'), outcome.changes, options);
      out[key] = { changes: outcome.changes, notices: outcome.notices, fileDetails: outcome.fileDetails, view };
    }
  }
  return out;
}

test('plain TXT gives exactly the Stage 3 cards and view (txt-golden.json)', async () => {
  const now = JSON.parse(JSON.stringify(await snapshot()));
  if (process.env.UPDATE_TXT_GOLDEN === '1' || !existsSync(GOLDEN)) {
    if (existsSync(GOLDEN)) assert.fail('txt-golden.json exists and must not be rewritten; see the comment at the top');
    writeFileSync(GOLDEN, JSON.stringify(now));
  }
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  assert.deepEqual(Object.keys(now).sort(), Object.keys(golden).sort());
  for (const key of Object.keys(golden)) assert.deepEqual(now[key], golden[key], key);
});
