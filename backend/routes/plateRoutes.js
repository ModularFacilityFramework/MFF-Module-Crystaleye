// The plates of a Science project: those the link table puts in it, shown to
// people who may read the project. One exception: in the Project template
// (project.is_template) a person sees only the plates they linked, unless they
// own it or are an administrator or developer. This module never links plates
// to the template, but the desktop tools write the table too.
const express = require('express');
const { listLinks } = require('../services/plateLinks');

module.exports = function buildRouter(coreApi) {
  const router = express.Router();

  // GET /api/crystaleye/plates?projectId=N - needs read access to the project
  router.get('/plates', coreApi.authenticateToken, async (req, res) => {
    const raw = String(req.query.projectId || '');
    if (!/^[1-9]\d{0,17}$/.test(raw)) return res.status(400).json({ error: 'projectId is required' });
    const unavailable = () => res.status(503).json({ error: 'Projects are not available on this server' });
    if (!coreApi.projects) return unavailable();

    try {
      // "requires" is only enforced at Install/Update, so this code can be
      // loaded where Science is not providing projects.
      if (!(await coreApi.projects.available())) return unavailable();

      // Core's membership check: never throws and fails closed.
      const access = await coreApi.projects.access(req.user, Number(raw));
      if (!access.can_read) return res.status(404).json({ error: 'Project not found' });
      const filters = { projectId: Number(raw) };
      if (access.project && access.project.is_template && !access.can_manage) {
        filters.linkedByName = req.user.username;
      }
      const links = await listLinks(coreApi.pool, filters);
      res.json({
        projectId: Number(raw),
        project: access.project,
        canWrite: access.can_write,
        plates: links.map(link => ({ id: link.barcode, title: `Plate ${link.barcode}`, ...link }))
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch plates', message: err.message });
    }
  });

  return router;
};
