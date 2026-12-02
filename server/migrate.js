/* =========================================================
   Self-upgrading database.

   New features need new columns and tables. Instead of asking
   for SQL to be run by hand on every database (TiDB Cloud, a local
   MySQL…), the API brings the schema up to date itself, once per
   server start, before the first request that touches data:

     • a missing column is added (ALTER TABLE … ADD COLUMN)
     • a missing table is created (CREATE TABLE IF NOT EXISTS)
     • a missing index is added (ALTER TABLE … ADD … KEY)

   Every step checks first, so running it again changes nothing.
   database/schema.sql already contains the final shape for a
   brand-new database. A local MySQL needs local-user.sql run once
   more (it now also grants ALTER and CREATE to synora_app).
   ========================================================= */

import { pool } from "./db.js";

/* Columns added after the first release: [table, column, definition]. */
const COLUMNS = [
  ["subjects", "color", "VARCHAR(20) NULL AFTER track_attendance"],
  ["tasks", "repeat_rule", "ENUM('none', 'daily', 'weekly', 'monthly') NOT NULL DEFAULT 'none' AFTER status"],
  ["tasks", "subtasks", "JSON NULL AFTER repeat_rule"],
  ["timetable_classes", "last_marked", "DATE NULL AFTER teacher"],
  ["user_meta", "checklist_dismissed", "BOOLEAN NOT NULL DEFAULT FALSE AFTER demo_version"],
  ["tasks", "attachments", "JSON NULL AFTER subtasks"],
  ["profiles", "time_format", "ENUM('auto', '12h', '24h') NOT NULL DEFAULT 'auto' AFTER appearance"],
  ["notes", "attachments", "JSON NULL AFTER category"],
  ["attendance", "dl", "SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER attended"],
  ["attendance", "ml", "SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER dl"],
  ["attendance", "synced_at", "DATETIME(3) NULL AFTER ml"],
  /* Signing in with a college roll number (server/rollAuth.js). */
  ["users", "roll_no", "VARCHAR(20) NULL AFTER email"],
  ["users", "portal_key_hash", "CHAR(60) NULL AFTER password_hash"],
  ["profiles", "class_name", "VARCHAR(40) NOT NULL DEFAULT '' AFTER semester"],
  /* Open to every stream: the class is kept per semester, a photo can be
     the avatar, and Chalkpad's own details about the student are kept. */
  ["profiles", "class_sem", "VARCHAR(20) NOT NULL DEFAULT '' AFTER class_name"],
  ["profiles", "avatar_photo", "MEDIUMTEXT NULL AFTER avatar_id"],
  ["portal_links", "student", "JSON NULL AFTER grades_checked_at"],
];

/* Indexes added after the first release: [table, index, clause]. (TiDB
   can't add a column and its UNIQUE key in one statement, so the key on a
   new column comes here, after the column exists.) */
const INDEXES = [
  ["users", "uq_users_roll", "ADD UNIQUE KEY uq_users_roll (roll_no)"],
];

/* Tables added after the first release. */
const TABLES = [
  `CREATE TABLE IF NOT EXISTS feedback (
     id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
     user_id    INT UNSIGNED NULL,
     kind       ENUM('problem', 'idea', 'other') NOT NULL DEFAULT 'other',
     mood       TINYINT UNSIGNED NULL,
     message    TEXT         NOT NULL,
     page       VARCHAR(120) NOT NULL DEFAULT '',
     device     VARCHAR(160) NOT NULL DEFAULT '',
     status     ENUM('new', 'seen', 'done') NOT NULL DEFAULT 'new',
     reply      TEXT         NULL,
     created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (id),
     KEY ix_feedback_user (user_id, created_at),
     CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
   )`,
  `CREATE TABLE IF NOT EXISTS semesters (
     user_id  INT UNSIGNED NOT NULL,
     id       VARCHAR(40)  NOT NULL,
     name     VARCHAR(60)  NOT NULL,
     position INT UNSIGNED NOT NULL DEFAULT 0,
     PRIMARY KEY (user_id, id),
     CONSTRAINT fk_semesters_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS semester_grades (
     user_id     INT UNSIGNED     NOT NULL,
     id          VARCHAR(40)      NOT NULL,
     semester_id VARCHAR(40)      NOT NULL,
     name        VARCHAR(100)     NOT NULL,
     credits     TINYINT UNSIGNED NOT NULL DEFAULT 0,
     grade       ENUM('O', 'A+', 'A', 'B+', 'B', 'E1', 'E2', 'E3') NULL,
     position    INT UNSIGNED     NOT NULL DEFAULT 0,
     PRIMARY KEY (user_id, id),
     CONSTRAINT fk_semgrades_semester FOREIGN KEY (user_id, semester_id)
       REFERENCES semesters (user_id, id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS focus_sessions (
     user_id    INT UNSIGNED     NOT NULL,
     id         VARCHAR(40)      NOT NULL,
     subject_id VARCHAR(40)      NULL,
     task_id    VARCHAR(40)      NULL,
     minutes    SMALLINT UNSIGNED NOT NULL,
     ended_at   DATETIME(3)      NOT NULL,
     PRIMARY KEY (user_id, id),
     KEY ix_focus_ended (user_id, ended_at),
     CONSTRAINT fk_focus_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS attachments (
     user_id    INT UNSIGNED  NOT NULL,
     id         VARCHAR(40)   NOT NULL,
     owner_type ENUM('task', 'note') NOT NULL,
     owner_id   VARCHAR(40)   NOT NULL,
     name       VARCHAR(200)  NOT NULL,
     mime       VARCHAR(100)  NOT NULL,
     size       INT UNSIGNED  NOT NULL,
     data       MEDIUMBLOB    NOT NULL,
     created_at DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (user_id, id),
     KEY ix_attachments_owner (user_id, owner_type, owner_id),
     CONSTRAINT fk_attachments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
     id         CHAR(64)      NOT NULL,
     user_id    INT UNSIGNED  NOT NULL,
     endpoint   TEXT          NOT NULL,
     p256dh     VARCHAR(200)  NOT NULL,
     auth       VARCHAR(100)  NOT NULL,
     tz         VARCHAR(60)   NOT NULL DEFAULT 'Asia/Kolkata',
     created_at DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (id),
     KEY ix_push_user (user_id),
     CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  `CREATE TABLE IF NOT EXISTS push_sent (
     user_id INT UNSIGNED NOT NULL,
     \`key\`   VARCHAR(120) NOT NULL,
     sent_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (user_id, \`key\`),
     CONSTRAINT fk_pushsent_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  /* A linked college portal (server/portal.js). session_data and
     pending_data are AES-256-GCM sealed with PORTAL_SECRET. */
  `CREATE TABLE IF NOT EXISTS portal_links (
     user_id      INT UNSIGNED NOT NULL,
     roll_no      VARCHAR(30)  NOT NULL DEFAULT '',
     state        ENUM('pending', 'active', 'expired') NOT NULL DEFAULT 'pending',
     session_data TEXT         NULL,
     pending_data TEXT         NULL,
     pending_at   DATETIME(3)  NULL,
     subject_map  JSON         NULL,
     mapped       BOOLEAN      NOT NULL DEFAULT FALSE,
     snapshot     JSON         NULL,
     session_name VARCHAR(40)  NULL,
     register     JSON         NULL,
     grade_card   JSON         NULL,
     grades_checked_at DATETIME(3) NULL,
     student      JSON         NULL,
     linked_at    DATETIME(3)  NULL,
     last_sync_at DATETIME(3)  NULL,
     last_ok_at   DATETIME(3)  NULL,
     last_error   VARCHAR(200) NULL,
     next_sync_at DATETIME(3)  NULL,
     PRIMARY KEY (user_id),
     KEY ix_portal_due (state, next_sync_at),
     CONSTRAINT fk_portal_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
  /* A roll-number sign-in in progress: the OTP step, then (for a roll
     number Synora hasn't seen) "new account or an existing one?". The
     browser holds a random ticket; only its SHA-256 is stored, and the
     portal state is sealed like portal_links'. */
  `CREATE TABLE IF NOT EXISTS portal_signins (
     id         CHAR(64)     NOT NULL,
     roll_no    VARCHAR(30)  NOT NULL,
     state      ENUM('otp', 'verified') NOT NULL,
     data       TEXT         NOT NULL,
     attempts   TINYINT UNSIGNED NOT NULL DEFAULT 0,
     created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (id),
     KEY ix_signins_created (created_at)
   )`,
  /* Chalkpad sign-in attempts per roll number (portal.js guardRoll). */
  `CREATE TABLE IF NOT EXISTS portal_attempts (
     id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
     roll_no VARCHAR(30) NOT NULL,
     at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (id),
     KEY ix_attempts_roll (roll_no, at)
   )`,
  /* When Chalkpad ended a session: how long it lived (admin stats). No user. */
  `CREATE TABLE IF NOT EXISTS portal_session_ends (
     id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
     linked_at  DATETIME(3) NULL,
     last_ok_at DATETIME(3) NULL,
     ended_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     PRIMARY KEY (id)
   )`,
  `CREATE TABLE IF NOT EXISTS password_resets (
     token_hash CHAR(64)     NOT NULL,
     user_id    INT UNSIGNED NOT NULL,
     expires_at DATETIME(3)  NOT NULL,
     PRIMARY KEY (token_hash),
     CONSTRAINT fk_resets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
   )`,
];

let done = null;

/* Resolves once the schema is current. A failure (e.g. the database user
   may not ALTER) is logged and retried on a later request; features that
   need the new columns report errors until then. */
export function ensureSchema() {
  if (!done) {
    done = upgrade().catch((err) => {
      console.error("Schema upgrade failed:", err.code || err.name, err.sqlMessage || err.message);
      done = null;
    });
  }
  return done;
}

async function upgrade() {
  const [rows] = await pool.query(
    "SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()",
  );
  const have = new Set(rows.map((r) => r.t + "." + r.c));
  for (const sql of TABLES) await pool.query(sql);
  for (const [table, column, definition] of COLUMNS) {
    if (!have.has(table + "." + column)) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      console.log("Schema: added", table + "." + column);
    }
  }
  const [idx] = await pool.query(
    "SELECT DISTINCT TABLE_NAME AS t, INDEX_NAME AS i FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()",
  );
  const haveIdx = new Set(idx.map((r) => r.t + "." + r.i));
  for (const [table, index, clause] of INDEXES) {
    if (!haveIdx.has(table + "." + index)) {
      await pool.query(`ALTER TABLE ${table} ${clause}`);
      console.log("Schema: added index", table + "." + index);
    }
  }
}
