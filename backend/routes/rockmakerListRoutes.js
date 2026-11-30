// RockMaker's lists that the mx module offers in its "Register plate for
// imaging" form: container types (plate formats) and screens. This module
// cannot read RockMaker itself: a CrystalEye desktop tool is to copy the lists
// into these two tables through Nucleo (see backend/db/schema.sql). Until then
// they are empty and listedAt is null. Nothing is hard-coded here.
const express = require('express');
const buildFromMx = require('../services/fromMx');

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const fromMx = buildFromMx(coreApi);

  // listedAt: when the tool last wrote the list, as UTC, or null for never.
  async function listedAt(table) {
    const [row] = await coreApi.pool.query(
      `SELECT DATE_FORMAT(MAX(last_seen_at), '%Y-%m-%dT%H:%i:%sZ') AS listed_at FROM ${table}`
    );
    return row.listed_at;
  }

  // GET /api/crystaleye/external/containers - formats a drop can be imaged in:
  // those RockMaker has not disabled (it also lists containers that take no
  // drop).
  router.get('/external/containers', ...fromMx, async (req, res) => {
    try {
      const rows = await coreApi.pool.query(
        `SELECT rockmaker_id, name, plate_rows, plate_columns, max_drops
           FROM crystaleye_containers
          WHERE gone_at IS NULL AND (enabled IS NULL OR enabled <> 0)
            AND (max_drops IS NULL OR max_drops > 0)
          ORDER BY name, rockmaker_id`
      );
      res.json({
        containers: rows.map(row => ({
          id: row.rockmaker_id,
          name: row.name,
          rows: row.plate_rows,
          columns: row.plate_columns,
          drops: row.max_drops
        })),
        listedAt: await listedAt('crystaleye_containers')
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch the plate formats', message: err.message });
    }
  });

  // GET /api/crystaleye/external/screens
  router.get('/external/screens', ...fromMx, async (req, res) => {
    try {
      const rows = await coreApi.pool.query(
        `SELECT rockmaker_id, name FROM crystaleye_screens
          WHERE gone_at IS NULL ORDER BY name, rockmaker_id`
      );
      res.json({
        screens: rows.map(row => ({ id: row.rockmaker_id, name: row.name })),
        listedAt: await listedAt('crystaleye_screens')
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch the screens', message: err.message });
    }
  });

  return router;
};
