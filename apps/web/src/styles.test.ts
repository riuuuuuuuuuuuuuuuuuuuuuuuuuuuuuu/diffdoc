// The colours and the rules of the site's own stylesheet (Stage 11 Part G3, SPEC decision 204).
//
// The stylesheet is the site's own truth about its colours: these tests read it, resolve the
// variables of both colour schemes and measure the contrast of the pairs that carry meaning: the
// two badges on their tints, and the words of the Compare Files button on its blue. A browser
// check (tools/browser-checks/home-shots.mjs) measures the same pairs in the built site.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CSS = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8');

/** The stylesheet without its comments, so a comment never glues itself to a declaration. */
const PLAIN = CSS.replace(/\/\*[\s\S]*?\*\//g, '');

/** The text of a block, from its opening brace to the one that closes it. */
function block(css: string, selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`the stylesheet has no ${selector}`);
  const open = css.indexOf('{', at + selector.length);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(open + 1, i); }
  }
  throw new Error(`the block of ${selector} is not closed`);
}

/** The declarations of a rule, as a map. */
function rule(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const piece of block(PLAIN, selector).split(';')) {
    const at = piece.indexOf(':');
    if (at < 0) continue;
    const name = piece.slice(0, at).trim();
    const value = piece.slice(at + 1).trim();
    if (name) out[name] = value;
  }
  return out;
}

/** The variables of a block (the site's colour scheme). */
function vars(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const piece of block(PLAIN, selector).split(';')) {
    const at = piece.indexOf(':');
    if (at < 0) continue;
    const name = piece.slice(0, at).trim();
    if (name.startsWith('--')) out[name] = piece.slice(at + 1).trim();
  }
  return out;
}

const LIGHT = vars(':root');
const DARK = vars("[data-theme='dark']");

/** A colour of the stylesheet: a hex colour, or another variable of the same scheme. */
function colour(scheme: Record<string, string>, value: string): string {
  let current = value;
  for (let i = 0; i < 5 && current.startsWith('var('); i++) {
    const name = current.slice(4, current.indexOf(')')).trim();
    // The dark scheme only says what it changes: the rest is the light scheme's.
    current = scheme[name] ?? LIGHT[name] ?? '';
  }
  const m = /^#([0-9a-f]{6})$/i.exec(current);
  if (!m) throw new Error(`not a colour: ${value} (${current})`);
  return current;
}

/** The contrast of two hex colours (WCAG 2.x). */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    const n = parseInt(hex.slice(1), 16);
    return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  };
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('the two badges (Stage 11 Part G3, decision 204)', () => {
  it('the badges have the mockup\'s own tints', () => {
    expect(LIGHT['--red-badge']).toBe('#ffc9c8');
    expect(LIGHT['--green-badge']).toBe('#a6e5c8');
    // The tints of the changed words and of the marks are not the badges' tints: they stay as they are.
    expect(LIGHT['--red-bg']).toBe('#fde8e8');
    expect(LIGHT['--green-bg']).toBe('#e3f6ea');
  });

  it('the ink of a badge is the type\'s own colour on its tint, in both colour schemes', () => {
    expect(rule('.badge--red').background).toBe('var(--red-badge)');
    expect(rule('.badge--red').color).toBe('var(--red-text)');
    expect(rule('.badge--green').background).toBe('var(--green-badge)');
    expect(rule('.badge--green').color).toBe('var(--green-text)');
    // The blue badge of the format cards is not the owner's pick: it stays as it was.
    expect(rule('.badge--blue').background).toBe('var(--blue-bg)');
  });

  it('the ink of a badge passes the contrast rule on its tint, in the light scheme and in the dark one', () => {
    const measured: string[] = [];
    for (const [name, scheme] of [['light', LIGHT], ['dark', DARK]] as const) {
      for (const [badge, ink] of [['.badge--red', '--red-text'], ['.badge--green', '--green-text']] as const) {
        const tint = colour(scheme, rule(badge).background!);
        const text = colour(scheme, rule(badge).color!);
        const ratio = contrast(text, tint);
        measured.push(`${name} ${badge}: ${text} on ${tint} = ${ratio.toFixed(2)}:1`);
        expect(ratio, `${name} ${badge}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(measured.length).toBe(4);
  });

  it('the dark mode has its own tints for the badges', () => {
    expect(DARK['--red-badge']).toBeTruthy();
    expect(DARK['--green-badge']).toBeTruthy();
    expect(DARK['--red-badge']).not.toBe(LIGHT['--red-badge']);
    expect(DARK['--green-badge']).not.toBe(LIGHT['--green-badge']);
  });
});

describe('the Compare Files button (Stage 11 Part G3, decision 204)', () => {
  it('it is drawn solid blue, even before both files are chosen', () => {
    const button = rule('.compare-button');
    expect(button.background).toBe('var(--primary-solid)');
    // The 55% opacity of the old disabled look is gone: the button is drawn as the mockup draws it.
    expect(rule('.compare-button:disabled').opacity).toBeUndefined();
    expect(CSS).not.toContain('opacity: 0.55');
  });

  it('its words pass the contrast rule on its blue, in the light scheme and in the dark one', () => {
    for (const scheme of [LIGHT, DARK]) {
      const blue = colour(scheme, rule(".compare-button").background!);
      const words = colour(scheme, rule(".compare-button").color!);
      expect(contrast(words, blue)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('the headline (Stage 11 Part G3, decision 204)', () => {
  it('it is the mockup\'s size, with the heavier stroke of the mockup', () => {
    const h1 = rule('.home h1');
    expect(h1['font-size']).toBe('clamp(2rem, 5vw, 3rem)');
    expect(h1['font-weight']).toBe('800');
    expect(h1['-webkit-text-stroke']).toBe('0.015em currentColor');
  });
});
