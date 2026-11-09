// How npm run eval scores one pair (SPEC section 11): the outcome DiffDoc gave
// against the pair's expected.json, as missed changes and false alarms.
// Kept apart from eval.mjs so it can be tested (eval-score.test.mjs).

import { changedWords, formatLocation, summarize } from '../packages/engine/src/index.ts';

/** Fields the eval knows how to check. Any other field in expected.json counts as a mismatch. */
const CHECKED = ['type', 'contentType', 'oldLocation', 'newLocation', 'oldValue', 'newValue', 'wordsRemoved', 'wordsAdded', 'markers', 'property', 'text', 'oldStyle', 'newStyle', 'cells', 'runsThroughout', 'box', 'dx', 'dy', 'percent', 'degrees', 'direction', 'attribute'];
/** Fields that only name things for the reader of expected.json (img-02's `shape`). Never checked. */
const FOR_READERS = ['shape'];
const IDENTITY = ['label', 'location'];

/** Compare one outcome with its expected.json. */
export function score(exp, outcome) {
  const notes = [];
  if (exp.outcome === 'refuse') {
    if (outcome.kind !== 'refused') return { missed: 1, falseAlarms: outcome.changes.length, notes: ['expected a refusal, got a result'] };
    if (outcome.message !== exp.message) notes.push(`message: got "${outcome.message}", want "${exp.message}"`);
    if (exp.file && outcome.file !== exp.file) notes.push(`file: got ${outcome.file}, want ${exp.file}`);
    return { missed: notes.length ? 1 : 0, falseAlarms: 0, notes };
  }
  if (outcome.kind !== 'result') return { missed: exp.changes.length || 1, falseAlarms: 0, notes: [`refused: ${outcome.message}`] };
  // Every notice the pair expects must be shown (section 8); a missing one is a miss.
  const missingNotices = (exp.notices ?? []).filter((n) => !outcome.notices.includes(n));
  for (const n of missingNotices) notes.push(`NOTICE MISSING "${n}"`);

  const actual = outcome.changes.map(describe);
  const unmatched = new Set(actual.keys());
  let missed = 0;
  const order = [];
  for (const want of exp.changes) {
    const candidates = [...unmatched].filter((k) => actual[k].label === want.label && actual[k].location === want.location);
    if (!candidates.length) { missed++; notes.push(`MISSED ${want.label} @ ${want.location}`); continue; }
    // Several cards can share a label and a location ("Whole file"): prefer the one that matches in full.
    const k = candidates.find((c) => differences(want, actual[c]).length === 0) ?? candidates[0];
    unmatched.delete(k);
    order.push(k);
    const wrong = differences(want, actual[k]);
    if (wrong.length) {
      // A card in the right place with the wrong content is both missed and a false alarm.
      missed++;
      unmatched.add(k);
      notes.push(`WRONG ${want.label} @ ${want.location}: ${wrong.join('; ')}`);
    }
  }
  for (const k of unmatched) notes.push(`FALSE ALARM ${actual[k].label} @ ${actual[k].location}`);
  if (exp.ordered && order.some((k, i) => i > 0 && k < order[i - 1])) notes.push('ORDER: changes not in the expected order');
  const s = summarize(outcome.changes);
  if (JSON.stringify(s) !== JSON.stringify(exp.summary)) notes.push(`SUMMARY: got ${JSON.stringify(s)}`);
  const areas = scorePictureAreas(exp, outcome);
  return {
    missed: missed + missingNotices.length + (notes.some((n) => n.startsWith('ORDER')) ? 1 : 0) + areas.missed,
    falseAlarms: unmatched.size + areas.falseAlarms,
    notes: [...notes, ...areas.notes],
  };
}

/**
 * The picture areas of an SVG pair (SPEC 3.9): a view onto the source changes, checked like
 * changes but never counted. A pair whose expected.json leaves the picture side out (or marks
 * it unscored) is not checked here.
 */
export function scorePictureAreas(exp, outcome) {
  const notes = [];
  let missed = 0;
  if (exp.pictureAreas === undefined || (exp.unscored ?? []).includes('pictureAreas')) return { missed, falseAlarms: 0, notes };
  const actual = (outcome.pictureView?.areas ?? []).map(describe);
  const unmatched = new Set(actual.keys());
  for (const want of exp.pictureAreas) {
    const candidates = [...unmatched].filter((k) => actual[k].label === want.label && actual[k].location === want.location);
    if (!candidates.length) { missed++; notes.push(`MISSED PICTURE ${want.label} @ ${want.location}`); continue; }
    const k = candidates.find((c) => differences(want, actual[c]).length === 0) ?? candidates[0];
    unmatched.delete(k);
    const wrong = differences(want, actual[k]);
    if (wrong.length) {
      missed++;
      unmatched.add(k);
      notes.push(`WRONG PICTURE ${want.label} @ ${want.location}: ${wrong.join('; ')}`);
    }
  }
  for (const k of unmatched) notes.push(`FALSE ALARM PICTURE ${actual[k].label} @ ${actual[k].location}`);
  return { missed, falseAlarms: unmatched.size, notes };
}

/** A change card in expected.json terms. */
export function describe(card) {
  const out = { type: card.type, label: card.label, contentType: card.contentType, location: formatLocation(card.location) };
  if (card.oldLocation) { out.oldLocation = formatLocation(card.oldLocation); out.newLocation = out.location; }
  if (card.oldValue !== undefined) out.oldValue = card.oldValue;
  if (card.newValue !== undefined) out.newValue = card.newValue;
  if (card.markers) out.markers = card.markers;
  if (card.detail?.words) {
    out.wordsRemoved = changedWords(card.detail.words, 'removed');
    out.wordsAdded = changedWords(card.detail.words, 'added');
  }
  if (card.detail?.property) out.property = card.detail.property;
  // An Element changed card names the properties that changed (SPEC 3.9).
  if (card.label === 'Element changed') out.attribute = card.detail.changed.map((c) => c.name).join(', ');
  if (card.label === 'Formatting changed') out.text = card.detail.text;
  if (card.detail?.oldStyle) { out.oldStyle = card.detail.oldStyle; out.newStyle = card.detail.newStyle; }
  if (card.label === 'Table row changed') out.cells = card.detail.cells;
  if (card.detail && 'runsThroughout' in card.detail) out.runsThroughout = card.detail.runsThroughout;
  // Image shifted, scaled and rotated (SPEC 3.8). A shift's direction is written from its signs: "right and down".
  if (card.label === 'Image shifted') {
    const { dx, dy } = card.detail;
    Object.assign(out, { dx, dy, direction: [dx > 0 ? 'right' : dx < 0 ? 'left' : '', dy > 0 ? 'down' : dy < 0 ? 'up' : ''].filter(Boolean).join(' and ') });
  }
  if (card.label === 'Image scaled') out.percent = card.detail.percent;
  if (card.label === 'Image rotated') Object.assign(out, { degrees: card.detail.degrees, direction: card.detail.direction });
  if (card.detail?.box) {
    const { x, y, width: w, height: h } = card.detail.box;
    out.box = { x, y, w, h };
  }
  return out;
}

/** Two boxes {x, y, w, h} share at least one pixel. */
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function differences(want, got) {
  const wrong = [];
  for (const [field, value] of Object.entries(want)) {
    if (IDENTITY.includes(field) || FOR_READERS.includes(field)) continue;
    if (!CHECKED.includes(field)) { wrong.push(`eval cannot check "${field}" yet`); continue; }
    if (field === 'box') {
      // An area matches when the reported box overlaps the expected box (answer-key README).
      if (!got.box || !overlaps(value, got.box)) wrong.push(`box: got ${JSON.stringify(got.box)}, want one overlapping ${JSON.stringify(value)}`);
      continue;
    }
    if (JSON.stringify(got[field]) !== JSON.stringify(value)) {
      wrong.push(`${field}: got ${JSON.stringify(got[field])}, want ${JSON.stringify(value)}`);
    }
  }
  return wrong;
}
