// Document properties (SPEC 3.7, DOC-9): title, author, subject and similar.
// One Document property changed card per property whose value differs,
// located at Whole file (section 5). A property stored on one side only is a
// change too: its missing side has no value. File size and page count are
// file details (3.11), never properties, so they never come through here.
// A spreadsheet's properties (its Workbook's) come through the same function (Stage 14 Part G1),
// so a document and a spreadsheet read their properties by one rule.

import type { ChangeCard } from '../model/change.ts';

/** What the comparison reads of a file: its properties. A DocumentModel and a Workbook both have them. */
export interface HasProperties {
  readonly properties: Readonly<Record<string, string>>;
}

export function compareProperties(oldDoc: HasProperties, newDoc: HasProperties): ChangeCard[] {
  const names = [...new Set([...Object.keys(oldDoc.properties), ...Object.keys(newDoc.properties)])].sort();
  const cards: ChangeCard[] = [];
  for (const property of names) {
    // Trimmed, and an empty value is the same as none (decision 59).
    const oldValue = oldDoc.properties[property]?.trim() || undefined;
    const newValue = newDoc.properties[property]?.trim() || undefined;
    if (oldValue === newValue) continue;
    cards.push({
      type: 'Modified', label: 'Document property changed', contentType: 'Metadata', significance: 'Major',
      location: { kind: 'wholeFile' }, detail: { property },
      ...(oldValue !== undefined ? { oldValue } : {}), ...(newValue !== undefined ? { newValue } : {}),
    });
  }
  return cards;
}
