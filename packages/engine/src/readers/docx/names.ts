// WordprocessingML names. Word writes the transitional namespace; "strict"
// Office Open XML files use another one for the same elements.

import type { Tag } from './xml.ts';

export const W_NAMESPACES = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
export const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

export const isW = (tag: Tag) => W_NAMESPACES.has(tag.uri);

/** A w: attribute's value, whichever WordprocessingML namespace it uses. */
export function wAttr(tag: Tag, local: string): string | undefined {
  for (const a of Object.values(tag.attributes)) if (a.local === local && W_NAMESPACES.has(a.uri)) return a.value;
  return undefined;
}

/** An on/off property such as <w:b/>, <w:b w:val="0"/>: absent val means on. */
export function toggle(tag: Tag, attribute = 'val'): boolean {
  const value = wAttr(tag, attribute);
  return value === undefined || !['0', 'false', 'off', 'none'].includes(value.toLowerCase());
}
