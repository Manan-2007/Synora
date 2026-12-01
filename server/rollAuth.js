/* =========================================================
   Signing in with a college roll number.

   A Chitkara student's Synora account IS their roll number: the
   username is the roll number and the password is their Chalkpad
   password. Synora never keeps that password. The first time,
   Chalkpad itself checks it (password, then the OTP it emails);
   after that a bcrypt hash of the key the browser derives from it
   (like every Synora password, src/lib/auth.js) lets the next
   sign-in through without another OTP. A new Chalkpad password
   simply goes through Chalkpad again.

   The same sign-in links the portal (server/portal.js), so one
   roll number and password give the student attendance syncing,
   the calendar and the grade card as well.

     begin    roll no + password + key → signed in (known key),
              or { otp, ticket, hint }
     otp      ticket + OTP → signed in (known roll number),
              or { verified, ticket, student } for a new one
     create   ticket → a new account named after the student

   Between steps the browser holds a random ticket; the database
   keeps only its SHA-256, with the portal state sealed.
   ========================================================= */

import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { pool } from "./db.js";
import { startSignIn, verifyOtp, describeStudent, PortalError } from "./chalkpad.js";
import { portalReady, seal, unseal, claimRoll, linkAfterSignIn, guardRoll, knownDevice, ROLL_RE } from "./portal.js";

const KEY_RE = /^[0-9a-f]{64}$/;
const TICKET_RE = /^[0-9a-f]{48}$/;
const OTP_MINUTES = 15;        // Chalkpad's own OTP lasts about this long
const CHOOSE_MINUTES = 30;     // time to answer "new account or existing one?"
const MAX_OTP_TRIES = 5;

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const normRoll = (r) => String(r || "").trim().toUpperCase();

async function newTicket(rollNo, state, data) {
  await pool.query("DELETE FROM portal_signins WHERE created_at < NOW(3) - INTERVAL 1 HOUR");
  const ticket = crypto.randomBytes(24).toString("hex");
  await pool.query("INSERT INTO portal_signins (id, roll_no, state, data) VALUES (?, ?, ?, ?)",
    [sha256(ticket), rollNo, state, seal(data)]);
  return ticket;
}

async function readTicket(ticket, state) {
  if (!TICKET_RE.test(String(ticket || ""))) throw new PortalError("ticket-expired");
  const minutes = state === "otp" ? OTP_MINUTES : CHOOSE_MINUTES;
  const [[row]] = await pool.query(
    "SELECT * FROM portal_signins WHERE id = ? AND state = ? AND created_at >= NOW(3) - INTERVAL ? MINUTE",
    [sha256(ticket), state, minutes]);
  const data = row && unseal(row.data);
  if (!data) throw new PortalError("ticket-expired");
  return { row, data };
}

const dropTicket = (ticket) => pool.query("DELETE FROM portal_signins WHERE id = ?", [sha256(ticket)]);

/* Step 1. → { userId } (signed in) | { otp, ticket, hint } | { verified, ticket, student } */
export async function begin(rollNo, password, key) {
  rollNo = normRoll(rollNo);
  if (!ROLL_RE.test(rollNo) || !password || String(password).length > 100 || !KEY_RE.test(key || "")) {
    throw new PortalError("invalid");
  }
  const [[user]] = await pool.query("SELECT id, portal_key_hash FROM users WHERE roll_no = ?", [rollNo]);
  if (user && user.portal_key_hash && (await bcrypt.compare(key, user.portal_key_hash))) return { userId: user.id };

  if (!portalReady()) throw new PortalError("not-set-up");
  const keyHash = await bcrypt.hash(key, 10);
  await guardRoll(rollNo);
  const result = await startSignIn(rollNo, String(password), undefined, await knownDevice(rollNo));
  if (!result.otp) return verified(rollNo, result.session, keyHash);
  const ticket = await newTicket(rollNo, "otp", { pending: result.pending, keyHash });
  return { otp: true, ticket, hint: result.hint };
}

/* Step 2: the OTP Chalkpad emailed. */
export async function otp(ticket, code) {
  if (!/^\d{3,8}$/.test(String(code || "").trim())) throw new PortalError("wrong-otp");
  const { row, data } = await readTicket(ticket, "otp");
  if (row.attempts >= MAX_OTP_TRIES) throw new PortalError("too-many-tries");
  await pool.query("UPDATE portal_signins SET attempts = attempts + 1 WHERE id = ?", [row.id]);
  const session = await verifyOtp(data.pending, code);
  await dropTicket(ticket);
  return verified(row.roll_no, session, data.keyHash);
}

/* Chalkpad has said yes. A roll number Synora knows signs straight in
   (and its key is updated: the password may be new); a new one asks
   whether to make an account or add it to an existing one. */
async function verified(rollNo, session, keyHash) {
  const [[user]] = await pool.query("SELECT id FROM users WHERE roll_no = ?", [rollNo]);
  if (user) {
    await claimRoll(user.id, rollNo, keyHash);
    return { userId: user.id, link: await linkAfterSignIn(user.id, rollNo, session) };
  }
  const ticket = await newTicket(rollNo, "verified", { session, keyHash });
  const student = describeStudent(session.profile);
  return { verified: true, ticket, student: { firstName: student.firstName, program: student.program, semester: student.semester } };
}

/* Step 3a: a new account. Its username is the roll number (or, in the
   rare case that name is taken by an older account, "cu" + it). */
export async function create(ticket) {
  const { row, data } = await readTicket(ticket, "verified");
  const rollNo = row.roll_no;
  const s = describeStudent(data.session.profile);
  const owner = await pool.query("SELECT id FROM users WHERE roll_no = ?", [rollNo]);
  if (owner[0].length) throw new PortalError("roll-taken");

  let userId = null;
  for (const username of [rollNo, ("cu" + rollNo).slice(0, 20)]) {
    try {
      const [r] = await pool.query(
        `INSERT INTO users (username, first_name, last_name, email, roll_no, password_hash, portal_key_hash)
         VALUES (?, ?, ?, '', ?, ?, ?)`,
        [username, (s.firstName || rollNo).slice(0, 60), s.lastName.slice(0, 60), rollNo, data.keyHash, data.keyHash]);
      userId = r.insertId;
      break;
    } catch (err) {
      if (err.code !== "ER_DUP_ENTRY") throw err;
      if (/roll/i.test(err.sqlMessage || "")) throw new PortalError("roll-taken");
    }
  }
  if (!userId) throw new PortalError("roll-taken");
  /* The course, as Chalkpad has it, starts the profile off. */
  await pool.query("INSERT INTO profiles (user_id, program, semester) VALUES (?, ?, ?)",
    [userId, s.program.slice(0, 120), s.semester.slice(0, 20)]);
  await dropTicket(ticket);
  return { userId, created: true, link: await linkAfterSignIn(userId, rollNo, data.session) };
}

export const ticketOk = (t) => TICKET_RE.test(String(t || ""));
