import { useEffect, useState } from "react";
import usePortal from "../hooks/usePortal.js";
import useStore from "../hooks/useStore.js";
import { store } from "../lib/storage.js";
import { loadRegister, periodTimes } from "../lib/schedule.js";
import { formatRange } from "../lib/time.js";
import { subjectVar } from "../lib/colors.js";

/* =========================================================
   One day's classes, for the Calendar's day dialog.

   Days Chalkpad has marked show what happened there: each class
   with its hours and present / absent / leave (back-to-back
   periods of one subject with the same mark read as one row).
   Days still to come, and classes the teacher hasn't uploaded
   yet, come from the timetable. A past day Chalkpad has nothing
   for was a day off.
   ========================================================= */

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MARK = { P: "Present", A: "Absent", DL: "Duty leave", ML: "Medical leave" };
const pad = (n) => String(n).padStart(2, "0");
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const nowHHMM = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

/* → { rows: [{ key, start, end, subjectId, name, color, mark?, count, status }], state } where
   state is "marked" | "planned" | "off" | "before" | "none". Pure, so it's easy to check. */
export function classesOnDay(iso, { register, map, names = {} } = {}, timetable = [], todayIso, now = "00:00") {
  const weekday = DAY_NAMES[parse(iso).getDay()];
  const subjectOf = (id) => (id ? store.subjects.byId(id) : null);
  const planned = timetable
    .filter((c) => c.day === weekday && subjectOf(c.subjectId))
    .map((c) => ({ key: c.id, start: c.startTime || "", end: c.endTime || "", subjectId: c.subjectId }));

  const label = (r) => {
    const s = subjectOf(r.subjectId);
    return { ...r, name: s ? s.name : names[r.code] || r.code, color: s ? s.color : null };
  };
  const sort = (rows) => rows.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const futureStatus = (r) => (iso > todayIso ? "" : iso < todayIso || r.end <= now ? "Not marked yet" : "Upcoming");

  if (!register) {
    return { state: planned.length ? "planned" : "none", rows: sort(planned.map((r) => label({ ...r, count: 1, status: futureStatus(r) }))) };
  }

  /* Every class Chalkpad has on this date, back-to-back same-mark periods merged. */
  const codeOf = {};
  for (const [code, id] of Object.entries(map || {})) if (id && id !== "skip") codeOf[id] = code;
  let first = "", newest = "";
  const lastOf = {};
  const marked = [];
  for (const [code, list] of Object.entries(register)) {
    for (const [d, period, mark] of list) {
      if (!first || d < first) first = d;
      if (d > newest) newest = d;
      if (!lastOf[code] || d > lastOf[code]) lastOf[code] = d;
      if (d === iso) marked.push({ code, period: Number(period) || 0, mark });
    }
  }
  const merged = [];
  for (const m of marked.sort((a, b) => a.period - b.period)) {
    const prev = merged.find((r) => r.code === m.code && r.mark === m.mark && r.lastPeriod === m.period - 1);
    if (prev) { prev.lastPeriod = m.period; prev.count++; prev.end = periodTimes(m.period)[1]; continue; }
    const [start, end] = periodTimes(m.period);
    const id = map && map[m.code] && map[m.code] !== "skip" ? map[m.code] : null;
    merged.push({ key: m.code + "-" + m.period, code: m.code, subjectId: id, mark: m.mark, start, end, count: 1, lastPeriod: m.period, status: MARK[m.mark] || m.mark });
  }

  /* Timetable classes Chalkpad doesn't have yet: days after its newest, and
     on a marked day, subjects whose teacher hasn't uploaded that far. */
  const markedSubjects = new Set(merged.map((r) => r.subjectId).filter(Boolean));
  const offDay = iso <= newest && merged.length === 0;
  const pending = offDay ? [] : planned.filter((c) => {
    if (markedSubjects.has(c.subjectId)) return false;
    if (iso > newest) return true;
    const code = codeOf[c.subjectId];
    return code ? iso > (lastOf[code] || "") : iso >= todayIso;
  }).map((r) => ({ ...r, count: 1, status: futureStatus(r) }));

  const rows = sort([...merged, ...pending].map(label));
  const state = merged.length ? "marked" : rows.length ? "planned" : iso < first ? "before" : iso <= newest ? "off" : "none";
  return { state, rows };
}

export default function DayClasses({ iso, todayIso }) {
  useStore();
  const portal = usePortal();
  const link = portal.link;
  const synced = !!(link && link.state === "active" && link.mapped && link.hasRegister);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!synced) return undefined;
    let live = true;
    loadRegister(link.lastOkAt || "none").then((d) => { if (live) setData(d); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [synced, link && link.lastOkAt]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!portal.loaded || (synced && !data && !failed)) return <p className="text-small muted dayc-note">Reading Chalkpad…</p>;

  const names = Object.fromEntries(((link && link.subjects) || []).map((s) => [s.code, s.name]));
  const source = synced && data ? { register: data.register, map: data.map || link.map, names } : {};
  const { state, rows } = classesOnDay(iso, source, store.get("timetable"), todayIso, nowHHMM());
  const present = rows.reduce((n, r) => n + (r.mark === "P" ? r.count : 0), 0);
  const held = rows.reduce((n, r) => n + (r.mark ? r.count : 0), 0);

  if (!rows.length) {
    return (
      <p className="text-small muted dayc-note">
        {state === "off" ? "No classes this day. Chalkpad has nothing marked."
          : state === "before" ? "Before this semester's classes began."
            : parse(iso).getDay() === 0 ? "Sunday: no classes."
              : "No classes on your timetable for this day."}
      </p>
    );
  }

  return (
    <>
      <ul className="dayc">
        {rows.map((r) => (
          <li key={r.key} className="dayc-row" style={subjectVar(r.color || "stone")}>
            <span className="dayc-time">{r.start ? formatRange(r.start, r.end) : ""}</span>
            <span className="dayc-name">
              <span>{r.name}{r.count > 1 && <small>{" · " + r.count + " classes"}</small>}</span>
            </span>
            {r.status && <span className={"dayc-mark" + (r.mark ? " is-" + r.mark.toLowerCase() : " is-pending")}>{r.status}</span>}
          </li>
        ))}
      </ul>
      <p className="text-small muted dayc-note">
        {state === "marked"
          ? present + " of " + plural(held, "class", "classes") + " present, from Chalkpad's register."
          : synced ? "From your timetable. Chalkpad marks these once the teacher uploads them." : "From your timetable."}
      </p>
    </>
  );
}
