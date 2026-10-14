// What a picture file says about itself besides its pixels (SPEC 3.8, 3.11,
// Stage 5 decision 93, plan 3.9): the stored resolution in DPI, and the
// metadata fields that count as Metadata changed.
//
// Our own small parsers, not `exifr` (it opens no WebP file at all, its lite
// build opens no PNG either, and the full build is 75 KB for what is a few
// dozen tags here). They read bytes and never throw: a block that cannot be
// read gives nothing, and the comparison goes on without it.
//
// - EXIF (a TIFF block): JPEG APP1 "Exif", PNG `eXIf`, WebP `EXIF`.
// - XMP (an XML packet): JPEG APP1 "http://ns.adobe.com/xap/1.0/", PNG iTXt
//   "XML:com.adobe.xmp", WebP `XMP `. Only the Dublin Core title,
//   description and creator are read.
// - PNG text keys Title, Author, Description, Copyright and Comment (tEXt,
//   zTXt, iTXt).
// - Resolution: JPEG EXIF, else JFIF; PNG pHYs; WebP EXIF only.
// The orientation tag is never listed as metadata (3.8); it is returned on its
// own so a result built without decoding can still give the upright size.

import { SaxesParser } from 'saxes';
import { Unzlib } from 'fflate';
import type { RasterFormat } from '../../model/file.ts';
import { exifOrientation, type Orientation } from './orientation.ts';

export interface PictureFacts {
  /** Property name to value, only the fields decision 93 lists, only where the file stores a value. */
  readonly metadata: Readonly<Record<string, string>>;
  /** Whole DPI, where the file stores both directions. */
  readonly resolution?: { readonly x: number; readonly y: number };
  /** The EXIF orientation, 1 (upright) when there is none. */
  readonly orientation: Orientation;
}

/** The most an XMP packet or a PNG text chunk may unpack to; a larger one is ignored. */
const MAX_TEXT_BYTES = 1_000_000;
const PNG_TEXT_KEYS = new Set(['Title', 'Author', 'Description', 'Copyright', 'Comment']);
const XMP_KEY = 'XML:com.adobe.xmp';
const XMP_JPEG_PREFIX = 'http://ns.adobe.com/xap/1.0/\0';
const DC = 'http://purl.org/dc/elements/1.1/';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

export function readFacts(bytes: Uint8Array, format: RasterFormat): PictureFacts {
  const found: Found = { fields: {} };
  try {
    (format === 'png' ? factsFromPng : format === 'jpg' ? factsFromJpeg : factsFromWebp)(bytes, found);
  } catch {
    // Facts are a bonus: whatever was read before the break stands.
  }
  const resolution = found.exifResolution ?? found.fileResolution;
  return { metadata: found.fields, orientation: found.orientation ?? 1, ...(resolution ? { resolution } : {}) };
}

interface Found {
  fields: Record<string, string>;
  exifResolution?: { x: number; y: number } | undefined;
  /** JFIF or pHYs. */
  fileResolution?: { x: number; y: number } | undefined;
  orientation?: Orientation;
}

const startsWith = (b: Uint8Array, at: number, text: string) => text.length + at <= b.length && [...text].every((c, i) => b[at + i] === c.charCodeAt(0));
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const u32le = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0;
const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;

/** Keeps a field only when it holds something other than white space. */
function put(found: Found, name: string, value: string | undefined): void {
  const text = value?.trim();
  if (text && !(name in found.fields)) found.fields[name] = text;
}

const toDpi = (x: number, y: number, perUnit: number) => {
  const dpi = { x: Math.round(x * perUnit), y: Math.round(y * perUnit) };
  return dpi.x >= 1 && dpi.y >= 1 ? dpi : undefined;
};

// ---------------------------------------------------------------- containers

function factsFromPng(b: Uint8Array, found: Found): void {
  for (let at = 8; at + 8 <= b.length;) {
    const length = u32be(b, at);
    const type = String.fromCharCode(b[at + 4]!, b[at + 5]!, b[at + 6]!, b[at + 7]!);
    const data = b.subarray(at + 8, Math.min(b.length, at + 8 + length));
    if (type === 'IEND') break;
    if (type === 'eXIf') readExif(data, found);
    else if (type === 'pHYs' && data.length >= 9 && data[8] === 1) found.fileResolution ??= toDpi(u32be(data, 0), u32be(data, 4), 0.0254);
    else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') pngText(type, data, found);
    at += 12 + length;
  }
}

function pngText(type: string, d: Uint8Array, found: Found): void {
  const keyEnd = d.indexOf(0);
  if (keyEnd < 1) return;
  const key = latin1(d.subarray(0, keyEnd));
  const wanted = PNG_TEXT_KEYS.has(key), xmp = type === 'iTXt' && key === XMP_KEY;
  if (!wanted && !xmp) return;
  let body: Uint8Array | undefined;
  if (type === 'tEXt') body = d.subarray(keyEnd + 1);
  else if (type === 'zTXt') body = d[keyEnd + 1] === 0 ? inflateText(d.subarray(keyEnd + 2)) : undefined;
  else {
    // iTXt: keyword, NUL, compression flag, method, language tag, NUL, translated keyword, NUL, text.
    const langEnd = d.indexOf(0, keyEnd + 3);
    const translatedEnd = langEnd < 0 ? -1 : d.indexOf(0, langEnd + 1);
    if (translatedEnd < 0) return;
    const text = d.subarray(translatedEnd + 1);
    body = d[keyEnd + 1] === 1 ? (d[keyEnd + 2] === 0 ? inflateText(text) : undefined) : text;
  }
  if (!body || body.length > MAX_TEXT_BYTES) return;
  if (xmp) readXmp(utf8(body), found);
  else put(found, key, type === 'iTXt' ? utf8(body) : latin1(body));
}

function factsFromJpeg(b: Uint8Array, found: Found): void {
  let jfif: { x: number; y: number } | undefined;
  let sawExif = false, sawXmp = false;
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) break;
    const marker = b[i + 1]!;
    if (marker === 0xff) { i++; continue; } // fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; } // no length
    if (marker === 0xd9 || marker === 0xda) break; // end of image, start of scan
    const length = u16be(b, i + 2);
    if (length < 2) break;
    const data = b.subarray(i + 4, Math.min(b.length, i + 2 + length));
    if (marker === 0xe0 && startsWith(data, 0, 'JFIF\0') && data.length >= 12 && !jfif) {
      // Units 1 is dots per inch, 2 per centimetre, 0 only an aspect ratio (no DPI).
      const units = data[7]!;
      if (units === 1 || units === 2) jfif = toDpi(u16be(data, 8), u16be(data, 10), units === 1 ? 1 : 2.54);
    } else if (marker === 0xe1 && !sawExif && startsWith(data, 0, 'Exif\0\0')) {
      sawExif = true;
      readExif(data, found);
    } else if (marker === 0xe1 && !sawXmp && startsWith(data, 0, XMP_JPEG_PREFIX)) {
      sawXmp = true;
      if (data.length - XMP_JPEG_PREFIX.length <= MAX_TEXT_BYTES) readXmp(utf8(data.subarray(XMP_JPEG_PREFIX.length)), found);
    }
    i += 2 + length;
  }
  if (jfif) found.fileResolution = jfif;
}

function factsFromWebp(b: Uint8Array, found: Found): void {
  const end = Math.min(b.length, 8 + u32le(b, 4));
  for (let at = 12; at + 8 <= end;) {
    const type = String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!), length = u32le(b, at + 4);
    const data = b.subarray(at + 8, Math.min(end, at + 8 + length));
    if (type === 'EXIF') readExif(data, found);
    else if (type === 'XMP ' && data.length <= MAX_TEXT_BYTES) readXmp(utf8(data), found);
    at += 8 + length + (length & 1); // chunks are padded to an even length
  }
}

// ---------------------------------------------------------------------- EXIF

const IFD0: Record<number, string> = {
  0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x013b: 'Artist', 0x8298: 'Copyright',
};
const EXIF_IFD: Record<number, string> = {
  0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8827: 'ISO', 0x9003: 'DateTimeOriginal', 0x920a: 'FocalLength', 0xa434: 'LensModel',
};
const TYPE_BYTES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
const ASCII = 2, SHORT = 3, RATIONAL = 5;

interface Entry { tag: number; type: number; count: number; at: number }

/** A TIFF block (a leading "Exif\0\0" is skipped): the allow-listed fields and the resolution. */
function readExif(block: Uint8Array, found: Found): void {
  found.orientation ??= exifOrientation(block);
  const t = startsWith(block, 0, 'Exif\0\0') ? block.subarray(6) : block;
  if (t.length < 8) return;
  const little = t[0] === 0x49 && t[1] === 0x49;
  if (!little && !(t[0] === 0x4d && t[1] === 0x4d)) return;
  const view = new DataView(t.buffer, t.byteOffset, t.byteLength);
  if (view.getUint16(2, little) !== 42) return;
  const u16 = (i: number) => view.getUint16(i, little), u32 = (i: number) => view.getUint32(i, little);

  const entries = (ifd: number): Entry[] => {
    if (ifd + 2 > t.length) return [];
    const out: Entry[] = [];
    for (let n = 0, entryCount = u16(ifd); n < entryCount; n++) {
      const e = ifd + 2 + n * 12;
      if (e + 12 > t.length) break;
      const type = u16(e + 2), count = u32(e + 4), size = (TYPE_BYTES[type] ?? 0) * count;
      const at = size <= 4 ? e + 8 : u32(e + 8);
      if (size > 0 && at + size <= t.length) out.push({ tag: u16(e), type, count, at });
    }
    return out;
  };
  const text = (e: Entry) => {
    if (e.type !== ASCII) return undefined;
    // The Copyright tag holds the photographer, a NUL, then the editor.
    return utf8(t.subarray(e.at, e.at + e.count)).split('\0').map((s) => s.trim()).filter(Boolean).join(' / ');
  };
  const short = (e: Entry) => (e.type === SHORT ? u16(e.at) : undefined);
  const rational = (e: Entry, n = 0) => {
    if (e.type !== RATIONAL || n >= e.count) return undefined;
    const d = u32(e.at + n * 8 + 4);
    return d ? u32(e.at + n * 8) / d : undefined;
  };

  const ifd0 = entries(u32(4));
  let exifPointer: number | undefined, gpsPointer: number | undefined;
  let xRes: number | undefined, yRes: number | undefined, unit = 2; // EXIF: no unit tag means inches
  for (const e of ifd0) {
    if (e.tag in IFD0) put(found, IFD0[e.tag]!, text(e));
    else if (e.tag === 0x011a) xRes = rational(e);
    else if (e.tag === 0x011b) yRes = rational(e);
    else if (e.tag === 0x0128) unit = short(e) ?? unit;
    else if (e.tag === 0x8769 && e.type === 4) exifPointer = u32(e.at);
    else if (e.tag === 0x8825 && e.type === 4) gpsPointer = u32(e.at);
  }
  if (xRes && yRes && (unit === 2 || unit === 3)) found.exifResolution ??= toDpi(xRes, yRes, unit === 2 ? 1 : 2.54);

  if (exifPointer !== undefined) {
    for (const e of entries(exifPointer)) {
      const name = EXIF_IFD[e.tag];
      if (!name) continue;
      const value = e.tag === 0x829a ? exposure(rational(e)) : e.tag === 0x829d ? number(rational(e), 'f/') : e.tag === 0x920a ? number(rational(e), '', ' mm')
        : e.tag === 0x8827 ? (short(e) !== undefined ? String(short(e)) : undefined) : text(e);
      put(found, name, value);
    }
  }
  if (gpsPointer !== undefined) {
    const gps = new Map(entries(gpsPointer).map((e) => [e.tag, e]));
    const degrees = (e: Entry | undefined) => {
      if (!e) return undefined;
      const [d, m, s] = [rational(e, 0), rational(e, 1), rational(e, 2)];
      return d !== undefined && m !== undefined && s !== undefined ? d + m / 60 + s / 3600 : undefined;
    };
    const ref = (tag: number) => { const e = gps.get(tag); return e ? text(e) : undefined; };
    const lat = degrees(gps.get(0x0002)), lon = degrees(gps.get(0x0004));
    const latRef = ref(0x0001), lonRef = ref(0x0003);
    if (lat !== undefined && lon !== undefined && (latRef === 'N' || latRef === 'S') && (lonRef === 'E' || lonRef === 'W')) {
      put(found, 'GPS position', `${(latRef === 'S' ? -lat : lat).toFixed(5)}, ${(lonRef === 'W' ? -lon : lon).toFixed(5)}`);
    }
  }
}

const round2 = (n: number) => String(Math.round(n * 100) / 100);
const number = (n: number | undefined, before = '', after = '') => (n === undefined ? undefined : `${before}${round2(n)}${after}`);
/** 1/250 s for a fast shutter, "2 s" for a slow one. */
const exposure = (n: number | undefined) => (n === undefined ? undefined : n > 0 && n < 1 ? `1/${Math.round(1 / n)} s` : `${round2(n)} s`);

// ----------------------------------------------------------------------- XMP

/** The Dublin Core title, description and creator of an XMP packet. Anything unreadable is ignored. */
function readXmp(xml: string, found: Found): void {
  const values: Record<string, { lang: string | undefined; text: string }[]> = {};
  const parser = new SaxesParser({ xmlns: true, position: false });
  type Item = { lang: string | undefined; text: string };
  let property: string | undefined, item: Item | undefined, wrapper: Item | undefined, listed = false, depth = 0;
  parser.on('doctype', () => { throw new Error('doctype'); });
  parser.on('opentag', (tag) => {
    if (++depth > 64) throw new Error('deep');
    if (tag.uri === RDF && tag.local === 'Description') {
      // The short form: <rdf:Description dc:title="...">.
      for (const a of Object.values(tag.attributes)) {
        if (a.uri === DC && XMP_FIELDS[a.local]) (values[a.local] ??= []).push({ lang: undefined, text: a.value });
      }
    } else if (tag.uri === DC && XMP_FIELDS[tag.local]) {
      // Either plain text, or a list (rdf:Alt, Seq or Bag) of rdf:li items.
      property = tag.local;
      item = wrapper = { lang: undefined, text: '' };
      listed = false;
    } else if (property && tag.uri === RDF && tag.local === 'li') {
      listed = true;
      const lang = Object.values(tag.attributes).find((a) => a.uri === XML_NS && a.local === 'lang')?.value;
      (values[property] ??= []).push((item = { lang, text: '' }));
    }
  });
  parser.on('text', (text) => { if (item) item.text += text; });
  parser.on('closetag', (tag) => {
    depth--;
    if (tag.uri === DC && tag.local === property) {
      if (!listed && wrapper) (values[property] ??= []).push(wrapper);
      property = item = wrapper = undefined;
    } else if (tag.uri === RDF && tag.local === 'li') item = undefined;
  });
  try {
    parser.write(xml.replace(/^﻿/, ''));
    parser.close();
  } catch {
    return; // not well-formed: no XMP fields
  }
  for (const [local, name] of Object.entries(XMP_FIELDS)) {
    const items = (values[local] ?? []).filter((v) => v.text.trim());
    // A language list: the default language, else the first. The creator is an ordered list: all of it.
    const text = local === 'creator' ? items.map((v) => v.text.trim()).join(', ') : (items.find((v) => v.lang === 'x-default') ?? items[0])?.text;
    put(found, name, text);
  }
}

const XMP_FIELDS: Record<string, string> = { title: 'XMP title', description: 'XMP description', creator: 'XMP creator' };

// ------------------------------------------------------------------- strings

const utf8 = (b: Uint8Array) => new TextDecoder('utf-8').decode(b);
const latin1 = (b: Uint8Array) => new TextDecoder('windows-1252').decode(b);

/** Unpacks a zlib stream up to MAX_TEXT_BYTES; undefined when it is broken or larger. */
function inflateText(zlib: Uint8Array): Uint8Array | undefined {
  const parts: Uint8Array[] = [];
  let size = 0;
  const tooBig = new Error('too big');
  const inflater = new Unzlib((chunk) => {
    size += chunk.length;
    if (size > MAX_TEXT_BYTES) throw tooBig;
    parts.push(chunk.slice());
  });
  try {
    inflater.push(zlib, true);
  } catch {
    return undefined;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
