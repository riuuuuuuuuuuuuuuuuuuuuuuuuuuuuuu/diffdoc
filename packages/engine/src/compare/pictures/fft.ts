// A plain radix-2 fast Fourier transform, for the alignment (plan 3.8). Plain
// JavaScript: the security policy allows no WebAssembly.

interface Tables { readonly cos: Float64Array; readonly sin: Float64Array; readonly reversed: Uint32Array }

const TABLES = new Map<number, Tables>();

function tables(n: number): Tables {
  let t = TABLES.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), reversed = new Uint32Array(n);
    for (let k = 0; k < n / 2; k++) { cos[k] = Math.cos((2 * Math.PI * k) / n); sin[k] = Math.sin((2 * Math.PI * k) / n); }
    for (let i = 0, bits = Math.log2(n); i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      reversed[i] = r;
    }
    t = { cos, sin, reversed };
    TABLES.set(n, t);
  }
  return t;
}

/**
 * The transform of `n` complex values (a power of two), in place, starting at
 * `offset`. `inverse` turns the sign of the exponent and does not divide by n.
 */
export function fft(re: Float64Array, im: Float64Array, n: number, inverse = false, offset = 0): void {
  const { cos, sin, reversed } = tables(n);
  for (let i = 0; i < n; i++) {
    const j = reversed[i]!;
    if (i < j) {
      const a = offset + i, b = offset + j;
      let t = re[a]!; re[a] = re[b]!; re[b] = t;
      t = im[a]!; im[a] = im[b]!; im[b] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let start = offset, end = offset + n; start < end; start += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const wr = cos[w]!, wi = sign * sin[w]!;
        const a = start + k, b = a + half;
        const br = re[b]!, bi = im[b]!;
        const xr = br * wr - bi * wi, xi = br * wi + bi * wr;
        const ar = re[a]!, ai = im[a]!;
        re[b] = ar - xr; im[b] = ai - xi;
        re[a] = ar + xr; im[a] = ai + xi;
      }
    }
  }
}

/** Swap rows and columns of an n × n grid, in place. */
function transpose(v: Float64Array, n: number): void {
  for (let y = 0; y < n; y++) {
    for (let x = y + 1; x < n; x++) {
      const a = y * n + x, b = x * n + y, t = v[a]!;
      v[a] = v[b]!; v[b] = t;
    }
  }
}

/** The transform of an n × n grid stored row by row, in place: rows, then columns. */
export function fft2(re: Float64Array, im: Float64Array, n: number, inverse = false): void {
  for (let y = 0; y < n; y++) fft(re, im, n, inverse, y * n);
  transpose(re, n); transpose(im, n);
  for (let y = 0; y < n; y++) fft(re, im, n, inverse, y * n);
  transpose(re, n); transpose(im, n);
}
