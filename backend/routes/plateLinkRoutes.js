// Writing plate-project links: the setup screen's routes (facility staff) and
// the routes the mx module calls for plates made for a user's request. The
// rules about which link may replace which are in services/plateLinks.js.
const express = require('express');
const links = require('../services/plateLinks');
const { syncPlateItems } = require('../services/projectItems');

const STAFF = ['developer', 'administrator', 'facility_manager', 'facility_staff'];
const MAX_SETUP_PLATES = 500;
const MAX_REQUEST_PLATES = 100;

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const staff = [coreApi.authenticateToken, coreApi.checkRole(STAFF)];

  // Only the mx module's backend, through coreApi.callModule (it lists
  // crystaleye in its "requires"). mx decides who may fulfil a request.
  const fromMx = [coreApi.authenticateToken, (req, res, next) => {
    if (req.delegatedFrom === 'mx') return next();
    return res.status(403).json({ error: 'Only the MX module may call this' });
  }];

  const route = (failure, handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      res.status(500).json({ error: failure, message: err.message });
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

  async function mayWrite(user, projectId) {
    const access = await coreApi.projects.access(user, projectId);
    return !!access.can_write;
  }

  async function linkAndAnswer(req, res, plates, wanted, mayMoveFrom) {
    const result = await links.linkPlates(coreApi.pool, plates, wanted, mayMoveFrom);
    const itemsNotUpdated = await syncPlateItems(
      coreApi, req.headers.authorization,
      result.linked.map(p => ({ barcode: p.barcode, from: p.previousProjectId, to: wanted.projectId }))
    );
    res.json({ linked: result.linked.map(p => p.barcode), skipped: result.skipped, itemsNotUpdated });
  }

  // GET /api/crystaleye/plate-links?projectId=&source= - every active link
  router.get('/plate-links', ...staff, route('Failed to fetch plate links', async (req, res) => {
    const filters = {};
    if (req.query.projectId !== undefined) {
      filters.projectId = links.toId(req.query.projectId);
      if (filters.projectId === null) return res.status(400).json({ error: 'Invalid projectId' });
    }
    if (req.query.source !== undefined) {
      if (!['folder', 'plate', 'mx_request'].includes(req.query.source)) {
        return res.status(400).json({ error: 'Invalid source' });
      }
      filters.source = req.query.source;
    }
    res.json({ links: await links.listLinks(coreApi.pool, filters) });
  }));

  // POST /api/crystaleye/plate-links
  //   { projectId, source: 'folder'|'plate', folder: { id, path } (for 'folder'),
  //     plates: [{ barcode, rockmakerPlateId? }] }
  // folder.id is the RockMaker TreeNode.ID, folder.path its readable path.
  router.post('/plate-links', ...staff, route('Failed to link plates', async (req, res) => {
    const body = req.body || {};
    const projectId = links.toId(body.projectId);
    if (projectId === null) return res.status(400).json({ error: 'projectId is required' });
    if (body.source !== 'folder' && body.source !== 'plate') {
      return res.status(400).json({ error: 'source must be "folder" or "plate"' });
    }
    let sourceRef = null;
    if (body.source === 'folder') {
      sourceRef = links.folderRef(body.folder);
      if (sourceRef === null) {
        return res.status(400).json({ error: 'A folder link needs folder: { id, path }' });
      }
    }
    const parsed = links.parsePlates(body.plates, MAX_SETUP_PLATES);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const refused = await refusal(req.user, projectId);
    if (refused) return res.status(refused.status).json({ error: refused.error });

    await linkAndAnswer(req, res, parsed.plates,
      { projectId, source: body.source, sourceRef, user: req.user },
      fromProjectId => mayWrite(req.user, fromProjectId));
  }));

  // DELETE /api/crystaleye/plate-links/:barcode - needs write access to the
  // project the plate is in.
  router.delete('/plate-links/:barcode', ...staff, route('Failed to unlink the plate', async (req, res) => {
    const link = links.BARCODE.test(req.params.barcode)
      ? await links.findLink(coreApi.pool, req.params.barcode)
      : null;
    if (!link) return res.status(404).json({ error: 'This plate has no project' });
    if (!coreApi.projects || !(await coreApi.projects.available())) {
      return res.status(503).json({ error: 'Projects are not available on this server' });
    }
    if (!(await mayWrite(req.user, link.projectId))) {
      return res.status(403).json({ error: 'No write access to the project this plate is in' });
    }
    if (!(await links.unlinkPlate(coreApi.pool, link, req.user))) {
      return res.status(409).json({ error: 'This plate was changed meanwhile, reload and try again' });
    }
    const itemsNotUpdated = await syncPlateItems(coreApi, req.headers.authorization,
      [{ barcode: link.barcode, from: link.projectId, to: null }]);
    res.json({ unlinked: link.barcode, itemsNotUpdated });
  }));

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
      { projectId, source: 'mx_request', sourceRef: requestId, user: req.user });
  }));

  // GET /api/crystaleye/external/plate-links?requestId=
  router.get('/external/plate-links', ...fromMx, route('Failed to fetch plate links', async (req, res) => {
    const requestId = String(req.query.requestId || '');
    if (!links.REQUEST_ID.test(requestId)) return res.status(400).json({ error: 'requestId is required' });
    res.json({ links: await links.listLinks(coreApi.pool, { source: 'mx_request', sourceRef: requestId }) });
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
