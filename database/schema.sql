-- =========================================================
--   Synora — MySQL schema (local database)
--
--   Run this whole file once in MySQL Workbench (File → Open SQL
--   Script…, then the ⚡ "Execute" button), on each server you use:
--     • the cloud database behind the live site (TiDB Cloud), and/or
--     • your local MySQL (then also run local-user.sql).
--   It is safe to run again: nothing is dropped or overwritten.
--
--   It creates the `synora` database and its tables. (The API also
--   adds anything newer by itself: server/migrate.js.)
--
--   Every table except `users` belongs to one user through
--   `user_id`. Deleting a user deletes all of their rows
--   (ON DELETE CASCADE).
-- =========================================================

CREATE DATABASE IF NOT EXISTS synora
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE synora;

-- ---------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------

-- One row per account. Usernames are unique regardless of case
-- (the collation is case-insensitive), matching the app.
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  username      VARCHAR(20)   NOT NULL,
  first_name    VARCHAR(60)   NOT NULL,
  last_name     VARCHAR(60)   NOT NULL,
  email         VARCHAR(255)  NOT NULL,
  roll_no       VARCHAR(20)   NULL,              -- college roll number: signs in with Chalkpad's password
  password_hash CHAR(60)      NOT NULL,          -- bcrypt, never the password itself
  portal_key_hash CHAR(60)    NULL,              -- bcrypt of the key from the Chalkpad password
  created_at    DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_roll (roll_no)
);

-- A signed-in browser holds one of these tokens. Signing out deletes it.
CREATE TABLE IF NOT EXISTS sessions (
  token      CHAR(64)     NOT NULL,              -- 32 random bytes, hex
  user_id    INT UNSIGNED NOT NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (token),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Settings chosen during onboarding and in Settings. Name and email
-- live in `users`.
CREATE TABLE IF NOT EXISTS profiles (
  user_id           INT UNSIGNED NOT NULL,
  avatar_type       ENUM('illustration', 'initials') NULL,
  avatar_id         VARCHAR(40)  NULL,           -- e.g. 'avatar-03' or a colour name like 'sage'; 'photo' with avatar_photo
  avatar_photo      MEDIUMTEXT   NULL,           -- an uploaded photo as a data: URL (256 px JPEG)
  program           VARCHAR(120) NOT NULL DEFAULT '',
  semester          VARCHAR(20)  NOT NULL DEFAULT '',
  class_name        VARCHAR(40)  NOT NULL DEFAULT '',   -- e.g. 'CSE-AIML 3G3', as on the college timetable
  class_sem         VARCHAR(20)  NOT NULL DEFAULT '',   -- the semester that class is for (asked again next semester)
  target_attendance TINYINT UNSIGNED NOT NULL DEFAULT 75,
  appearance        ENUM('light', 'dark') NOT NULL DEFAULT 'light',
  time_format       ENUM('auto', '12h', '24h') NOT NULL DEFAULT 'auto',   -- how times are shown
  onboarded         BOOLEAN      NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Streak bookkeeping and the demo account's seed version.
CREATE TABLE IF NOT EXISTS user_meta (
  user_id              INT UNSIGNED NOT NULL,
  streak               INT UNSIGNED NOT NULL DEFAULT 0,
  last_completion_date DATE         NULL,
  demo                 BOOLEAN      NOT NULL DEFAULT FALSE,
  demo_version         INT UNSIGNED NULL,
  checklist_dismissed  BOOLEAN      NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_user_meta_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- Academic data
--
-- Row ids are the app's own string ids (e.g. 'tsk-4f9a…'), so the
-- primary key is (user_id, id). `position` keeps each list in the
-- order the app stored it.
-- ---------------------------------------------------------

-- The subject list is the source of truth that the timetable,
-- attendance and grades point at.
CREATE TABLE IF NOT EXISTS subjects (
  user_id          INT UNSIGNED     NOT NULL,
  id               VARCHAR(40)      NOT NULL,
  name             VARCHAR(100)     NOT NULL,
  credits          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  track_attendance BOOLEAN          NOT NULL DEFAULT TRUE,
  color            VARCHAR(20)      NULL,                     -- palette name, e.g. 'sage'
  position         INT UNSIGNED     NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_subjects_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Tasks hold the subject NAME as typed (it is a free-text field in
-- the task form), so there is no foreign key to `subjects` here.
CREATE TABLE IF NOT EXISTS tasks (
  user_id      INT UNSIGNED NOT NULL,
  id           VARCHAR(40)  NOT NULL,
  title        VARCHAR(255) NOT NULL,
  subject      VARCHAR(100) NOT NULL DEFAULT '',
  description  TEXT         NULL,
  deadline     DATE         NULL,
  priority     ENUM('critical', 'high', 'medium', 'low') NOT NULL DEFAULT 'medium',
  status       ENUM('not-started', 'in-progress', 'completed') NOT NULL DEFAULT 'not-started',
  repeat_rule  ENUM('none', 'daily', 'weekly', 'monthly') NOT NULL DEFAULT 'none',
  subtasks     JSON         NULL,                        -- [{ id, text, done }]
  attachments  JSON         NULL,                        -- [{ id, name, mime, size }] (files in `attachments`)
  created_at   DATETIME(3)  NULL,
  completed_at DATETIME(3)  NULL,
  position     INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  KEY ix_tasks_deadline (user_id, deadline),
  CONSTRAINT fk_tasks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
  user_id    INT UNSIGNED NOT NULL,
  id         VARCHAR(40)  NOT NULL,
  title      VARCHAR(255) NOT NULL DEFAULT '',
  body       TEXT         NULL,
  category   VARCHAR(100) NOT NULL DEFAULT '',
  attachments JSON        NULL,                          -- [{ id, name, mime, size }]
  created_at DATETIME(3)  NULL,
  updated_at DATETIME(3)  NULL,
  position   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS timetable_classes (
  user_id    INT UNSIGNED NOT NULL,
  id         VARCHAR(40)  NOT NULL,
  subject_id VARCHAR(40)  NOT NULL,
  day        ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday') NOT NULL,
  start_time TIME         NULL,
  end_time   TIME         NULL,
  room       VARCHAR(100) NOT NULL DEFAULT '',
  teacher    VARCHAR(100) NOT NULL DEFAULT '',
  last_marked DATE        NULL,                         -- attendance asked about on this day
  position   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_timetable_user    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_timetable_subject FOREIGN KEY (user_id, subject_id) REFERENCES subjects (user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance (
  user_id    INT UNSIGNED NOT NULL,
  id         VARCHAR(40)  NOT NULL,
  subject_id VARCHAR(40)  NOT NULL,
  total      INT UNSIGNED NOT NULL DEFAULT 0,    -- classes held
  attended   INT UNSIGNED NOT NULL DEFAULT 0,
  dl         SMALLINT UNSIGNED NOT NULL DEFAULT 0, -- duty leave: absences counted as present
  ml         SMALLINT UNSIGNED NOT NULL DEFAULT 0, -- medical leave: the same, for illness
  synced_at  DATETIME(3)  NULL,                    -- set when the counts come from the college portal
  position   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_attendance_user    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_subject FOREIGN KEY (user_id, subject_id) REFERENCES subjects (user_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_attendance_counts  CHECK (attended + dl + ml <= total)
);

-- One grade per graded subject. O … B pass; E1 / E2 / E3 are the
-- three failure states (0 grade points, credits still count).
CREATE TABLE IF NOT EXISTS grades (
  user_id    INT UNSIGNED NOT NULL,
  id         VARCHAR(40)  NOT NULL,
  subject_id VARCHAR(40)  NOT NULL,
  grade      ENUM('O', 'A+', 'A', 'B+', 'B', 'E1', 'E2', 'E3') NULL,
  position   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_grades_user    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_grades_subject FOREIGN KEY (user_id, subject_id) REFERENCES subjects (user_id, id) ON DELETE CASCADE
);

-- Unlocked badges only; the badge definitions live in the app.
CREATE TABLE IF NOT EXISTS achievements (
  user_id        INT UNSIGNED NOT NULL,
  achievement_id VARCHAR(40)  NOT NULL,          -- e.g. 'first-step', 'consistent'
  unlocked_at    DATETIME(3)  NOT NULL,
  PRIMARY KEY (user_id, achievement_id),
  CONSTRAINT fk_achievements_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  user_id    INT UNSIGNED NOT NULL,
  id         VARCHAR(40)  NOT NULL,
  notif_key  VARCHAR(160) NULL,                  -- stops the same alert being raised twice
  type       VARCHAR(20)  NOT NULL DEFAULT 'info',
  title      VARCHAR(255) NOT NULL DEFAULT '',
  body       TEXT         NULL,
  created_at DATETIME(3)  NULL,
  is_read    BOOLEAN      NOT NULL DEFAULT FALSE,
  is_seen    BOOLEAN      NOT NULL DEFAULT FALSE,
  position   INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------
-- Messages sent from the landing page's "Get in Touch" form.
-- Not tied to an account: anyone can write in.
-- ---------------------------------------------------------

CREATE TABLE IF NOT EXISTS contact_messages (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100) NOT NULL,
  email      VARCHAR(255) NOT NULL,
  phone      VARCHAR(30)  NOT NULL DEFAULT '',
  message    TEXT         NOT NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_contact_created (created_at)
);

-- ---------------------------------------------------------
-- Added later (the API creates these by itself on an existing
-- database: server/migrate.js)
-- ---------------------------------------------------------

-- Completed past semesters and their grades (the current semester's grades
-- are in `grades`). Overall CGPA = all semesters together.
CREATE TABLE IF NOT EXISTS semesters (
  user_id  INT UNSIGNED NOT NULL,
  id       VARCHAR(40)  NOT NULL,
  name     VARCHAR(60)  NOT NULL,
  position INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id),
  CONSTRAINT fk_semesters_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS semester_grades (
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
);

-- Finished focus-timer sessions.
CREATE TABLE IF NOT EXISTS focus_sessions (
  user_id    INT UNSIGNED     NOT NULL,
  id         VARCHAR(40)      NOT NULL,
  subject_id VARCHAR(40)      NULL,
  task_id    VARCHAR(40)      NULL,
  minutes    SMALLINT UNSIGNED NOT NULL,
  ended_at   DATETIME(3)      NOT NULL,
  PRIMARY KEY (user_id, id),
  KEY ix_focus_ended (user_id, ended_at),
  CONSTRAINT fk_focus_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Files attached to tasks and notes (photos, PDFs…), up to 3.5 MB each.
CREATE TABLE IF NOT EXISTS attachments (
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
);

-- Web Push: each browser that turned reminders on (server/push.js).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         CHAR(64)      NOT NULL,                 -- SHA-256 of the endpoint
  user_id    INT UNSIGNED  NOT NULL,
  endpoint   TEXT          NOT NULL,
  p256dh     VARCHAR(200)  NOT NULL,
  auth       VARCHAR(100)  NOT NULL,
  tz         VARCHAR(60)   NOT NULL DEFAULT 'Asia/Kolkata',
  created_at DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_push_user (user_id),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Reminders already pushed (so each goes out once); kept 3 days.
CREATE TABLE IF NOT EXISTS push_sent (
  user_id INT UNSIGNED NOT NULL,
  `key`   VARCHAR(120) NOT NULL,                     -- 'class:<id>:<date>' or 'due:<date>'
  sent_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, `key`),
  CONSTRAINT fk_pushsent_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- One-time password-reset links (only a SHA-256 of the token is stored).
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64)     NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  expires_at DATETIME(3)  NOT NULL,
  PRIMARY KEY (token_hash),
  CONSTRAINT fk_resets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- A linked college portal (Chalkpad Pro), at most one per account. The
-- portal session is sealed (AES-256-GCM, key from the PORTAL_SECRET
-- environment variable); the password itself is never stored.
-- subject_map: portal course code → Synora subject id, or "skip".
-- snapshot: the portal's attendance at the last successful sync; register:
-- every class this semester (the calendar); grade_card: the parsed grade card.
CREATE TABLE IF NOT EXISTS portal_links (
  user_id      INT UNSIGNED NOT NULL,
  roll_no      VARCHAR(30)  NOT NULL DEFAULT '',
  state        ENUM('pending', 'active', 'expired') NOT NULL DEFAULT 'pending',
  session_data TEXT         NULL,
  pending_data TEXT         NULL,                 -- between the password and the OTP
  pending_at   DATETIME(3)  NULL,
  subject_map  JSON         NULL,
  mapped       BOOLEAN      NOT NULL DEFAULT FALSE,
  snapshot     JSON         NULL,
  session_name VARCHAR(40)  NULL,
  register     JSON         NULL,
  grade_card   JSON         NULL,
  grades_checked_at DATETIME(3) NULL,
  student      JSON         NULL,   -- Chalkpad's course line, semester and subject list (no personal details)
  linked_at    DATETIME(3)  NULL,
  last_sync_at DATETIME(3)  NULL,
  last_ok_at   DATETIME(3)  NULL,
  last_error   VARCHAR(200) NULL,
  next_sync_at DATETIME(3)  NULL,
  PRIMARY KEY (user_id),
  KEY ix_portal_due (state, next_sync_at),
  CONSTRAINT fk_portal_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- Chalkpad sign-in attempts per roll number: at most 5 every 15 minutes.
CREATE TABLE IF NOT EXISTS portal_attempts (
  id      BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  roll_no VARCHAR(30) NOT NULL,
  at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_attempts_roll (roll_no, at)
);

-- When Chalkpad ended a session, how long it had lived (no user kept).
CREATE TABLE IF NOT EXISTS portal_session_ends (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  linked_at  DATETIME(3) NULL,
  last_ok_at DATETIME(3) NULL,
  ended_at   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
);

-- A roll-number sign-in in progress (between the password and the OTP, and
-- then "new account or existing one?"). id is the SHA-256 of the ticket
-- the browser holds; data is sealed like portal_links.session_data.
CREATE TABLE IF NOT EXISTS portal_signins (
  id         CHAR(64)     NOT NULL,
  roll_no    VARCHAR(30)  NOT NULL,
  state      ENUM('otp', 'verified') NOT NULL,
  data       TEXT         NOT NULL,
  attempts   TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_signins_created (created_at)
);

-- Feedback from inside the app (server/feedback.js): problems, ideas,
-- how it feels. Read and answered by the admins in Settings.
CREATE TABLE IF NOT EXISTS feedback (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NULL,
  kind       ENUM('problem', 'idea', 'other') NOT NULL DEFAULT 'other',
  mood       TINYINT UNSIGNED NULL,               -- 1 (bad) to 5 (love it)
  message    TEXT         NOT NULL,
  page       VARCHAR(120) NOT NULL DEFAULT '',    -- where they were
  device     VARCHAR(160) NOT NULL DEFAULT '',    -- e.g. "iPhone · Safari · 390×844"
  status     ENUM('new', 'seen', 'done') NOT NULL DEFAULT 'new',
  reply      TEXT         NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_feedback_user (user_id, created_at),
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
);
