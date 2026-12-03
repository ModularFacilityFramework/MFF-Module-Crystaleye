// What the plate views read. A person sees a plate here only when both hold:
// the link table puts it in a project they may read (core's check), and
// CrystalEye's tools, run as that person, list it among their plates. Facility
// staff (ALL_ROLES) may ask for scope=all instead, and then see every linked
// plate; anyone else asking for it is answered as for "mine". One more
// rule: in the Project template (project.is_template) a person sees only the
// plates they linked, unless they own it or are an administrator or developer.
// This module never links plates to the template, but the desktop tools write
// the table too.
//
// Everything about the plate itself is read live (services/nucleoRead.js);
// manual scores come from this module's own table.
const express = require('express');
const { BARCODE, toId, listLinks } = require('../services/plateLinks');
const { ReadFailed, unexpected, quick, handling } = require('../services/nucleoRead');
const buildOwnPlates = require('../services/ownPlates');
const buildStaffSync = require('../services/staffSync');
const view = require('../services/plateData');

// May see everyone's plates: MFF administrators and facility managers (the
// developer is an administrator for this purpose).
const ALL_ROLES = buildStaffSync.STAFF_ROLES;

module.exports = function buildRouter(coreApi) {
  const router = express.Router();
  const ownPlates = buildOwnPlates(coreApi);
  const staff = buildStaffSync(coreApi);

  // -> { canSeeAll, scope }: the scope asked for with ?scope=, "mine" unless the
  // user is allowed "all". A saved choice that is no longer allowed just falls
  // back to "mine".
  async function scopeOf(req) {
    // The tools check crystaleye_staff, so it is brought up to date first.
    await staff.sync(req.query.reload === '1');
    const roles = await coreApi.getUserRoles(req.user);
    const canSeeAll = roles.some(role => ALL_ROLES.includes(role));
    return { canSeeAll, scope: canSeeAll && req.query.scope === 'all' ? 'all' : 'mine' };
  }

  // -> { access, links } for a project the user may read, else null after
  // having answered.
  async function project(req, res) {
    const projectId = toId(req.query.projectId);
    if (projectId === null) {
      res.status(400).json({ error: 'projectId is required' });
      return null;
    }
    // "requires" is only enforced at Install/Update, so this code can be loaded
    // where Science is not providing projects.
    if (!coreApi.projects || !(await coreApi.projects.available())) {
      res.status(503).json({ error: 'Projects are not available on this server' });
      return null;
    }
    // Core's membership check: never throws and fails closed.
    const access = await coreApi.projects.access(req.user, projectId);
    if (!access.can_read) {
      res.status(404).json({ error: 'Project not found' });
      return null;
    }
    const filters = { projectId };
    if (access.project && access.project.is_template && !access.can_manage) {
      filters.linkedByName = req.user.username;
    }
    return { projectId, access, links: await listLinks(coreApi.pool, filters) };
  }

  // The plate named by ?barcode= in that project -> the tools' plate entry, else
  // null after having answered.
  async function plate(req, res) {
    const barcode = req.query.barcode;
    if (typeof barcode !== 'string' || !BARCODE.test(barcode)) {
      res.status(400).json({ error: 'barcode is required' });
      return null;
    }
    const found = await project(req, res);
    if (!found) return null;
    const link = found.links.find(l => l.barcode === barcode);
    if (!link) {
      res.status(404).json({ error: 'This plate is not in this project' });
      return null;
    }
    const { scope } = await scopeOf(req);
    const own = await ownPlates.find(req.user, link, scope);
    if (!own) {
      res.status(404).json({
        error: 'RockMaker does not list this plate among yours, so its details cannot be shown',
        reason: 'not_your_plate'
      });
      return null;
    }
    return own;
  }

  const route = (failure, handler) => [coreApi.authenticateToken, handling(failure, handler)];
  const read = (request, args, user) => quick(coreApi, request, args, user);

  // GET /api/crystaleye/plates?projectId=N[&reload=1] - the project's plates.
  // facts is null for a plate that is not among the user's. When RockMaker
  // cannot be read, the linked plates are still listed and factsError says why.
  router.get('/plates', ...route('Failed to fetch plates', async (req, res) => {
    const found = await project(req, res);
    if (!found) return;
    const { canSeeAll, scope } = await scopeOf(req);
    let own = null;
    let factsError = null;
    if (found.links.length > 0) {
      try {
        own = await ownPlates.list(req.user, req.query.reload === '1' ? 0 : ownPlates.KEEP_MS, scope);
      } catch (err) {
        if (!(err instanceof ReadFailed)) throw err;
        console.warn(`crystaleye: plate details not read (${err.reason}): ${err.message}`);
        factsError = { error: err.message, reason: err.reason };
      }
    }
    // The tools answer "no RockMaker user for you" with an empty list and a reason.
    if (own && own.problem) factsError = own.problem;
    // "mine": a plate that is not on the person's list is not shown at all, and
    // when the list cannot be read, no plate is (never fall back to showing all).
    const shown = scope === 'all' ? found.links
      : found.links.filter(link => own && ownPlates.match(own, link));
    res.json({
      projectId: found.projectId,
      project: found.access.project,
      canWrite: found.access.can_write,
      scope,
      canSeeAll,
      plates: shown.map(link => {
        const match = own && ownPlates.match(own, link);
        return {
          id: link.barcode,
          title: `Plate ${link.barcode}`,
          ...link,
          facts: match ? view.toFacts(match) : null
        };
      }),
      listedAt: own ? own.readAt : null,
      factsError
    });
  }));

  // GET /api/crystaleye/view/plate?projectId=N&barcode=B - what the plate map
  // needs: inspections, drops, every model result and the manual scores.
  router.get('/view/plate', ...route('Failed to read the plate', async (req, res) => {
    const own = await plate(req, res);
    if (!own) return;
    const args = { plate_id: own.plate_id };
    const [inspections, wells, scores] = await Promise.all([
      read('plate.inspections', args, req.user),
      read('plate.wells', { ...args, sort: 'well' }, req.user),
      read('plate.scores', args, req.user)
    ]);
    if (!Array.isArray(inspections.inspections) || !Array.isArray(wells.rows) || !Array.isArray(scores.scores)) {
      throw unexpected();
    }
    res.json({
      barcode: req.query.barcode,
      facts: view.toFacts(own),
      inspections: inspections.inspections.map(view.toInspection),
      // A well with no drop is listed too, with wellDropId 0.
      drops: wells.rows.map(view.toDrop),
      // Short rows, because a plate can have over 10,000:
      // [wellDropId, batchId, groupId, class name, value]
      scores: scores.scores.map(s => [s.well_drop_id, s.batch_id, s.group_id, s.name, s.value]),
      manual: await view.manualScores(coreApi.pool, own.plate_id),
      readAt: scores.read_at || null
    });
  }));

  // GET /api/crystaleye/view/conditions - the screen in each well.
  router.get('/view/conditions', ...route('Failed to read the screen conditions', async (req, res) => {
    const own = await plate(req, res);
    if (!own) return;
    const result = await read('plate.conditions', { plate_id: own.plate_id }, req.user);
    if (!Array.isArray(result.conditions)) throw unexpected();
    res.json({ conditions: result.conditions.map(view.toCondition), readAt: result.read_at || null });
  }));

  // GET /api/crystaleye/view/location - where the plate is in RockImager.
  router.get('/view/location', ...route('Failed to read the plate\'s location', async (req, res) => {
    const own = await plate(req, res);
    if (!own) return;
    let result;
    try {
      result = await read('plate.location', { plate_id: own.plate_id }, req.user);
    } catch (err) {
      // CrystalEye 1.0.39 asks by barcode, later versions by plate ID. Either
      // refuses the other's argument. The barcode is that of the user's own plate.
      if (!(err instanceof ReadFailed) || err.status === 503) throw err;
      result = await read('plate.location', { barcode: own.barcode }, req.user);
    }
    if (!result.location) throw unexpected();
    res.json({ location: view.toLocation(result.location), readAt: result.read_at || null });
  }));

  return router;
};
