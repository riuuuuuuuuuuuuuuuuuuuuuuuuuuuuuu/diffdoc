// Stage 12 Part E2: the tests of the syntax colours.
//
// Three things are proved here:
// 1. the grammar table holds EVERY class (3) ending and whole name of the catalogue (the
//    packages/engine/src/intake/codeFormats.ts), and every grammar it names is a grammar refractor
//    5.0.0 really has;
// 2. the colours follow the owner's rule of 2026-11-27: no token colour may look like a change
//    mark, so every hue is between 190 and 320 degrees, and every colour passes 4.5:1 on the code
//    background and on the two tints of the change marks, in both colour schemes (the contrast is
//    measured with the site's own method, the one tools/browser-checks/dark-mode.mjs uses);
// 3. every class name of the tokens has a rule of its own in the stylesheet.
/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CODE_FORMATS } from '../../../packages/engine/src/intake/codeFormats.ts';
import { BY_ENDING, BY_NAME, grammarOf, plainTypes } from './codeLanguages.ts';
import { grammars } from './codeHighlight.ts';

/**
 * The stylesheet, read as it is: the colours are proved against the file the site ships, not
 * against a copy of it. (The file is read here, and not imported, because Vitest does not hand out
 * the text of a stylesheet.)
 */
const stylesheet = (): string => {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    for (const candidate of ['apps/web/src/styles.css', 'src/styles.css']) {
      const full = join(dir, candidate);
      if (existsSync(full)) return readFileSync(full, 'utf8');
    }
    dir = dirname(dir);
  }
  throw new Error('the stylesheet (styles.css) was not found');
};

const styles = stylesheet();

/** The colour of a token, its hue and its contrast, the way the site's own check measures them. */
interface Colour {
  readonly name: string;
  readonly hex: string;
  readonly hue: number;
  readonly ratio: (background: string) => number;
}

const parse = (value: string): { r: number; g: number; b: number } | undefined => {
  // The stylesheet holds the colours in hex (#6d28d9); the page's own colours are in rgb().
  const hex = /^#([0-9a-fA-F]{6})$/.exec(value);
  if (hex) {
    const n = hex[1] ?? '';
    return { r: parseInt(n.slice(0, 2), 16), g: parseInt(n.slice(2, 4), 16), b: parseInt(n.slice(4, 6), 16) };
  }
  const m = /rgba?\(([^)]+)\)/.exec(value);
  if (!m) return undefined;
  const parts = (m[1] ?? '').split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return undefined;
  return { r: parts[0] ?? 0, g: parts[1] ?? 0, b: parts[2] ?? 0 };
};

const hexOf = (value: string): string => {
  const c = parse(value);
  if (!c) return value;
  return '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
};

/** The relative luminance and the ratio, the site's own method (dark-mode.mjs:179). */
const lum = (c: { r: number; g: number; b: number }): number => {
  const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const ratio = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): number => {
  const l1 = lum(a); const l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

/** The hue of a colour in degrees: 0 is red, 120 is green, 240 is blue. */
const hueOf = (c: { r: number; g: number; b: number }): number => {
  const max = Math.max(c.r, c.g, c.b); const min = Math.min(c.r, c.g, c.b);
  const d = max - min;
  if (!d) return 0;
  let h: number;
  if (max === c.r) h = ((c.g - c.b) / d) % 6;
  else if (max === c.g) h = (c.b - c.r) / d + 2;
  else h = (c.r - c.g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
};

/** The variables of one block of the stylesheet: the light one (:root) or the dark one. */
const block = (styles: string, from: string): Record<string, string> => {
  const at = styles.indexOf(from);
  expect(at, `the stylesheet has the block ${from}`).toBeGreaterThan(-1);
  const end = styles.indexOf('\n}', at);
  const out: Record<string, string> = {};
  for (const line of styles.slice(at, end).split('\n')) {
    const m = /^\s*(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/.exec(line);
    if (m && m[1] && m[2]) out[m[1]] = m[2];
  }
  return out;
};

const LIGHT = block(styles, ':root {');
const DARK = block(styles, "[data-theme='dark'] {");

/** Every token colour of a scheme, with its hue and its ratio on a background. */
const coloursOf = (variables: Record<string, string>): Colour[] => {
  const out: Colour[] = [];
  for (const [name, value] of Object.entries(variables)) {
    if (!name.startsWith('--tok-')) continue;
    const c = parse(value);
    if (!c) continue;
    out.push({
      name: name.slice('--tok-'.length),
      hex: hexOf(value),
      hue: hueOf(c),
      ratio: (background: string) => {
        const b = parse(variables[background] ?? '#ffffff');
        return b ? ratio(c, b) : 0;
      },
    });
  }
  return out;
};

/** The class (3) entries of the catalogue: the types the line reader reads. */
const codeTypes = (): { endings: string[]; names: string[] } => {
  const endings: string[] = [];
  const names: string[] = [];
  for (const entry of CODE_FORMATS) {
    if (entry.cls !== 3) continue;
    if (entry.key === 'ending') endings.push(entry.ending);
    else if (entry.key === 'name') names.push(entry.name);
    else endings.push(entry.suffix.replace(/^\*/, '').replace(/^\./, ''));
  }
  return { endings, names };
};

describe('the grammar table', () => {
  test('every class (3) ending and whole name of the catalogue is in the table', () => {
    const { endings, names } = codeTypes();
    expect(endings.length + names.length).toBe(136);
    for (const ending of endings) {
      expect(Object.hasOwn(BY_ENDING, ending), `the table has the ending .${ending}`).toBe(true);
    }
    for (const name of names) {
      expect(Object.hasOwn(BY_NAME, name.toLowerCase()), `the table has the name ${name}`).toBe(true);
    }
  });

  test('the table has no type that the catalogue does not have', () => {
    const { endings, names } = codeTypes();
    const ours = new Set([...endings, ...names.map((n) => n.toLowerCase())]);
    for (const ending of Object.keys(BY_ENDING)) {
      expect(ours.has(ending), `the catalogue has the ending .${ending}`).toBe(true);
    }
    for (const name of Object.keys(BY_NAME)) {
      expect(ours.has(name), `the catalogue has the name ${name}`).toBe(true);
    }
  });

  test('every grammar the table names is a grammar refractor 5.0.0 has', () => {
    const available = new Set(grammars());
    for (const [ending, grammar] of Object.entries(BY_ENDING)) {
      if (!grammar) continue;
      expect(available.has(grammar), `refractor has the grammar ${grammar} (for .${ending})`).toBe(true);
    }
    for (const [name, grammar] of Object.entries(BY_NAME)) {
      if (!grammar) continue;
      expect(available.has(grammar), `refractor has the grammar ${grammar} (for ${name})`).toBe(true);
    }
  });

  test('the ending decides first and the whole name second, without regard to case', () => {
    expect(grammarOf('js', 'a.js')).toBe('javascript');
    expect(grammarOf('', 'Dockerfile')).toBe('dockerfile');
    expect(grammarOf('', 'DOCKERFILE')).toBe('dockerfile');
    expect(grammarOf('txt', 'Dockerfile')).toBeUndefined();
    expect(grammarOf('md', 'CLAUDE.md')).toBeUndefined();
    expect(grammarOf('', 'a.out')).toBeUndefined();
  });

  test('the types with no grammar are drawn Plain, and they are listed', () => {
    const plain = plainTypes();
    expect(plain.length).toBeGreaterThan(0);
    for (const entry of plain) {
      const ending = entry.startsWith('.') ? entry.slice(1) : '';
      const name = entry.startsWith('.') ? '' : entry;
      expect(grammarOf(ending, name), `${entry} has no grammar`).toBeUndefined();
    }
    console.log(`the types with no grammar in refractor (drawn Plain): ${plain.join(', ')}`);
  });
});

describe('the colours', () => {
  test('the stylesheet holds the colours of the tokens, in both schemes', () => {
    // The guard: without it the two tests below would pass on an empty list.
    expect(coloursOf(LIGHT).length).toBe(15);
    expect(coloursOf(DARK).length).toBe(15);
  });

  test('every token colour has a hue between 190 and 320 degrees (the owner\'s rule of 2026-11-27)', () => {
    for (const scheme of [LIGHT, DARK]) {
      for (const colour of coloursOf(scheme)) {
        expect(colour.hue, `${colour.name} (${colour.hex}) has a hue between 190 and 320`).toBeGreaterThanOrEqual(190);
        expect(colour.hue, `${colour.name} (${colour.hex}) has a hue between 190 and 320`).toBeLessThanOrEqual(320);
      }
    }
  });

  test('the table of every token colour, its hue and its contrast (the report prints it)', () => {
    console.log('the token colours, their hue and their contrast (the rule: a hue between 190 and 320 degrees, and 4.5:1 on the code background and on the two tints of the marks)');
    for (const [name, scheme] of [['the light scheme', LIGHT], ['the dark scheme', DARK]] as const) {
      console.log(`  ${name}:`);
      for (const colour of coloursOf(scheme)) {
        const on = (background: string) => `${colour.ratio(background).toFixed(2)}:1 ${colour.ratio(background) >= 4.5 ? 'PASS' : 'FAIL'}`;
        console.log(`    ${colour.name.padEnd(12)} ${colour.hex}  hue ${colour.hue.toFixed(1)}  on the code background ${on('--surface')}  on the green tint ${on('--green-bg')}  on the red tint ${on('--red-bg')}`);
      }
    }
    expect(true).toBe(true);
  });

  test('every token colour passes 4.5:1 on the code background and on the two tints of the marks', () => {
    for (const scheme of [LIGHT, DARK]) {
      for (const colour of coloursOf(scheme)) {
        for (const background of ['--surface', '--green-bg', '--red-bg']) {
          expect(colour.ratio(background), `${colour.name} on ${background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  test('every class name of the tokens has a rule of its own in the stylesheet', () => {
    for (const name of Object.keys(LIGHT).filter((n) => n.startsWith('--tok-'))) {
      const token = name.slice('--tok-'.length);
      expect(styles, `the stylesheet has the rule .view--code .tok-${token}`).toContain(`.view--code .tok-${token} { color: var(${name}); }`);
    }
  });

  test('the colours are class names, never a style attribute', () => {
    expect(styles).not.toContain('style="color');
    expect(styles).not.toContain('style="background');
  });
});
