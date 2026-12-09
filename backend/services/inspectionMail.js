// E-mail to a plate's owner when a new imaging (inspection) of the plate has been
// completed (the user's order, 09/12/2026).
//
// Every few minutes the job asks CrystalEye's tools, through Nucleo, for the
// inspections completed since the last one it looked at ("inspections.completed",
// read from the Formulatrix database: plate, barcode, owner and the owner's
// e-mail there; no MFF user matching). It sends one e-mail per inspection
// through core's mail (coreApi.notify, to a plain address), and logs each one in
// crystaleye_mail_log.
//
// - First run: the cursor is set to now and nothing is sent, so no flood.
// - No repeat: the log's unique inspection id. A row is claimed before the mail
//   goes out, so two runs (or two servers) never send the same inspection twice.
//   A mail that failed is logged as failed and is not tried again.
// - The cursor trails the listing by OVERLAP_MS: an inspection that is only
//   completed in Formulatrix a little after its time is still found, and the
//   unique id stops it being sent twice.
const { quick } = require('./nucleoRead');

const REQUEST = 'inspections.completed';
const INTERVAL_MS = 5 * 60 * 1000;
const FIRST_RUN_MS = 60 * 1000;
const OVERLAP_MS = 60 * 60 * 1000;
const LIMIT = 200;
const CURSOR = 'cursor';
const TEST_TO = 'test_to';
// The page of this module that opens CrystalEye's window.
const LINK = '/crystaleye';

const clip = (text, n) => String(text === undefined || text === null ? '' : text).slice(0, n);
const mysqlTime = date => date.toISOString().slice(0, 23).replace('T', ' ');

// One row of the tools' answer -> what this job uses, or null when it has no
// inspection id or time to go by.
function readRow(row) {
  if (!row || row.inspection_id === undefined || row.inspection_id === null) return null;
  const at = new Date(row.completed_at);
  if (Number.isNaN(at.getTime())) return null;
  return {
    id: clip(row.inspection_id, 64),
    barcode: clip(row.barcode, 64),
    plateName: clip(row.plate_name, 255),
    at,
    images: Math.max(0, Math.floor(Number(row.image_count) || 0)),
    email: clip(row.owner_email, 255).trim()
  };
}

// While the staff test, a first line says whom the mail is really for.
function messageFor(coreApi, inspection, testing) {
  const plate = inspection.plateName && inspection.plateName !== inspection.barcode
    ? `${inspection.plateName} (barcode ${inspection.barcode})` : `barcode ${inspection.barcode}`;
  return [
    ...(testing ? [`TEST: without the test address this e-mail would go to ${inspection.email || 'nobody (RockMaker has no address for the owner)'}.`, ''] : []),
    'A new imaging of your plate has been completed.',
    '',
    `Plate: ${plate}`,
    `Imaged: ${coreApi.dates.formatDateTime(inspection.at)}`,
    `Images: ${inspection.images}`,
    '',
    'Open it in the CrystalEye page of MFF to look at the plate.'
  ].join('\n');
}

// Where all mail goes while the staff test: { address, isDefault }. address ''
// means no test, mail goes to the owners. Never set: the e-mail of the MFF
// account of the first active developer (read from core), or '' when there is none.
async function testAddress(coreApi, pool) {
  const rows = await pool.query('SELECT value FROM crystaleye_mail_state WHERE name = ?', [TEST_TO]);
  if (rows.length) return { address: rows[0].value, isDefault: false };
  const users = await coreApi.listUsers();
  const developer = users.filter(u => !u.registration_pending && u.account_type !== 'no_login'
    && (u.status === undefined || u.status === 'active') && (u.roles || []).includes('developer'))
    .sort((a, b) => a.id - b.id)[0];
  return { address: (developer && developer.email) || '', isDefault: true };
}

async function saveTestAddress(pool, address) {
  await pool.query(
    `INSERT INTO crystaleye_mail_state (name, value, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
    [TEST_TO, address]
  );
}

// A real account to ask Nucleo as (core needs one, even for a read that is not
// about a person): the first active developer, else administrator.
async function pickAccount(coreApi) {
  const users = await coreApi.listUsers();
  const usable = users.filter(u => !u.registration_pending && u.account_type !== 'no_login'
    && (u.status === undefined || u.status === 'active'));
  for (const role of ['developer', 'administrator']) {
    const found = usable.filter(u => (u.roles || []).includes(role)).sort((a, b) => a.id - b.id)[0];
    if (found) return found;
  }
  return null;
}

async function readCursor(pool) {
  const rows = await pool.query('SELECT value FROM crystaleye_mail_state WHERE name = ?', [CURSOR]);
  return rows.length ? new Date(rows[0].value) : null;
}

async function writeCursor(pool, date) {
  await pool.query(
    `INSERT INTO crystaleye_mail_state (name, value, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
    [CURSOR, date.toISOString()]
  );
}

// Claims the inspection in the log: false when it already has a row.
async function claim(pool, inspection, recipient) {
  const result = await pool.query(
    `INSERT IGNORE INTO crystaleye_mail_log
       (inspection_id, plate_barcode, plate_name, inspection_at, image_count, owner_email, to_email, state, attempted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'sending', UTC_TIMESTAMP())`,
    [inspection.id, inspection.barcode, inspection.plateName, mysqlTime(inspection.at), inspection.images,
      inspection.email, recipient]
  );
  return result.affectedRows === 1;
}

const settle = (pool, inspection, state, error) => pool.query(
  'UPDATE crystaleye_mail_log SET state = ?, error = ?, attempted_at = UTC_TIMESTAMP() WHERE inspection_id = ?',
  [state, error ? clip(error, 500) : null, inspection.id]
);

async function send(coreApi, pool, inspection, test) {
  // While testing, everything goes to the test address, owner or not.
  const recipient = test.address || inspection.email;
  if (!(await claim(pool, inspection, recipient))) return null;
  if (!recipient) {
    await settle(pool, inspection, 'failed', 'RockMaker has no e-mail address for the plate\'s owner');
    return 'failed';
  }
  let outcome;
  try {
    outcome = await coreApi.notify([], {
      title: `${test.address ? `[TEST for ${inspection.email || 'no address'}] ` : ''}CrystalEye: new imaging of plate ${inspection.plateName || inspection.barcode}`,
      message: messageFor(coreApi, inspection, !!test.address),
      link: LINK,
      extraTo: [recipient]
    });
  } catch (err) {
    outcome = { ok: false, error: err.message };
  }
  if (outcome && outcome.ok && outcome.emailed > 0) {
    await settle(pool, inspection, 'sent', null);
    console.log(`crystaleye: e-mailed the owner of plate ${inspection.barcode} about inspection ${inspection.id}`);
    return 'sent';
  }
  const why = (outcome && outcome.error) || 'The mail server did not accept the message';
  await settle(pool, inspection, 'failed', why);
  console.warn(`crystaleye: e-mail about inspection ${inspection.id} of plate ${inspection.barcode} failed: ${why}`);
  return 'failed';
}

// One check. -> { started } on the first run, else { listed, sent, failed } .
async function runOnce(coreApi, pool, now = new Date()) {
  const cursor = await readCursor(pool);
  if (!cursor) {
    await writeCursor(pool, now);
    return { started: true };
  }
  const account = await pickAccount(coreApi);
  if (!account) throw new Error('no developer or administrator account to ask Nucleo as');
  const since = new Date(cursor.getTime() - OVERLAP_MS);
  const result = await quick(coreApi, REQUEST, { since: since.toISOString(), limit: LIMIT }, account.id);
  if (!Array.isArray(result.inspections)) throw new Error('RockMaker\'s answer was not understood');
  const inspections = result.inspections.map(readRow).filter(Boolean).sort((a, b) => a.at - b.at);
  let sent = 0;
  let failed = 0;
  const test = await testAddress(coreApi, pool);
  for (const inspection of inspections) {
    const state = await send(coreApi, pool, inspection, test);
    if (state === 'sent') sent += 1;
    if (state === 'failed') failed += 1;
  }
  // Move on to the newest time seen, never past now; a full page means more
  // may follow, which the next run lists from there.
  const newest = inspections.length ? inspections[inspections.length - 1].at : null;
  if (newest && newest > cursor) await writeCursor(pool, newest > now ? now : newest);
  return { listed: inspections.length, sent, failed };
}

// Starts the timer; returns a function that stops it.
function start(coreApi, pool) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runOnce(coreApi, pool);
    } catch (err) {
      console.warn(`crystaleye: checking for completed inspections failed: ${err.message}`);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, FIRST_RUN_MS);
  const every = setInterval(tick, INTERVAL_MS);
  first.unref();
  every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}

module.exports = { runOnce, start, readRow, testAddress, saveTestAddress, REQUEST };
