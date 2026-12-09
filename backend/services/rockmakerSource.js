// Reads the Formulatrix databases directly, read-only: which imagings were
// completed, of which plate, with the plate's owner and the owner's e-mail.
// (The CrystalEye desktop program does not run all the time, so the e-mail job
// does not go through it or Nucleo.)
//
// What counts as "completed" (CrystalEye's own finding, 09/12/2026): the
// imager's own log row (RockImager.ImagingLog) has an EndTime, ControlState 2
// (the normal finish), and the end is at least SETTLE_MS ago. The log's
// InspectionID is the RockMaker ImageBatch.ID. Only SELECTs are run, and only
// the columns the job needs; Users' password columns are never read.
//
// Times in both databases are stored without a time zone, in the database
// server's local time. They are changed to UTC with the server's own offset
// (GETDATE() against GETUTCDATE()), which is also right when the server runs UTC.
const NAME = /^[A-Za-z0-9_]{1,64}$/;
const SETTLE_MS = 3 * 60 * 1000;
const NORMAL_FINISH = 2;

// The settings the staff give: { host, port, user, password, rockmakerDb, imagerDb }.
function checkSettings(settings) {
  const s = settings || {};
  if (!s.host || !s.user || !s.password) return 'The Formulatrix connection is not set up yet (Setup tab)';
  if (!NAME.test(s.rockmakerDb || '') || !NAME.test(s.imagerDb || '')) return 'The Formulatrix database names are not valid';
  return null;
}

// -> an object with query(sql, { name: [type, value] }) -> rows, and close().
async function connect(settings, mssql = require('mssql')) {
  const pool = new mssql.ConnectionPool({
    server: settings.host,
    port: Number(settings.port) || 1433,
    user: settings.user,
    password: settings.password,
    database: settings.rockmakerDb,
    requestTimeout: 30000,
    connectionTimeout: 15000,
    options: { encrypt: false, trustServerCertificate: true, readOnlyIntent: true },
    pool: { max: 2 }
  });
  await pool.connect();
  return {
    async query(text, inputs = {}) {
      const request = pool.request();
      for (const [name, [type, value]] of Object.entries(inputs)) request.input(name, mssql[type], value);
      return (await request.query(text)).recordset;
    },
    close: () => pool.close()
  };
}

// The completed imagings since `since` (a Date, UTC), oldest first, at most
// `limit`: [{ inspection_id, barcode, plate_name, completed_at (UTC ISO),
// image_count, owner_email }]. `db` is what connect() returns.
async function listCompleted(db, settings, since, limit, now = new Date()) {
  const rock = `[${settings.rockmakerDb}].dbo`;
  const imager = `[${settings.imagerDb}].dbo`;
  const [{ offset_min: offsetMin }] = await db.query('SELECT DATEDIFF(MINUTE, GETUTCDATE(), GETDATE()) AS offset_min');
  const local = date => new Date(date.getTime() + offsetMin * 60000);
  // The driver gives a stored time as if it were UTC; subtracting the offset gives the real UTC.
  const utc = stored => new Date(new Date(stored).getTime() - offsetMin * 60000);

  const logs = await db.query(
    `SELECT TOP (@limit) il.InspectionID AS inspection_id, il.PlateBarcode AS barcode, il.EndTime AS end_time
     FROM ${imager}.ImagingLog il
     WHERE il.EndTime > @since AND il.EndTime <= @settled AND il.ControlState = @finished
     ORDER BY il.EndTime`,
    {
      limit: ['Int', limit],
      since: ['DateTime2', local(since)],
      settled: ['DateTime2', local(new Date(now.getTime() - SETTLE_MS))],
      finished: ['Int', NORMAL_FINISH]
    }
  );
  const batches = logs.map(l => ({ id: Number(String(l.inspection_id).trim()), log: l })).filter(b => Number.isInteger(b.id) && b.id > 0);
  if (batches.length === 0) return [];

  // The ids are whole numbers made above, so they can be written into the text.
  const found = await db.query(
    `SELECT ib.ID AS batch_id, p.Barcode AS barcode, tn.Name AS plate_name, u.EmailAddress AS owner_email,
            (SELECT COUNT(*) FROM ${rock}.CaptureResult cr WHERE cr.ImageBatchID = ib.ID) AS image_count
     FROM ${rock}.ImageBatch ib
     JOIN ${rock}.ImagingTask t ON t.ID = ib.ImagingTaskID
     JOIN ${rock}.ExperimentPlate ep ON ep.ID = t.ExperimentPlateID
     JOIN ${rock}.Plate p ON p.ID = ep.PlateID
     JOIN ${rock}.TreeNode tn ON tn.ID = p.TreeNodeID
     JOIN ${rock}.Experiment e ON e.ID = p.ExperimentID
     LEFT JOIN ${rock}.Users u ON u.ID = e.UserID
     WHERE ib.ID IN (${batches.map(b => b.id).join(',')})`
  );
  const byBatch = new Map(found.map(r => [Number(r.batch_id), r]));
  return batches.filter(b => byBatch.has(b.id)).map(b => {
    const r = byBatch.get(b.id);
    return {
      inspection_id: String(b.id),
      barcode: String(r.barcode || b.log.barcode || '').trim(),
      plate_name: String(r.plate_name || '').trim(),
      completed_at: utc(b.log.end_time).toISOString(),
      image_count: Number(r.image_count) || 0,
      owner_email: String(r.owner_email || '').trim()
    };
  });
}

module.exports = { checkSettings, connect, listCompleted, SETTLE_MS };
