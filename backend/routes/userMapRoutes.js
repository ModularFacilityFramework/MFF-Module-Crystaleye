// Which RockMaker user each MFF user is (crystaleye_user_map), for the people
// whose names differ. Only administrators change it. The tools behind Nucleo read
// the table themselves; the browser never sends a RockMaker user with a request.
const express = require('express');

const EDITORS = ['developer', 'administrator'];
const MAX_NAME = 255;
// No control characters, no leading or trailing spaces.
// eslint-disable-next-line no-control-regex
const NAME = /^[^\u0000-\u001f\u007f]+$/;

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const guard = [coreApi.authenticateToken, coreApi.checkRole(EDITORS)];

  // GET /api/crystaleye/user-map -> every MFF user and the RockMaker user set for
  // them, if any.
  router.get('/user-map', ...guard, async (req, res) => {
    try {
      const users = await coreApi.listUsers();
      const rows = await coreApi.pool.query(`SELECT mff_username, rockmaker_user, set_by, DATE_FORMAT(set_at, '%Y-%m-%dT%H:%i:%sZ') AS set_at
         FROM crystaleye_user_map`);
      const mapped = new Map(rows.map(r => [r.mff_username, r]));
      res.json({
        users: users
          // People who can sign in; a disabled one stays while it has a row.
          .filter(u => u.account_type !== 'no_login' && !u.registration_pending
            && (u.status !== 'inactive' || mapped.has(u.username)))
          .map(u => {
            const row = mapped.get(u.username);
            return {
              username: u.username,
              name: [u.first_name, u.last_name].filter(Boolean).join(' '),
              rockmakerUser: row ? row.rockmaker_user : '',
              setBy: row ? row.set_by : null,
              setAt: row ? row.set_at : null
            };
          })
      });
    } catch (err) {
      console.error('crystaleye: Failed to read the user map:', err);
      res.status(500).json({ error: 'Failed to read the user map' });
    }
  });

  // PUT /api/crystaleye/user-map { username, rockmakerUser } - an empty
  // rockmakerUser removes the row (the person is then matched by name only).
  router.put('/user-map', ...guard, async (req, res) => {
    const body = req.body || {};
    if (typeof body.username !== 'string' || body.username === '') {
      return res.status(400).json({ error: 'username is required' });
    }
    if (typeof body.rockmakerUser !== 'string') {
      return res.status(400).json({ error: 'rockmakerUser is required' });
    }
    const rockmakerUser = body.rockmakerUser.trim();
    if (rockmakerUser !== '' && (rockmakerUser.length > MAX_NAME || !NAME.test(rockmakerUser))) {
      return res.status(400).json({ error: 'That is not a RockMaker user name' });
    }
    try {
      const users = await coreApi.listUsers();
      if (!users.some(u => u.username === body.username)) {
        return res.status(404).json({ error: 'No such MFF user' });
      }
      if (rockmakerUser === '') {
        await coreApi.pool.query('DELETE FROM crystaleye_user_map WHERE mff_username = ?', [body.username]);
      } else {
        await coreApi.pool.query(
          `INSERT INTO crystaleye_user_map (mff_username, rockmaker_user, set_by, set_at) VALUES (?, ?, ?, UTC_TIMESTAMP())
           ON DUPLICATE KEY UPDATE rockmaker_user = VALUES(rockmaker_user), set_by = VALUES(set_by), set_at = VALUES(set_at)`,
          [body.username, rockmakerUser, req.user.username]
        );
      }
      res.json({
        username: body.username,
        rockmakerUser,
        setBy: rockmakerUser === '' ? null : req.user.username,
        setAt: rockmakerUser === '' ? null : new Date().toISOString().slice(0, 19) + 'Z'
      });
    } catch (err) {
      console.error('crystaleye: Failed to save the user map:', err);
      res.status(500).json({ error: 'Failed to save the user map' });
    }
  });

  return router;
};
