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
-- CrystalEye's tools, requests setup.saved and setup.save): one row, name 'default'. No row: both use the window's built-in default. document is JSON:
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

-- Which RockMaker (Formulatrix) user an MFF user is, for the people whose two
-- names differ. CrystalEye's tools (Nucleo's account) read and write it
-- ("usermap.list", "usermap.set"); this module only creates the table. A link
-- taken away stays as a row with rockmaker_user ''.
CREATE TABLE IF NOT EXISTS crystaleye_user_map (
  mff_username VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  rockmaker_user VARCHAR(255) NOT NULL,
  set_by VARCHAR(255) NOT NULL,              -- MFF username
  set_at DATETIME NOT NULL                   -- UTC
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- E-mail to a plate's owner when a new imaging (inspection) of the plate has
-- been completed. The job in services/inspectionMail.js reads CrystalEye's tools
-- ("inspections.completed", from the Formulatrix database) every few minutes.
-- crystaleye_mail_state holds one row 'cursor': the completion time (UTC, ISO)
-- up to which the job has listed inspections; the first run sets it to "now" so
-- nothing old is sent. The log's unique inspection_id is what stops a repeat:
-- a row is claimed ('sending') before the mail goes out. A second row 'test_to'
-- is the staff's test address: when it is set, every mail goes only to it; when
-- it is '' mails go to the owners; with no row, the default is the e-mail of the
-- MFF account of the first active developer.
CREATE TABLE IF NOT EXISTS crystaleye_mail_state (
  name VARCHAR(32) NOT NULL PRIMARY KEY,
  value VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL                -- UTC
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS crystaleye_mail_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  inspection_id VARCHAR(64) NOT NULL,         -- the Formulatrix inspection (ImagingTask) id
  plate_barcode VARCHAR(64) NOT NULL,
  plate_name VARCHAR(255) NOT NULL,
  inspection_at DATETIME NOT NULL,            -- UTC
  image_count INT UNSIGNED NOT NULL,
  owner_email VARCHAR(255) NOT NULL,          -- the owner's address in the Formulatrix database
  to_email VARCHAR(255) NOT NULL,             -- who it was sent to: the owner, or the test address
  state ENUM('sending','sent','failed') NOT NULL,
  error VARCHAR(500) NULL,
  attempted_at DATETIME NOT NULL,             -- UTC
  UNIQUE KEY uq_inspection (inspection_id),
  KEY idx_attempted (attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
