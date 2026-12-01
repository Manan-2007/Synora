-- =========================================================
-- Synora: clear every old username account.
--
-- For the switch to roll-number sign-in: everyone starts again by
-- signing in with their Chalkpad roll number and password.
--
-- PERMANENT. Run it once, in MySQL Workbench, on the database the
-- live site uses, at the moment the roll-number version goes live
-- (not before: the old site would keep making username accounts).
--
--   1. Back up first: Server → Data Export → the synora schema →
--      "Export to Self-Contained File".
--   2. Open this file, check step 3's count, then run steps 4-5.
--
-- Kept: every account made by signing in with a roll number
-- (users.roll_no is set), the demo account (arsh2309) and its sample
-- data, and the landing page's contact messages.
-- =========================================================

-- 3. What will go.
SELECT COUNT(*) AS accounts_to_delete FROM users WHERE roll_no IS NULL AND username <> 'arsh2309';

-- 4. Everything that belongs to those accounts, children first (the
--    foreign keys cascade too; this doesn't rely on it), then the accounts.
START TRANSACTION;

DELETE FROM attendance        WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM timetable_classes WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM grades            WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM semester_grades   WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM semesters         WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM subjects          WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM tasks             WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM notes             WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM attachments       WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM achievements      WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM notifications     WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM focus_sessions    WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM push_subscriptions WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM push_sent         WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM portal_links      WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM password_resets   WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM profiles          WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM user_meta         WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM sessions          WHERE user_id IN (SELECT id FROM users WHERE roll_no IS NULL AND username <> 'arsh2309');
DELETE FROM users             WHERE roll_no IS NULL AND username <> 'arsh2309';
COMMIT;

-- 5. Check: only roll-number accounts and the demo account are left.
SELECT id, username, roll_no FROM users;
