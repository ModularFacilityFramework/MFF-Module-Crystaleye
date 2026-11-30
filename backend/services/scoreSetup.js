// The scoring setup shared with the CrystalEye desktop window: the one row
// "default" of crystaleye_setup (its format is in db/schema.sql). With no row,
// both use the window's built-in setup, which this module asks the tools for
// ("setup.get") rather than keeping a copy.
const NAME = 'default';
const LEVELS = 10; // 0 to 9
const MAX_DESCRIPTION = 64; // the width of crystaleye_drop_scores.level_label
const MAX_CLASS_NAME = 128;
const MAX_MAPPINGS = 200;
const COLOUR = /^#[0-9a-fA-F]{6}$/;
const DUPLICATE_KEY = 1062;
const SAVED_AT = "DATE_FORMAT(saved_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS saved_at";

const isLevel = value => Number.isInteger(value) && value >= 0 && value < LEVELS;

// A setup that may be saved -> { setup } or { error }. All ten levels, so that
// every score button has a description and a colour.
function check(input) {
  if (!input || typeof input !== 'object') return { error: 'setup is required' };
  const { levels, threshold, mappings } = input;
  if (!Array.isArray(levels) || levels.length !== LEVELS) return { error: 'The score list needs the 10 scores 0 to 9' };
  const byLevel = new Map();
  for (const entry of levels) {
    if (!entry || !isLevel(entry.level) || byLevel.has(entry.level)) {
      return { error: 'The score list needs each score from 0 to 9 once' };
    }
    const description = typeof entry.description === 'string' ? entry.description.trim() : '';
    if (!description || Array.from(description).length > MAX_DESCRIPTION) {
      return { error: `Score ${entry.level} needs a description of at most ${MAX_DESCRIPTION} characters` };
    }
    if (typeof entry.colour !== 'string' || !COLOUR.test(entry.colour)) {
      return { error: `Score ${entry.level} needs a colour written as #rrggbb` };
    }
    byLevel.set(entry.level, { level: entry.level, description, colour: entry.colour.toLowerCase() });
  }
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 9) {
    return { error: 'The colour threshold must be a number from 0 to 9' };
  }
  if (!Array.isArray(mappings) || mappings.length > MAX_MAPPINGS) return { error: 'mappings must be a list' };
  const seen = new Set();
  const cleaned = [];
  for (const m of mappings) {
    if (!m || !Number.isInteger(m.group_id) || m.group_id <= 0
        || typeof m.name !== 'string' || !m.name || m.name.length > MAX_CLASS_NAME
        || !isLevel(m.level) || typeof m.scaled !== 'boolean') {
      return { error: 'Every mapping needs a model, a class, a score from 0 to 9 and whether it is scaled' };
    }
    const key = `${m.group_id}:${m.name}`;
    if (seen.has(key)) return { error: `The class "${m.name}" is mapped twice` };
    seen.add(key);
    cleaned.push({ group_id: m.group_id, name: m.name, level: m.level, scaled: m.scaled });
  }
  return {
    setup: {
      levels: Array.from({ length: LEVELS }, (_, level) => byLevel.get(level)),
      threshold,
      mappings: cleaned
    }
  };
}

// A stored document -> the object, or null when it is not a setup (the desktop
// window asks only for a non-empty score list).
function parse(text) {
  try {
    const document = JSON.parse(text);
    return document && Array.isArray(document.levels) && document.levels.length > 0 ? document : null;
  } catch (err) {
    return null;
  }
}

// -> null (nothing saved) or { document: object | null, savedBy, savedAt }
async function read(db, forUpdate = false) {
  const rows = await db.query(
    `SELECT document, saved_by, ${SAVED_AT} FROM crystaleye_setup WHERE name = ?${forUpdate ? ' FOR UPDATE' : ''}`,
    [NAME]
  );
  if (rows.length === 0) return null;
  return { document: parse(rows[0].document), savedBy: rows[0].saved_by, savedAt: rows[0].saved_at };
}

// Saves a checked setup, only if the row is still the one the person started
// from: basedOn is its savedAt, or null when there was none. -> { changed: true }
// or { saved: { savedBy, savedAt } }. Other keys already in the document are
// kept, in case the desktop window adds some.
async function save(pool, setup, basedOn, username) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const current = await read(conn, true);
    if ((current ? current.savedAt : null) !== basedOn) {
      await conn.rollback();
      return { changed: true };
    }
    const document = JSON.stringify({ ...((current && current.document) || {}), ...setup });
    if (current) {
      await conn.query(
        'UPDATE crystaleye_setup SET document = ?, saved_by = ?, saved_at = UTC_TIMESTAMP(6) WHERE name = ?',
        [document, username, NAME]
      );
    } else {
      await conn.query(
        'INSERT INTO crystaleye_setup (name, document, saved_by, saved_at) VALUES (?, ?, ?, UTC_TIMESTAMP(6))',
        [NAME, document, username]
      );
    }
    const written = await read(conn);
    await conn.commit();
    return { saved: { savedBy: written.savedBy, savedAt: written.savedAt } };
  } catch (err) {
    await conn.rollback().catch(() => {});
    // Two first saves at once.
    if (err.errno === DUPLICATE_KEY) return { changed: true };
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { check, read, save, MAX_DESCRIPTION };
