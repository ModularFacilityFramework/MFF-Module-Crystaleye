// The tools' answers in the shape the web app uses, and the manual scores. Only
// the fields listed here reach the browser (the owner's e-mail address, for one,
// does not).

// plates.list entry. bestScore: null when no model result counts (the tools
// answer -1). It is worked out with the built-in setup, not the saved one.
const toFacts = p => ({
  barcode: p.barcode,
  name: p.name,
  owner: p.owner,
  proteins: p.proteins,
  created: p.created,
  imagingSchedule: p.imaging_schedule,
  firstImaged: p.first_imaged,
  lastImaged: p.last_imaged,
  timesImaged: p.times_imaged,
  format: { name: p.format, rows: p.format_rows, columns: p.format_columns, drops: p.format_drops },
  bestScore: typeof p.best_score === 'number' && p.best_score >= 0 ? p.best_score : null,
  wells: p.wells,
  drops: p.drops,
  seeding: !!p.seeding,
  inHotel: !!p.in_hotel
});

// One imaging batch seen with one capture profile.
const toInspection = i => ({
  batchId: i.batch_id,
  profileId: i.profile_id,
  profile: i.profile,
  type: i.type,
  imaged: i.imaged,
  setUp: i.set_up,
  days: i.days
});

const toDrop = r => ({
  wellDropId: r.well_drop_id,
  well: r.well,
  row: r.row,
  column: r.column,
  drop: r.drop,
  wellVolume: r.well_volume,
  currentVolume: r.current_volume,
  proteinVolume: r.drop_protein_volume,
  seedVolume: r.drop_seed_volume,
  dropWellVolume: r.drop_well_volume,
  protein: r.protein,
  storageTemperature: r.protein_storage_temperature,
  prepared: r.protein_prepared,
  notes: r.protein_notes,
  wellNumber: r.well_number
});

const toCondition = c => ({
  wellNumber: c.well_number,
  layer: c.layer,
  shortName: c.short_name,
  name: c.name,
  type: c.type,
  concentration: c.concentration,
  units: c.units,
  ph: c.ph === undefined ? null : c.ph
});

const toLocation = l => ({
  hasLocation: !!l.has_location,
  robotId: l.robot_id,
  robotName: l.robot_name,
  hotelNumber: l.hotel_number,
  hotelType: l.hotel_type,
  slot: l.slot,
  addressType: l.address_type,
  plateDetected: !!l.plate_detected,
  inSlot: !!l.in_slot,
  barcodeScanned: !!l.barcode_scanned,
  inPortHand: !!l.in_port_hand,
  inPortStorage: !!l.in_port_storage
});

// The manual result of each drop in each imaging batch: its newest score,
// whoever gave it (db/schema.sql).
async function manualScores(pool, rockmakerPlateId) {
  const rows = await pool.query(
    `SELECT well_drop_id, batch_id, level, level_label, scored_by,
            DATE_FORMAT(scored_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS scored_at
       FROM crystaleye_drop_scores WHERE rockmaker_plate_id = ?
      ORDER BY crystaleye_drop_scores.scored_at, id`,
    [rockmakerPlateId]
  );
  const newest = new Map();
  for (const row of rows) {
    newest.set(`${row.well_drop_id}:${row.batch_id}`, {
      wellDropId: row.well_drop_id,
      batchId: row.batch_id,
      level: row.level,
      label: row.level_label,
      by: row.scored_by,
      at: row.scored_at
    });
  }
  return [...newest.values()];
}

module.exports = { toFacts, toInspection, toDrop, toCondition, toLocation, manualScores };
