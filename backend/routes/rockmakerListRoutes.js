// What the mx module's "Register plate for imaging" form needs from RockMaker:
// the plate formats, the screens, and a check of a barcode. This module does not
// open the RockMaker database. Each call is read live, through a quick request
// of the CrystalEye tools program that core asks Nucleo to run for the calling
// user (coreApi.nucleo.quick, core 0.1.246 or later; only the requests listed in
// module.manifest.json "nucleoQuick"). Nothing is stored or cached, and nothing
// is hard-coded here. A read that fails answers with an error, never with an
// empty list.
const express = require('express');
const buildFromMx = require('../services/fromMx');
const { BARCODE } = require('../services/plateLinks');

const APP = 'crystaleye';
const NO_NUCLEO = ['not_configured', 'unreachable']; // 503; any other failure 502

class ReadFailed extends Error {
  constructor(status, reason, message) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

const unexpected = () => new ReadFailed(502, 'unexpected_answer', 'RockMaker\'s answer was not understood');

// A container type, or null for none.
const toFormat = format => (format
  ? { id: format.id, name: format.name, rows: format.rows, columns: format.columns, drops: format.drops }
  : null);

const byText = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true, sensitivity: 'base' });

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const fromMx = buildFromMx(coreApi);

  // Runs one quick request for the user -> the object it printed.
  async function read(request, args, user) {
    if (typeof coreApi.nucleo?.quick !== 'function') {
      throw new ReadFailed(503, 'not_available', 'Reading RockMaker needs core 0.1.246 or later');
    }
    const answer = await coreApi.nucleo.quick({ app: APP, request, args, requestedBy: user });
    if (!answer.ok) {
      throw new ReadFailed(NO_NUCLEO.includes(answer.reason) ? 503 : 502, answer.reason,
        `RockMaker could not be read: ${answer.error}`);
    }
    return answer.result || {};
  }

  const route = (failure, handler) => [...fromMx, async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (err instanceof ReadFailed) {
        console.warn(`crystaleye: ${failure} (${err.reason}): ${err.message}`);
        return res.status(err.status).json({ error: err.message, reason: err.reason });
      }
      console.error(`crystaleye: ${failure}:`, err);
      res.status(500).json({ error: failure });
    }
  }];

  // GET /api/crystaleye/external/containers - formats a drop can be imaged in:
  // those RockMaker has not disabled (it also lists containers that take no
  // drop). listedAt is when RockMaker was read.
  router.get('/external/containers', ...route('Failed to fetch the plate formats', async (req, res) => {
    const result = await read('formats.list', {}, req.user);
    if (!Array.isArray(result.formats)) throw unexpected();
    const containers = result.formats
      .filter(format => format.enabled !== false && format.drops !== 0)
      .map(toFormat)
      .sort((a, b) => byText(a.name, b.name) || a.id - b.id);
    res.json({ containers, listedAt: result.read_at || null });
  }));

  // GET /api/crystaleye/external/screens - folder: where RockMaker keeps the
  // screen. Names repeat between folders, so show both.
  router.get('/external/screens', ...route('Failed to fetch the screens', async (req, res) => {
    const result = await read('screens.list', {}, req.user);
    if (!Array.isArray(result.screens)) throw unexpected();
    const screens = result.screens
      .map(screen => ({ id: screen.id, name: screen.name, folder: screen.folder || null }))
      .sort((a, b) => byText(a.name, b.name) || byText(a.folder, b.folder) || a.id - b.id);
    res.json({ screens, listedAt: result.read_at || null });
  }));

  // GET /api/crystaleye/external/barcode-check?barcode= - the plates RockMaker
  // has under this barcode now. RockMaker ignores case and may have more than
  // one, so link a plate under the barcode returned here, not the one typed.
  // The plate's owner is deliberately left out: this answers for any plate.
  router.get('/external/barcode-check', ...route('Failed to check the barcode', async (req, res) => {
    const barcode = req.query.barcode;
    if (typeof barcode !== 'string' || !BARCODE.test(barcode)) {
      return res.status(400).json({ error: 'barcode must be 1 to 64 of A-Z a-z 0-9 _ . -' });
    }
    const result = await read('barcode.check', { barcode }, req.user);
    if (typeof result.exists !== 'boolean' || !Array.isArray(result.plates)) throw unexpected();
    res.json({
      exists: result.exists,
      plates: result.plates.map(plate => ({
        barcode: plate.barcode, rockmakerPlateId: plate.plate_id, format: toFormat(plate.format)
      })),
      checkedAt: result.read_at || null
    });
  }));

  return router;
};
