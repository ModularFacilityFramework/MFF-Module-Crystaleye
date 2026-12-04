// The shared scoring setup. Everything about it (what is saved, the built-in
// one, who may change it, what a valid setup is, the stale-save check) is
// CrystalEye's tools' business, behind Nucleo ("setup.saved", "setup.save");
// this file only passes the request on and renames the fields for the screen.
const express = require('express');
const { unexpected, quick, refused, handling } = require('../services/nucleoRead');
const { STAFF, requireTab } = require('../services/pageAccess');

// "setup.saved" -> the shape the screen reads.
function toScreen(result) {
  const { setup, built_in: builtIn, models } = result;
  if (!setup || !Array.isArray(setup.levels) || !Array.isArray(setup.mappings)
      || !builtIn || !Array.isArray(models)) throw unexpected();
  return {
    setup: { levels: setup.levels, threshold: setup.threshold, mappings: setup.mappings },
    builtIn,
    models: models.map(m => ({ id: m.id, label: m.label, groupId: m.group_id })),
    saved: result.saved ? { by: result.saved_by, at: result.saved_at } : null,
    mayChange: result.may_change === true,
    unreadable: false
  };
}

module.exports = function buildRouter(coreApi) {
  const router = express.Router();

  // GET /api/crystaleye/view/setup - the setup in force.
  router.get('/view/setup', coreApi.authenticateToken, requireTab(coreApi, 'overview'), handling('Failed to read the scoring setup', async (req, res) => {
    res.json(toScreen(await quick(coreApi, 'setup.saved', {}, req.user)));
  }));

  // PUT /api/crystaleye/setup/scoring { setup, basedOn } - basedOn: saved.at as
  // it was read, or null when nothing was saved.
  // Only the Setup tab's users get this far; which of them may save is the
  // tools' decision.
  router.put('/setup/scoring', coreApi.authenticateToken, coreApi.checkRole(STAFF), handling('Failed to save the scoring setup', async (req, res) => {
    const body = req.body || {};
    if (body.basedOn !== null && typeof body.basedOn !== 'string') {
      return res.status(400).json({ error: 'basedOn is required' });
    }
    try {
      await quick(coreApi, 'setup.save', { document: body.setup, replaces: body.basedOn || '' }, req.user);
    } catch (err) {
      if (refused(res, err)) return;
      throw err;
    }
    res.json(toScreen(await quick(coreApi, 'setup.saved', {}, req.user)));
  }));

  return router;
};
