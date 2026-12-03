// crystaleye_staff: one row per MFF user who may see every plate (MFF
// administrators, facility managers and developers). CrystalEye's tools read it
// to decide whether scope "all" is allowed; Nucleo passes them no roles and a
// request cannot fake a row, so this module keeps the table in step with core's
// roles. The sync runs from the plate routes, at most every SYNC_MS, so a role
// change shows within that time. Only real roles count (listUsers), never the
// "view as" identity of a developer.
const STAFF_ROLES = ['developer', 'administrator', 'facility_manager'];
const SYNC_MS = 30 * 1000;

function buildStaffSync(coreApi, now = Date.now) {
  let last = -Infinity;
  let running = null;

  async function run() {
    const users = await coreApi.listUsers();
    const staff = new Set(users
      .filter(u => u.account_type !== 'no_login' && !u.registration_pending && u.status !== 'inactive'
        && (u.roles || []).some(role => STAFF_ROLES.includes(role)))
      .map(u => u.username));
    const rows = await coreApi.pool.query('SELECT mff_username FROM crystaleye_staff');
    const have = new Set(rows.map(r => r.mff_username));
    for (const name of staff) {
      if (!have.has(name)) {
        await coreApi.pool.query(
          'INSERT INTO crystaleye_staff (mff_username, set_by, set_at) VALUES (?, ?, UTC_TIMESTAMP())',
          [name, 'roles']
        );
      }
    }
    for (const name of have) {
      if (!staff.has(name)) await coreApi.pool.query('DELETE FROM crystaleye_staff WHERE mff_username = ?', [name]);
    }
  }

  // Brings the table up to date unless that was done a moment ago. Never throws:
  // a failure is logged and the table stays as it was.
  async function sync(force = false) {
    if (running) return running;
    if (!force && now() - last < SYNC_MS) return undefined;
    running = run()
      .then(() => { last = now(); })
      .catch(err => console.error('crystaleye: could not update crystaleye_staff:', err.message))
      .finally(() => { running = null; });
    return running;
  }

  return { sync };
}

buildStaffSync.STAFF_ROLES = STAFF_ROLES;
module.exports = buildStaffSync;
