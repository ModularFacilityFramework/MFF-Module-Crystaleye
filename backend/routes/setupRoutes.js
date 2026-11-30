// The shared scoring setup: everyone who may use the module reads it (the heat
// map needs it), facility staff change it.
const express = require('express');
const scoreSetup = require('../services/scoreSetup');
const { ReadFailed, unexpected, quick, handling } = require('../services/nucleoRead');

const STAFF = ['developer', 'administrator', 'facility_manager', 'facility_staff'];
const KEEP_MS = 10 * 60 * 1000;

module.exports = function buildRouter(coreApi, now = Date.now) {
  const router = express.Router();
  let kept = null; // { at, builtIn, models }: the same for every user

  // The tools' built-in setup and their list of scoring models.
  async function builtIn(user) {
    if (kept && now() - kept.at < KEEP_MS) return kept;
    const result = await quick(coreApi, 'setup.get', {}, user);
    const setup = result.setup;
    if (!setup || !Array.isArray(setup.levels) || !Array.isArray(setup.mappings) || !Array.isArray(result.models)) {
      throw unexpected();
    }
    kept = {
      at: now(),
      builtIn: setup,
      models: result.models.map(m => ({ id: m.id, label: m.label, groupId: m.group_id }))
    };
    return kept;
  }

  // GET /api/crystaleye/view/setup - the setup in force: the saved one, else the
  // built-in one. unreadable: a saved one exists but is not a setup.
  router.get('/view/setup', coreApi.authenticateToken, handling('Failed to read the scoring setup', async (req, res) => {
    const saved = await scoreSetup.read(coreApi.pool);
    let defaults;
    try {
      defaults = await builtIn(req.user);
    } catch (err) {
      if (!(err instanceof ReadFailed)) throw err;
      return res.status(err.status).json({ error: err.message, reason: err.reason });
    }
    const document = saved && saved.document;
    // The built-in one fills whatever a saved document leaves out.
    const setup = document ? { ...defaults.builtIn, ...document } : defaults.builtIn;
    res.json({
      setup: { levels: setup.levels, threshold: setup.threshold, mappings: setup.mappings },
      builtIn: defaults.builtIn,
      models: defaults.models,
      saved: saved ? { by: saved.savedBy, at: saved.savedAt } : null,
      unreadable: !!saved && !document
    });
  }));

  // PUT /api/crystaleye/setup/scoring { setup, basedOn } - basedOn: saved.at as
  // it was read, or null when nothing was saved. 409 when it has changed since.
  router.put('/setup/scoring', coreApi.authenticateToken, coreApi.checkRole(STAFF),
    handling('Failed to save the scoring setup', async (req, res) => {
      const body = req.body || {};
      if (body.basedOn !== null && typeof body.basedOn !== 'string') {
        return res.status(400).json({ error: 'basedOn is required' });
      }
      const checked = scoreSetup.check(body.setup);
      if (checked.error) return res.status(400).json({ error: checked.error });
      const result = await scoreSetup.save(coreApi.pool, checked.setup, body.basedOn, req.user.username);
      if (result.changed) {
        return res.status(409).json({ error: 'The setup was changed by someone else meanwhile', reason: 'changed' });
      }
      res.json({ setup: checked.setup, saved: { by: result.saved.savedBy, at: result.saved.savedAt } });
    }));

  return router;
};
