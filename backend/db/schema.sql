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

-- NOT USED: the setup screen reads RockMaker's plates and project folders live
-- (quick request "links.plates"), so nothing reads or fills these two tables.
-- They stay because the grants given to Nucleo's account name them.
CREATE TABLE IF NOT EXISTS crystaleye_plates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  barcode VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  rockmaker_plate_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  folder_node_id BIGINT UNSIGNED NULL,       -- crystaleye_folders.node_id of the folder the plate is directly in
  owner_name VARCHAR(255) NULL,              -- RockMaker user
  format VARCHAR(255) NULL,                  -- container type name
  created_at DATETIME NULL,                  -- RockMaker's creation date
  last_seen_at DATETIME NOT NULL,
  gone_at DATETIME NULL,
  UNIQUE KEY uq_barcode (barcode),
  KEY idx_folder (folder_node_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS crystaleye_folders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  node_id BIGINT UNSIGNED NOT NULL,          -- RockMaker TreeNode.ID
  parent_node_id BIGINT UNSIGNED NULL,       -- NULL, or a node not listed here, = a top folder
  name VARCHAR(255) NOT NULL,
  path VARCHAR(1024) NOT NULL,               -- readable path, e.g. "Projects/Lab/Kinase"
  last_seen_at DATETIME NOT NULL,
  gone_at DATETIME NULL,
  UNIQUE KEY uq_node (node_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Scores given by people, crystal marks and the one shared scoring setup. The
-- CrystalEye desktop window writes the scores and marks through Nucleo; this
-- module reads the scores for its plate map, writes none, and does not use the
-- marks yet. Both screens use the same tables, so a column change is a change to
-- the window's contract. Rows are never deleted. Times are UTC. uid is made by
-- whoever writes the row.

-- One row per score given, only ever added. A drop's manual result in an
-- imaging batch is its newest row by (scored_at, id), whoever gave it.
CREATE TABLE IF NOT EXISTS crystaleye_drop_scores (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uid CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  barcode VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  rockmaker_plate_id BIGINT UNSIGNED NOT NULL,
  well_drop_id BIGINT UNSIGNED NOT NULL,     -- RockMaker WellDrop.ID
  well VARCHAR(8) NOT NULL,                  -- e.g. "A1"
  drop_number SMALLINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,         -- RockMaker ImageBatch.ID
  profile_id BIGINT UNSIGNED NOT NULL,       -- RockMaker CaptureProfile.ID
  image_path VARCHAR(512) NOT NULL,          -- the picture seen, relative to the WellImages root
  level TINYINT NOT NULL,                    -- 0-9 on the setup's score list
  level_label VARCHAR(64) NOT NULL,          -- that level's description when scored
  scored_by VARCHAR(64) NOT NULL,            -- MFF username
  scored_at DATETIME(6) NOT NULL,
  UNIQUE KEY uq_uid (uid),
  KEY idx_barcode (barcode),
  KEY idx_plate_batch (rockmaker_plate_id, batch_id),
  KEY idx_drop (well_drop_id, batch_id, scored_at),
  CONSTRAINT chk_crystaleye_score_level CHECK (level BETWEEN 0 AND 9)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Only sample_name, removed_at and removed_by ever change. crystal_number is
-- one more than the highest the drop ever had, removed marks included. It is
-- deliberately not unique: Nucleo writes by upsert on uid, and a second unique
-- key would let a new mark change an older one. Two people marking one drop at
-- the same moment can therefore get the same number.
CREATE TABLE IF NOT EXISTS crystaleye_crystal_marks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uid CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  barcode VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  rockmaker_plate_id BIGINT UNSIGNED NOT NULL,
  well_drop_id BIGINT UNSIGNED NOT NULL,
  well VARCHAR(8) NOT NULL,
  drop_number SMALLINT UNSIGNED NOT NULL,
  batch_id BIGINT UNSIGNED NOT NULL,
  profile_id BIGINT UNSIGNED NOT NULL,
  image_path VARCHAR(512) NOT NULL,
  x DOUBLE NOT NULL,                         -- fraction 0-1 of the picture's width, from the left
  y DOUBLE NOT NULL,                         -- fraction 0-1 of its height, from the top
  image_width INT UNSIGNED NOT NULL,         -- pixels
  image_height INT UNSIGNED NOT NULL,
  crystal_number INT UNSIGNED NOT NULL,
  sample_name VARCHAR(128) NOT NULL DEFAULT '',
  marked_by VARCHAR(64) NOT NULL,
  marked_at DATETIME(6) NOT NULL,
  removed_at DATETIME(6) NULL,
  removed_by VARCHAR(64) NULL,
  UNIQUE KEY uq_uid (uid),
  KEY idx_barcode (barcode),
  KEY idx_plate (rockmaker_plate_id),
  KEY idx_drop (well_drop_id, crystal_number),
  CONSTRAINT chk_crystaleye_mark_position CHECK (x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The setup shared by the desktop window and this module (which edits it:
-- services/scoreSetup.js): one row, name 'default'. No row: both use the window's built-in default. document is JSON:
--   { "levels": [{ "level": 0, "description": "Clear", "colour": "#6495ed" }, ...],
--     "threshold": 1.0,
--     "mappings": [{ "group_id": 15, "name": "X", "level": 9, "scaled": true }, ...] }
-- A level's description is at most 64 characters: it is copied into
-- crystaleye_drop_scores.level_label, so whatever edits the setup limits it.
-- group_id is RockMaker WellDropScoreGroup.ID. A model result with no mapping
-- is ignored. level is the class's entry on the score list. For the heat map
-- and a drop's best score, a result with scaled true counts as 9 x the model's
-- AutoScoreValue (kept within 0-9); with scaled false it counts as level.
CREATE TABLE IF NOT EXISTS crystaleye_setup (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  document LONGTEXT NOT NULL,
  saved_by VARCHAR(64) NOT NULL,
  saved_at DATETIME(6) NOT NULL,
  UNIQUE KEY uq_name (name),
  CONSTRAINT chk_crystaleye_setup_json CHECK (JSON_VALID(document))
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

-- Which RockMaker (Formulatrix) user an MFF user is, for the people whose two
-- names differ. CrystalEye's tools match the asking user by name first and read
-- this table only when no RockMaker user has that name, so that a person sees
-- only their own plates. Edited on the Setup tab by administrators; the tools
-- (Nucleo's account) only read it. A person with no match sees no plates.
CREATE TABLE IF NOT EXISTS crystaleye_user_map (
  mff_username VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  rockmaker_user VARCHAR(255) NOT NULL,
  set_by VARCHAR(255) NOT NULL,              -- MFF username
  set_at DATETIME NOT NULL                   -- UTC
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who may see every plate, not only their own: a row per MFF administrator,
-- facility manager or developer. Kept by this module from core's roles
-- (backend/services/staffSync.js); CrystalEye's tools only read it (Nucleo's
-- account), because a request cannot fake a row and Nucleo passes no roles.
CREATE TABLE IF NOT EXISTS crystaleye_staff (
  mff_username VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  set_by VARCHAR(255) NOT NULL,              -- 'roles' when the sync wrote it
  set_at DATETIME NOT NULL                   -- UTC
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
