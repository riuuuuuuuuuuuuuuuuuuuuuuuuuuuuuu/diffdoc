import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zlibSync } from 'fflate';
import { readFacts } from './facts.ts';

// --- byte builders: just enough container to hold the blocks the parser reads ---

const bytes = (...parts: (number[] | Uint8Array | string)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? Array.from(new TextEncoder().encode(p)) : Array.from(p))));
const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24];
const be16 = (n: number) => [n >> 8, n & 255];

type Value = { type: 2; text: string } | { type: 3; shorts: number[] } | { type: 4; long: number } | { type: 5; rationals: [number, number][] };
type Entries = Record<number, Value>;

/** A TIFF block with IFD0, an Exif IFD and a GPS IFD at fixed places, in either byte order. */
function tiff(little: boolean, ifd0: Entries, exif: Entries = {}, gps: Entries = {}): Uint8Array {
  const out = new Uint8Array(0x600);
  const view = new DataView(out.buffer);
  const u16 = (at: number, v: number) => view.setUint16(at, v, little);
  const u32 = (at: number, v: number) => view.setUint32(at, v, little);
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  u16(2, 42);
  u32(4, 8);
  const EXIF_AT = 0x200, GPS_AT = 0x400;
  const all: Entries = { ...ifd0, ...(Object.keys(exif).length ? { 0x8769: { type: 4, long: EXIF_AT } } : {}), ...(Object.keys(gps).length ? { 0x8825: { type: 4, long: GPS_AT } } : {}) };
  const write = (at: number, entries: Entries) => {
    const tags = Object.keys(entries).map(Number).sort((a, b) => a - b);
    u16(at, tags.length);
    let data = at + 2 + tags.length * 12 + 4;
    tags.forEach((tag, n) => {
      const e = at + 2 + n * 12, v = entries[tag]!;
      u16(e, tag);
      u16(e + 2, v.type);
      let size: number, put: (to: number) => void;
      if (v.type === 2) { const t = new TextEncoder().encode(`${v.text}\0`); size = t.length; put = (to) => out.set(t, to); u32(e + 4, size); }
      else if (v.type === 3) { size = v.shorts.length * 2; put = (to) => v.shorts.forEach((s, i) => u16(to + i * 2, s)); u32(e + 4, v.shorts.length); }
      else if (v.type === 4) { size = 4; put = (to) => u32(to, v.long); u32(e + 4, 1); }
      else { size = v.rationals.length * 8; put = (to) => v.rationals.forEach(([n, d], i) => { u32(to + i * 8, n); u32(to + i * 8 + 4, d); }); u32(e + 4, v.rationals.length); }
      if (size <= 4) put(e + 8);
      else { u32(e + 8, data); put(data); data += size; }
    });
  };
  write(8, all);
  if (Object.keys(exif).length) write(EXIF_AT, exif);
  if (Object.keys(gps).length) write(GPS_AT, gps);
  return out;
}

const text = (s: string): Value => ({ type: 2, text: s });
const rat = (n: number, d: number): Value => ({ type: 5, rationals: [[n, d]] });
const short = (n: number): Value => ({ type: 3, shorts: [n] });

const png = (...chunks: [string, number[] | Uint8Array | string][]) =>
  bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ...chunks.flatMap(([type, data]) => { const d = bytes(data); return [be32(d.length), type, d, [0, 0, 0, 0]]; }), be32(0), 'IEND', [0, 0, 0, 0]);
const segment = (marker: number, data: Uint8Array | number[] | string) => { const d = bytes(data); return bytes([0xff, marker], be16(d.length + 2), d); };
const jpeg = (...segments: Uint8Array[]) => bytes([0xff, 0xd8], ...segments, segment(0xda, [0]), [0xff, 0xd9]);
const jfif = (units: number, x: number, y: number) => segment(0xe0, bytes('JFIF\0', [1, 1, units], be16(x), be16(y), [0, 0]));
const exifSegment = (block: Uint8Array) => segment(0xe1, bytes('Exif\0\0', block));
const webp = (...chunks: [string, Uint8Array | number[] | string][]) => {
  const body = bytes('WEBP', ...chunks.flatMap(([type, data]) => { const d = bytes(data); return [type, le32(d.length), d, d.length & 1 ? [0] : []]; }));
  return bytes('RIFF', le32(body.length), body);
};

const camera: Entries = { 0x010f: text('Acme'), 0x0110: text('Cam 1') };

// --- resolution ---

test('PNG pHYs in metres gives whole DPI, 2835 per metre is 72 and 11811 is 300', () => {
  assert.deepEqual(readFacts(png(['pHYs', [...be32(2835), ...be32(2835), 1]]), 'png').resolution, { x: 72, y: 72 });
  assert.deepEqual(readFacts(png(['pHYs', [...be32(11811), ...be32(5906), 1]]), 'png').resolution, { x: 300, y: 150 });
});

test('PNG pHYs with unit 0 (aspect ratio only), or no pHYs, gives no DPI', () => {
  assert.equal(readFacts(png(['pHYs', [...be32(1), ...be32(1), 0]]), 'png').resolution, undefined);
  assert.equal(readFacts(png(['IHDR', new Array(13).fill(0)]), 'png').resolution, undefined);
});

test('JPEG JFIF density: dots per inch as stored, per centimetre times 2.54, none for units 0', () => {
  assert.deepEqual(readFacts(jpeg(jfif(1, 300, 300)), 'jpg').resolution, { x: 300, y: 300 });
  assert.deepEqual(readFacts(jpeg(jfif(2, 118, 59)), 'jpg').resolution, { x: 300, y: 150 });
  assert.equal(readFacts(jpeg(jfif(0, 1, 1)), 'jpg').resolution, undefined);
});

test('JPEG EXIF resolution wins over JFIF, in either byte order', () => {
  for (const little of [true, false]) {
    const exif = tiff(little, { 0x011a: rat(300, 1), 0x011b: rat(300, 1), 0x0128: short(2) });
    assert.deepEqual(readFacts(jpeg(jfif(1, 72, 72), exifSegment(exif)), 'jpg').resolution, { x: 300, y: 300 });
  }
});

test('JPEG EXIF resolution in centimetres, and with no unit tag (inches)', () => {
  assert.deepEqual(readFacts(jpeg(exifSegment(tiff(true, { 0x011a: rat(118, 1), 0x011b: rat(118, 1), 0x0128: short(3) }))), 'jpg').resolution, { x: 300, y: 300 });
  assert.deepEqual(readFacts(jpeg(exifSegment(tiff(true, { 0x011a: rat(96, 1), 0x011b: rat(96, 1) }))), 'jpg').resolution, { x: 96, y: 96 });
});

test('JPEG EXIF with a resolution of one direction only falls back to JFIF', () => {
  const exif = tiff(true, { 0x011a: rat(300, 1) });
  assert.deepEqual(readFacts(jpeg(jfif(1, 72, 72), exifSegment(exif)), 'jpg').resolution, { x: 72, y: 72 });
});

test('WebP takes its DPI from the EXIF chunk only', () => {
  const exif = tiff(false, { 0x011a: rat(300, 1), 0x011b: rat(300, 1), 0x0128: short(2) });
  assert.deepEqual(readFacts(webp(['EXIF', exif]), 'webp').resolution, { x: 300, y: 300 });
  assert.equal(readFacts(webp(['VP8L', [0x2f, 0, 0, 0, 0]]), 'webp').resolution, undefined);
});

test('a WebP EXIF chunk may start with "Exif\\0\\0"', () => {
  assert.equal(readFacts(webp(['EXIF', bytes('Exif\0\0', tiff(true, camera))]), 'webp').metadata.Model, 'Cam 1');
});

// --- the allow-list ---

test('every listed EXIF field is read under its standard name', () => {
  const exif = tiff(true,
    { 0x010e: text('A view'), 0x010f: text('Acme'), 0x0110: text('Cam 1'), 0x0131: text('Edit 2'), 0x013b: text('Ann'), 0x8298: text('Ann / Acme Ltd') },
    { 0x829a: rat(1, 250), 0x829d: rat(28, 10), 0x8827: short(200), 0x9003: text('2024:01:02 03:04:05'), 0x920a: rat(35, 1), 0xa434: text('Lens 50') });
  assert.deepEqual(readFacts(jpeg(exifSegment(exif)), 'jpg').metadata, {
    ImageDescription: 'A view', Make: 'Acme', Model: 'Cam 1', Software: 'Edit 2', Artist: 'Ann', Copyright: 'Ann / Acme Ltd',
    ExposureTime: '1/250 s', FNumber: 'f/2.8', ISO: '200', DateTimeOriginal: '2024:01:02 03:04:05', FocalLength: '35 mm', LensModel: 'Lens 50',
  });
});

test('what never counts is left out: orientation, modify date, size, resolution, maker note, thumbnail pointer, colour space', () => {
  const exif = tiff(false,
    { 0x0112: short(6), 0x0132: text('2024:05:06 07:08:09'), 0x0100: short(800), 0x0101: short(600), 0x011a: rat(72, 1), 0x011b: rat(72, 1), 0x0128: short(2), ...camera },
    { 0x927c: text('maker note'), 0xa001: short(1), 0xa002: short(800), 0xa003: short(600), 0x9000: text('0230') });
  const facts = readFacts(jpeg(exifSegment(exif)), 'jpg');
  assert.deepEqual(facts.metadata, { Make: 'Acme', Model: 'Cam 1' });
  assert.deepEqual(facts.resolution, { x: 72, y: 72 });
});

test('a slow exposure is written in seconds; empty values are no value', () => {
  const exif = tiff(true, { 0x010f: text('  '), 0x0110: text('Cam') }, { 0x829a: rat(2, 1) });
  assert.deepEqual(readFacts(jpeg(exifSegment(exif)), 'jpg').metadata, { Model: 'Cam', ExposureTime: '2 s' });
});

test('GPS latitude and longitude are one value, signed by hemisphere', () => {
  const dms = (d: number, m: number, s: number): Value => ({ type: 5, rationals: [[d, 1], [m, 1], [s, 1]] });
  const gps = { 0x0001: text('S'), 0x0002: dms(33, 51, 54), 0x0003: text('W'), 0x0004: dms(18, 25, 30) };
  assert.equal(readFacts(jpeg(exifSegment(tiff(true, camera, {}, gps))), 'jpg').metadata['GPS position'], '-33.86500, -18.42500');
  const north = { ...gps, 0x0001: text('N'), 0x0003: text('E') };
  assert.equal(readFacts(jpeg(exifSegment(tiff(false, camera, {}, north))), 'jpg').metadata['GPS position'], '33.86500, 18.42500');
});

test('GPS with a missing half gives no position', () => {
  assert.equal('GPS position' in readFacts(jpeg(exifSegment(tiff(true, camera, {}, { 0x0001: text('N'), 0x0002: { type: 5, rationals: [[1, 1], [0, 1], [0, 1]] } }))), 'jpg').metadata, false);
});

test('PNG eXIf is read like JPEG EXIF', () => {
  assert.equal(readFacts(png(['eXIf', tiff(true, camera)]), 'png').metadata.Make, 'Acme');
});

test('PNG text keys: only Title, Author, Description, Copyright and Comment, from tEXt, zTXt and iTXt', () => {
  const z = zlibSync(new TextEncoder().encode('packed words'));
  const facts = readFacts(png(
    ['tEXt', bytes('Title\0Sunrise')],
    ['tEXt', bytes('Software\0Paint')],
    ['tEXt', bytes('Creation Time\0yesterday')],
    ['zTXt', bytes('Comment\0', [0], z)],
    ['iTXt', bytes('Author\0', [0, 0], 'en\0', 'Auteur\0', 'Zoë')],
    ['tEXt', bytes('Description\0', [0xe9])],
    ['tEXt', bytes('Copyright\0   ')],
  ), 'png');
  assert.deepEqual(facts.metadata, { Title: 'Sunrise', Comment: 'packed words', Author: 'Zoë', Description: 'é' });
});

test('a compressed PNG text chunk that unpacks to more than 1 MB is ignored', () => {
  const big = zlibSync(new Uint8Array(2_000_000).fill(65));
  assert.deepEqual(readFacts(png(['zTXt', bytes('Comment\0', [0], big)], ['tEXt', bytes('Title\0ok')]), 'png').metadata, { Title: 'ok' });
});

// --- XMP ---

const packet = (inner: string, attributes = '') => `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" ${attributes}>${inner}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
const xmpSegment = (xml: string) => segment(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0', xml));

test('XMP title (default language), description and creators, in a JPEG', () => {
  const xml = packet(`
    <dc:title><rdf:Alt><rdf:li xml:lang="fr">Lever</rdf:li><rdf:li xml:lang="x-default">Sunrise</rdf:li></rdf:Alt></dc:title>
    <dc:description><rdf:Alt><rdf:li xml:lang="x-default">A morning</rdf:li></rdf:Alt></dc:description>
    <dc:creator><rdf:Seq><rdf:li>Ann</rdf:li><rdf:li>Bo</rdf:li></rdf:Seq></dc:creator>
    <dc:subject><rdf:Bag><rdf:li>sky</rdf:li></rdf:Bag></dc:subject>`);
  assert.deepEqual(readFacts(jpeg(xmpSegment(xml)), 'jpg').metadata, { 'XMP title': 'Sunrise', 'XMP description': 'A morning', 'XMP creator': 'Ann, Bo' });
});

test('XMP written as attributes, or as plain text, is read too', () => {
  assert.deepEqual(readFacts(jpeg(xmpSegment(packet('', 'dc:title="Short form"'))), 'jpg').metadata, { 'XMP title': 'Short form' });
  assert.deepEqual(readFacts(jpeg(xmpSegment(packet('<dc:description>Plain</dc:description>'))), 'jpg').metadata, { 'XMP description': 'Plain' });
});

test('XMP in a PNG iTXt chunk and in a WebP XMP chunk', () => {
  const xml = packet('<dc:title><rdf:Alt><rdf:li xml:lang="x-default">T</rdf:li></rdf:Alt></dc:title>');
  assert.equal(readFacts(png(['iTXt', bytes('XML:com.adobe.xmp\0', [0, 0], '\0', '\0', xml)]), 'png').metadata['XMP title'], 'T');
  assert.equal(readFacts(webp(['XMP ', xml]), 'webp').metadata['XMP title'], 'T');
});

test('XMP that is not well-formed, or has a DOCTYPE, gives no XMP fields and does not stop the EXIF ones', () => {
  const broken = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:title';
  const doctype = `<!DOCTYPE a [<!ENTITY b "bomb">]>${packet('<dc:title>&b;</dc:title>')}`;
  for (const xml of [broken, doctype]) {
    assert.deepEqual(readFacts(jpeg(exifSegment(tiff(true, camera)), xmpSegment(xml)), 'jpg').metadata, { Make: 'Acme', Model: 'Cam 1' });
  }
});

// --- damaged input never throws ---

test('cut-off and garbage files give what was readable, and never throw', () => {
  const whole = jpeg(exifSegment(tiff(true, camera)));
  for (let cut = 0; cut < whole.length; cut += 7) assert.doesNotThrow(() => readFacts(whole.subarray(0, cut), 'jpg'));
  const p = png(['eXIf', tiff(true, camera)], ['pHYs', [...be32(2835), ...be32(2835), 1]]);
  for (let cut = 0; cut < p.length; cut += 5) assert.doesNotThrow(() => readFacts(p.subarray(0, cut), 'png'));
  const w = webp(['EXIF', tiff(false, camera)]);
  for (let cut = 0; cut < w.length; cut += 5) assert.doesNotThrow(() => readFacts(w.subarray(0, cut), 'webp'));
  assert.deepEqual(readFacts(new Uint8Array(0), 'png'), { metadata: {}, orientation: 1 });
  assert.deepEqual(readFacts(bytes('RIFF', le32(0xfffffff0), 'WEBPEXIF', le32(0xfffffff0)), 'webp'), { metadata: {}, orientation: 1 });
});

test('an EXIF entry that points outside the block is skipped', () => {
  const block = tiff(true, camera);
  new DataView(block.buffer).setUint32(8 + 2 + 8, 0xfffffff0, true); // first entry's value offset
  assert.deepEqual(readFacts(jpeg(exifSegment(block)), 'jpg').metadata, { Model: 'Cam 1' });
});

test('the orientation tag is returned on its own and never listed as metadata', () => {
  const facts = readFacts(jpeg(exifSegment(tiff(true, { 0x0112: short(6), ...camera }))), 'jpg');
  assert.equal(facts.orientation, 6);
  assert.deepEqual(facts.metadata, { Make: 'Acme', Model: 'Cam 1' });
  assert.equal(readFacts(jpeg(jfif(1, 72, 72)), 'jpg').orientation, 1);
});
