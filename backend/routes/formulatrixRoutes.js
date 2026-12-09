// The Setup tab's connection to the Formulatrix databases (staff only; the page
// key is "setup" on core's Access page). The password goes in, never out.
const express = require('express');
const settings = require('../services/formulatrixSettings');

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const guard = [coreApi.authenticateToken, coreApi.requirePage('setup')];

  const answer = async () => ({ ...(await settings.read(coreApi, coreApi.pool)), lastRun: await settings.lastRun(coreApi.pool) });

  // GET /api/crystaleye/formulatrix -> { host, port, user, rockmakerDb, imagerDb, hasPassword, secretsAvailable, lastRun }
  router.get('/formulatrix', ...guard, async (req, res) => {
    try {
      res.json(await answer());
    } catch (err) {
      console.error('crystaleye: Failed to read the Formulatrix setup:', err);
      res.status(500).json({ error: 'Failed to read the Formulatrix setup' });
    }
  });

  // PUT /api/crystaleye/formulatrix { host, port, user, password?, rockmakerDb, imagerDb }
  router.put('/formulatrix', ...guard, async (req, res) => {
    try {
      const refusal = await settings.save(coreApi, coreApi.pool, req.body);
      if (refusal) return res.status(400).json({ error: refusal });
      res.json(await answer());
    } catch (err) {
      console.error('crystaleye: Failed to save the Formulatrix setup:', err);
      res.status(500).json({ error: 'Failed to save the Formulatrix setup' });
    }
  });

  return router;
};
