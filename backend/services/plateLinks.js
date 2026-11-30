// The plate-project link table, crystaleye_plate_links: one row per plate
// (barcode), so a plate is in one project at a time. Rows are never deleted:
// unlinking sets removed_at, and linking again reuses the row. The CrystalEye
// desktop tools write this table too (through Nucleo), so these rules are the
// module's side of a shared contract - see backend/db/schema.sql.
//
// Where a link comes from (`source`):
//   folder      a RockMaker project folder linked in bulk from the setup screen
//   plate       one plate linked by hand in the setup screen
//   mx_request  a plate made for a user's request in the mx module
// A folder link never overwrites a plate or mx_request link to another project,
// and a request never takes a plate from another request.

// Not "." or "..": a barcode goes into URL paths, where those mean "this" and
// "the parent" folder and would change which address is called.
const BARCODE = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,64}$/;
const REQUEST_ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const MAX_SOURCE_REF = 1024; // the column's width
const DUPLICATE_KEY = 1062;

const COLUMNS = `barcode, rockmaker_plate_id, project_id, source, source_ref,
  linked_by, linked_by_name, DATE_FORMAT(linked_at, '%Y-%m-%dT%H:%i:%sZ') AS linked_at`;

// A folder link's source_ref is "<RockMaker TreeNode.ID>:<readable path>"
// (RockMaker's folders have an ID but no path of their own).
function folderRef(folder) {
  const id = folder ? toId(folder.id) : null;
  const path = folder && typeof folder.path === 'string' ? folder.path.trim() : '';
  if (id === null || !path) return null;
  const ref = `${id}:${path}`;
  return ref.length > MAX_SOURCE_REF ? null : ref;
}

function parseFolderRef(ref) {
  const match = /^([1-9]\d*):(.*)$/s.exec(ref || '');
  return match ? { id: Number(match[1]), path: match[2] } : { id: null, path: ref };
}

function toLink(row) {
  return {
    barcode: row.barcode,
    rockmakerPlateId: row.rockmaker_plate_id,
    projectId: row.project_id,
    source: row.source,
    folder: row.source === 'folder' ? parseFolderRef(row.source_ref) : null,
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

// What to do with a plate that already has a row: 'write' it, leave it
// 'unchanged', or skip it with a reason.
function decide(row, wanted) {
  if (row.removed_at !== null) return { action: 'write' };
  const sameProject = row.project_id === wanted.projectId;
  if (wanted.source === 'mx_request') {
    if (row.source !== 'mx_request') return { action: 'write' };
    if (row.source_ref !== wanted.sourceRef) return { action: 'skip', reason: 'in_another_request' };
    return sameProject ? { action: 'unchanged' } : { action: 'write' };
  }
  if (wanted.source === 'folder') {
    if (row.source === 'folder') {
      return sameProject && row.source_ref === wanted.sourceRef ? { action: 'unchanged' } : { action: 'write' };
    }
    return sameProject ? { action: 'unchanged' } : { action: 'skip', reason: 'linked_individually' };
  }
  // 'plate': a person's explicit choice. In the same project it only turns a
  // folder link into an individual one, and leaves a request's link alone.
  if (sameProject && row.source !== 'folder') return { action: 'unchanged' };
  return { action: 'write' };
}

async function linkOne(conn, plate, wanted, mayMoveFrom) {
  const { projectId, source, sourceRef, user } = wanted;
  try {
    await conn.query(
      `INSERT INTO crystaleye_plate_links
         (barcode, rockmaker_plate_id, project_id, source, source_ref, linked_by, linked_by_name, linked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [plate.barcode, plate.rockmakerPlateId, projectId, source, sourceRef, user.id, user.username]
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
  const decision = decide(row, wanted);
  if (decision.action === 'skip') return { outcome: 'skipped', reason: decision.reason, previousProjectId };
  if (decision.action === 'unchanged') return { outcome: 'linked', previousProjectId };
  if (mayMoveFrom && previousProjectId !== null && previousProjectId !== projectId
      && !(await mayMoveFrom(previousProjectId))) {
    return { outcome: 'skipped', reason: 'no_write_access_to_current_project', previousProjectId };
  }
  await conn.query(
    `UPDATE crystaleye_plate_links
        SET rockmaker_plate_id = ?, project_id = ?, source = ?, source_ref = ?,
            linked_by = ?, linked_by_name = ?, linked_at = UTC_TIMESTAMP(),
            removed_at = NULL, removed_by_name = NULL
      WHERE barcode = ?`,
    [plate.rockmakerPlateId === null ? row.rockmaker_plate_id : plate.rockmakerPlateId,
      projectId, source, sourceRef, user.id, user.username, plate.barcode]
  );
  return { outcome: 'linked', previousProjectId };
}

// Links parsed plates in one transaction. wanted = { projectId, source,
// sourceRef, user }; mayMoveFrom(projectId), optional, says whether the caller
// may take a plate away from the project it is in now. The caller has already
// checked the target project.
// -> { linked: [{ barcode, previousProjectId }], skipped: [{ barcode, reason, projectId }] }
async function linkPlates(pool, plates, wanted, mayMoveFrom) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const linked = [];
    const skipped = [];
    for (const plate of plates) {
      const result = await linkOne(conn, plate, wanted, mayMoveFrom);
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

// Active links only. Every filter is optional and they add up.
async function listLinks(pool, { projectId, source, sourceRef, linkedByName } = {}) {
  const where = ['removed_at IS NULL'];
  const values = [];
  const filter = (clause, value) => {
    if (value === undefined) return;
    where.push(clause);
    values.push(value);
  };
  filter('project_id = ?', projectId);
  filter('source = ?', source);
  filter('source_ref = ?', sourceRef);
  filter('linked_by_name = ?', linkedByName);
  const rows = await pool.query(
    `SELECT ${COLUMNS} FROM crystaleye_plate_links WHERE ${where.join(' AND ')} ORDER BY barcode`,
    values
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
  toId, folderRef, parsePlates, linkPlates, listLinks, findLink, unlinkPlate
};
