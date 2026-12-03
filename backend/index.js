// Module entry point. mff-core's auto-loader (App_backend/src/core/services/moduleLoader.js)
// requires this file and calls register(coreApi) once at startup - see docs/MFF-Core_module-core-api.md
// for the full coreApi contract. This file is the ONLY place this module talks to core.
const express = require('express');
const manifest = require('../module.manifest.json');
const createPool = require('./config/database');
const buildExampleRouter = require('./routes/exampleRoutes');
const buildPageAccessRouter = require('./routes/pageAccessRoutes');
const buildPlateRouter = require('./routes/plateRoutes');
const buildPlateLinkRouter = require('./routes/plateLinkRoutes');
const buildRockmakerListRouter = require('./routes/rockmakerListRoutes');
const buildSetupRouter = require('./routes/setupRoutes');
const buildUserMapRouter = require('./routes/userMapRoutes');

module.exports = function register(coreApi) {
  // This module's own pool replaces core's coreApi.pool for its routes.
  const moduleApi = { ...coreApi, pool: createPool(coreApi.getModuleConfig()) };
  const router = express.Router();
  router.use(buildExampleRouter(moduleApi));
  router.use(buildPageAccessRouter(moduleApi));
  router.use(buildPlateRouter(moduleApi));
  router.use(buildPlateLinkRouter(moduleApi));
  router.use(buildRockmakerListRouter(moduleApi));
  router.use(buildSetupRouter(moduleApi));
  router.use(buildUserMapRouter(moduleApi));
  return {
    router,
    moduleId: manifest.id,
    label: manifest.label,
    version: manifest.version
  };
};
