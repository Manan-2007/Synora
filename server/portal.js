/* =========================================================
   College portal link — attendance that fills itself in.

   A student connects Synora to Chalkpad Pro once (roll number,
   password, the OTP the college emails). From then on the
   server reads their subject-wise attendance from the portal
   and writes it into Synora's own attendance rows, so nobody
   presses + / − or answers "Did you attend?" again.

     connect     roll no + password → the portal emails an OTP
     verify      the OTP → session stored, portal subjects read
     map         which Synora subject each portal subject is
                 (or a new one, or "don't track")
     sync        read the portal now (also every ~2 hours from
                 /api/push/tick, 7 am – 8 pm India time): subject
                 attendance, the class-by-class register, the
                 semester list (a new semester is picked up by itself)
                 and, a few times a day, the grade card
     disconnect  forget the session; attendance turns manual again

   Kept per account (portal_links): the roll number, the portal
   session SEALED with AES-256-GCM (key from PORTAL_SECRET), the
   subject map and the last attendance read. Never the password.
   Rows the sync writes carry synced_at: the app shows them as
   coming from the portal and stops offering + / − for them.
   ========================================================= */

import crypto from "node:crypto";
import { pool, transaction } from "./db.js";
import {
  startSignIn, verifyOtp, fetchAttendance, listSessions, pickSession, fetchRegister, fetchGradeCard, PortalError,
  fetchStudent, fetchSubjectDetails, parseCourse,
} from "./chalkpad.js";
import { sendToUser, pushReady, once } from "./push.js";

export const portalReady = () => String(process.env.PORTAL_SECRET || "").length >= 16;
export { PortalError };

/* ---- Sealing: AES-256-GCM, "v1.<iv>.<tag>.<ciphertext>" in base64url ---- */

let sealKey = null;
const key = () => (sealKey ||= crypto.createHash("sha256").update("synora-portal:v1:" + process.env.PORTAL_SECRET).digest());

export function seal(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function unseal(text) {
  const [v, iv, tag, body] = String(text || "").split(".");
  if (v !== "v1" || !body) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8"));
  } catch {
    return null;   // another key (PORTAL_SECRET changed) or damaged: treated as no session
  }
}

/* ---- Small helpers ---- */

const uid = (prefix) => prefix + "-" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex").slice(0, 6);
const parseJSON = (v, fallback) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "object") return v;
  try { return JSON.parse(v); } catch { return fallback; }
};
const iso = (v) => (v ? v.replace(" ", "T") + "Z" : null);
const PENDING_MIN = 15;
const GRADES_EVERY_H = 6;
const todayIST = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10);
const SYNC_GAP_MIN = 120;
const PALETTE = ["sage", "teal", "sky", "indigo", "plum", "rose", "clay", "amber", "olive", "stone"];

/* Minutes until the next background sync: every 2 hours from 7 am to
   8 pm India time (when classes happen and get marked), then 8 am. */
export function minutesToNextSync(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60000);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  /* Spread out: during the day by up to 10 minutes, and the 8 am restart
     over 40, so everyone isn't due in the same minute. */
  if (minutes >= 7 * 60 && minutes < 20 * 60) return SYNC_GAP_MIN + Math.floor(Math.random() * 10);
  const toEight = (8 * 60 - minutes + 24 * 60) % (24 * 60);
  return toEight + Math.floor(Math.random() * 40);
}

async function getLink(conn, userId) {
  const [rows] = await conn.query("SELECT * FROM portal_links WHERE user_id = ?", [userId]);
  return rows[0] || null;
}

/* The last day each subject has attendance up to. Chalkpad's summary
   page gives a "TO" date, but it can lag far behind the register (it
   said 24 Sept for a subject marked through 1 Dec), so the newest class
   in the register wins whenever there is one. */
export function markedDates(subjects, register) {
  if (!register || typeof register !== "object") return subjects;
  return subjects.map((s) => {
    const list = register[s.code];
    if (!Array.isArray(list) || !list.length) return s;
    const last = list.reduce((m, c) => (c[0] > m ? c[0] : m), "");
    return last && (!s.to || last > s.to) ? { ...s, to: last } : s;
  });
}

/* What the app sees: never the session itself. */
export async function status(userId) {
  const row = await getLink(pool, userId);
  if (!row) return { ready: portalReady(), link: null };
  const pendingFresh = row.pending_data && row.pending_at &&
    Date.now() - new Date(iso(row.pending_at)).getTime() < PENDING_MIN * 60000;
  const subjects = markedDates(parseJSON(row.snapshot, []), parseJSON(row.register, null));
  let suggestions = null;
  if (row.state === "active" && !row.mapped) {
    const [mine] = await pool.query("SELECT id, name FROM subjects WHERE user_id = ? ORDER BY position", [userId]);
    suggestions = suggestMap(subjects, mine);
  }
  return {
    ready: portalReady(),
    link: {
      portal: "chalkpad",
      state: row.state,
      rollNo: row.roll_no,
      mapped: !!row.mapped,
      waitingForOtp: !!pendingFresh,
      linkedAt: iso(row.linked_at),
      lastSyncAt: iso(row.last_sync_at),
      lastOkAt: iso(row.last_ok_at),
      lastError: row.last_error,
      nextSyncAt: iso(row.next_sync_at),
      map: parseJSON(row.subject_map, {}),
      subjects,
      suggestions,
      sessionName: row.session_name || null,
      hasRegister: !!row.register,
      hasGrades: !!row.grade_card,
      student: publicStudent(parseJSON(row.student, null), parseJSON(row.subject_map, {})),
    },
  };
}

/* ---- Connecting ---- */

export const ROLL_RE = /^[A-Za-z0-9]{4,20}$/;

/* A roll number belongs to one Synora account: the one that signs in with
   it (server/rollAuth.js). Linking it from another account is refused. */
async function rollOwner(rollNo) {
  const [[row]] = await pool.query("SELECT id FROM users WHERE roll_no = ?", [rollNo]);
  return row ? row.id : null;
}

/* Make `rollNo` this account's sign-in. `keyHash` (bcrypt of the key the
   browser derives from the portal password) lets the next roll-number
   sign-in skip the OTP; an account whose username IS the roll number
   keeps its Synora password equal to the portal one. */
export async function claimRoll(userId, rollNo, keyHash) {
  try {
    await pool.query(
      `UPDATE users SET roll_no = ?, portal_key_hash = COALESCE(?, portal_key_hash),
         password_hash = IF(? IS NOT NULL AND username = ?, ?, password_hash) WHERE id = ?`,
      [rollNo, keyHash, keyHash, rollNo, keyHash, userId]);
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") throw new PortalError("roll-taken");
    throw err;
  }
}

/* At most 5 Chalkpad sign-ins per roll number every 15 minutes, counted in
   the database so every serverless instance shares it: a wrong password
   typed over and over never hammers the portal (or locks the student out). */
const ATTEMPTS = 5, ATTEMPT_MIN = 15;
export async function guardRoll(rollNo) {
  const [[{ n }]] = await pool.query(
    "SELECT COUNT(*) AS n FROM portal_attempts WHERE roll_no = ? AND at >= NOW(3) - INTERVAL ? MINUTE", [rollNo, ATTEMPT_MIN]);
  if (n >= ATTEMPTS) throw new PortalError("too-many-tries");
  await pool.query("INSERT INTO portal_attempts (roll_no) VALUES (?)", [rollNo]);
  if (Math.random() < 0.05) await pool.query("DELETE FROM portal_attempts WHERE at < NOW(3) - INTERVAL 1 DAY");
}

/* The device id of this student's last portal session, if Synora has one. */
export async function knownDevice(rollNo) {
  const [rows] = await pool.query(
    "SELECT l.session_data FROM portal_links l JOIN users u ON u.id = l.user_id WHERE u.roll_no = ? OR l.roll_no = ? LIMIT 1",
    [rollNo, rollNo]);
  const s = rows[0] && unseal(rows[0].session_data);
  return (s && s.deviceUUID) || null;
}

/* Step 1: roll number + password. Usually the portal answers "OTP sent". */
export async function connect(userId, rollNo, password, keyHash = null) {
  rollNo = String(rollNo || "").trim();
  if (!ROLL_RE.test(rollNo) || !password || String(password).length > 100) throw new PortalError("invalid");
  const owner = await rollOwner(rollNo);
  if (owner && owner !== userId) throw new PortalError("roll-taken");
  await guardRoll(rollNo);
  const result = await startSignIn(rollNo, String(password), undefined, await knownDevice(rollNo));
  if (!result.otp) {
    await claimRoll(userId, rollNo, keyHash);
    return finishLink(userId, rollNo, result.session);
  }
  await pool.query(
    `INSERT INTO portal_links (user_id, roll_no, state, pending_data, pending_at) VALUES (?, ?, 'pending', ?, NOW(3))
     ON DUPLICATE KEY UPDATE pending_data = VALUES(pending_data), pending_at = VALUES(pending_at)`,
    [userId, rollNo, seal({ ...result.pending, rollNo, keyHash })],
  );
  return { otp: true, hint: result.hint };
}

/* Step 2: the OTP. */
export async function verify(userId, otp) {
  if (!/^\d{3,8}$/.test(String(otp || "").trim())) throw new PortalError("wrong-otp");
  const row = await getLink(pool, userId);
  const pending = row && unseal(row.pending_data);
  if (!pending) throw new PortalError("otp-expired");
  const session = await verifyOtp(pending, otp);
  await claimRoll(userId, pending.rollNo, pending.keyHash || null);
  return finishLink(userId, pending.rollNo, session);
}

/* After a roll-number sign-in: link the portal with the session that
   sign-in just made, so one sign-in sets up syncing too. An account with
   no subjects yet takes the portal's as they are (nothing to match).
   Never fails the sign-in: a portal hiccup only leaves syncing unlinked. */
export async function linkAfterSignIn(userId, rollNo, session) {
  try {
    const r = await finishLink(userId, rollNo, session);
    if (!r.needsMap) return { linked: true, needsMap: false };
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM subjects WHERE user_id = ?", [userId]);
    if (n > 0) return { linked: true, needsMap: true };
    await saveMap(userId, r.suggestions);
    return { linked: true, needsMap: false, created: r.subjects.map((x) => x.name) };
  } catch (err) {
    console.error("Linking after a roll sign-in failed:", err.code || err.name, err.message);
    return { linked: false, error: err instanceof PortalError ? err.code : "unexpected" };
  }
}

/* Signed in: read the attendance once, store the session. A new roll
   number (a different student) starts the subject map from scratch; the
   same one (reconnecting after the session ran out) keeps it and syncs. */
async function finishLink(userId, rollNo, session) {
  const got = await pull(session, { grades: true, student: true });
  const { subjects } = got;
  const row = await getLink(pool, userId);
  const student = mergeStudent(row ? parseJSON(row.student, null) : null, got.student);
  /* Same student, same semester: keep the subject matches. */
  const previousSessionId = row && unseal(row.session_data)?.sessionId;
  const sameSemester = previousSessionId && got.session.sessionId
    ? previousSessionId === got.session.sessionId
    : !row?.session_name || !got.sessionName || row.session_name === got.sessionName;
  const sameStudent = row && row.roll_no.toLowerCase() === rollNo.toLowerCase() && row.mapped &&
    sameSemester;
  await pool.query(
    `INSERT INTO portal_links (user_id, roll_no, state, session_data, pending_data, pending_at, subject_map, mapped,
       snapshot, session_name, register, grade_card, grades_checked_at, student,
       linked_at, last_sync_at, last_ok_at, last_error, next_sync_at)
     VALUES (?, ?, 'active', ?, NULL, NULL, ?, ?, ?, ?, ?, ?, NOW(3), ?, NOW(3), NOW(3), NOW(3), NULL, NOW(3) + INTERVAL ? MINUTE)
     ON DUPLICATE KEY UPDATE roll_no = VALUES(roll_no), state = 'active', session_data = VALUES(session_data),
       pending_data = NULL, pending_at = NULL, subject_map = VALUES(subject_map), mapped = VALUES(mapped),
       snapshot = VALUES(snapshot), session_name = VALUES(session_name), register = VALUES(register),
       grade_card = VALUES(grade_card), grades_checked_at = NOW(3), student = VALUES(student), linked_at = NOW(3), last_sync_at = NOW(3),
       last_ok_at = NOW(3), last_error = NULL, next_sync_at = VALUES(next_sync_at)`,
    [userId, rollNo, seal(got.session), JSON.stringify(sameStudent ? parseJSON(row.subject_map, {}) : {}),
      !!sameStudent, JSON.stringify(subjects), got.sessionName || (sameStudent ? row.session_name : null),
      got.register ? JSON.stringify(got.register) : null, got.gradeCard ? JSON.stringify(got.gradeCard) : null,
      student ? JSON.stringify(student) : null, minutesToNextSync()],
  );
  if (sameStudent) {
    const result = await transaction((conn) => writeAttendance(conn, userId, subjects, parseJSON(row.subject_map, {}), true));
    const map = await applyStudent(userId, student, result.map, true);
    await pool.query("UPDATE portal_links SET subject_map = ? WHERE user_id = ?", [JSON.stringify(map), userId]);
    return { linked: true, needsMap: false, changes: result.changes };
  }
  await applyStudent(userId, student, {}, false);
  const [mine] = await pool.query("SELECT id, name FROM subjects WHERE user_id = ? ORDER BY position", [userId]);
  return { linked: true, needsMap: true, subjects, suggestions: suggestMap(subjects, mine) };
}

/* ---- Matching portal subjects to the student's own ----
   "Database Management System" ↔ "DBMS", "Object Oriented Programming"
   ↔ "OOPS", "Front End Engineering-II" ↔ "FEE II". A guess only: the
   app shows it for the student to confirm. */

const STOP = new Set(["and", "of", "in", "the", "for", "to", "with", "using", "a", "an", "&"]);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const ROMAN = /^(i|ii|iii|iv|v|vi|1|2|3|4|5|6)$/;

function words(name) {
  return String(name || "").toLowerCase().replace(/[-–/]/g, " ").split(/[^a-z0-9&]+/).filter(Boolean);
}

/* Short forms of a long name: its initials (with or without small words),
   "database" as "db", and a trailing level kept whole (II, 2). */
function shortForms(name) {
  const w = words(name);
  const level = w.length > 1 && ROMAN.test(w[w.length - 1]) ? w.pop() : "";
  const forms = new Set();
  for (const keepSmall of [false, true]) {
    const ws = keepSmall ? w : w.filter((x) => !STOP.has(x));
    if (!ws.length) continue;
    const plainInitials = ws.map((x) => x[0]).join("");
    const dbInitials = ws.map((x) => (x === "database" ? "db" : x[0])).join("");
    for (const f of [plainInitials, dbInitials]) {
      forms.add(f + level);
      forms.add(f + "s" + level);   // OOP → OOPS, DBMS stays
    }
  }
  return forms;
}

/* "Front End Engineering-II" → 2, "FEE 3" → 3, "DBMS" → null */
const LEVELS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
function levelOf(name) {
  const w = words(name);
  const last = w.length > 1 ? w[w.length - 1] : "";
  return ROMAN.test(last) ? (LEVELS[last] || Number(last)) : null;
}

function score(portalName, mineName) {
  const a = norm(portalName), b = norm(mineName);
  if (!a || !b) return 0;
  /* Part II is never part III, however alike the rest of the name. */
  const la = levelOf(portalName), lb = levelOf(mineName);
  if (la !== null && lb !== null && la !== lb) return 0;
  if (a === b) return 100;
  if (shortForms(portalName).has(b) || shortForms(mineName).has(a)) return 90;
  if (b.length >= 4 && a.includes(b)) return 70;
  if (a.length >= 4 && b.includes(a)) return 70;
  const wa = new Set(words(portalName).filter((x) => !STOP.has(x)));
  const wb = new Set(words(mineName).filter((x) => !STOP.has(x)));
  const shared = [...wa].filter((x) => wb.has(x)).length;
  const overlap = shared / Math.max(1, Math.min(wa.size, wb.size));
  return overlap >= 0.6 ? 60 : 0;
}

export function suggestMap(portalSubjects, mine) {
  const pairs = [];
  for (const p of portalSubjects) for (const m of mine) {
    const s = score(p.name, m.name);
    if (s >= 60) pairs.push({ code: p.code, id: m.id, s });
  }
  pairs.sort((x, y) => y.s - x.s);
  const map = {}, used = new Set();
  for (const { code, id } of pairs) {
    if (map[code] || used.has(id)) continue;
    map[code] = id;
    used.add(id);
  }
  for (const p of portalSubjects) if (!map[p.code]) map[p.code] = "new";
  return map;
}

/* Step 3: the student's answer — { code: subjectId | "new" | "skip" }. */
export async function saveMap(userId, answer) {
  const row = await getLink(pool, userId);
  if (!row || row.state !== "active") throw new PortalError("not-linked");
  const subjects = parseJSON(row.snapshot, []);
  const map = {};
  await transaction(async (conn) => {
    const [mine] = await conn.query("SELECT id FROM subjects WHERE user_id = ?", [userId]);
    const ids = new Set(mine.map((s) => s.id));
    const taken = new Set();
    for (const p of subjects) {
      const choice = answer && answer[p.code];
      if (choice === "skip") map[p.code] = "skip";
      else if (typeof choice === "string" && ids.has(choice) && !taken.has(choice)) {
        map[p.code] = choice;
        taken.add(choice);
      }
      /* anything else ("new", missing) → created by writeAttendance */
    }
    /* A subject chosen for syncing records attendance; one that no longer
       is (the map was changed) goes back to hand-kept counts. */
    if (taken.size) await conn.query("UPDATE subjects SET track_attendance = TRUE WHERE user_id = ? AND id IN (?)", [userId, [...taken]]);
    await conn.query(
      `UPDATE attendance SET synced_at = NULL WHERE user_id = ? AND synced_at IS NOT NULL${taken.size ? " AND subject_id NOT IN (?)" : ""}`,
      taken.size ? [userId, [...taken]] : [userId]);
    const result = await writeAttendance(conn, userId, subjects, map, true);
    Object.assign(map, result.map);
    await conn.query("UPDATE portal_links SET subject_map = ?, mapped = TRUE WHERE user_id = ?", [JSON.stringify(map), userId]);
  });
  /* Then the rest of the semester's subjects, with their credits. */
  const full = await applyStudent(userId, parseJSON(row.student, null), map, true);
  if (JSON.stringify(full) !== JSON.stringify(map)) {
    await pool.query("UPDATE portal_links SET subject_map = ? WHERE user_id = ?", [JSON.stringify(full), userId]);
  }
  return { map: full };
}

/* ---- Writing the portal's counts into Synora ----
   For each portal subject, the mapped subject's attendance row becomes
   exactly the portal's numbers. A portal subject with no entry in the map
   (one that appeared later, e.g. a new semester) becomes a new subject
   when `create` is set; one whose Synora subject was deleted turns into
   "skip" so it doesn't come back. Returns the map and what changed. */
async function writeAttendance(conn, userId, portalSubjects, mapIn, create) {
  const map = { ...mapIn };
  const [mine] = await conn.query("SELECT id, name, color, position FROM subjects WHERE user_id = ?", [userId]);
  const byId = new Map(mine.map((s) => [s.id, s]));
  const [rows] = await conn.query("SELECT * FROM attendance WHERE user_id = ?", [userId]);
  const rowOf = new Map(rows.map((r) => [r.subject_id, r]));
  let subjectPos = mine.reduce((m, s) => Math.max(m, s.position), -1);
  let rowPos = rows.reduce((m, r) => Math.max(m, r.position), -1);
  const usedColors = new Set(mine.map((s) => s.color).filter(Boolean));
  const changes = [], created = [];
  const names = {};   // portal code → the Synora subject's name

  for (const p of portalSubjects) {
    let subjectId = map[p.code];
    if (subjectId === "skip") continue;
    if (subjectId && !byId.has(subjectId)) { map[p.code] = "skip"; continue; }
    if (!subjectId) {
      if (!create) continue;
      subjectId = uid("sub");
      const color = PALETTE.find((c) => !usedColors.has(c)) || PALETTE[(subjectPos + 1) % PALETTE.length];
      usedColors.add(color);
      await conn.query(
        "INSERT INTO subjects (user_id, id, name, credits, track_attendance, color, position) VALUES (?, ?, ?, 0, TRUE, ?, ?)",
        [userId, subjectId, p.name.slice(0, 100), color, ++subjectPos]);
      byId.set(subjectId, { id: subjectId, name: p.name });
      map[p.code] = subjectId;
      created.push(p.name);
    }

    names[p.code] = byId.get(subjectId).name;
    const total = Math.max(0, p.held | 0);
    const attended = Math.min(Math.max(0, p.attended | 0), total);
    const dl = Math.min(Math.max(0, p.dl | 0), total - attended);
    const ml = Math.min(Math.max(0, p.ml | 0), total - attended - dl);
    const old = rowOf.get(subjectId);
    if (old) {
      await conn.query("UPDATE attendance SET total = ?, attended = ?, dl = ?, ml = ?, synced_at = NOW(3) WHERE user_id = ? AND id = ?",
        [total, attended, dl, ml, userId, old.id]);
    } else {
      await conn.query(
        "INSERT INTO attendance (user_id, id, subject_id, total, attended, dl, ml, synced_at, position) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3), ?)",
        [userId, uid("att"), subjectId, total, attended, dl, ml, ++rowPos]);
      /* Its first attendance: a subject made from the subject list (no
         classes yet, so attendance off) starts showing on Attendance. */
      await conn.query("UPDATE subjects SET track_attendance = TRUE WHERE user_id = ? AND id = ?", [userId, subjectId]);
    }
    /* Only rows that were already synced count as news: the first sync
       replaces hand-kept counts and isn't "you attended 80 classes". */
    if (old && old.synced_at) {
      const held = total - old.total;
      const present = (attended + dl + ml) - (old.attended + old.dl + old.ml);
      if (held || present) {
        changes.push({ name: byId.get(subjectId).name, held, present, absent: held - present,
          pct: total ? ((attended + dl + ml) / total) * 100 : 0,
          subjectId, total, counted: attended + dl + ml, oldTotal: old.total, oldCounted: old.attended + old.dl + old.ml });
      }
    }
  }
  return { map, changes, created, names };
}

/* ---- Syncing ---- */

/* Everything one sync reads. Attendance must work (it also proves the
   session is alive); the semester list, register and grade card are
   best effort: a failure there never stops attendance updating.
   When a newer semester has started, attendance is read for it and
   `rolled` says so. */
async function pull(session, { grades = false, student = false } = {}) {
  let { subjects, session: fresh } = await fetchAttendance(session);
  let sessionName = null, rolled = null;
  try {
    const list = await listSessions(fresh);
    const current = list.find((x) => x.id === fresh.sessionId);
    const now = pickSession(list, todayIST());
    sessionName = current ? current.name : null;
    if (now && current && now.id !== current.id && now.start > current.start) {
      const next = await fetchAttendance(fresh, now.id);
      fresh = { ...next.session, sessionId: now.id };
      subjects = next.subjects;
      rolled = { from: current.name, to: now.name };
      sessionName = now.name;
    }
  } catch { /* The attendance already fetched for the saved semester is valid. */ }
  let register = null, gradeCard = null, who = null;
  try { register = await fetchRegister(fresh); } catch { /* the calendar just isn't refreshed this time */ }
  if (grades) {
    try { gradeCard = await fetchGradeCard(fresh); } catch { /* tried again next time */ }
  }
  /* Who the student is and this semester's subject list: on linking, with
     the grade card (every few hours) and when a new semester starts. */
  if (student || grades || rolled) {
    const [a, b] = await Promise.all([
      fetchStudent(fresh).catch(() => null),
      fetchSubjectDetails(fresh).catch(() => null),
    ]);
    if (a || b) who = studentInfo(a, b, session.profile);
  }
  return { subjects, session: fresh, sessionName, rolled, register, gradeCard, student: who };
}

/* ---- The student, as Chalkpad has them ----
   Kept in portal_links.student: the course line and what it says (any
   stream: "2024-BBA-5 SEM" works as well as "2025-BE-CSE-AI&ML-3 SEM"),
   the semester, and the semester's subjects with their credits. Nothing
   personal beyond the name and roll number the account already has. */
function studentInfo(who, details, login) {
  const course = (who && who.course) || (login && login.course) || "";
  const c = parseCourse(course);
  return {
    name: (login && login.name) || (who && who.name) || "",
    rollNo: (who && who.rollNo) || "",
    course: course.replace(/^\(|\)$/g, "").trim(),
    program: c.program, degree: c.degree, branch: c.branch, batch: c.batch,
    semester: (details && details.semester) || c.semester,
    group: details ? mainGroup(details.subjects) : "",
    subjects: details ? details.subjects : null,
    checkedAt: new Date().toISOString(),
  };
}

/* A newer read fills in; what it couldn't read stays as it was. */
function mergeStudent(old, fresh) {
  if (!fresh) return old;
  if (!old) return fresh;
  const out = { ...old };
  for (const [k, v] of Object.entries(fresh)) if (v !== null && v !== "") out[k] = v;
  return out;
}

/* The student's own group: the one most of the subjects share, without
   Chalkpad's type letter ("U25AIML-G3", "P25AIML-G3" → "25AIML-G3"). */
export function mainGroup(subjects) {
  const count = {};
  for (const s of subjects || []) {
    if (!s.group || s.optional) continue;
    const g = s.group.replace(/^[A-Z](?=\d)/, "");
    count[g] = (count[g] || 0) + 1;
  }
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || "";
}

function publicStudent(student, map) {
  if (!student) return null;
  const { name, rollNo, course, program, degree, branch, batch, semester, group, checkedAt } = student;
  return {
    name, rollNo, course, program, degree, branch, batch, semester, group, checkedAt,
    subjects: Array.isArray(student.subjects)
      ? student.subjects.map((s) => ({ ...s, subjectId: map[s.code] && map[s.code] !== "skip" ? map[s.code] : null }))
      : null,
  };
}

/* What Chalkpad says goes into Synora: the program and semester on the
   profile, every subject's credits, and (once the subjects are matched)
   the semester's subjects that have no attendance yet, as subjects of
   their own with attendance off. A subject the student deleted
   ("skip") stays deleted; credits someone typed in are kept.
   → the subject map, with any new subjects in it. */
export async function applyStudent(userId, student, mapIn, mapped) {
  const map = { ...mapIn };
  if (!student) return map;
  await pool.query("INSERT IGNORE INTO profiles (user_id) VALUES (?)", [userId]);
  const sets = [], values = [];
  if (student.program) { sets.push("program = ?"); values.push(student.program.slice(0, 120)); }
  if (student.semester) { sets.push("semester = ?"); values.push(String(student.semester).slice(0, 20)); }
  if (sets.length) await pool.query(`UPDATE profiles SET ${sets.join(", ")} WHERE user_id = ?`, [...values, userId]);
  if (!mapped || !Array.isArray(student.subjects) || !student.subjects.length) return map;

  await transaction(async (conn) => {
    const [mine] = await conn.query("SELECT id, name, credits, color, position FROM subjects WHERE user_id = ?", [userId]);
    const byId = new Map(mine.map((s) => [s.id, s]));
    const setCredits = async (id, credits) => {
      const s = byId.get(id);
      if (s && credits && !(Number(s.credits) > 0)) {
        await conn.query("UPDATE subjects SET credits = ? WHERE user_id = ? AND id = ?", [credits, userId, id]);
        s.credits = credits;
      }
    };
    for (const p of student.subjects) {
      const id = map[p.code];
      if (id && id !== "skip") await setCredits(id, p.credits);
    }
    /* Registered for, credited, not optional, but no attendance yet. */
    const missing = student.subjects.filter((p) => !map[p.code] && !p.optional && p.credits);
    if (!missing.length) return;
    const taken = new Set(Object.values(map));
    const guess = suggestMap(missing, mine.filter((s) => !taken.has(s.id)));
    let pos = mine.reduce((m, s) => Math.max(m, s.position), -1);
    const used = new Set(mine.map((s) => s.color).filter(Boolean));
    for (const p of missing) {
      const match = guess[p.code];
      if (match && match !== "new" && !taken.has(match)) {
        map[p.code] = match;
        taken.add(match);
        await setCredits(match, p.credits);
        continue;
      }
      const id = uid("sub");
      const color = PALETTE.find((c) => !used.has(c)) || PALETTE[(pos + 1) % PALETTE.length];
      used.add(color);
      await conn.query(
        "INSERT INTO subjects (user_id, id, name, credits, track_attendance, color, position) VALUES (?, ?, ?, ?, FALSE, ?, ?)",
        [userId, id, p.name.slice(0, 100), p.credits, color, ++pos]);
      map[p.code] = id;
      taken.add(id);
    }
  });
  return map;
}

/* The student's photo on Chalkpad, for "use my Chalkpad photo". Read when
   asked (the link isn't kept) and only from the college's S3 bucket.
   → { photo: "data:image/jpeg;base64,…" } */
export async function photo(userId) {
  const row = await getLink(pool, userId);
  if (!row || row.state !== "active") throw new PortalError("not-linked");
  const session = unseal(row.session_data);
  if (!session) throw new PortalError("expired");
  const who = await fetchStudent(session);
  if (!who.photo) throw new PortalError("no-photo");
  let r;
  try { r = await fetch(who.photo, { redirect: "error", signal: AbortSignal.timeout(10000) }); } catch { throw new PortalError("no-photo"); }
  const type = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) throw new PortalError("no-photo");
  const bytes = Buffer.from(await r.arrayBuffer());
  if (!bytes.length || bytes.length > 3 * 1024 * 1024) throw new PortalError("no-photo");
  return { photo: "data:" + type + ";base64," + bytes.toString("base64") };
}

/* "DBMS: 2 present · Java: 1 absent → 79.7%" — from the counts alone. */
export function describeChanges(changes) {
  return changes.map((c) => {
    const parts = [];
    if (c.present > 0) parts.push(c.present + " present");
    if (c.absent > 0) parts.push(c.absent + " absent");
    if (c.present < 0 || c.absent < 0) parts.push("corrected");
    return c.name + ": " + parts.join(", ") + " → " + c.pct.toFixed(1) + "%";
  }).join(" · ");
}

/* Classes that are new or changed in the register since the last sync,
   grouped by subject, day and mark: [{ code, name, date, from, to, n }].
   A subject the old register didn't have yet brings no news (it would be
   its whole history). */
export function registerChanges(oldReg, newReg, map, names) {
  if (!oldReg || !newReg) return [];
  const groups = new Map();
  for (const [code, list] of Object.entries(newReg)) {
    const target = map[code];
    if (!target || target === "skip" || !oldReg[code]) continue;
    const was = new Map(oldReg[code].map(([d, p, m]) => [d + "|" + p, m]));
    for (const [d, p, m] of list) {
      const before = was.get(d + "|" + p) || null;
      if (before === m) continue;
      const key = [code, d, before || "", m].join("|");
      const g = groups.get(key) || { code, name: names[code] || code, date: d, from: before, to: m, n: 0 };
      g.n++;
      groups.set(key, g);
    }
  }
  return [...groups.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

const MARK = { P: "present", A: "absent", DL: "duty leave", ML: "medical leave" };
export const dayLabel = (d) => new Date(d + "T00:00:00+05:30").toLocaleDateString("en-GB",
  { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/* "DBMS · Mon 1 Dec: present ×2 → 81.8% · Java · Tue 10 Nov: absent → duty leave" */
export function describeDays(days, changes, max = 4) {
  const pct = Object.fromEntries((changes || []).map((c) => [c.name, c.pct]));
  const lastOf = {};
  days.forEach((g, i) => { lastOf[g.name] = i; });
  const lines = days.map((g, i) => {
    const what = g.from ? MARK[g.from] + " → " + MARK[g.to] : MARK[g.to] + (g.n > 1 ? " ×" + g.n : "");
    const tail = lastOf[g.name] === i && pct[g.name] !== undefined ? " → " + pct[g.name].toFixed(1) + "%" : "";
    return g.name + " · " + dayLabel(g.date) + ": " + what + tail;
  });
  return lines.length > max ? lines.slice(0, max).join(" · ") + " · and " + (lines.length - max) + " more" : lines.join(" · ");
}

/* Grade-card rows that have a grade now and didn't (or had another) before. */
function newResults(oldCard, newCard) {
  if (!oldCard || !newCard) return [];
  const had = new Set(oldCard.flatMap((s) => s.subjects).filter((r) => r.grade).map((r) => r.code + "|" + r.grade));
  return newCard.flatMap((s) => s.subjects).filter((r) => r.grade && !had.has(r.code + "|" + r.grade));
}

async function addNotification(userId, title, body, key) {
  const [[{ n }]] = await pool.query("SELECT COALESCE(MAX(position), -1) + 1 AS n FROM notifications WHERE user_id = ?", [userId]);
  await pool.query(
    `INSERT INTO notifications (user_id, id, notif_key, type, title, body, created_at, is_read, is_seen, position)
     VALUES (?, ?, ?, 'info', ?, ?, NOW(3), FALSE, FALSE, ?)`,
    [userId, uid("ntf"), key, title.slice(0, 255), body, n]);
}

/* In the bell, and as a push when Synora is closed. */
export async function tell(userId, note) {
  await addNotification(userId, note.title, note.body, note.key);
  if (pushReady()) await sendToUser(userId, { title: note.title, body: note.body, tag: note.tag, url: note.url });
}

/* ---- Low-attendance warnings ----
   After a sync that brought new classes, per subject:
     • it just fell under the target          → say so, and what gets it back
     • it's under and another absence came in → a reminder, at most weekly
     • one more absence would put it under    → a heads-up, once per class count
   The target is the student's own (Settings), 75% by default. */
const recoverIn = (counted, total, goal) => Math.max(0, Math.ceil((goal * total - counted) / (1 - goal)));

export async function attendanceAlerts(userId, changes) {
  const fresh = changes.filter((c) => c.held > 0 && c.total > 0);
  if (!fresh.length) return [];
  const [[p]] = await pool.query("SELECT target_attendance AS t FROM profiles WHERE user_id = ?", [userId]);
  const target = (p && p.t) || 75, goal = target / 100;
  const week = (() => { const d = new Date(Date.now() + 330 * 60000); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const alerts = [];
  for (const c of fresh) {
    const now = c.counted / c.total;
    const was = c.oldTotal ? c.oldCounted / c.oldTotal : 1;
    const pct = (now * 100).toFixed(1) + "%";
    if (now < goal) {
      const n = recoverIn(c.counted, c.total, goal);
      const getBack = "Attend the next " + n + (n === 1 ? " class" : " classes") + " to get back to " + target + "%.";
      if (was >= goal && await once(userId, "att-under:" + c.subjectId + ":" + c.total)) {
        alerts.push({ title: c.name + " is under " + target + "%", body: c.name + " dropped to " + pct + ". " + getBack,
          tag: "att-risk-" + c.subjectId, url: "/attendance", key: "att-under:" + c.subjectId + ":" + c.total });
      } else if (was < goal && c.absent > 0 && await once(userId, "att-still:" + c.subjectId + ":" + week)) {
        alerts.push({ title: c.name + " is still under " + target + "%", body: c.name + " is at " + pct + " after another absence. " + getBack,
          tag: "att-risk-" + c.subjectId, url: "/attendance", key: "att-still:" + c.subjectId + ":" + c.total });
      }
      continue;
    }
    const edge = c.counted / (c.total + 1) < goal;
    const wasEdge = c.oldTotal ? c.oldCounted / (c.oldTotal + 1) < goal && was >= goal : false;
    if (edge && !wasEdge && await once(userId, "att-edge:" + c.subjectId + ":" + c.total)) {
      alerts.push({ title: c.name + ": no more skips", body: c.name + " is at " + pct + ". One more absence takes it under " + target + "%.",
        tag: "att-risk-" + c.subjectId, url: "/attendance", key: "att-edge:" + c.subjectId + ":" + c.total });
    }
  }
  return alerts;
}

/* Read the portal for one account and apply it. `background` (the
   scheduler) tells the student what changed; a manual sync returns it
   for the app to show instead. */
export async function syncUser(userId, { background = false } = {}) {
  const row = await getLink(pool, userId);
  if (!row || row.state !== "active") return { error: row ? row.state : "not-linked" };
  const session = unseal(row.session_data);
  if (!session) {
    await pool.query("UPDATE portal_links SET state = 'expired', last_error = 'session-unreadable' WHERE user_id = ?", [userId]);
    return { error: "expired" };
  }

  const gradesDue = !row.grades_checked_at ||
    Date.now() - new Date(iso(row.grades_checked_at)).getTime() > GRADES_EVERY_H * 3600000;
  let got;
  try {
    got = await pull(session, { grades: gradesDue, student: !row.student || !background });
  } catch (err) {
    const code = err instanceof PortalError ? err.code : "unexpected";
    if (code === "expired") {
      await pool.query("INSERT INTO portal_session_ends (linked_at, last_ok_at) SELECT linked_at, last_ok_at FROM portal_links WHERE user_id = ?", [userId]);
      await pool.query("UPDATE portal_links SET state = 'expired', last_sync_at = NOW(3), last_error = 'expired' WHERE user_id = ?", [userId]);
      if (background) {
        const body = "The college portal ended Synora's session. Reconnect (your Chalkpad password) to keep attendance updating.";
        await addNotification(userId, "Reconnect Chalkpad", body, "portal-expired:" + Date.now());
        if (pushReady() && await once(userId, "portal-expired:" + String(row.linked_at || "").slice(0, 19))) {
          await sendToUser(userId, { title: "Reconnect Chalkpad", body, tag: "portal-expired", url: "/attendance?reconnect=1" });
        }
      }
      return { error: "expired" };
    }
    /* Anything else (portal down, blocked, a page that changed) keeps the
       link as it is and tries again later: no "reconnect" for the student. */
    console.error("Portal sync failed:", code, err.message);
    await pool.query(
      "UPDATE portal_links SET last_sync_at = NOW(3), last_error = ?, next_sync_at = NOW(3) + INTERVAL 30 MINUTE WHERE user_id = ?",
      [code, userId]);
    return { error: code, ...(code === "unexpected" && err instanceof PortalError ? { message: err.message } : {}) };
  }

  const notes = [];
  let map = parseJSON(row.subject_map, {});
  let mapped = !!row.mapped;

  /* A new semester: last semester's counts stay as they ended (kept by
     hand from now on) and the new subjects wait to be matched. */
  if (got.rolled) {
    map = {};
    mapped = false;
    await pool.query("UPDATE attendance SET synced_at = NULL WHERE user_id = ?", [userId]);
    notes.push({
      title: "New semester on Chalkpad", tag: "portal-semester", url: "/settings#portal", key: "portal-semester:" + got.rolled.to,
      body: got.rolled.to + " has started. " + (got.subjects.length
        ? "Match its subjects in Settings to keep attendance filling itself in."
        : "Synora picks up its subjects once the college uploads attendance."),
    });
  } else if (!mapped && got.subjects.length && !parseJSON(row.snapshot, []).length) {
    notes.push({ title: "Your new subjects are on Chalkpad", tag: "portal-semester", url: "/settings#portal",
      key: "portal-subjects:" + (got.sessionName || ""), body: "Match them in Settings to start filling in attendance." });
  }

  const result = mapped
    ? await transaction((conn) => writeAttendance(conn, userId, got.subjects, map, true))
    : { map, changes: [], created: [], names: {} };
  const days = got.rolled ? [] : registerChanges(parseJSON(row.register, null), got.register, result.map, result.names);
  const results = newResults(parseJSON(row.grade_card, null), got.gradeCard);
  /* A new semester's subject list replaces the old one outright. */
  const student = got.rolled ? got.student : mergeStudent(parseJSON(row.student, null), got.student);
  result.map = await applyStudent(userId, student, result.map, mapped);

  await pool.query(
    `UPDATE portal_links SET session_data = ?, snapshot = ?, subject_map = ?, mapped = ?,
       session_name = COALESCE(?, session_name), register = ${got.rolled ? "?" : "COALESCE(?, register)"},
       grade_card = COALESCE(?, grade_card), grades_checked_at = ${got.gradeCard ? "NOW(3)" : "grades_checked_at"},
       student = ?, last_sync_at = NOW(3), last_ok_at = NOW(3), last_error = NULL, next_sync_at = NOW(3) + INTERVAL ? MINUTE
     WHERE user_id = ?`,
    [seal(got.session), JSON.stringify(got.subjects), JSON.stringify(result.map), mapped, got.sessionName,
      got.register ? JSON.stringify(got.register) : null, got.gradeCard ? JSON.stringify(got.gradeCard) : null,
      student ? JSON.stringify(student) : null, minutesToNextSync(), userId]);

  if (result.changes.length || result.created.length) {
    const body = [days.length ? describeDays(days, result.changes) : describeChanges(result.changes),
      result.created.length ? "New from Chalkpad: " + result.created.join(", ") : ""].filter(Boolean).join(" · ");
    notes.push({ title: "Attendance updated", body, tag: "portal-sync", url: "/attendance", key: "portal-sync:" + Date.now() });
  } else if (days.length) {
    /* Same totals, different marks: duty or medical leave approved for a missed class. */
    notes.push({ title: "Attendance corrected", body: describeDays(days, []), tag: "portal-sync", url: "/attendance",
      key: "portal-sync:" + Date.now() });
  }
  for (const alert of await attendanceAlerts(userId, result.changes)) notes.push(alert);
  if (results.length) {
    notes.push({
      title: "New results on Chalkpad", tag: "portal-grades", url: "/cgpa", key: "portal-grades:" + Date.now(),
      body: results.slice(0, 4).map((r) => r.name + ": " + r.grade).join(" · ") +
        (results.length > 4 ? " · and " + (results.length - 4) + " more" : "") + ". See your CGPA.",
    });
  }
  if (background) for (const note of notes) await tell(userId, note);

  return {
    ok: true, needsMap: !mapped, changes: result.changes, created: result.created,
    days: days.map((g) => ({ ...g, label: dayLabel(g.date) })), rolled: got.rolled, results,
    notes: notes.map(({ title, body }) => ({ title, body })),
  };
}

/* The class-by-class register for the calendar: { code: [[date, period, mark]] }. */
export async function register(userId) {
  const row = await getLink(pool, userId);
  if (!row || row.state === "pending") throw new PortalError("not-linked");
  return {
    register: parseJSON(row.register, null), map: parseJSON(row.subject_map, {}),
    sessionName: row.session_name || null, lastOkAt: iso(row.last_ok_at),
  };
}

/* The grade card for the CGPA import. `current` is the semester the
   attendance subjects belong to (its grades go on the current subjects);
   the rest are past semesters. Read from the portal now if no sync has
   fetched it yet. */
export async function grades(userId) {
  const row = await getLink(pool, userId);
  if (!row || row.state === "pending") throw new PortalError("not-linked");
  let card = parseJSON(row.grade_card, null);
  if (!card && row.state === "active") {
    const session = unseal(row.session_data);
    if (session) {
      card = await fetchGradeCard(session);
      await pool.query("UPDATE portal_links SET grade_card = ?, grades_checked_at = NOW(3) WHERE user_id = ?", [JSON.stringify(card), userId]);
    }
  }
  const codes = new Set(parseJSON(row.snapshot, []).map((s) => s.code));
  const current = (card || []).filter((s) => s.subjects.some((r) => codes.has(r.code))).map((s) => s.sem).pop() ?? null;
  return { semesters: card || [], current, map: parseJSON(row.subject_map, {}), checkedAt: iso(row.grades_checked_at) };
}

/* Called every minute by the scheduler: sync the accounts that are due,
   a few per call. Each is claimed first (next_sync_at pushed forward) so
   overlapping calls never sync the same account twice. */
export async function portalTick(limit = Number(process.env.PORTAL_TICK_LIMIT) || 12) {
  if (!portalReady()) return { skipped: "not-set-up" };
  const [due] = await pool.query(
    `SELECT user_id FROM portal_links WHERE state = 'active'
       AND (next_sync_at IS NULL OR next_sync_at <= NOW(3)) ORDER BY next_sync_at LIMIT ?`, [limit]);
  const out = { due: due.length, synced: 0, changed: 0, expired: 0, failed: 0, deferred: 0 };
  const queue = due.map((r) => r.user_id);
  const started = Date.now();
  let trouble = 0;   // the portal itself failing: stop early, try next minute
  /* Three at a time, and no new one after 40 s (the function may run 60). */
  async function worker() {
    while (queue.length) {
      if (Date.now() - started > 40000 || trouble >= 2) { out.deferred += queue.length; queue.length = 0; return; }
      const userId = queue.shift();
      const [claim] = await pool.query(
        `UPDATE portal_links SET next_sync_at = NOW(3) + INTERVAL 10 MINUTE
         WHERE user_id = ? AND state = 'active' AND (next_sync_at IS NULL OR next_sync_at <= NOW(3))`, [userId]);
      if (claim.affectedRows !== 1) continue;
      try {
        const r = await syncUser(userId, { background: true });
        if (r.ok) { out.synced++; if (r.changes.length || r.created.length) out.changed++; }
        else if (r.error === "expired") out.expired++;
        else { out.failed++; if (["portal-down", "unexpected", "blocked"].includes(r.error)) trouble++; }
      } catch (err) {
        out.failed++;
        console.error("Portal tick failed for one account:", err.code || err.name, err.message);
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

/* Forget the link. The attendance rows stay, as hand-kept counts again. */
export async function disconnect(userId) {
  await pool.query("DELETE FROM portal_links WHERE user_id = ?", [userId]);
  await pool.query("UPDATE attendance SET synced_at = NULL WHERE user_id = ?", [userId]);
}

/* ---- For the people running Synora (SYNORA_ADMINS) ----
   Is syncing healthy, and how long do Chalkpad sessions live? A session's
   life is linked_at → last_ok_at (it was still good then) … last_sync_at
   (when the portal turned it down). Counts only: never anyone's data. */
const hours = (m) => (m === null || m === undefined ? null : Math.round((Number(m) / 60) * 10) / 10);

export async function adminStats() {
  const one = async (sql) => (await pool.query(sql))[0][0];
  const accounts = await one(`SELECT COUNT(*) AS total, SUM(roll_no IS NOT NULL) AS roll,
      SUM(created_at >= NOW() - INTERVAL 7 DAY) AS new7d FROM users`);
  const [states] = await pool.query("SELECT state, COUNT(*) AS n FROM portal_links GROUP BY state");
  const health = await one(`SELECT
      SUM(state = 'active' AND last_ok_at >= NOW(3) - INTERVAL 14 HOUR) AS fresh,
      SUM(state = 'active' AND last_error IS NOT NULL) AS failing,
      SUM(state = 'active' AND next_sync_at <= NOW(3)) AS due,
      MAX(CASE WHEN state = 'active' THEN TIMESTAMPDIFF(MINUTE, linked_at, last_ok_at) END) AS longest_alive
    FROM portal_links`);
  const [ended] = await pool.query(`SELECT TIMESTAMPDIFF(MINUTE, linked_at, last_ok_at) AS lived,
      TIMESTAMPDIFF(MINUTE, linked_at, ended_at) AS ended_after
    FROM portal_session_ends WHERE linked_at IS NOT NULL ORDER BY lived`);
  const [errors] = await pool.query(`SELECT last_error AS error, COUNT(*) AS n FROM portal_links
    WHERE last_error IS NOT NULL GROUP BY last_error ORDER BY n DESC LIMIT 6`);
  const attempts = await one("SELECT COUNT(*) AS n FROM portal_attempts WHERE at >= NOW(3) - INTERVAL 1 HOUR");
  const lived = ended.map((r) => r.lived).filter((x) => x !== null);
  return {
    accounts: { total: Number(accounts.total) || 0, roll: Number(accounts.roll) || 0, new7d: Number(accounts.new7d) || 0 },
    links: Object.fromEntries(states.map((r) => [r.state, Number(r.n)])),
    health: { fresh: Number(health.fresh) || 0, failing: Number(health.failing) || 0, due: Number(health.due) || 0,
      longestAliveHours: hours(health.longest_alive) },
    sessions: {
      expired: ended.length,
      shortestHours: lived.length ? hours(lived[0]) : null,
      medianHours: lived.length ? hours(lived[Math.floor(lived.length / 2)]) : null,
      endedWithinHours: ended.length ? hours(Math.max(...ended.map((r) => r.ended_after || 0))) : null,
    },
    errors: errors.map((r) => ({ error: r.error, n: Number(r.n) })),
    signInsLastHour: Number(attempts.n) || 0,
    capacity: { perTick: Number(process.env.PORTAL_TICK_LIMIT) || 12, everyMinutes: SYNC_GAP_MIN },
  };
}
