/* =========================================================
   Feedback: what students think, what's broken, what they want.

     send     a student's message (kind, mood 1-5, the page they
              were on, their device) → stored, and every admin
              (SYNORA_ADMINS) gets a push so it's seen the same day
     mine     the student's own messages, with any reply
     inbox    for admins: feedback and the landing page's contact
              messages, newest first
     answer   for admins: mark seen / done, and optionally reply —
              the reply lands in the student's bell (and as a push)
   ========================================================= */

import { pool } from "./db.js";
import { sendToUser, pushReady } from "./push.js";
import { tell } from "./portal.js";

export const KINDS = ["problem", "idea", "other"];
const MOODS = ["", "😞", "🙁", "😐", "🙂", "😍"];
const PER_DAY = 10;

export const adminNames = () => String(process.env.SYNORA_ADMINS || "").split(",")
  .map((x) => x.trim().toLowerCase()).filter(Boolean);

/* The pool hands back DATETIMEs as "2026-12-02 04:05:06.789" in UTC. */
const isoUtc = (v) => (v instanceof Date ? v.toISOString() : v ? String(v).replace(" ", "T") + "Z" : null);
const clip = (v, n) => Array.from(String(v ?? "")).slice(0, n).join("").trim();

export class FeedbackError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export async function send(userId, username, b) {
  const kind = KINDS.includes(b && b.kind) ? b.kind : "other";
  const mood = Number.isInteger(b && b.mood) && b.mood >= 1 && b.mood <= 5 ? b.mood : null;
  const message = clip(b && b.message, 2000);
  if (message.length < 3) throw new FeedbackError("too-short");
  const [[{ n }]] = await pool.query(
    "SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at >= NOW(3) - INTERVAL 1 DAY", [userId]);
  if (n >= PER_DAY) throw new FeedbackError("too-many");
  const [r] = await pool.query(
    "INSERT INTO feedback (user_id, kind, mood, message, page, device) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, kind, mood, message, clip(b.page, 120), clip(b.device, 160)]);

  /* Tell the admins (best effort: a push failing never fails the send). */
  if (pushReady()) {
    try {
      const names = adminNames();
      if (names.length) {
        const [admins] = await pool.query("SELECT id FROM users WHERE LOWER(username) IN (?)", [names]);
        const title = { problem: "Problem reported", idea: "New idea", other: "New feedback" }[kind] + (mood ? " " + MOODS[mood] : "");
        for (const a of admins) {
          await sendToUser(a.id, { title, body: username + ": " + message.slice(0, 140), tag: "feedback", url: "/settings#feedback-inbox" });
        }
      }
    } catch (err) { console.error("Feedback push failed:", err.message); }
  }
  return { id: r.insertId };
}

export async function mine(userId) {
  const [rows] = await pool.query(
    "SELECT id, kind, mood, message, status, reply, created_at FROM feedback WHERE user_id = ? ORDER BY id DESC LIMIT 30", [userId]);
  return { items: rows.map(shape) };
}

function shape(r) {
  return {
    id: r.id, kind: r.kind, mood: r.mood, message: r.message, status: r.status, reply: r.reply || "",
    page: r.page || "", device: r.device || "", from: r.username || null,
    at: isoUtc(r.created_at),
  };
}

export async function inbox() {
  const [rows] = await pool.query(
    `SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 100`);
  const [contact] = await pool.query(
    "SELECT id, name, email, message, created_at FROM contact_messages ORDER BY id DESC LIMIT 30");
  const [[counts]] = await pool.query(
    "SELECT SUM(status = 'new') AS fresh, COUNT(*) AS total, ROUND(AVG(mood), 1) AS mood FROM feedback");
  return {
    items: rows.map(shape),
    contact: contact.map((c) => ({ id: c.id, name: c.name, email: c.email, message: c.message,
      at: isoUtc(c.created_at) })),
    counts: { fresh: Number(counts.fresh) || 0, total: Number(counts.total) || 0, mood: counts.mood === null ? null : Number(counts.mood) },
  };
}

export async function answer(id, b) {
  const [[row]] = await pool.query("SELECT id, user_id, reply FROM feedback WHERE id = ?", [id]);
  if (!row) throw new FeedbackError("not-found");
  const status = ["new", "seen", "done"].includes(b && b.status) ? b.status : null;
  const reply = b && typeof b.reply === "string" ? clip(b.reply, 2000) : null;
  await pool.query("UPDATE feedback SET status = COALESCE(?, status), reply = COALESCE(?, reply) WHERE id = ?",
    [status, reply || null, id]);
  if (reply && reply !== row.reply && row.user_id) {
    await tell(row.user_id, { title: "Reply to your feedback", body: reply.slice(0, 400), tag: "feedback",
      url: "/feedback", key: "feedback-reply:" + id + ":" + Date.now() });
  }
  return { ok: true };
}
