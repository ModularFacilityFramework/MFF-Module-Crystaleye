// E-mail to a plate's owner when a new imaging (inspection) of the plate has been
// completed (the user's order, 09/12/2026).
//
// Nucleo watches the Formulatrix database and sends this module one signal per
// completed imaging (routes/signalRoutes.js, a core service route, so only
// Nucleo's service token gets in). This file only records the signal and sends
// the e-mail through core's mail (coreApi.notify, to a plain address); the log is
// crystaleye_mail_log.
//
// - No repeat: the log's unique inspection id. receive() claims the row before
//   anything else, so a signal sent again (a retry) is answered "duplicate" and
//   never e-mailed twice, whichever server gets it.
// - Fast answer: receive() only checks and records; the e-mail is sent after the
//   answer. A row left 'sending' (a restart in between) is sent by sweep().
// - A mail that failed is logged as failed and is not tried again.
const TEST_TO = 'test_to';
const SWEEP_MS = 2 * 60 * 1000;
const STUCK_MS = 2 * 60 * 1000;
// The page of this module that opens CrystalEye's window.
const LINK = '/crystaleye';

const clip = (text, n) => String(text === undefined || text === null ? '' : text).slice(0, n);
const mysqlTime = date => date.toISOString().slice(0, 23).replace('T', ' ');

// A signal's body -> { inspection } or { error }.
function readSignal(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  if (!b) return { error: 'The body must be a JSON object' };
  const id = typeof b.inspection_id === 'number' ? String(b.inspection_id) : b.inspection_id;
  if (typeof id !== 'string' || id.trim() === '' || id.length > 64) return { error: 'inspection_id is required (text, at most 64 characters)' };
  const barcode = typeof b.barcode === 'string' ? b.barcode.trim() : '';
  if (barcode === '' || barcode.length > 64) return { error: 'barcode is required (at most 64 characters)' };
  const at = typeof b.completed_at === 'string' ? new Date(b.completed_at) : new Date(NaN);
  if (Number.isNaN(at.getTime()) || !/(Z|[+-]\d{2}:?\d{2})$/.test(b.completed_at)) {
    return { error: 'completed_at is required (ISO time with a zone, UTC with Z)' };
  }
  const images = Number(b.image_count);
  if (!Number.isInteger(images) || images < 0) return { error: 'image_count must be a whole number, 0 or more' };
  return {
    inspection: {
      id: id.trim(),
      barcode,
      plateName: clip(b.plate_name, 255).trim(),
      at,
      images,
      email: clip(b.owner_email, 255).trim()
    }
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
// Any account type: core mails accounts without a login too.
async function testAddress(coreApi, pool) {
  const rows = await pool.query('SELECT value FROM crystaleye_mail_state WHERE name = ?', [TEST_TO]);
  if (rows.length) return { address: rows[0].value, isDefault: false };
  const users = await coreApi.listUsers();
  const developer = users.filter(u => !u.registration_pending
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

// Claims the inspection in the log: false when it already has a row.
async function claim(pool, inspection) {
  const result = await pool.query(
    `INSERT IGNORE INTO crystaleye_mail_log
       (inspection_id, plate_barcode, plate_name, inspection_at, image_count, owner_email, to_email, state, attempted_at)
     VALUES (?, ?, ?, ?, ?, ?, '', 'sending', UTC_TIMESTAMP())`,
    [inspection.id, inspection.barcode, inspection.plateName, mysqlTime(inspection.at), inspection.images, inspection.email]
  );
  return result.affectedRows === 1;
}

const settle = (pool, inspection, recipient, state, error) => pool.query(
  `UPDATE crystaleye_mail_log SET state = ?, to_email = ?, error = ?, attempted_at = UTC_TIMESTAMP()
   WHERE inspection_id = ?`,
  [state, recipient, error ? clip(error, 500) : null, inspection.id]
);

// Sends the e-mail of a claimed inspection and logs how it went. -> 'sent' | 'failed'.
async function deliver(coreApi, pool, inspection) {
  let recipient = '';
  try {
    // While testing, everything goes to the test address, owner or not.
    const test = await testAddress(coreApi, pool);
    recipient = test.address || inspection.email;
    if (!recipient) {
      await settle(pool, inspection, '', 'failed', 'RockMaker has no e-mail address for the plate\'s owner');
      return 'failed';
    }
    const outcome = await coreApi.notify([], {
      title: `${test.address ? `[TEST for ${inspection.email || 'no address'}] ` : ''}CrystalEye: new imaging of plate ${inspection.plateName || inspection.barcode}`,
      message: messageFor(coreApi, inspection, !!test.address),
      link: LINK,
      extraTo: [recipient]
    });
    if (outcome && outcome.ok && outcome.emailed > 0) {
      await settle(pool, inspection, recipient, 'sent', null);
      console.log(`crystaleye: e-mailed the owner of plate ${inspection.barcode} about inspection ${inspection.id}`);
      return 'sent';
    }
    throw new Error((outcome && outcome.error) || 'The mail server did not accept the message');
  } catch (err) {
    console.warn(`crystaleye: e-mail about inspection ${inspection.id} of plate ${inspection.barcode} failed: ${err.message}`);
    await settle(pool, inspection, recipient, 'failed', err.message).catch(() => {});
    return 'failed';
  }
}

// A signal arrives -> { status, body, then } for the route. `after` is the
// e-mail, to be run after the answer has gone. Nothing recorded: 503.
async function receive(coreApi, pool, body) {
  const signal = readSignal(body);
  if (signal.error) return { status: 400, body: { error: signal.error } };
  let isNew;
  try {
    isNew = await claim(pool, signal.inspection);
  } catch (err) {
    console.error('crystaleye: recording an imaging signal failed:', err);
    return { status: 503, body: { error: 'Could not record the signal, try again' } };
  }
  if (!isNew) return { status: 200, body: { ok: true, duplicate: true } };
  return { status: 200, body: { ok: true, duplicate: false }, after: () => deliver(coreApi, pool, signal.inspection) };
}

// Sends what a restart left 'sending'.
async function sweep(coreApi, pool, now = new Date()) {
  const rows = await pool.query(
    `SELECT inspection_id, plate_barcode, plate_name, inspection_at, image_count, owner_email
     FROM crystaleye_mail_log WHERE state = 'sending' AND attempted_at < ?`,
    [mysqlTime(new Date(now.getTime() - STUCK_MS))]
  );
  let sent = 0;
  for (const r of rows) {
    const at = new Date(`${String(r.inspection_at instanceof Date ? r.inspection_at.toISOString() : r.inspection_at).replace(' ', 'T').replace(/Z?$/, 'Z')}`);
    const state = await deliver(coreApi, pool, {
      id: r.inspection_id, barcode: r.plate_barcode, plateName: r.plate_name, at, images: r.image_count, email: r.owner_email
    });
    if (state === 'sent') sent += 1;
  }
  return { found: rows.length, sent };
}

// Starts the sweep timer; returns a function that stops it.
function start(coreApi, pool) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await sweep(coreApi, pool);
    } catch (err) {
      console.warn(`crystaleye: sending unsent imaging e-mails failed: ${err.message}`);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 30 * 1000);
  const every = setInterval(tick, SWEEP_MS);
  first.unref();
  every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}

module.exports = { receive, deliver, sweep, start, readSignal, testAddress, saveTestAddress };
