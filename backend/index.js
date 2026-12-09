// Module entry point. mff-core's auto-loader (App_backend/src/core/services/moduleLoader.js)
// requires this file and calls register(coreApi) once at startup - see docs/MFF-Core_module-core-api.md
// for the full coreApi contract. This file is the ONLY place this module talks to core.
const express = require('express');
const manifest = require('../module.manifest.json');
const createPool = require('./config/database');
const followRename = require('./services/userRename');
const buildPlateLinkRouter = require('./routes/plateLinkRoutes');
const buildRockmakerListRouter = require('./routes/rockmakerListRoutes');
const buildUserMapRouter = require('./routes/userMapRoutes');
const buildMailLogRouter = require('./routes/mailLogRoutes');
const inspectionMail = require('./services/inspectionMail');
const formulatrix = require('./services/formulatrixSettings');
const buildFormulatrixRouter = require('./routes/formulatrixRoutes');

module.exports = function register(coreApi) {
  // This module's own pool replaces core's coreApi.pool for its routes.
  const moduleApi = { ...coreApi, pool: createPool(coreApi.getModuleConfig()) };
  if (coreApi.onUsernameChange) coreApi.onUsernameChange(followRename(moduleApi.pool));
  const router = express.Router();
  router.use(buildPlateLinkRouter(moduleApi));
  router.use(buildRockmakerListRouter(moduleApi));
  router.use(buildUserMapRouter(moduleApi));
  router.use(buildMailLogRouter(moduleApi));
  // E-mail to plate owners for each newly completed imaging.
  router.use(buildFormulatrixRouter(moduleApi));
  inspectionMail.start(moduleApi, moduleApi.pool, formulatrix.sourceFor(moduleApi, moduleApi.pool),
    (ok, message) => formulatrix.recordRun(moduleApi.pool, ok, message));
  return {
    router,
    moduleId: manifest.id,
    label: manifest.label,
    version: manifest.version
  };
};
