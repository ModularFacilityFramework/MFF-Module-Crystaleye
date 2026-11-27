// Plates belong to a Science project. There are no plates yet: this route is
// the placeholder list, already filtered by project membership, so real plates
// only have to be queried by project_id behind the same check. One exception for
// then: in the Project template (project.is_template) a person sees only the
// plates they made, unless they own it or are an administrator or developer.
const express = require('express');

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
      res.json({
        projectId: Number(raw),
        project: access.project,
        canWrite: access.can_write,
        plates: []
      });
    } catch (err) {
      res.status(500).json({ error: 'Failed to fetch plates', message: err.message });
    }
  });

  return router;
};
