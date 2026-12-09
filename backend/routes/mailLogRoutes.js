// The log of the e-mails sent to plate owners about completed imagings
// (services/inspectionMail.js), for the staff who get the "Sent e-mails" page on
// core's Access page.
const express = require('express');
const { testAddress, saveTestAddress } = require('../services/inspectionMail');

const MAX_ROWS = 1000;
// The columns hold UTC; the times leave as ISO text with its Z.
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const UTC = column => `DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%sZ')`;

module.exports = function buildRouter(coreApi) {
  const router = express.Router();

  // GET /api/crystaleye/mail-log -> { emails: newest first }
  router.get('/mail-log', coreApi.authenticateToken, coreApi.requirePage('sent_emails'), async (req, res) => {
    try {
      const rows = await coreApi.pool.query(
        `SELECT id, inspection_id, plate_barcode, plate_name, ${UTC('inspection_at')} AS inspection_at, image_count,
                owner_email, to_email, state, error, ${UTC('attempted_at')} AS attempted_at
         FROM crystaleye_mail_log ORDER BY attempted_at DESC, id DESC LIMIT ${MAX_ROWS}`
      );
      res.json({
        test: await testAddress(coreApi, coreApi.pool),
        emails: rows.map(r => ({
          id: r.id,
          inspectionId: r.inspection_id,
          barcode: r.plate_barcode,
          plateName: r.plate_name,
          inspectedAt: r.inspection_at,
          images: r.image_count,
          owner: r.owner_email,
          to: r.to_email,
          state: r.state,
          error: r.error,
          attemptedAt: r.attempted_at
        }))
      });
    } catch (err) {
      console.error('crystaleye: Failed to read the e-mail log:', err);
      res.status(500).json({ error: 'Failed to read the e-mail log' });
    }
  });

  // PUT /api/crystaleye/mail-test { address } - the address every mail goes to
  // while testing; '' sends them to the owners.
  router.put('/mail-test', coreApi.authenticateToken, coreApi.requirePage('sent_emails'), async (req, res) => {
    const address = typeof (req.body || {}).address === 'string' ? req.body.address.trim() : null;
    if (address === null || address.length > 255 || (address !== '' && !EMAIL.test(address))) {
      return res.status(400).json({ error: 'Give one e-mail address, or leave it empty to send to the owners' });
    }
    try {
      await saveTestAddress(coreApi.pool, address);
      res.json({ test: await testAddress(coreApi, coreApi.pool) });
    } catch (err) {
      console.error('crystaleye: Failed to save the test address:', err);
      res.status(500).json({ error: 'Failed to save the test address' });
    }
  });

  return router;
};
