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
const buildSignalRouter = require('./routes/signalRoutes');
const dailyReport = require('./dailyReport');

module.exports = function register(coreApi) {
  // This module's own pool replaces core's coreApi.pool for its routes.
  const moduleApi = { ...coreApi, pool: createPool(coreApi.getModuleConfig()) };
  if (coreApi.onUsernameChange) coreApi.onUsernameChange(followRename(moduleApi.pool));
  const router = express.Router();
  router.use(buildPlateLinkRouter(moduleApi));
  router.use(buildRockmakerListRouter(moduleApi));
  router.use(buildUserMapRouter(moduleApi));
  router.use(buildMailLogRouter(moduleApi));
  // E-mail to plate owners for each newly completed imaging (Nucleo's signal).
  router.use(buildSignalRouter(moduleApi));
  inspectionMail.start(moduleApi, moduleApi.pool);
  // This module's sentence in core's daily report (core v0.1.379). The report is
  // an extra: a fault here must not stop the module.
  if (coreApi.registerDailyReport) {
    try {
      coreApi.registerDailyReport(dailyReport(moduleApi.pool), { area: 'data' });
    } catch (err) {
      console.warn('crystaleye: the daily report was not registered:', err.message);
    }
  }
  return {
    router,
    moduleId: manifest.id,
    label: manifest.label,
    version: manifest.version
  };
};
