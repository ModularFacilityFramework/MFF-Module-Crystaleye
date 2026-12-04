// Which RockMaker user each MFF user is, for the people whose names differ. The
// mapping, its rules and who may see or change it are CrystalEye's tools'
// business, behind Nucleo ("usermap.list", "usermap.set"); this file passes the
// request on and adds the MFF users' names, which only core knows. The routes
// keep core's administrator gate in front, as the Setup tab does.
const express = require('express');
const { unexpected, quick, refused, handling } = require('../services/nucleoRead');

const EDITORS = ['developer', 'administrator'];

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const guard = [coreApi.authenticateToken, coreApi.checkRole(EDITORS)];

  // Asked by the Setup tab, which shows this page to exactly those the routes
  // below accept.
  router.get('/user-map/can-edit', ...guard, (req, res) => res.json({ canEdit: true }));

  // "usermap.list" -> MFF user name -> its row, for the rows that name someone
  // (a link taken away stays as a row with "").
  async function readMap(user) {
    const result = await quick(coreApi, 'usermap.list', {}, user);
    if (!Array.isArray(result.users)) throw unexpected();
    return new Map(result.users.filter(r => r.rockmaker_user).map(r => [r.mff_username, r]));
  }

  const shown = row => ({
    rockmakerUser: row ? row.rockmaker_user : '',
    setBy: row ? row.set_by : null,
    setAt: row ? row.set_at : null
  });

  const route = (failure, handler) => [...guard, handling(failure, async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!refused(res, err)) throw err;
    }
  })];

  // GET /api/crystaleye/user-map -> every MFF user and the RockMaker user set for
  // them, if any.
  router.get('/user-map', ...route('Failed to read the user map', async (req, res) => {
    const mapped = await readMap(req.user);
    const users = await coreApi.listUsers();
    res.json({
      users: users
        // People who can sign in; a disabled one stays while it has a row.
        .filter(u => u.account_type !== 'no_login' && !u.registration_pending
          && (u.status !== 'inactive' || mapped.has(u.username)))
        .map(u => ({
          username: u.username,
          name: [u.first_name, u.last_name].filter(Boolean).join(' '),
          ...shown(mapped.get(u.username))
        }))
    });
  }));

  // PUT /api/crystaleye/user-map { username, rockmakerUser } - an empty
  // rockmakerUser takes the link away.
  router.put('/user-map', ...route('Failed to save the user map', async (req, res) => {
    const body = req.body || {};
    if (typeof body.username !== 'string' || body.username === '') {
      return res.status(400).json({ error: 'username is required' });
    }
    if (typeof body.rockmakerUser !== 'string') {
      return res.status(400).json({ error: 'rockmakerUser is required' });
    }
    const users = await coreApi.listUsers();
    if (!users.some(u => u.username === body.username)) {
      return res.status(404).json({ error: 'No such MFF user' });
    }
    const saved = await quick(coreApi, 'usermap.set',
      { mff_username: body.username, rockmaker_user: body.rockmakerUser.trim() }, req.user);
    if (typeof saved.rockmaker_user !== 'string') throw unexpected();
    // Who and when come from the list; the save stands if that read fails.
    let row = null;
    if (saved.rockmaker_user !== '') {
      try {
        row = (await readMap(req.user)).get(body.username) || null;
      } catch (err) {
        console.warn('crystaleye: user map saved, but not read back:', err.message);
      }
    }
    res.json({ username: body.username, ...shown(row), rockmakerUser: saved.rockmaker_user });
  }));

  return router;
};
