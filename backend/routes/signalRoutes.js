// The signal Nucleo sends for each newly completed imaging of a plate. A core
// service route (manifest "serviceRoutes", path /internal, service "nucleo"):
// core lets in only Nucleo's service token for this module, before this code
// runs. POST /api/crystaleye/internal/imaging-completed, JSON
//   { inspection_id, barcode, plate_name, completed_at (ISO, UTC with Z),
//     image_count, owner_email, owner_name? }
// Answers at once (the e-mail is sent after): 200 { ok, duplicate } recorded or
// already known (a retry is safe), 400 bad body (do not retry), 503 not
// recorded (retry). See services/inspectionMail.js.
const express = require('express');
const { receive } = require('../services/inspectionMail');

module.exports = function buildRouter(coreApi) {
  const router = express.Router();

  router.post('/internal/imaging-completed', async (req, res) => {
    // An older core ignores serviceRoutes and would let a signed-in user through.
    if (coreApi.serviceTokens !== true || !req.service || req.service.name !== 'nucleo') {
      return res.status(403).json({ error: 'Only Nucleo may send this' });
    }
    const outcome = await receive(coreApi, coreApi.pool, req.body);
    res.status(outcome.status).json(outcome.body);
    if (outcome.after) outcome.after().catch(err => console.error('crystaleye: sending an imaging e-mail failed:', err));
  });

  return router;
};
