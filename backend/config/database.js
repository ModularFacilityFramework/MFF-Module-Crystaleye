const mariadb = require('mariadb');

// This module's own database, with its own credentials. Core's provisioner
// writes them into core's one .env as MODULE_CRYSTALEYE_DB_*, and
// coreApi.getModuleConfig() hands them back without the prefix. The module
// reads no .env file of its own - see docs/MFF-Core_module-core-api.md,
// "Database credentials also go through getModuleConfig() now".
module.exports = function createPool(config) {
  return mariadb.createPool({
    host: config.DB_HOST || '127.0.0.1',
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database: config.DB_NAME,
    connectionLimit: Number(config.DB_CONNECTION_LIMIT) || 5,
    bigIntAsNumber: true,
    insertIdAsNumber: true
  });
};
