import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import usePortal from "../hooks/usePortal.js";
import useStore from "../hooks/useStore.js";
import { store } from "../lib/storage.js";
import { loadRegister, inferSchedule } from "../lib/schedule.js";
import { analyse, countsFor, attendanceTarget, classHours } from "../lib/attendance.js";
import { subjectVar } from "../lib/colors.js";

/* =========================================================
   Holiday planner (Calendar page).

   Pick the first and last day off on the calendar and every
   subject shows where its attendance lands after the break:
   the classes it misses, now% → after%, and whether it stays
   above the target or how many classes it then needs.

   Each subject's week comes from the Chalkpad register (the
   usual classes on each weekday, lib/schedule.js), or from the
   timetable for subjects Chalkpad has nothing for. Classes
   before the holiday are counted as attended (switchable);
   college holidays and cancelled classes can't be known
   ahead, so every usual class counts.
   ========================================================= */

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const nextDay = (s) => { const d = parse(s); d.setDate(d.getDate() + 1); return isoOf(d); };
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
const shortDate = (s) => parse(s).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/* Weekday → classes, from the timetable (a two-hour lab is two classes). */
function timetablePattern(subjectId) {
  const pattern = {};
  for (const c of store.get("timetable")) {
    if (c.subjectId !== subjectId) continue;
    const wd = DAY_NAMES.indexOf(c.day);
    if (wd >= 0) pattern[wd] = (pattern[wd] || 0) + classHours(c);
  }
  return pattern;
}

/* Every attendance subject with its usual week:
   [{ id, name, color, pattern: { weekday: classes }, ended, after }] where
   `after` is the last day already counted (classes from the next day on are ahead). */
export function useClassWeek(todayIso) {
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

  const loading = !portal.loaded || (synced && !data && !failed);
  const subjects = useMemo(() => {
    if (loading) return [];
    const register = data && data.register;
    const map = (data && data.map) || (link && link.map) || {};
    const learned = register ? inferSchedule(register, todayIso) : {};
    const codeOf = {};
    for (const [code, id] of Object.entries(map)) if (id && id !== "skip") codeOf[id] = code;
    const yesterday = isoOf(new Date(parse(todayIso).getTime() - 864e5));
    return store.subjects.tracked().map((s) => {
      const code = codeOf[s.id];
      const l = code && learned[code];
      const last = code && register && register[code] ? register[code].reduce((m, e) => (e[0] > m ? e[0] : m), "") : "";
      return {
        id: s.id, name: s.name, color: s.color,
        pattern: l ? l.days : timetablePattern(s.id),
        ended: !!(l && l.ended),
        after: last || yesterday,
      };
    }).filter((s) => s.ended || Object.keys(s.pattern).length || countsFor(s.id).total > 0);
  }, [loading, data, link, todayIso]);

  return { loading, subjects, synced };
}

/* Classes of every subject on one date (for the calendar cells). */
export function classesOn(subjects, iso) {
  const wd = parse(iso).getDay();
  return subjects.reduce((n, s) => n + (!s.ended && iso > s.after ? s.pattern[wd] || 0 : 0), 0);
}

/* Classes of one subject on the days from..to (inclusive), past its last counted day. */
function classesBetween(s, from, to) {
  if (s.ended || !from || to < from) return 0;
  let n = 0;
  for (let d = from; d <= to; d = nextDay(d)) if (d > s.after) n += s.pattern[parse(d).getDay()] || 0;
  return n;
}

/* The maths for the whole break. Pure, so it's easy to check. */
export function planHoliday(subjects, { from, to, attendBefore = true, goal = attendanceTarget(), countsOf = countsFor }) {
  const rows = subjects.map((s) => {
    const a = analyse(countsOf(s.id));
    const before = attendBefore ? classesBetween(s, nextDay(s.after), isoOf(new Date(parse(from).getTime() - 864e5))) : 0;
    const missed = classesBetween(s, from, to);
    const present = a.present + before, held = a.total + before + missed;
    const after = held ? (present / held) * 100 : 0;
    const g = goal / 100;
    const spare = after >= goal && goal < 100 ? Math.max(0, Math.floor(present / g - held + 1e-9)) : 0;
    const need = after < goal && goal < 100 ? Math.ceil((g * held - present) / (1 - g) - 1e-9) : 0;
    return { ...s, now: a.total ? a.pct : null, nowHeld: a.total, before, missed, present, held, after: held ? after : null, spare, need, safe: after >= goal };
  });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const nowPresent = subjects.reduce((n, s) => n + analyse(countsOf(s.id)).present, 0);
  const nowHeld = sum("nowHeld");
  let days = 0;
  for (let d = from; d <= to; d = nextDay(d)) if (classesOn(subjects, d) > 0) days++;
  return {
    rows, days, missed: sum("missed"),
    overallNow: nowHeld ? (nowPresent / nowHeld) * 100 : null,
    overallAfter: sum("held") ? (sum("present") / sum("held")) * 100 : null,
    below: rows.filter((r) => r.missed > 0 && r.after !== null && !r.safe).length,
  };
}

function WeekChips({ pattern }) {
  const days = WEEK_ORDER.filter((wd) => pattern[wd]);
  if (!days.length) return <span className="hol-week muted">No classes in the week</span>;
  return (
    <span className="hol-week">
      {days.map((wd) => <span key={wd} className="hol-week__day">{SHORT[wd]}{pattern[wd] > 1 && <b>{"×" + pattern[wd]}</b>}</span>)}
    </span>
  );
}

function Bar({ value, goal }) {
  return (
    <span className="hol-bar" aria-hidden="true">
      <span className="hol-bar__fill" style={{ width: Math.min(100, Math.max(0, value || 0)) + "%" }} />
      <span className="hol-bar__goal" style={{ left: goal + "%" }} />
    </span>
  );
}

export default function HolidayPanel({ week, range, onClear, onClose }) {
  const [attendBefore, setAttendBefore] = useState(true);
  const goal = attendanceTarget();
  const { loading, subjects } = week;
  const { from, to } = range;
  const plan = useMemo(() => (from && to && !loading ? planHoliday(subjects, { from, to, attendBefore, goal }) : null),
    [from, to, loading, subjects, attendBefore, goal]);
  const ref = useRef(null);
  /* On a phone the panel sits under the calendar: bring the answer into view. */
  const picked = !!(from && to);
  useEffect(() => {
    if (picked && ref.current && window.matchMedia("(max-width: 1099px)").matches) ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [picked, from, to]);

  let body;
  if (loading) body = <p className="text-small muted" style={{ margin: 0 }}>Reading your classes…</p>;
  else if (!subjects.length) body = <p className="text-small muted" style={{ margin: 0 }}>No subjects with classes yet. Connect Chalkpad or add your timetable first.</p>;
  else if (!plan) {
    /* Nothing picked yet: the week each subject has, and what it can spare now. */
    body = (
      <>
        <p className="hol-hint">
          <Icon name="info" size={14} />
          {from ? "Now tap the last day off (tap " + shortDate(from) + " again for a single day)." : "Tap the first and last day of your holiday on the calendar."}
        </p>
        <ul className="hol-list">
          {subjects.map((s) => {
            const a = analyse(countsFor(s.id));
            return (
              <li key={s.id} className="hol-row" style={subjectVar(s.color)}>
                <span className="hol-row__name">{s.name}<WeekChips pattern={s.ended ? {} : s.pattern} /></span>
                <span className={"hol-row__status" + (s.ended ? "" : a.status === "danger" ? " is-risk" : a.canMiss ? " is-safe" : " is-warn")}>
                  {s.ended ? "Classes ended" : !a.recorded ? "No classes yet" : a.status === "danger" ? "Below " + goal + "%" : "Can bunk " + (a.canMiss || 0)}
                </span>
              </li>
            );
          })}
        </ul>
      </>
    );
  } else {
    const rows = [...plan.rows].sort((x, y) => (x.missed > 0 ? 0 : 1) - (y.missed > 0 ? 0 : 1) || (x.after ?? 101) - (y.after ?? 101));
    const down = plan.overallAfter !== null && plan.overallNow !== null ? plan.overallAfter - plan.overallNow : 0;
    body = (
      <>
        <div className={"hol-summary" + (plan.below ? " is-risk" : " is-safe")}>
          <div>
            <strong>{shortDate(from) + (to !== from ? " – " + shortDate(to) : "")}</strong>
            <span>{plural(plan.days, "college day", "college days") + " · " + plural(plan.missed, "class", "classes") + " missed"}</span>
          </div>
          {plan.overallAfter !== null && (
            <div className="hol-summary__pct">
              <span className="muted">{plan.overallNow.toFixed(1) + "%"}</span>
              <Icon name="arrowRight" size={14} />
              <strong>{plan.overallAfter.toFixed(1) + "%"}</strong>
              {Math.abs(down) >= 0.05 && <span className={"hol-delta" + (down < 0 ? " is-down" : " is-up")}>{(down > 0 ? "+" : "") + down.toFixed(1)}</span>}
            </div>
          )}
        </div>
        <p className="hol-verdict">
          {plan.missed === 0 ? "No classes on these days. Enjoy the break."
            : plan.below ? plural(plan.below, "subject drops", "subjects drop") + " below " + goal + "%. Each shows what it takes to get back."
              : "Every subject stays at " + goal + "% or above. Enjoy the break."}
        </p>
        <ul className="hol-list">
          {rows.map((r) => (
            <li key={r.id} className={"hol-row hol-row--plan" + (r.missed ? "" : " is-quiet")} style={subjectVar(r.color)}>
              <span className="hol-row__name">
                {r.name}
                <small>{r.ended ? "Classes ended" : r.missed ? "Misses " + plural(r.missed, "class", "classes") : "No classes on these days"}</small>
              </span>
              {r.after !== null ? (
                <span className="hol-row__pct">
                  <span className="hol-row__nums">
                    {r.now !== null && <span className="muted">{r.now.toFixed(1) + "%"}</span>}
                    <Icon name="arrowRight" size={12} />
                    <strong className={r.safe ? "" : "is-risk"}>{r.after.toFixed(1) + "%"}</strong>
                  </span>
                  <Bar value={r.after} goal={goal} />
                </span>
              ) : <span className="hol-row__pct muted">—</span>}
              <span className={"hol-row__status" + (r.after === null || r.ended ? "" : r.safe ? (r.spare ? " is-safe" : " is-warn") : " is-risk")}>
                {r.after === null || r.ended ? "" : r.safe ? (r.spare ? "Can still bunk " + r.spare + " after" : "Right at " + goal + "%") : "Attend " + r.need + " in a row after"}
              </span>
            </li>
          ))}
        </ul>
        <label className="check-row hol-before">
          <input type="checkbox" checked={attendBefore} onChange={(e) => setAttendBefore(e.target.checked)} />
          <span>Count every class until the holiday as attended</span>
        </label>
      </>
    );
  }

  return (
    <section ref={ref} className="card card--pad hol" aria-label="Holiday planner">
      <header className="hol-head">
        <div>
          <span className="card__title">Holiday planner</span>
          <span className="text-small muted">Days off and what they do to each subject</span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {from && <button type="button" className="btn btn--ghost btn--sm" onClick={onClear}>Clear days</button>}
          <button type="button" className="icon-btn" aria-label="Close the holiday planner" onClick={onClose}><Icon name="x" size={18} /></button>
        </div>
      </header>
      {body}
      <p className="hol-note">
        {week.synced ? "Each subject's week is learned from your Chalkpad attendance." : "Each subject's week comes from your timetable."}
        {" College holidays and cancelled classes aren't known ahead, so every usual class counts."}
      </p>
    </section>
  );
}
