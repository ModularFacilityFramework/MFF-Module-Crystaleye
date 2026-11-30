// The plates CrystalEye's tools say are the calling user's (all of them for the
// developer), from the quick request "plates.list". This is how the plate views
// find a plate: the browser names a barcode, never a RockMaker plate ID, and
// only a plate in the caller's own list is ever read.
//
// The tools decide whose plates to give from the account the request runs as,
// so "user.current" is asked first and nothing is read when it names anyone but
// the calling user (a shared lookup account would otherwise show one account's
// plates to everyone).
//
// "plates.list" takes seconds for a user with many plates, so its answer is kept
// in memory, per user, for a few minutes. Nothing is stored in the database.
const { ReadFailed, unexpected, quick } = require('./nucleoRead');

const KEEP_MS = 5 * 60 * 1000;
const RECHECK_MS = 30 * 1000; // a plate not in a list older than this: read again
const MAX_USERS = 100;

module.exports = function buildOwnPlates(coreApi, now = Date.now) {
  const kept = new Map(); // username -> { at, answer: Promise }

  async function readList(user) {
    const who = await quick(coreApi, 'user.current', {}, user);
    if (who.user !== user.username) {
      throw new ReadFailed('wrong_account',
        'RockMaker would be read under another account than yours, so no plate details are shown');
    }
    const result = await quick(coreApi, 'plates.list', {}, user);
    if (!Array.isArray(result.plates)) throw unexpected();
    const byBarcode = new Map(); // lower-case barcode -> plates (RockMaker ignores case)
    for (const plate of result.plates) {
      const key = String(plate.barcode || '').toLowerCase();
      if (!byBarcode.has(key)) byBarcode.set(key, []);
      byBarcode.get(key).push(plate);
    }
    return { byBarcode, readAt: result.read_at || null };
  }

  // -> { byBarcode, readAt, at }. maxAge: how old a kept answer may be.
  async function list(user, maxAge = KEEP_MS) {
    const name = user.username;
    let entry = kept.get(name);
    if (!entry || now() - entry.at >= maxAge) {
      for (const [key, other] of kept) {
        if (now() - other.at >= KEEP_MS) kept.delete(key);
      }
      if (kept.size >= MAX_USERS) kept.delete(kept.keys().next().value);
      entry = { at: now() };
      entry.answer = readList(user);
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

  async function find(user, link) {
    const first = await list(user);
    const plate = match(first, link);
    if (plate || now() - first.at < RECHECK_MS) return plate;
    return match(await list(user, RECHECK_MS), link);
  }

  return { list, match, find, KEEP_MS };
};
