// Writing plate-project links: the routes the mx module calls for plates made
// for a user's request. The rules about which link may replace which are in
// services/plateLinks.js.
const express = require('express');
const links = require('../services/plateLinks');
const buildFromMx = require('../services/fromMx');
const { syncPlateItems } = require('../services/projectItems');

const MAX_REQUEST_PLATES = 100;

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const fromMx = buildFromMx(coreApi); // mx decides who may fulfil a request

  const route = (failure, handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error(`crystaleye: ${failure}:`, err);
      res.status(500).json({ error: failure });
    }
  };

  // Why `user` may not put plates in this project, or null when they may. The
  // server's own check: the browser's project lock is only a screen aid.
  async function refusal(user, projectId) {
    if (!coreApi.projects || !(await coreApi.projects.available())) {
      return { status: 503, error: 'Projects are not available on this server' };
    }
    const access = await coreApi.projects.access(user, projectId);
    if (!access.can_read || !access.project) return { status: 404, error: 'Project not found' };
    if (!access.can_write) return { status: 403, error: 'No write access to this project' };
    if (access.project.is_template) return { status: 409, error: 'Plates cannot be added to the Project template' };
    if (access.project.archived) return { status: 409, error: 'This project is archived' };
    return null;
  }

  // Updates Science's listing and answers with what was linked.
  async function linkAndAnswer(req, res, plates, wanted) {
    const result = await links.linkPlates(coreApi.pool, plates, wanted);
    const itemsNotUpdated = await syncPlateItems(coreApi, req.headers.authorization,
      result.linked.map(p => ({ barcode: p.barcode, from: p.previousProjectId, to: wanted.projectId })));
    res.json({
      linked: result.linked.map(p => p.barcode),
      skipped: result.skipped,
      itemsNotUpdated
    });
  }

  // POST /api/crystaleye/external/plate-links
  //   { requestId, projectId, requesterUserId, plates: [{ barcode, rockmakerPlateId? }] }
  // req.user is whoever fulfils the request in mx; the project rights that
  // count are the requester's.
  router.post('/external/plate-links', ...fromMx, route('Failed to link plates', async (req, res) => {
    const body = req.body || {};
    const requestId = String(body.requestId === undefined || body.requestId === null ? '' : body.requestId);
    if (!links.REQUEST_ID.test(requestId)) return res.status(400).json({ error: 'requestId is required' });
    const projectId = links.toId(body.projectId);
    if (projectId === null) return res.status(400).json({ error: 'projectId is required' });
    const requesterUserId = links.toId(body.requesterUserId);
    if (requesterUserId === null) return res.status(400).json({ error: 'requesterUserId is required' });
    const parsed = links.parsePlates(body.plates, MAX_REQUEST_PLATES);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const refused = await refusal(requesterUserId, projectId);
    if (refused) return res.status(refused.status).json({ error: refused.error });

    await linkAndAnswer(req, res, parsed.plates,
      { projectId, sourceRef: requestId, user: req.user });
  }));

  // GET /api/crystaleye/external/plate-links?requestId=
  router.get('/external/plate-links', ...fromMx, route('Failed to fetch plate links', async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!links.REQUEST_ID.test(requestId)) return res.status(400).json({ error: 'requestId is required' });
    res.json({ links: await links.listLinks(coreApi.pool, { sourceRef: requestId }) });
  }));

  // DELETE /api/crystaleye/external/plate-links/:barcode?requestId= - only the
  // link that request made.
  router.delete('/external/plate-links/:barcode', ...fromMx, route('Failed to unlink the plate', async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!links.REQUEST_ID.test(requestId)) return res.status(400).json({ error: 'requestId is required' });
    const link = links.BARCODE.test(req.params.barcode)
      ? await links.findLink(coreApi.pool, req.params.barcode)
      : null;
    if (!link || link.requestId !== requestId || !(await links.unlinkPlate(coreApi.pool, link, req.user))) {
      return res.status(404).json({ error: 'This request has no link to that plate' });
    }
    const itemsNotUpdated = await syncPlateItems(coreApi, req.headers.authorization,
      [{ barcode: link.barcode, from: link.projectId, to: null }]);
    res.json({ unlinked: link.barcode, itemsNotUpdated });
  }));

  return router;
};
