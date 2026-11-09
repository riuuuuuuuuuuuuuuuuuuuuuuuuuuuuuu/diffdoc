// The SVG cleaner (SPEC SVG-1, Stage 6 decision 137).
//
// An SVG file can hide harmful code, so the file is cleaned before anything
// else happens to it. The cleaner is an allow-list over our own XML parser
// (readers/xml.ts): what is not on the list does not survive, and what
// survives is written out again as text. The page draws that text from a blob
// URL, never the user's file (decision 137).
//
// - An element that is not on the list is dropped, and everything inside it
//   with it. <foreignObject>, <script> and the animation elements go this way.
// - An attribute that is not on the list is dropped, and so is every "on..."
//   attribute whatever it is called.
// - A href or xlink:href that is not a reference to something in the same
//   file and not an allowed data: image is dropped. An element that can only
//   draw what it references (image, use, feImage) is dropped whole, because
//   it draws nothing without its reference; any other element stays, so the
//   file still draws what it drew (decision 153).
// - A style attribute and a <style> element keep their CSS, except for the
//   declarations that point outside the file or run code.
// - Comments, processing instructions and <metadata> are dropped. <title> and
//   <desc> are kept: they are the file's own words.
//
// The element tree is what Part J compares inside the file (SVG-2). Its text
// is the file's text with runs of whitespace made one space, because that is
// what SVG shows (unless the element asks for the spaces to be kept). The
// cleaned text keeps the characters as they were written, so the drawing
// does not change.

import { LIMITS } from '../../model/limits.ts';
import type { SvgElement } from '../../model/picture.ts';
import type { Size } from '../../model/file.ts';
import { closeXml, writeXml, xmlParser, type Tag } from '../xml.ts';
import { damaged, unsafe } from '../refusal.ts';

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';
const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/';

/**
 * The elements that may stay. Everything else is dropped with its children.
 * The list holds the elements that draw something, plus the ones that hold
 * other elements (a group, a symbol, a pattern, a link) so that what is
 * inside them is not lost with them.
 */
const KEPT_ELEMENTS = new Set([
  // structure
  'svg', 'g', 'defs', 'symbol', 'use', 'switch', 'view', 'a',
  'title', 'desc', 'style',
  // shapes
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  // text
  'text', 'tspan', 'textPath',
  // pictures
  'image',
  // paint servers and the elements that refer to them
  'linearGradient', 'radialGradient', 'stop', 'pattern', 'marker',
  'clipPath', 'mask', 'filter',
  // filter primitives
  'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite',
  'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight',
  'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR',
  'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology',
  'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile',
  'feTurbulence',
]);

/**
 * The elements that can only draw what they reference: without their reference they
 * draw nothing, so an element whose reference points outside the file is dropped whole
 * (decision 153).
 */
const REFERENCE_ELEMENTS = new Set(['image', 'use', 'feImage']);

/**
 * The attributes that may stay, by their canonical name (the name as it is
 * written, except that the xlink and xml namespaces get their usual
 * prefixes). A namespace declaration is always kept: it binds the prefixes
 * the kept attributes use.
 */
const KEPT_ATTRIBUTES = new Set([
  // structure
  'id', 'class', 'style', 'lang', 'role', 'aria-label', 'aria-hidden', 'focusable',
  'href', 'xlink:href', 'xlink:title', 'xlink:role', 'xlink:arcrole', 'xlink:show',
  'xlink:actuate', 'xlink:type', 'xml:space', 'xml:lang',
  'version', 'baseProfile', 'zoomAndPan', 'viewBox', 'preserveAspectRatio',
  'systemLanguage', 'requiredFeatures', 'requiredExtensions',
  // geometry
  'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2',
  'd', 'points', 'dx', 'dy', 'pathLength', 'textLength', 'lengthAdjust', 'rotate',
  'transform', 'gradientTransform', 'patternTransform',
  // text on a path
  'startOffset', 'method', 'spacing', 'side',
  // gradients, markers, patterns, clips and masks
  'offset', 'stop-color', 'stop-opacity', 'spreadMethod', 'fx', 'fy',
  'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'orient',
  'patternUnits', 'patternContentUnits',
  'clipPathUnits', 'maskUnits', 'maskContentUnits', 'filterUnits', 'primitiveUnits',
  // paint and presentation
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray',
  'stroke-dashoffset', 'opacity', 'color', 'display', 'visibility', 'overflow',
  'clip-path', 'clip-rule', 'mask', 'filter', 'marker', 'marker-start', 'marker-mid',
  'marker-end', 'pointer-events', 'cursor', 'isolation', 'mix-blend-mode',
  'color-interpolation', 'color-interpolation-filters',
  // text
  'font-family', 'font-size', 'font-size-adjust', 'font-stretch', 'font-style',
  'font-variant', 'font-weight', 'text-anchor', 'text-decoration', 'text-rendering',
  'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'letter-spacing',
  'word-spacing', 'writing-mode', 'direction', 'unicode-bidi', 'white-space',
  // rendering
  'shape-rendering', 'image-rendering', 'paint-order', 'vector-effect',
  // filters
  'in', 'in2', 'result', 'mode', 'type', 'values', 'operator', 'k1', 'k2', 'k3', 'k4',
  'radius', 'scale', 'seed', 'baseFrequency', 'numOctaves', 'stitchTiles', 'order',
  'kernelMatrix', 'divisor', 'bias', 'targetX', 'targetY', 'edgeMode', 'preserveAlpha',
  'surfaceScale', 'diffuseConstant', 'specularConstant', 'specularExponent',
  'azimuth', 'elevation', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'limitingConeAngle',
  'stdDeviation', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent',
  'flood-color', 'flood-opacity', 'lighting-color',
]);

/** The canonical name of an attribute: the xlink and xml prefixes are fixed. */
function attributeKey(attribute: { name: string; local: string; uri: string }): string {
  if (attribute.uri === XLINK_NAMESPACE) return `xlink:${attribute.local}`;
  if (attribute.uri === XML_NAMESPACE) return `xml:${attribute.local}`;
  if (attribute.uri === XMLNS_NAMESPACE) return attribute.local === 'xmlns' ? 'xmlns' : `xmlns:${attribute.local}`;
  return attribute.name;
}

/** A value that points nowhere outside the file: no code, and only local references. */
export function safeValue(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes('javascript:')) return false;
  if (lower.includes('url(')) {
    for (const match of value.matchAll(/url\s*\(\s*['"]?([^)'"]*)['"]?\s*\)/gi)) {
      if (!match[1]!.trim().startsWith('#')) return false;
    }
  }
  return true;
}

/**
 * A reference that may stay: something in the same file, or an image carried
 * inside the file. A data: image that is not a PNG, a JPEG or a WebP is
 * dropped, and so is a data: SVG, which can carry a script.
 */
export function safeHref(value: string): boolean {
  const link = value.trim();
  if (link.startsWith('#')) return true;
  return /^data:image\/(png|jpe?g|webp)[;,]/i.test(link);
}

/** A CSS declaration that may stay: no code, and no reference outside the file. */
function safeDeclaration(declaration: string): boolean {
  const lower = declaration.toLowerCase();
  if (lower.includes('expression(') || lower.includes('javascript:')) return false;
  if (lower.includes('behavior:') || lower.includes('-moz-binding')) return false;
  if (lower.includes('url(')) {
    for (const match of declaration.matchAll(/url\s*\(\s*['"]?([^)'"]*)['"]?\s*\)/gi)) {
      if (!match[1]!.trim().startsWith('#')) return false;
    }
  }
  return true;
}

/**
 * The declarations of a style attribute or of a rule, split at the semicolons
 * that end them. A semicolon inside quotes or brackets (a data: URL, for
 * one) does not end a declaration.
 */
export function splitDeclarations(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '(') { depth++; continue; }
    if (c === ')') { depth = Math.max(0, depth - 1); continue; }
    if (c === ';' && depth === 0) { out.push(text.slice(start, i)); start = i + 1; }
  }
  out.push(text.slice(start));
  return out;
}

/** A style attribute: the declarations that may stay, joined again. */
export function cleanStyleAttribute(value: string): string {
  return splitDeclarations(value)
    .map((d) => d.trim())
    .filter((d) => d && safeDeclaration(d))
    .join('; ');
}

/**
 * A <style> element's CSS: the rules that may stay. An @import is dropped
 * (it brings in a file from outside), and so is any declaration that points
 * outside the file or runs code.
 */
export function cleanStyleSheet(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const brace = css.indexOf('{', i);
    const semi = css.indexOf(';', i);
    if (semi !== -1 && (brace === -1 || semi < brace)) {
      // A statement outside a block: an at-rule, or a stray declaration.
      const statement = css.slice(i, semi);
      if (!/^\s*@import\b/i.test(statement)) out += `${statement};`;
      i = semi + 1;
      continue;
    }
    if (brace === -1) {
      const tail = css.slice(i);
      if (tail.trim() && !/^\s*@import\b/i.test(tail)) out += tail;
      break;
    }
    // A rule: a selector and the declarations it holds.
    const selector = css.slice(i, brace);
    const end = css.indexOf('}', brace);
    const body = end === -1 ? css.slice(brace + 1) : css.slice(brace + 1, end);
    const kept = splitDeclarations(body)
      .map((d) => d.trim())
      .filter((d) => d && safeDeclaration(d))
      .join('; ');
    out += `${selector}{${kept ? `${kept};` : ''}}`;
    i = end === -1 ? css.length : end + 1;
  }
  return out;
}

const escapeText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string): string => escapeText(text).replace(/"/g, '&quot;');

/** Runs of whitespace made one space, and the ends trimmed. */
function normaliseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** A number the file states, as a plain number. */
function numberOf(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const match = /^\s*([+-]?(?:\d+\.?\d*|\.\d+))/.exec(value);
  if (!match) return undefined;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** The SVG's own size: its viewBox, or its width and height (decision 138). */
export function sizeOf(attributes: Readonly<Record<string, string>>): Size | undefined {
  const viewBox = attributes['viewBox'];
  if (viewBox !== undefined) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2]! > 0 && parts[3]! > 0) {
      return { width: parts[2]!, height: parts[3]! };
    }
  }
  const width = numberOf(attributes['width']);
  const height = numberOf(attributes['height']);
  if (width !== undefined && height !== undefined) return { width, height };
  return undefined;
}

export interface CleanedSvg {
  /** The cleaned SVG as text: what the page draws from a blob URL (decision 137). */
  readonly text: string;
  /** The cleaned element tree, compared inside the file (SVG-2). */
  readonly root: SvgElement;
  /** The SVG's own size in user units: its viewBox, or its width and height. */
  readonly size?: Size;
}

interface Frame {
  readonly name: string;
  /** Whether the element is kept. A dropped element takes its children with it. */
  kept: boolean;
  /** The attributes as the tree holds them. */
  readonly attributes: Record<string, string>;
  /** The attributes as they are written in the cleaned text. */
  readonly written: { name: string; value: string }[];
  readonly children: SvgElement[];
  /** The element's own text, piece by piece. */
  readonly text: string[];
  /** A <style> element holds CSS, not text. */
  readonly isStyle: boolean;
  /** The element asks for its spaces to be kept (xml:space="preserve"). */
  preserve: boolean;
}

/** An element's start tag, as it is written in the cleaned text. */
function startTag(frame: Frame): string {
  return `<${frame.name}${frame.written.map((a) => ` ${a.name}="${escapeAttribute(a.value)}"`).join('')}>`;
}

/**
 * Parse an SVG file's text and clean it. Throws a ReadRefusal: unsafe for a
 * DOCTYPE with an internal subset (where entities are defined), nesting deeper
 * than the limit or more elements than the limit; damaged for XML that is not
 * well-formed or a file that is not an SVG. A DOCTYPE with no internal subset
 * is ignored: nothing is ever fetched, and the DOCTYPE is not in the cleaned
 * text (decision 151).
 */
export function cleanSvg(source: string): CleanedSvg {
  const body: string[] = [];
  const stack: Frame[] = [];
  let root: SvgElement | undefined;
  let rootWritten: { name: string; value: string }[] = [];
  let elements = 0;

  const open = (tag: Tag): void => {
    elements++;
    if (elements > LIMITS.svgMaxElements) throw unsafe();
    const parent = stack[stack.length - 1];
    const parentKept = parent === undefined || parent.kept;
    const inSvg = tag.uri === '' || tag.uri === SVG_NAMESPACE;
    const kept = parentKept && inSvg && KEPT_ELEMENTS.has(tag.local);
    const frame: Frame = {
      name: tag.local, kept, attributes: {}, written: [], children: [], text: [],
      isStyle: tag.local === 'style', preserve: false,
    };
    if (stack.length === 0 && (tag.local !== 'svg' || !inSvg)) throw damaged();
    if (kept) {
      let outsideReference = false;
      for (const attribute of Object.values(tag.attributes)) {
        const key = attributeKey(attribute);
        // A namespace declaration is always kept: it binds the prefixes the
        // kept attributes use.
        const declaration = attribute.uri === XMLNS_NAMESPACE;
        if (!declaration && !KEPT_ATTRIBUTES.has(key)) continue;
        if (key.startsWith('on')) continue;
        let value = attribute.value;
        if (key === 'style') {
          // The style is cleaned declaration by declaration, so a declaration
          // that points outside the file goes and the others stay.
          value = cleanStyleAttribute(value);
          if (!value) continue;
        } else {
          if (!safeValue(value)) continue;
          if ((key === 'href' || key === 'xlink:href') && !safeHref(value)) { outsideReference = true; continue; }
        }
        frame.attributes[key] = value;
        frame.written.push({ name: attribute.name, value });
      }
      // An element that can only draw what it references is dropped whole when that
      // reference points outside the file: nothing is fetched, and the drawing is the
      // same as without the element (decision 153).
      if (outsideReference && REFERENCE_ELEMENTS.has(tag.local)) {
        frame.kept = false;
      } else {
        frame.preserve = frame.attributes['xml:space'] === 'preserve';
        if (stack.length === 0) {
          // The root: the SVG namespace is written when the file does not name
          // it, so the text is an SVG the browser draws.
          if (frame.attributes['xmlns'] === undefined) {
            frame.written.unshift({ name: 'xmlns', value: SVG_NAMESPACE });
          }
        } else {
          body.push(startTag(frame));
        }
      }
    }
    stack.push(frame);
  };

  const close = (): void => {
    const frame = stack.pop();
    if (frame === undefined || !frame.kept) return;
    let shown: string | undefined;
    if (frame.isStyle) {
      // The CSS is cleaned as a whole, not declaration by declaration.
      const css = cleanStyleSheet(frame.text.join(''));
      body.push(escapeText(css));
      if (css.trim()) shown = css;
    } else {
      const raw = frame.text.join('');
      // The text was already written into the body piece by piece.
      const text = frame.preserve ? raw : normaliseWhitespace(raw);
      if (text) shown = text;
    }
    const element: SvgElement = {
      tag: frame.name,
      ...(frame.attributes['id'] !== undefined ? { id: frame.attributes['id'] } : {}),
      attributes: frame.attributes,
      ...(shown !== undefined ? { text: shown } : {}),
      children: frame.children,
    };
    const parent = stack[stack.length - 1];
    if (parent === undefined) {
      root = element;
      rootWritten = frame.written;
    } else {
      parent.children.push(element);
      body.push(`</${frame.name}>`);
    }
  };

  const text = (piece: string): void => {
    const frame = stack[stack.length - 1];
    if (frame === undefined || !frame.kept) return;
    frame.text.push(piece);
    if (!frame.isStyle) body.push(escapeText(piece));
  };

  const parser = xmlParser({ open, close, text }, { doctype: 'ignore-plain' });
  writeXml(parser, source);
  closeXml(parser);
  if (root === undefined) throw damaged();
  const size = sizeOf(root.attributes);
  return {
    text: `<svg${rootWritten.map((a) => ` ${a.name}="${escapeAttribute(a.value)}"`).join('')}>`
      + body.join('')
      + '</svg>',
    root,
    ...(size ? { size } : {}),
  };
}
