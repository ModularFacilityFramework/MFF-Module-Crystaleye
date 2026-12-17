// The plate-project link table, crystaleye_plate_links: one row per plate
// (barcode), so a plate is in one project at a time. Rows are never deleted:
// unlinking sets removed_at, and linking again reuses the row. The CrystalEye
// desktop tools write this table too (through Nucleo), so these rules are the
// module's side of a shared contract - see backend/db/schema.sql.
//
// Where a link comes from (`source`):
//   folder      a RockMaker project folder linked in bulk (CrystalEye's tools)
//   plate       one plate linked by hand (CrystalEye's tools)
//   mx_request  a plate made for a user's request in the mx module
// This module writes mx_request links only, and a request never takes a plate
// from another request.

// Not "." or "..": a barcode goes into URL paths, where those mean "this" and
// "the parent" folder and would change which address is called.
const BARCODE = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,64}$/;
const REQUEST_ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const DUPLICATE_KEY = 1062;

const COLUMNS = `barcode, rockmaker_plate_id, project_id, source, source_ref,
  linked_by, linked_by_name, DATE_FORMAT(linked_at, '%Y-%m-%dT%H:%i:%sZ') AS linked_at`;

function toLink(row) {
  return {
    barcode: row.barcode,
    rockmakerPlateId: row.rockmaker_plate_id,
    projectId: row.project_id,
    source: row.source,
    folder: null, // kept in the answer for mx; only a folder link had one
    requestId: row.source === 'mx_request' ? row.source_ref : null,
    linkedBy: row.linked_by,
    linkedByName: row.linked_by_name,
    linkedAt: row.linked_at
  };
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

// A positive whole number given as a number or as its digits, else null.
function toId(value) {
  const number = typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : value;
  return isPositiveInteger(number) ? number : null;
}

// [{ barcode, rockmakerPlateId? }] from a request body, sorted by barcode so
// that two overlapping calls lock rows in the same order.
function parsePlates(input, max) {
  if (!Array.isArray(input) || input.length === 0) return { error: 'plates must be a non-empty list' };
  if (input.length > max) return { error: `At most ${max} plates per call` };
  const byBarcode = new Map();
  for (const plate of input) {
    const barcode = plate && typeof plate.barcode === 'string' ? plate.barcode.trim() : '';
    if (!BARCODE.test(barcode)) {
      return { error: 'Every plate needs a barcode of 1 to 64 letters, digits, "_", "." or "-"' };
    }
    let rockmakerPlateId = null;
    if (plate.rockmakerPlateId !== undefined && plate.rockmakerPlateId !== null) {
      rockmakerPlateId = toId(plate.rockmakerPlateId);
      if (rockmakerPlateId === null) return { error: `Plate ${barcode}: rockmakerPlateId must be a positive whole number` };
    }
    if (byBarcode.has(barcode)) return { error: `Plate ${barcode} is listed twice` };
    byBarcode.set(barcode, { barcode, rockmakerPlateId });
  }
  return { plates: [...byBarcode.values()].sort((a, b) => (a.barcode < b.barcode ? -1 : 1)) };
}

// What to do with a plate that already has a row when a request links it:
// 'write' it, leave it 'unchanged', or 'skip' it (another request has it).
function decide(row, wanted) {
  if (row.removed_at !== null || row.source !== 'mx_request') return 'write';
  if (row.source_ref !== wanted.sourceRef) return 'skip';
  return row.project_id === wanted.projectId ? 'unchanged' : 'write';
}

async function linkOne(conn, plate, wanted) {
  const { projectId, sourceRef, user } = wanted;
  try {
    await conn.query(
      `INSERT INTO crystaleye_plate_links
         (barcode, rockmaker_plate_id, project_id, source, source_ref, linked_by, linked_by_name, linked_at)
       VALUES (?, ?, ?, 'mx_request', ?, ?, ?, UTC_TIMESTAMP())`,
      [plate.barcode, plate.rockmakerPlateId, projectId, sourceRef, user.id, user.username]
    );
    return { outcome: 'linked', previousProjectId: null };
  } catch (err) {
    if (err.errno !== DUPLICATE_KEY) throw err;
  }

  const [row] = await conn.query(
    `SELECT project_id, source, source_ref, rockmaker_plate_id, removed_at
       FROM crystaleye_plate_links WHERE barcode = ? FOR UPDATE`,
    [plate.barcode]
  );
  const previousProjectId = row.removed_at === null ? row.project_id : null;
  const action = decide(row, wanted);
  if (action === 'skip') return { outcome: 'skipped', reason: 'in_another_request', previousProjectId };
  if (action === 'unchanged') return { outcome: 'linked', previousProjectId };
  await conn.query(
    `UPDATE crystaleye_plate_links
        SET rockmaker_plate_id = ?, project_id = ?, source = 'mx_request', source_ref = ?,
            linked_by = ?, linked_by_name = ?, linked_at = UTC_TIMESTAMP(),
            removed_at = NULL, removed_by_name = NULL
      WHERE barcode = ?`,
    [plate.rockmakerPlateId === null ? row.rockmaker_plate_id : plate.rockmakerPlateId,
      projectId, sourceRef, user.id, user.username, plate.barcode]
  );
  return { outcome: 'linked', previousProjectId };
}

// Links parsed plates to a request in one transaction. wanted = { projectId,
// sourceRef (the request's id), user }. The caller has already checked the
// target project.
// -> { linked: [{ barcode, previousProjectId }], skipped: [{ barcode, reason, projectId }] }
async function linkPlates(pool, plates, wanted) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const linked = [];
    const skipped = [];
    for (const plate of plates) {
      const result = await linkOne(conn, plate, wanted);
      if (result.outcome === 'linked') {
        linked.push({ barcode: plate.barcode, previousProjectId: result.previousProjectId });
      } else {
        skipped.push({ barcode: plate.barcode, reason: result.reason, projectId: result.previousProjectId });
      }
    }
    await conn.commit();
    return { linked, skipped };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

// A request's active links.
async function listLinks(pool, { sourceRef }) {
  const rows = await pool.query(
    `SELECT ${COLUMNS} FROM crystaleye_plate_links
      WHERE removed_at IS NULL AND source = 'mx_request' AND source_ref = ? ORDER BY barcode`,
    [sourceRef]
  );
  return rows.map(toLink);
}

async function findLink(pool, barcode) {
  const rows = await pool.query(
    `SELECT ${COLUMNS} FROM crystaleye_plate_links WHERE barcode = ? AND removed_at IS NULL`,
    [barcode]
  );
  return rows.length ? toLink(rows[0]) : null;
}

// Unlinks the plate if it is still where `link` (from findLink) said it was.
async function unlinkPlate(pool, link, user) {
  const result = await pool.query(
    `UPDATE crystaleye_plate_links
        SET removed_at = UTC_TIMESTAMP(), removed_by_name = ?
      WHERE barcode = ? AND project_id = ? AND source = ? AND removed_at IS NULL`,
    [user.username, link.barcode, link.projectId, link.source]
  );
  return result.affectedRows > 0;
}

module.exports = {
  BARCODE, REQUEST_ID,
  toId, parsePlates, linkPlates, listLinks, findLink, unlinkPlate
};
