/* =========================================================
   College portal link (Chalkpad Pro) — the app's side.

   The server does the work (server/portal.js): it signs in to
   the portal, keeps the session encrypted and writes the
   portal's attendance into this account's rows, which reach
   this browser through the normal database refresh (sync.js).
   This module only asks it things and keeps the answer for the
   screens:

     state.online  this account is saved in the database (the
                   portal link lives there, so it needs that)
     state.ready   the server has portal sync switched on
     state.link    null, or { state: "pending" | "active" |
                   "expired", rollNo, mapped, lastOkAt, … }
   ========================================================= */

import { api } from "./api.js";
import { deriveKey } from "./auth.js";
import { refresh as reloadFromServer } from "./sync.js";
import { autoFillTimetable } from "./schedule.js";
import { refresh } from "./engine.js";

let state = { loaded: false, online: false, ready: false, link: null, admin: false };
const listeners = new Set();

function set(next) {
  state = { ...state, ...next, loaded: true };
  listeners.forEach((fn) => fn());
}

export const portalState = () => state;

/* While a screen shows the link, coming back to the tab re-reads it (the
   scheduler may have synced in the meantime), at most every 30 seconds. */
let lastLoad = 0;
function onReturn() {
  if (document.visibilityState === "visible" && listeners.size && Date.now() - lastLoad > 30000) loadPortal();
}
export function subscribePortal(fn) {
  if (!listeners.size) {
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    }
  };
}

/* True when the portal fills in this subject's counts. */
export const isSyncedRow = (row) => !!(row && row.syncedAt);
export const portalActive = () => !!(state.link && state.link.state === "active" && state.link.mapped);

export async function loadPortal() {
  lastLoad = Date.now();
  const token = api.token();
  if (!token) { set({ online: false, ready: false, link: null }); return state; }
  try {
    const res = await api.portalStatus(token);
    if (res.ok && res.body) {
      set({ online: true, ready: !!res.body.ready, link: res.body.link || null, admin: !!res.body.admin });
      /* Keep the timetable filled from the register (lib/schedule.js),
         unless the student keeps their own. Never holds this up. */
      autoFillTimetable(state.link).then((written) => { if (written) refresh(); }).catch(() => {});
    }
    else set({ online: res.status !== 401, ready: false, link: null });
  } catch {
    set({ online: false });
  }
  return state;
}

/* Every call answers { ok, error, ...body }. */
async function call(fn) {
  const token = api.token();
  if (!token) return { ok: false, error: "offline" };
  try {
    const res = await fn(token);
    const body = res.body || {};
    if (!res.ok || body.error) return { ok: false, error: body.error || "server-error", message: body.message };
    return { ok: true, ...body };
  } catch {
    return { ok: false, error: "network" };
  }
}

export async function connectPortal(rollNo, password) {
  /* The same key a roll-number sign-in derives: once linked, the roll
     number and this password also sign in to this account. */
  const key = await deriveKey(String(rollNo).trim(), password);
  const r = await call((t) => api.portalConnect(rollNo, password, key, t));
  if (r.ok && r.linked) await afterLink();
  else await loadPortal();
  return r;
}

export async function verifyPortalOtp(otp) {
  const r = await call((t) => api.portalOtp(otp, t));
  if (r.ok) await afterLink();
  return r;
}

export async function savePortalMap(map) {
  const r = await call((t) => api.portalMap(map, t));
  if (r.ok) await afterLink();
  return r;
}

export async function syncPortalNow() {
  const r = await call((t) => api.portalSync(t));
  await afterLink();
  return r;
}

export async function disconnectPortal() {
  const r = await call((t) => api.portalDisconnect(t));
  await afterLink();
  return r;
}

/* The server changed this account's rows: load them, then the link. */
async function afterLink() {
  await reloadFromServer({ force: true });
  await loadPortal();
}

/* What to tell the student for each error code. */
export const MESSAGES = {
  "wrong-credentials": "Chalkpad says the roll number or password is wrong.",
  "password-expired": "Your Chalkpad password has expired. Reset it on the college portal, then try again.",
  "wrong-otp": "That code didn't work. Use the newest email from the college.",
  "otp-expired": "That sign-in timed out. Start again for a fresh code.",
  "portal-down": "Couldn't reach Chalkpad just now. Try again in a few minutes.",
  "otp-not-sent": "Chalkpad didn't send a verification code for this sign-in, so there's nothing to wait for. Try again later, or ask your college's Chalkpad support. Your password was not saved.",
  blocked: "Chalkpad is blocking requests from Synora right now. Try again later.",
  "portal-not-set-up": "Chalkpad sync isn't switched on for this site yet.",
  "too-many-attempts": "Too many tries. Wait ten minutes, then try again.",
  "demo-read-only": "The shared demo account can't connect to a college portal.",
  expired: "Chalkpad signed Synora out. Connect again below.",
  "not-linked": "Chalkpad isn't connected.",
  "too-soon": "Synced a moment ago. Try again in a minute.",
  "roll-taken": "That roll number already belongs to another Synora account. Sign out and sign in with the roll number instead.",
  "wrong-account": "That Synora username and password don't match.",
  "already-linked": "That Synora account already has a different roll number.",
  "ticket-expired": "That sign-in timed out. Start again.",
  "too-many-tries": "Too many tries. Start again in a few minutes.",
  "not-set-up": "Signing in with Chalkpad isn't switched on for this site yet. Use a Synora username instead.",
  invalid: "Enter your roll number and Chalkpad password.",
  offline: "Your Synora account isn't saved online yet, which this needs.",
  network: "You seem to be offline. Check your connection.",
};

export function portalMessage(r) {
  if (!r || r.ok) return "";
  if (r.error === "unexpected") return "Chalkpad answered in an unexpected way" + (r.message ? " (" + r.message + ")." : ".");
  return MESSAGES[r.error] || "Something went wrong. Try again.";
}

/* "just now", "12 min ago", "3 h ago", "2 days ago" */
export function ago(iso) {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return min + " min ago";
  const h = Math.round(min / 60);
  if (h < 24) return h + " h ago";
  const d = Math.round(h / 24);
  return d + (d === 1 ? " day ago" : " days ago");
}
