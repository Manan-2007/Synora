/* =========================================================
   Push notifications — reminders that arrive with Synora closed.

   A browser that turns reminders on subscribes to Web Push and
   sends its subscription (plus its time zone) here. A scheduler
   calls /api/push/tick every minute (cron-job.org; GitHub Actions
   and a daily Vercel cron are backstops); each tick, for every
   subscribed account:
     • classes starting in the next 15 minutes → one push each
     • classes that have ended today and weren't answered yet → "Did
       you attend?" with Attended / Missed buttons (public/sw.js); the
       answer counts the class's length in hours
     • from 7 am, once a day → what's due today
     • Friday from 6 pm (Saturday morning at the latest), once a week →
       "Same timetable next week?": the college puts out a new
       class-wise PDF every week, and the dashboard takes it from there
   push_sent remembers what went out, so a class is announced once
   however many ticks see it.

   Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (npx web-push
   generate-vapid-keys) and CRON_SECRET in the environment.
   ========================================================= */

import crypto from "node:crypto";
import webpush from "web-push";
import { pool } from "./db.js";

export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

let configuredKeys = false;
function configure() {
  if (configuredKeys || !pushReady()) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:synora@example.com",
    process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  configuredKeys = true;
}

/* Same lead as the open app (src/lib/reminders.js). */
const CLASS_LEAD_MIN = 15;

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const validTz = (tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };

export async function subscribe(userId, sub, tz) {
  const endpoint = String(sub && sub.endpoint || "");
  const keys = (sub && sub.keys) || {};
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !keys.p256dh || !keys.auth) return false;
  await pool.query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, tz) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), tz = VALUES(tz)`,
    [sha(endpoint), userId, endpoint, String(keys.p256dh).slice(0, 200), String(keys.auth).slice(0, 100),
      validTz(tz) ? String(tz).slice(0, 60) : "Asia/Kolkata"],
  );
  return true;
}

export async function unsubscribe(userId, endpoint) {
  await pool.query("DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?", [sha(String(endpoint || "")), userId]);
}

/* Sends one message to every device of a user; drops subscriptions the
   push service says are gone. Returns how many were delivered. */
export async function sendToUser(userId, message) {
  configure();
  const [subs] = await pool.query("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?", [userId]);
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(message), { TTL: 1800, urgency: "high" });
      ok++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) await pool.query("DELETE FROM push_subscriptions WHERE id = ?", [s.id]);
      else console.error("Push failed:", err.statusCode || err.name, String(err.body || err.message).slice(0, 200));
    }
  }
  return ok;
}

/* "Monday", "2026-10-19", minutes since midnight — in the user's zone. */
function localNow(tz, now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, weekday: "long", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return { day: parts.weekday, date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export async function once(userId, key) {
  const [r] = await pool.query("INSERT IGNORE INTO push_sent (user_id, `key`) VALUES (?, ?)", [userId, key.slice(0, 120)]);
  return r.affectedRows === 1;
}

export async function tick(now = new Date()) {
  if (!pushReady()) return { skipped: "not-set-up" };
  const [users] = await pool.query(
    `SELECT s.user_id, MIN(s.tz) AS tz, MIN(p.time_format) AS fmt
     FROM push_subscriptions s LEFT JOIN profiles p ON p.user_id = s.user_id GROUP BY s.user_id`);
  let sent = 0;
  for (const { user_id: userId, tz, fmt } of users) {
    /* The account's 12/24-hour choice; "auto" reads as 12-hour, the usual habit on phones. */
    const show = (hhmm) => {
      if (fmt === "24h") return hhmm;
      const [hh, mm] = hhmm.split(":").map(Number);
      return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
    };
    const t = localNow(tz, now);

    /* synced: the subject's attendance comes from the college portal
       (server/portal.js), so there is nothing to ask after class. */
    const [classes] = await pool.query(
      `SELECT c.id, TIME_FORMAT(c.start_time, '%H:%i') AS start, TIME_FORMAT(c.end_time, '%H:%i') AS end,
              DATE_FORMAT(c.last_marked, '%Y-%m-%d') AS marked, c.room, s.name, s.track_attendance AS tracked,
              EXISTS (SELECT 1 FROM attendance a JOIN portal_links l ON l.user_id = a.user_id
                      WHERE a.user_id = c.user_id AND a.subject_id = c.subject_id AND a.synced_at IS NOT NULL
                        AND l.state = 'active' AND l.mapped = TRUE) AS synced
       FROM timetable_classes c JOIN subjects s ON s.user_id = c.user_id AND s.id = c.subject_id
       WHERE c.user_id = ? AND c.day = ? AND c.start_time IS NOT NULL`, [userId, t.day]);
    for (const c of classes) {
      const [h, m] = c.start.split(":").map(Number);
      const inMin = h * 60 + m - t.minutes;
      if (inMin > 0 && inMin <= CLASS_LEAD_MIN && await once(userId, `class:${c.id}:${t.date}`)) {
        sent += await sendToUser(userId, {
          title: `${c.name} at ${show(c.start)}`,
          body: `Starts in ${inMin} minute${inMin === 1 ? "" : "s"}${c.room ? " · " + c.room : ""}`,
          tag: "class-" + c.id, url: "/timetable",
        });
      }
    }

    /* After the class: did you go? Asked once, only for subjects that
       track attendance and only while nobody has answered it today. */
    for (const c of classes) {
      if (!c.tracked || c.synced || !c.end || c.marked === t.date) continue;
      const [sh, sm] = c.start.split(":").map(Number);
      const [eh, em] = c.end.split(":").map(Number);
      const endMin = eh * 60 + em;
      if (endMin > t.minutes || !(await once(userId, `attend:${c.id}:${t.date}`))) continue;
      const hours = Math.max(1, Math.round((endMin - (sh * 60 + sm)) / 60));
      sent += await sendToUser(userId, {
        title: `Did you attend ${c.name}?`,
        body: `${show(c.start)}–${show(c.end)}${hours > 1 ? ` · counts as ${hours} classes` : ""}. Cancelled? Tap to open Synora.`,
        tag: "attend-" + c.id, url: "/dashboard",
        actions: [{ action: "attended", title: "Attended" }, { action: "missed", title: "Missed" }],
        attend: { classId: c.id, date: t.date },
      });
    }

    /* The weekly timetable question, for accounts that have a timetable. */
    if ((t.day === "Friday" && t.minutes >= 18 * 60) || (t.day === "Saturday" && t.minutes >= 9 * 60)) {
      const ahead = t.day === "Friday" ? 3 : 2;
      const next = new Date(t.date + "T00:00:00Z");
      next.setUTCDate(next.getUTCDate() + ahead);
      if (classes.length || (await pool.query("SELECT 1 FROM timetable_classes WHERE user_id = ? LIMIT 1", [userId]))[0].length) {
        if (await once(userId, "week:" + next.toISOString().slice(0, 10))) {
          sent += await sendToUser(userId, {
            title: "Same timetable next week?",
            body: "If the college's new timetable changed, upload the PDF and Synora updates your classes and reminders.",
            tag: "week-check", url: "/dashboard",
          });
        }
      }
    }

    if (t.minutes >= 7 * 60) {
      const [due] = await pool.query(
        "SELECT title FROM tasks WHERE user_id = ? AND deadline = ? AND status <> 'completed' ORDER BY position", [userId, t.date]);
      if (due.length && await once(userId, `due:${t.date}`)) {
        const names = due.slice(0, 3).map((d) => d.title).join(", ") + (due.length > 3 ? ` and ${due.length - 3} more` : "");
        sent += await sendToUser(userId, {
          title: due.length === 1 ? "1 task due today" : `${due.length} tasks due today`, body: names, tag: "due-today", url: "/tasks",
        });
      }
    }
  }
  await pool.query("DELETE FROM push_sent WHERE sent_at < NOW() - INTERVAL 3 DAY");
  return { users: users.length, sent };
}
