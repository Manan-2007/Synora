import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import Icon from "./Icon.jsx";
import { useModalClose } from "./modal/ModalProvider.jsx";
import { api } from "../lib/api.js";
import { store } from "../lib/storage.js";
import { countsFor, attendanceTarget, classHours } from "../lib/attendance.js";
import { portalState } from "../lib/portal.js";

/* =========================================================
   One subject, one calendar: what happened and what's next.

   Days already on Chalkpad are coloured by what happened
   (present, absent, duty / medical leave), with the number of
   classes in the corner; tap one for its periods. Class days
   still to come (and ones the teacher hasn't uploaded yet) are
   outlined: tap once to attend, twice to bunk, three times to
   clear, and the bar underneath shows where the percentage
   lands, with or without DL / ML counting as present.

   Class days come from the Synora timetable (the college's
   weekly PDF), which is exact. Without one, from the register:
   the weekdays this subject was held on in at least two of the
   last four weeks — a guess, and the view says so.
   ========================================================= */

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MARK = { P: "present", A: "absent", DL: "duty leave", ML: "medical leave" };
const AHEAD_MONTHS = 4;

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayLabel = (s) => parse(s).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

/* One request per sync: the register only changes when the server syncs. */
let cache = { key: null, data: null };
export async function loadRegister() {
  const key = (portalState().link || {}).lastOkAt || "none";
  if (cache.key === key && cache.data) return cache.data;
  const res = await api.portalRegister(api.token());
  if (!res.ok || !res.body) throw new Error("register " + res.status);
  cache = { key, data: res.body };
  return res.body;
}

/* weekday (0 = Sunday) → classes that day, from the register: a weekday
   counts when the subject was held on it in at least two of the last four
   weeks (makeup Saturdays and one-off swaps don't), with its usual count. */
export function weeklyPattern(entries, allEntries) {
  if (!allEntries.length) return {};
  const last = allEntries.reduce((m, e) => (e[0] > m ? e[0] : m), "");
  const from = iso(addDays(parse(last), -27));
  const perDate = {};
  for (const [d] of entries) if (d >= from) perDate[d] = (perDate[d] || 0) + 1;
  const byDay = {};
  for (const [d, n] of Object.entries(perDate)) (byDay[parse(d).getDay()] ||= []).push(n);
  const pattern = {};
  for (const [wd, counts] of Object.entries(byDay)) {
    if (counts.length < 2) continue;
    const sorted = [...counts].sort((a, b) => a - b);
    pattern[wd] = sorted[Math.floor(sorted.length / 2)];
  }
  return pattern;
}

/* From Synora's timetable: weekday → classes (one per hour, as Chalkpad
   counts a two-hour lab as two). */
function timetablePattern(subjectId) {
  const pattern = {};
  for (const c of store.get("timetable")) {
    if (c.subjectId !== subjectId) continue;
    const wd = DAY_NAMES.indexOf(c.day);
    if (wd >= 0) pattern[wd] = (pattern[wd] || 0) + classHours(c);
  }
  return pattern;
}

function monthCells(year, month) {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;   // Monday first
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d));
  return cells;
}

/* The fewest more classes, all attended, that bring present/held up to goal%. */
function classesToRecover(present, held, goal) {
  const g = goal / 100;
  if (held === 0 || present / held >= g) return 0;
  return Math.ceil((g * held - present) / (1 - g));
}

export default function AttendanceCalendar({ subjectId, code }) {
  const close = useModalClose();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const todayIso = iso(new Date());

  useEffect(() => {
    let live = true;
    loadRegister().then((d) => { if (live) setData(d); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  const register = data && data.register;
  const entries = useMemo(() => (register && code && register[code]) || [], [register, code]);
  const all = useMemo(() => (register ? Object.values(register).flat() : []), [register]);
  const byDate = useMemo(() => {
    const map = {};
    for (const [d, period, mark] of entries) (map[d] ||= []).push({ period, mark });
    for (const list of Object.values(map)) list.sort((a, b) => a.period - b.period);
    return map;
  }, [entries]);

  const fromTimetable = useMemo(() => timetablePattern(subjectId), [subjectId]);
  const hasTimetable = Object.keys(fromTimetable).length > 0;
  const pattern = useMemo(() => (hasTimetable ? fromTimetable : weeklyPattern(entries, all)), [hasTimetable, fromTimetable, entries, all]);

  return (
    <>
      <div className="modal__body">
        {failed && !hasTimetable ? (
          <p className="text-small muted" style={{ margin: 0 }}>Couldn't load Chalkpad's register. Try again after the next sync.</p>
        ) : !data && !failed ? (
          <p className="text-small muted" style={{ margin: 0 }}>Reading your classes…</p>
        ) : (
          <Planner subjectId={subjectId} entries={entries} byDate={byDate} pattern={pattern} hasTimetable={hasTimetable}
            todayIso={todayIso} onImport={() => { close(); navigate("/timetable?scan=1"); }} />
        )}
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--primary" onClick={close}>Done</button>
      </div>
    </>
  );
}

/* A day on Chalkpad: its colour is the worst of its classes. */
function dayTone(marks) {
  if (marks.some((m) => m.mark === "A")) return "absent";
  if (marks.some((m) => m.mark === "DL" || m.mark === "ML")) return "leave";
  return "present";
}

function Planner({ subjectId, entries, byDate, pattern, hasTimetable, todayIso, onImport }) {
  const today = parse(todayIso);
  const counts = countsFor(subjectId);
  const goal = attendanceTarget();
  /* The newest day Chalkpad has: anything after it can be planned. */
  const lastMarked = entries.reduce((m, e) => (e[0] > m ? e[0] : m), "");
  const first = entries.reduce((m, e) => (e[0] < m ? e[0] : m), todayIso);
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [plan, setPlan] = useState({});            // date → "go" | "skip"
  const [withLeave, setWithLeave] = useState(true);
  const [picked, setPicked] = useState(null);      // a past day, for its periods

  const classesOn = (d) => pattern[d.getDay()] || 0;
  const plannable = (s, d) => s > lastMarked && !byDate[s] && classesOn(d) > 0;

  /* Tap: attend → bunk → clear. */
  const cycle = (s) => setPlan((p) => {
    const next = { ...p };
    if (!next[s]) next[s] = "go"; else if (next[s] === "go") next[s] = "skip"; else delete next[s];
    return next;
  });

  const held = counts.total;
  const present = withLeave ? counts.attended + counts.dl + counts.ml : counts.attended;
  const missed = held - counts.attended - counts.dl - counts.ml;
  const nowPct = held ? (present / held) * 100 : 0;
  let go = 0, skip = 0;
  for (const [s, v] of Object.entries(plan)) {
    const n = classesOn(parse(s));
    if (v === "go") go += n; else skip += n;
  }
  const planned = go + skip;
  const thenPct = held + planned ? ((present + go) / (held + planned)) * 100 : 0;
  const delta = thenPct - nowPct;
  const endPct = planned ? thenPct : nowPct;
  const endPresent = present + go, endHeld = held + planned;
  /* b more bunks keep present / (held + b) at goal: b ≤ present / g − held. */
  const canBunk = goal > 0 ? Math.max(0, Math.floor(endPresent / (goal / 100) - endHeld + 1e-9)) : 0;
  const recover = classesToRecover(endPresent, endHeld, goal);

  const minKey = parse(first).getFullYear() * 12 + parse(first).getMonth();
  const maxKey = today.getFullYear() * 12 + today.getMonth() + AHEAD_MONTHS;
  const key = view.y * 12 + view.m;
  const move = (delta) => {
    const k = Math.min(maxKey, Math.max(minKey, key + delta));
    setView({ y: Math.floor(k / 12), m: k % 12 });
    setPicked(null);
  };

  /* This month on Chalkpad, for the line under its name. */
  const prefix = view.y + "-" + pad(view.m + 1) + "-";
  let monthHeld = 0, monthPresent = 0;
  for (const [d, , mark] of entries) {
    if (!d.startsWith(prefix)) continue;
    monthHeld++;
    if (mark === "P" || (withLeave && (mark === "DL" || mark === "ML"))) monthPresent++;
  }

  let verdict;
  if (endHeld === 0) verdict = "No classes yet.";
  else if (endPct >= goal) {
    verdict = canBunk > 0 ? "You can bunk " + plural(canBunk, "more class", "more classes") + " and stay at " + goal + "%." : "Right at " + goal + "%: don't bunk the next one.";
  } else {
    verdict = "Under " + goal + "%: attend the next " + plural(recover, "class", "classes") + " to get back.";
  }

  return (
    <div className="apl">
      <div className="apl-stats">
        <div><strong>{nowPct.toFixed(1) + "%"}</strong><span>Now</span></div>
        <div><strong>{held}</strong><span>Held</span></div>
        <div><strong>{withLeave ? present : counts.attended}</strong><span>{withLeave ? "Counted" : "Attended"}</span></div>
        <div><strong>{missed}</strong><span>Missed</span></div>
      </div>

      <div className="apl-cal">
        <div className="apl-cal__head">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => move(-1)} disabled={key <= minKey}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <div className="apl-cal__title">
            <strong>{MONTHS[view.m] + " " + view.y}</strong>
            <span>{monthHeld ? monthPresent + " of " + plural(monthHeld, "class", "classes") + " counted" : key > today.getFullYear() * 12 + today.getMonth() ? "Coming up" : "No classes on Chalkpad"}</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => move(1)} disabled={key >= maxKey}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <div className="apl-grid" role="grid" aria-label={MONTHS[view.m] + " " + view.y}>
          {DOW.map((d) => <span key={d} className="apl-dow">{d.slice(0, 1)}</span>)}
          {monthCells(view.y, view.m).map((d, i) => {
            if (!d) return <span key={"x" + i} />;
            const s = iso(d);
            const marks = byDate[s];
            const isToday = s === todayIso;
            if (marks) {
              const tone = dayTone(marks);
              return (
                <button key={s} type="button" className={"apl-day is-" + tone + (isToday ? " is-today" : "") + (picked === s ? " is-picked" : "")}
                  onClick={() => setPicked(picked === s ? null : s)}
                  aria-label={dayLabel(s) + ": " + marks.map((m) => MARK[m.mark]).join(", ")}>
                  <span className="apl-day__num">{d.getDate()}</span>
                  <span className="apl-day__n">{marks.length}</span>
                </button>
              );
            }
            if (plannable(s, d)) {
              const v = plan[s];
              const n = classesOn(d);
              return (
                <button key={s} type="button" className={"apl-day is-class" + (v ? " is-" + v : "") + (isToday ? " is-today" : "")}
                  onClick={() => cycle(s)}
                  aria-label={dayLabel(s) + ", " + plural(n, "class", "classes") + ": " + (v === "go" ? "attending" : v === "skip" ? "bunking" : "not planned")}>
                  <span className="apl-day__num">{d.getDate()}</span>
                  <span className="apl-day__n">{n}</span>
                </button>
              );
            }
            return <span key={s} className={"apl-day is-none" + (isToday ? " is-today" : "")} aria-hidden="true"><span className="apl-day__num">{d.getDate()}</span></span>;
          })}
        </div>
        {picked && byDate[picked] && (
          <p className="apl-detail">
            <strong>{dayLabel(picked)}</strong>
            {byDate[picked].map((m, i) => (
              <span key={i} className={"apl-detail__mark is-" + m.mark.toLowerCase()}>{"Class " + m.period + ": " + MARK[m.mark]}</span>
            ))}
          </p>
        )}
        <div className="apl-legend" aria-hidden="true">
          <span><i className="is-present" />Present</span>
          <span><i className="is-absent" />Absent</span>
          <span><i className="is-leave" />DL / ML</span>
          <span><i className="is-class" />Class day</span>
        </div>
      </div>

      <div className={"apl-sim" + (planned ? (endPct >= goal ? " is-safe" : " is-danger") : "")}>
        <div className="segmented segmented--sm apl-sim__mode" role="group" aria-label="Duty and medical leave">
          <button type="button" className={withLeave ? "is-active" : ""} aria-pressed={withLeave} onClick={() => setWithLeave(true)}>With DL / ML</button>
          <button type="button" className={!withLeave ? "is-active" : ""} aria-pressed={!withLeave} onClick={() => setWithLeave(false)}>Without DL / ML</button>
        </div>
        <div className="apl-sim__row" aria-live="polite">
          <div className="apl-sim__pct">
            {planned > 0 && <><span className="apl-sim__from">{nowPct.toFixed(1) + "%"}</span><Icon name="arrowRight" size={16} /></>}
            <strong>{endPct.toFixed(1) + "%"}</strong>
            {planned > 0 && Math.abs(delta) >= 0.05 && (
              <span className={"apl-sim__delta" + (delta > 0 ? " is-up" : " is-down")}>{(delta > 0 ? "+" : "") + delta.toFixed(1)}</span>
            )}
          </div>
          {planned > 0 && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPlan({})}>Reset</button>}
        </div>
        {planned > 0 ? (
          <div className="apl-sim__chips">
            <span className="apl-chip is-go">{"Attending " + go}</span>
            <span className="apl-chip is-skip">{"Bunking " + skip}</span>
          </div>
        ) : (
          <p className="apl-sim__hint"><Icon name="info" size={14} />Tap a class day to plan it: once to attend, twice to bunk, three times to clear.</p>
        )}
        <p className="apl-sim__verdict">{verdict}</p>
      </div>

      {!hasTimetable && (
        <p className="apl-source">
          {Object.keys(pattern).length
            ? "Class days are guessed from your last four weeks on Chalkpad. "
            : "No recent classes on Chalkpad to guess class days from. "}
          <button type="button" className="link-btn" onClick={onImport}>Import this week's timetable</button>
          {" for the exact days."}
        </p>
      )}
    </div>
  );
}
