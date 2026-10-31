// A fast 64-bit hash of decoded image pixels and of page text (SPEC Stage 6
// decision 143). Not cryptographic: two inputs crafted on purpose can share a
// hash. An accidental clash is about 1 in 10^19. Hashes are only ever compared
// with hashes made in the same run (decision 132).
//
// Two MurmurHash3 (x86, 32-bit) lanes with different constants read every
// 32-bit word, then a cross mix of the two. Words are read in the machine's
// byte order (little-endian on every browser and Node DiffDoc targets), so a
// hash is the same in Node and in the browser on one machine.

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;
const C3 = 0x85ebca6b;
const C4 = 0xc2b2ae35;

const rotl = (x: number, r: number) => (x << r) | (x >>> (32 - r));

function fmix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/** 16 hex digits. `seed` folds in what is not in the bytes (an image's size and kind). */
export function hash64(bytes: Uint8Array, seed = 0): string {
  // A Uint32Array view needs a 4-byte aligned start; copy in the rare case it is not.
  const data = bytes.byteOffset & 3 ? bytes.slice() : bytes;
  const words = data.byteLength >>> 2;
  const view = new Uint32Array(data.buffer, data.byteOffset, words);
  let h1 = seed | 0;
  let h2 = (seed ^ 0x9e3779b9) | 0;
  for (let i = 0; i < words; i++) {
    const w = view[i]!;
    let k1 = Math.imul(w, C1);
    k1 = Math.imul((k1 << 15) | (k1 >>> 17), C2);
    h1 ^= k1;
    h1 = (Math.imul((h1 << 13) | (h1 >>> 19), 5) + 0xe6546b64) | 0;
    let k2 = Math.imul(w, C3);
    k2 = Math.imul((k2 << 17) | (k2 >>> 15), C4);
    h2 ^= k2;
    h2 = (Math.imul((h2 << 19) | (h2 >>> 13), 5) + 0x561ccd1b) | 0;
  }
  // The last 0 to 3 bytes.
  let tail = 0;
  for (let i = data.byteLength - 1; i >= words << 2; i--) tail = (tail << 8) | data[i]!;
  if (data.byteLength & 3) {
    h1 ^= Math.imul(rotl(Math.imul(tail, C1), 15), C2);
    h2 ^= Math.imul(rotl(Math.imul(tail, C3), 17), C4);
  }
  h1 ^= data.byteLength;
  h2 ^= data.byteLength;
  h1 = (h1 + h2) | 0;
  h2 = (h2 + h1) | 0;
  h1 = fmix(h1);
  h2 = fmix(h2);
  h1 = (h1 + h2) | 0;
  h2 = (h2 + h1) | 0;
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** A seed from small whole numbers (an image's width, height and pixel kind). */
export function seedOf(...parts: readonly number[]): number {
  let h = 0x2545f491;
  for (const p of parts) h = fmix((h ^ Math.imul(p | 0, C1)) | 0);
  return h;
}

/** The hash of a text, through its UTF-8 bytes. */
export const hashText = (text: string) => hash64(new TextEncoder().encode(text));
