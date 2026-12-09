// The staff's connection to the Formulatrix (RockMaker) databases, for the
// imaging e-mails. Host, port, user and the two database names are kept in
// crystaleye_mail_state; the password only in core's secret store
// (coreApi.secrets, core 0.1.350), which encrypts it, and it is never given back
// to a browser: the page is told only whether one is set.
const { checkSettings, connect, listCompleted } = require('./rockmakerSource');

const KEYS = { host: 'fx_host', port: 'fx_port', user: 'fx_user', rockmakerDb: 'fx_rockmaker_db', imagerDb: 'fx_imager_db' };
const PASSWORD = 'formulatrix_password';
const LAST_RUN = 'last_run';
const DEFAULTS = { port: '1433', rockmakerDb: 'RockMaker', imagerDb: 'RockImager' };
const LIMITS = { host: 200, port: 5, user: 128, rockmakerDb: 64, imagerDb: 64 };
const NAME = /^[A-Za-z0-9_]+$/;

const hasSecrets = coreApi => typeof (coreApi.secrets && coreApi.secrets.get) === 'function';

// -> { host, port, user, rockmakerDb, imagerDb, hasPassword, secretsAvailable }
async function read(coreApi, pool) {
  const rows = await pool.query('SELECT name, value FROM crystaleye_mail_state WHERE name LIKE ?', ['fx\\_%']);
  const stored = new Map(rows.map(r => [r.name, r.value]));
  const out = { secretsAvailable: hasSecrets(coreApi) };
  for (const [field, key] of Object.entries(KEYS)) out[field] = stored.has(key) ? stored.get(key) : (DEFAULTS[field] || '');
  out.hasPassword = out.secretsAvailable ? await coreApi.secrets.has(PASSWORD) : false;
  return out;
}

// The settings the connection uses, with the password.
async function load(coreApi, pool) {
  const settings = await read(coreApi, pool);
  settings.password = settings.hasPassword ? await coreApi.secrets.get(PASSWORD) : null;
  return settings;
}

// Saves what was sent -> null, or the reason it was refused. A missing or empty
// password keeps the one set.
async function save(coreApi, pool, body) {
  if (!hasSecrets(coreApi)) return 'Saving the password needs core 0.1.350 or later';
  const given = body || {};
  const values = {};
  for (const field of Object.keys(KEYS)) {
    const text = typeof given[field] === 'string' ? given[field].trim() : '';
    if (text.length > LIMITS[field]) return `${field} is too long`;
    values[field] = text;
  }
  if (!values.host) return 'Give the database server\'s address';
  if (!values.user) return 'Give the user name';
  if (!/^\d{1,5}$/.test(values.port) || Number(values.port) < 1 || Number(values.port) > 65535) return 'The port is a number from 1 to 65535';
  if (!NAME.test(values.rockmakerDb) || !NAME.test(values.imagerDb)) return 'Database names use letters, digits and _ only';
  const password = typeof given.password === 'string' ? given.password : '';
  if (password.length > 8192) return 'The password is too long';
  if (password !== '' && !(await coreApi.secrets.set(PASSWORD, password))) return 'The password could not be stored';
  for (const [field, key] of Object.entries(KEYS)) {
    await pool.query(
      `INSERT INTO crystaleye_mail_state (name, value, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
      [key, values[field]]
    );
  }
  return null;
}

// How the last check of the databases went: { at (UTC, ISO), ok, message } or null.
async function lastRun(pool) {
  const rows = await pool.query('SELECT value FROM crystaleye_mail_state WHERE name = ?', [LAST_RUN]);
  if (!rows.length) return null;
  try { return JSON.parse(rows[0].value); } catch (err) { return null; }
}

async function recordRun(pool, ok, message) {
  await pool.query(
    `INSERT INTO crystaleye_mail_state (name, value, updated_at) VALUES (?, ?, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)`,
    [LAST_RUN, JSON.stringify({ at: new Date().toISOString(), ok, message: String(message).slice(0, 150) })]
  );
}

// The source the job reads from: connects for each check and closes again.
function sourceFor(coreApi, pool, mssql) {
  return async (since, limit) => {
    const settings = await load(coreApi, pool);
    const problem = checkSettings(settings);
    if (problem) throw new Error(problem);
    const db = await connect(settings, mssql);
    try {
      return await listCompleted(db, settings, since, limit);
    } finally {
      await db.close().catch(() => {});
    }
  };
}

module.exports = { read, load, save, lastRun, recordRun, sourceFor };
