// The shared scoring setup. Everything about it (what is saved, the built-in
// one, who may change it, what a valid setup is, the stale-save check) is
// CrystalEye's tools' business, behind Nucleo ("setup.saved", "setup.save");
// this file only passes the request on and renames the fields for the screen.
const express = require('express');
const { ReadFailed, unexpected, quick, handling } = require('../services/nucleoRead');

// The tools' refusals begin with a word: "invalid: ", "conflict: ", "not_allowed: ".
const REFUSALS = { invalid: 400, conflict: 409, not_allowed: 403 };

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
  router.get('/view/setup', coreApi.authenticateToken, handling('Failed to read the scoring setup', async (req, res) => {
    res.json(toScreen(await quick(coreApi, 'setup.saved', {}, req.user)));
  }));

  // PUT /api/crystaleye/setup/scoring { setup, basedOn } - basedOn: saved.at as
  // it was read, or null when nothing was saved.
  router.put('/setup/scoring', coreApi.authenticateToken, handling('Failed to save the scoring setup', async (req, res) => {
    const body = req.body || {};
    if (body.basedOn !== null && typeof body.basedOn !== 'string') {
      return res.status(400).json({ error: 'basedOn is required' });
    }
    try {
      await quick(coreApi, 'setup.save', { document: body.setup, replaces: body.basedOn || '' }, req.user);
    } catch (err) {
      const word = err instanceof ReadFailed && err.status === 502 && /^(\w+): /.exec(err.detail || '');
      if (!word || !REFUSALS[word[1]]) throw err;
      return res.status(REFUSALS[word[1]]).json({ error: err.detail.slice(word[0].length), reason: word[1] });
    }
    res.json(toScreen(await quick(coreApi, 'setup.saved', {}, req.user)));
  }));

  return router;
};
