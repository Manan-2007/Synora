/* =========================================================
   The week's classes, learned from the Chalkpad register.

   Chalkpad's own timetable page is often out of date; the
   register (every class actually held, with its period) is
   what really happened. For each subject and weekday:

     1. college days = dates on which ANY subject was marked
        (holidays drop out by themselves)
     2. on each college day since the subject began, count its
        classes that day (0 when it had none)
     3. the weekday's usual count is the most common one, and
        its periods the most common set on such days
     4. a weekday college meets on in under 40% of weeks (makeup
        Saturdays) isn't a class day
     5. a subject with no class in the 20 days before the
        newest marked day has ended: nothing ahead

   Periods are the college's hours: period n runs from
   (8 + n):00 to (9 + n):00, so 1 = 9–10 am, 4 = 12–1 pm,
   5 = lunch, 6 = 2–3 pm (checked against the class-wise PDF).

   Used by the attendance planner (which days are class days)
   and to fill the timetable by itself (autoFillTimetable).
   ========================================================= */

import { api } from "./api.js";
import { store } from "./storage.js";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ENDED_AFTER_DAYS = 20;
const REGULAR_SHARE = 0.4;
export const AUTO_PREFIX = "cls-auto-";

/* One request per sync: the register only changes when the server syncs. */
let cache = { key: null, data: null };
export async function loadRegister(key = "none") {
  if (cache.key === key && cache.data) return cache.data;
  const res = await api.portalRegister(api.token());
  if (!res.ok || !res.body) throw new Error("register " + res.status);
  cache = { key, data: res.body };
  return res.body;
}

/* The most common value; a tie goes to the larger one (a class beats none). */
function mode(values) {
  const count = new Map();
  for (const v of values) count.set(v, (count.get(v) || 0) + 1);
  let best = 0, bestN = 0;
  for (const [v, n] of count) if (n > bestN || (n === bestN && v > best)) { best = v; bestN = n; }
  return best;
}

/* register { code: [[date, period, mark]] } →
   { code: { days: { weekday (0 = Sunday): classes }, periods: { weekday: [1, 2] }, ended, last } } */
export function inferSchedule(register, todayIso = iso(new Date())) {
  const out = {};
  if (!register) return out;
  const before = (e) => e[0] < todayIso;
  const college = [...new Set(Object.values(register).flatMap((list) => list.filter(before).map((e) => e[0])))].sort();
  const newest = college[college.length - 1];
  if (!newest) return out;
  const cutoff = iso(new Date(parse(newest).getTime() - ENDED_AFTER_DAYS * 864e5));

  for (const [code, list] of Object.entries(register)) {
    const perDate = new Map();   // date → Set of periods
    for (const e of list) if (before(e)) (perDate.get(e[0]) || perDate.set(e[0], new Set()).get(e[0])).add(Number(e[1]) || 0);
    const dates = [...perDate.keys()].sort();
    if (!dates.length) continue;
    const first = dates[0], last = dates[dates.length - 1];
    const ended = last < cutoff;
    const counts = Array.from({ length: 7 }, () => []);
    const sets = Array.from({ length: 7 }, () => []);
    for (const d of college) {
      if (d < first) continue;
      const wd = parse(d).getDay();
      const periods = perDate.get(d);
      counts[wd].push(periods ? periods.size : 0);
      if (periods) sets[wd].push([...periods].sort((a, b) => a - b));
    }
    const days = {}, periods = {};
    /* A weekday college meets on only now and then (makeup Saturdays) isn't
       part of the week: it needs college on 40% of the subject's weeks. */
    const weeks = Math.max(1, (parse(newest) - parse(first)) / (7 * 864e5));
    if (!ended) {
      for (let wd = 0; wd < 7; wd++) {
        if (counts[wd].length < REGULAR_SHARE * weeks) continue;
        const n = mode(counts[wd]);
        if (!n) continue;
        days[wd] = n;
        /* The usual periods: the most common set among days with that many classes. */
        const same = sets[wd].filter((p) => p.length === n).map((p) => p.join(","));
        const sig = same.length ? [...new Set(same)].reduce((a, b) => (same.filter((x) => x === b).length > same.filter((x) => x === a).length ? b : a)) : "";
        periods[wd] = sig ? sig.split(",").map(Number) : [];
      }
    }
    out[code] = { days, periods, ended, last };
  }
  return out;
}

const hhmm = (h) => pad(h) + ":00";

/* Period n's hours as "HH:MM" strings: [start, end]. */
export const periodTimes = (p) => [hhmm(8 + Number(p)), hhmm(9 + Number(p))];

/* The learned week as timetable entries for Synora's timetable:
   one entry per run of back-to-back periods (lunch splits them). */
export function timetableFromSchedule(schedule, map) {
  const entries = [];
  for (const [code, s] of Object.entries(schedule)) {
    const subjectId = map && map[code];
    if (!subjectId || subjectId === "skip") continue;
    for (const [wd, list] of Object.entries(s.periods)) {
      const ps = list.filter((p) => p >= 1 && p <= 12);
      let i = 0;
      while (i < ps.length) {
        let j = i;
        while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
        entries.push({
          id: AUTO_PREFIX + code.toLowerCase() + "-" + wd + "-" + ps[i],
          subjectId, day: DAY_NAMES[wd], startTime: hhmm(8 + ps[i]), endTime: hhmm(9 + ps[j]), room: "", teacher: "",
        });
        i = j + 1;
      }
    }
  }
  return entries;
}

/* A timetable Synora filled itself (every entry auto) can be refilled;
   one the student imported or edited is theirs and is left alone. */
export const isAutoTimetable = (list) => list.every((c) => String(c.id).startsWith(AUTO_PREFIX));

const sameEntries = (a, b) => JSON.stringify(a.map((c) => [c.id, c.subjectId, c.day, c.startTime, c.endTime]).sort())
  === JSON.stringify(b.map((c) => [c.id, c.subjectId, c.day, c.startTime, c.endTime]).sort());

/* After a sync: fill (or refresh) the timetable from the register, unless
   the student keeps their own. `force` replaces their own too (the
   Timetable page's "Use Chalkpad's timetable"). → entries written, or null. */
let lastRun = null;
export async function autoFillTimetable(link, { force = false } = {}) {
  if (!link || link.state !== "active" || !link.mapped || !link.hasRegister) return null;
  const key = link.lastOkAt || "none";
  if (!force && lastRun === key) return null;
  lastRun = key;
  const current = store.get("timetable");
  if (!force && !isAutoTimetable(current)) return null;
  let data;
  try { data = await loadRegister(key); } catch { return null; }
  const entries = timetableFromSchedule(inferSchedule(data.register), data.map || link.map);
  if (!entries.length) return null;
  if (!force && sameEntries(entries, current)) return null;
  store.set("timetable", entries);
  return entries;
}
