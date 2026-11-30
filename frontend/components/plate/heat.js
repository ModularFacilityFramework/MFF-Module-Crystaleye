// The heat map and what the plate views work out from a plate's data, kept free
// of React. The rules are the CrystalEye desktop window's, so both colour a
// plate the same way:
// - one model result is ignored when the setup does not map its class;
//   otherwise it counts as 9 x its value (kept within 0-1) when the mapping is
//   scaled, else as the mapped score;
// - a drop's value is the plain mean over the ticked models that have a counted
//   result for it in that imaging batch; none, or below the threshold = no colour;
// - "Manual" is a model too: the drop's newest score in that batch;
// - results belong to an imaging batch, not to a capture profile.

export const MANUAL = -1; // the manual model's group ID
export const HEAT_STOPS = ['#ffffb2', '#fecc5c', '#fd8d3c', '#f03b20', '#bd0026']; // YlOrRd, 0 to 9

const hex = n => n.toString(16).padStart(2, '0');
const rgb = colour => [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16));
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// A value 0-9 -> "#rrggbb", evenly between the stops.
export function heatColour(value) {
  const at = clamp(value, 0, 9) / 9 * (HEAT_STOPS.length - 1);
  const first = Math.min(Math.floor(at), HEAT_STOPS.length - 2);
  const from = rgb(HEAT_STOPS[first]);
  const to = rgb(HEAT_STOPS[first + 1]);
  return `#${from.map((c, i) => hex(Math.round(c + (to[i] - c) * (at - first)))).join('')}`;
}

export const levelEntry = (setup, level) => setup.levels.find(l => l.level === level) || null;

const mappingKey = (groupId, name) => `${groupId}:${name}`;
export const mappingsByClass = setup => new Map(setup.mappings.map(m => [mappingKey(m.group_id, m.name), m]));

// The value one model result counts as, or null when it is ignored.
export function resultValue(mapping, value) {
  if (!mapping) return null;
  if (!mapping.scaled) return mapping.level;
  return typeof value === 'number' && Number.isFinite(value) ? 9 * clamp(value, 0, 1) : null;
}

const dropKey = (wellDropId, batchId) => `${wellDropId}:${batchId}`;

// The plate's results by drop and batch.
// scores: [[wellDropId, batchId, groupId, name, value]]
export function indexResults(scores, manual) {
  const results = new Map(); // "drop:batch" -> Map groupId -> { name, value }
  const groups = new Set(); // groups with at least one result on the plate
  for (const [wellDropId, batchId, groupId, name, value] of scores) {
    const key = dropKey(wellDropId, batchId);
    if (!results.has(key)) results.set(key, new Map());
    results.get(key).set(groupId, { name, value });
    groups.add(groupId);
  }
  const people = new Map();
  for (const score of manual) people.set(dropKey(score.wellDropId, score.batchId), score);
  if (people.size > 0) groups.add(MANUAL);
  return { results, manual: people, groups };
}

// A model that has not been run (or does not exist yet: group 0) cannot be ticked.
export const isAvailable = (model, index) => model.groupId !== 0 && index.groups.has(model.groupId);

const oneDecimal = value => (Math.round(value * 10) / 10).toFixed(1);
export const formatValue = oneDecimal;

const threeFigures = value => (typeof value === 'number' ? String(Number(value.toPrecision(3))) : '');

// One model's result for a drop in a batch -> null when it has none, else
// { text, counts (null = ignored), level (the score list entry it maps to) }.
export function modelResult(model, wellDropId, batchId, index, setup, mappings) {
  if (model.groupId === MANUAL) {
    const score = index.manual.get(dropKey(wellDropId, batchId));
    if (!score) return null;
    const entry = levelEntry(setup, score.level);
    const description = entry ? entry.description : score.label;
    return {
      text: `${score.level} ${description}`,
      counts: entry ? score.level : null,
      level: entry,
      by: score.by,
      at: score.at
    };
  }
  const found = (index.results.get(dropKey(wellDropId, batchId)) || new Map()).get(model.groupId);
  if (!found) return null;
  const mapping = mappings.get(mappingKey(model.groupId, found.name));
  const counts = resultValue(mapping, found.value);
  const level = mapping ? levelEntry(setup, mapping.level) : null;
  let text = `${found.name} (${threeFigures(found.value)})`;
  if (counts === null) {
    text += ', ignored';
  } else {
    text += ` -> ${mapping.level}${level ? ` ${level.description}` : ''}`;
    if (mapping.scaled) text += `, counts as ${oneDecimal(counts)}`;
  }
  return { text, counts, level };
}

// The mean over the models given, or null when none counts.
export function dropValue(models, wellDropId, batchId, index, setup, mappings) {
  let sum = 0;
  let n = 0;
  for (const model of models) {
    const result = modelResult(model, wellDropId, batchId, index, setup, mappings);
    if (result && result.counts !== null) {
      sum += result.counts;
      n += 1;
    }
  }
  return n === 0 ? null : sum / n;
}

export const inspectionKey = i => `${i.batchId}:${i.profileId}`;

export const TYPE_LABELS = { visible: 'Visible', uv: 'UV', cross_polarised: 'Cross-polarised' };
export const typeLabel = inspection => TYPE_LABELS[inspection.type] || inspection.type || '';

// ISO dates without a zone sort as text.
const text = value => String(value || '');
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Oldest first.
export function byImaged(inspections) {
  return [...inspections].sort((a, b) =>
    compare(text(a.imaged), text(b.imaged)) || a.batchId - b.batchId || a.profileId - b.profileId);
}

// The latest inspection; of the profiles of its batch, the visible one.
export function latestInspection(inspections) {
  const sorted = byImaged(inspections);
  const last = sorted[sorted.length - 1];
  if (!last) return null;
  return sorted.find(i => i.batchId === last.batchId && i.type === 'visible') || last;
}

// The plate drop-down's two orders, as in the desktop window. 'latest': newest
// created first, then barcode descending. 'last4': the last four characters of
// the barcode, ignoring case, ascending, equal ones barcode descending.
export function sortPlates(plates, order) {
  const created = p => text(p.facts && p.facts.created);
  const newestBarcode = (a, b) => compare(b.barcode, a.barcode);
  const ending = p => p.barcode.slice(-4).toLowerCase();
  return [...plates].sort(order === 'last4'
    ? (a, b) => compare(ending(a), ending(b)) || newestBarcode(a, b)
    : (a, b) => compare(created(b), created(a)) || newestBarcode(a, b));
}
