// The fast 64-bit hash (SPEC Stage 6 decision 143).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hash64, hashText, seedOf } from './hash.ts';

/** The input the Chromium check hashes too (tools/browser-checks/pdf-pages.mjs): the result must be the same there. */
const VECTOR = Uint8Array.from({ length: 1027 }, (_, k) => (k * 31 + 7) & 255);
const VECTOR_HASH = 'c9941ab815940ccf';

test('a fixed input gives a fixed hash, so Node and the browser can be checked against each other', () => {
  assert.equal(hash64(VECTOR), VECTOR_HASH);
  assert.equal(hash64(VECTOR, 12345), '4304a8d174fadaea');
  assert.equal(hash64(new Uint8Array(0)), 'cfa113010c77f6f4');
});

test('16 hex digits; the same bytes give the same hash wherever they sit in memory', () => {
  assert.match(hash64(VECTOR), /^[0-9a-f]{16}$/);
  for (let offset = 1; offset < 4; offset++) {
    const buffer = new Uint8Array(VECTOR.length + offset);
    buffer.set(VECTOR, offset);
    assert.equal(hash64(buffer.subarray(offset)), VECTOR_HASH, `offset ${offset}`);
  }
});

test('one bit changed anywhere, a byte more or less, or another seed: another hash', () => {
  const seen = new Set([hash64(VECTOR)]);
  for (const at of [0, 1, 2, 3, 512, 1023, 1024, 1025, 1026]) {
    for (const bit of [0, 7]) {
      const changed = VECTOR.slice();
      changed[at]! ^= 1 << bit;
      seen.add(hash64(changed));
    }
  }
  seen.add(hash64(VECTOR.subarray(0, 1026)));
  seen.add(hash64(Uint8Array.from([...VECTOR, 0])));
  seen.add(hash64(VECTOR, seedOf(1, 2, 3)));
  seen.add(hash64(VECTOR, seedOf(2, 1, 3)));
  assert.equal(seen.size, 1 + 9 * 2 + 4);
});

test('text is hashed through its UTF-8 bytes', () => {
  assert.equal(hashText('Grüße'), hash64(new TextEncoder().encode('Grüße')));
  assert.notEqual(hashText('Page 1'), hashText('Page 2'));
});
