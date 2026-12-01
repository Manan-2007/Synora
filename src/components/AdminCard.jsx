import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "../lib/api.js";
import { portalState, subscribePortal } from "../lib/portal.js";

/* =========================================================
   Settings → Synora status. Only for the accounts listed in the
   server's SYNORA_ADMINS: is Chalkpad syncing healthy, and how
   long do its sessions last before students must reconnect?
   Counts only (server/portal.js adminStats), never anyone's data.
   ========================================================= */

const h = (x) => (x === null || x === undefined ? "—" : x < 48 ? x + " h" : (x / 24).toFixed(1) + " days");

export default function AdminCard() {
  const portal = useSyncExternalStore(subscribePortal, portalState);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    setError("");
    try {
      const res = await api.adminStats(api.token());
      if (res.ok) setStats(res.body); else setError("Couldn't load (" + res.status + ").");
    } catch { setError("You seem to be offline."); }
  }
  useEffect(() => { if (portal.admin) load(); }, [portal.admin]);

  if (!portal.admin) return null;
  const links = stats ? stats.links : {};
  const rows = stats ? [
    ["Accounts", stats.accounts.total + " (" + stats.accounts.new7d + " new this week)"],
    ["Chalkpad links", (links.active || 0) + " active · " + (links.expired || 0) + " expired" + (links.pending ? " · " + links.pending + " mid sign-in" : "")],
    ["Synced in the last 14 h", stats.health.fresh + " of " + (links.active || 0)],
    ["Failing right now", stats.health.failing + (stats.errors.length ? " (" + stats.errors.map((e) => e.error + " ×" + e.n).join(", ") + ")" : "")],
    ["Waiting to sync", String(stats.health.due)],
    ["Longest-living session", h(stats.health.longestAliveHours) + " and counting"],
    ["Sessions Chalkpad ended", stats.sessions.expired ? stats.sessions.expired + ": shortest " + h(stats.sessions.shortestHours) + ", median " + h(stats.sessions.medianHours) : "none yet"],
    ["Chalkpad sign-ins, last hour", String(stats.signInsLastHour)],
    ["Capacity", stats.capacity.perTick + " syncs a minute ≈ " + stats.capacity.perTick * stats.capacity.everyMinutes + " students at one sync every " + stats.capacity.everyMinutes / 60 + " h"],
  ] : [];

  return (
    <div className="card">
      <div className="card__header">
        <span className="card__title">Synora status</span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}>Refresh</button>
      </div>
      <div className="card__body">
        {error && <p className="text-small" style={{ margin: 0 }}>{error}</p>}
        {!stats && !error && <p className="text-small muted" style={{ margin: 0 }}>Loading…</p>}
        {stats && (
          <dl className="admin-stats">
            {rows.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
          </dl>
        )}
        <p className="text-small muted" style={{ margin: "12px 0 0" }}>Only you see this card (SYNORA_ADMINS on the server).</p>
      </div>
    </div>
  );
}
