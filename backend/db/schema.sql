-- This module's own tables. No migrations, ever - this file is the single
-- source of truth for this module's schema, edited directly (same rule as
-- mff-core's own App_backend/install/schema.sql). Every table MUST be
-- prefixed with module.manifest.json's tablePrefix ("crystaleye_" by default -
-- rename both together if you rename the module).
--
-- Imported by mff-core's own moduleDatabaseProvisioner.js, against this
-- module's own dedicated database (mff_module_<id>) created for it at
-- Install/Update time - see docs/coreApi.md's database section. For local
-- dev, dev/db/dev-setup.js imports this same file against a throwaway
-- <id>_dev database instead - a separate, non-interacting system.

CREATE TABLE IF NOT EXISTS crystaleye_things (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  owner_id BIGINT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_owner_id (owner_id)
  -- No FK to setup_users(id) here on purpose: this file also runs standalone
  -- against dev/db/dev-setup.js's throwaway <id>_dev database, which has no
  -- setup_users table at all. Add the FK back in when installing into a real
  -- core database if you want it enforced there (core's own schema.sql
  -- pattern shows the FK syntax to copy).
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Which MFF project each crystallisation plate belongs to: one row per plate,
-- so one project at a time. The plates themselves live in RockMaker /
-- RockImager; this table is the only record of the link. Written by this module
-- (backend/services/plateLinks.js, which holds the rules) and by the CrystalEye
-- desktop tools through Nucleo, so a column change is a change to their
-- contract. Rows are never deleted: unlinking sets removed_at, linking again
-- reuses the row. All times are UTC.
CREATE TABLE IF NOT EXISTS crystaleye_plate_links (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  barcode VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, -- RockMaker plate barcode
  rockmaker_plate_id BIGINT UNSIGNED NULL,   -- RockMaker Plate.ID, when known
  project_id BIGINT UNSIGNED NOT NULL,       -- core/Science project id, not its P-0001 number
  source ENUM('folder','plate','mx_request') NOT NULL,
  source_ref VARCHAR(1024) NULL,             -- folder: "<RockMaker TreeNode.ID>:<readable path>"; mx_request: mx's request id; else NULL
  linked_by BIGINT NULL,                     -- MFF user id; NULL when a desktop tool wrote the row
  linked_by_name VARCHAR(255) NOT NULL,      -- MFF username
  linked_at DATETIME NOT NULL,
  removed_at DATETIME NULL,                  -- set = not linked
  removed_by_name VARCHAR(255) NULL,
  UNIQUE KEY uq_barcode (barcode),
  KEY idx_project (project_id),
  KEY idx_source_ref (source, source_ref(191))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Copies of two RockMaker lists, offered by the mx module's "Register plate for
-- imaging" form. This module only reads them: a CrystalEye desktop tool is to
-- write them through Nucleo (upsert on rockmaker_id; a row no longer in
-- RockMaker gets gone_at, never deleted). Empty until then. Times are UTC.
CREATE TABLE IF NOT EXISTS crystaleye_containers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rockmaker_id BIGINT UNSIGNED NOT NULL,     -- RockMaker Containers.ID
  name VARCHAR(255) NOT NULL,                -- e.g. "3 Drop MRC"
  plate_rows SMALLINT UNSIGNED NULL,
  plate_columns SMALLINT UNSIGNED NULL,
  max_drops SMALLINT UNSIGNED NULL,          -- drops per well; 0 = takes none, not offered
  enabled TINYINT(1) NULL,                   -- RockMaker Containers.Enable; 0 = not offered
  last_seen_at DATETIME NOT NULL,
  gone_at DATETIME NULL,
  UNIQUE KEY uq_rockmaker_id (rockmaker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS crystaleye_screens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  rockmaker_id BIGINT UNSIGNED NOT NULL,     -- RockMaker's id of the screen
  name VARCHAR(255) NOT NULL,
  last_seen_at DATETIME NOT NULL,
  gone_at DATETIME NULL,
  UNIQUE KEY uq_rockmaker_id (rockmaker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Backs PageAccessTab.js / pageAccessRoutes.js: which roles can see which of
-- this module's own tabs. A row's presence means that role has access to
-- that page_key - no row for a page means nobody but staff (who bypass this
-- check entirely via checkRole in pageAccessRoutes.js) can see it.
CREATE TABLE IF NOT EXISTS crystaleye_page_access (
  page_key VARCHAR(100) NOT NULL,
  role VARCHAR(50) NOT NULL,
  PRIMARY KEY (page_key, role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
