// The plates CrystalEye's tools say are the calling user's, from the quick
// request "plates.list". With scope "all" (asked only for facility staff, and
// checked again by the tools) the tools list every plate. Which RockMaker user a
// person is, is the tools' decision (user name, else the mapping in
// crystaleye_user_map); this module sends no user of its own. This is how the plate views
// find a plate: the browser names a barcode, never a RockMaker plate ID, and
// only a plate in the caller's own list is ever read.
//
// The tools decide whose plates to give from the account the request runs as,
// so that account is checked first (services/nucleoRead.js, sameUser).
//
// "plates.list" takes seconds for a user with many plates, so its answer is kept
// in memory, per user, for a few minutes. Nothing is stored in the database.
const { unexpected, quick, sameUser } = require('./nucleoRead');

const SCOPES = ['mine', 'all'];
const KEEP_MS = 5 * 60 * 1000;
const RECHECK_MS = 30 * 1000; // a plate not in a list older than this: read again
const MAX_USERS = 100;

module.exports = function buildOwnPlates(coreApi, now = Date.now) {
  const kept = new Map(); // username + scope -> { at, answer: Promise }

  async function readList(user, scope) {
    await sameUser(coreApi, user);
    // "mine" is what the tools do with no argument (CrystalEye 1.0.39 knows no other).
    const result = await quick(coreApi, 'plates.list', scope === 'all' ? { scope } : {}, user);
    if (!Array.isArray(result.plates)) throw unexpected();
    const byBarcode = new Map(); // lower-case barcode -> plates (RockMaker ignores case)
    for (const plate of result.plates) {
      // A screen's own plate (CrystalEye 1.0.50) has an empty barcode: it is never
      // a key, and no link can mean it.
      if (!plate.barcode) continue;
      const key = String(plate.barcode || '').toLowerCase();
      if (!byBarcode.has(key)) byBarcode.set(key, []);
      byBarcode.get(key).push(plate);
    }
    // The tools answer a person with no RockMaker user with no plates and a reason.
    const problem = result.reason ? { error: result.message || result.reason, reason: result.reason } : null;
    return { byBarcode, readAt: result.read_at || null, problem };
  }

  // -> { byBarcode, readAt, at }. maxAge: how old a kept answer may be.
  async function list(user, maxAge = KEEP_MS, scope = 'mine') {
    if (!SCOPES.includes(scope)) throw new Error(`Unknown scope ${scope}`);
    const name = `${user.username}\u0000${scope}`;
    let entry = kept.get(name);
    if (!entry || now() - entry.at >= maxAge) {
      for (const [key, other] of kept) {
        if (now() - other.at >= KEEP_MS) kept.delete(key);
      }
      if (kept.size >= MAX_USERS) kept.delete(kept.keys().next().value);
      entry = { at: now() };
      entry.answer = readList(user, scope);
      kept.set(name, entry);
      // A failed read is not kept.
      entry.answer.catch(() => { if (kept.get(name) === entry) kept.delete(name); });
    }
    return { ...(await entry.answer), at: entry.at };
  }

  // The user's plate that a link means, or null. A link that knows RockMaker's
  // plate ID means that plate only. Otherwise the barcode as written wins over
  // one differing in case, and two equally good plates mean neither.
  function match(plates, link) {
    const same = plates.byBarcode.get(link.barcode.toLowerCase()) || [];
    if (link.rockmakerPlateId) return same.find(p => p.plate_id === link.rockmakerPlateId) || null;
    const exact = same.filter(p => p.barcode === link.barcode);
    const candidates = exact.length ? exact : same;
    return candidates.length === 1 ? candidates[0] : null;
  }

  async function find(user, link, scope = 'mine') {
    const first = await list(user, KEEP_MS, scope);
    const plate = match(first, link);
    if (plate || now() - first.at < RECHECK_MS) return plate;
    return match(await list(user, RECHECK_MS, scope), link);
  }

  return { list, match, find, KEEP_MS };
};
