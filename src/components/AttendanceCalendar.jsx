import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import Icon from "./Icon.jsx";
import { useModalClose } from "./modal/ModalProvider.jsx";
import { api } from "../lib/api.js";
import { store } from "../lib/storage.js";
import { countsFor, attendanceTarget, classHours } from "../lib/attendance.js";
import { portalState } from "../lib/portal.js";

/* =========================================================
   One subject, two views:

   Plan ahead   the class days coming up, each one marked Go,
                Skip or No class (a holiday), and where the
                percentage lands. Nothing is hidden behind
                repeated taps: every day says what it will do.
   Day by day   the Chalkpad register as a month calendar, one
                dot per class; tap a day for its periods.

   Upcoming days come from the Synora timetable (the college's
   weekly PDF), which is exact. Without one, from the register:
   the weekdays this subject was held on in at least two of the
   last four weeks — a guess, and the view says so.
   ========================================================= */

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MARK = { P: "present", A: "absent", DL: "duty leave", ML: "medical leave" };
const RANGES = [{ weeks: 1, label: "This week" }, { weeks: 2, label: "2 weeks" }, { weeks: 4, label: "4 weeks" }, { weeks: 8, label: "8 weeks" }];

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
  const subject = store.subjects.byId(subjectId);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState("plan");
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

  const counts = countsFor(subjectId);
  const goal = attendanceTarget();

  return (
    <>
      <div className="modal__body stack" style={{ gap: 16 }}>
        <div className="segmented segmented--sm attplan-tabs" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={tab === "plan"} className={tab === "plan" ? "is-active" : ""} onClick={() => setTab("plan")}>Plan ahead</button>
          <button type="button" role="tab" aria-selected={tab === "days"} className={tab === "days" ? "is-active" : ""} onClick={() => setTab("days")}>Day by day</button>
        </div>

        {tab === "plan" ? (
          <Planner pattern={pattern} hasTimetable={hasTimetable} byDate={byDate} todayIso={todayIso} counts={counts} goal={goal}
            loading={!data && !failed} onImport={() => { close(); navigate("/timetable?scan=1"); }} subjectName={subject ? subject.name : ""} />
        ) : (
          <History entries={entries} byDate={byDate} todayIso={todayIso} failed={failed} loading={!data && !failed} />
        )}
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--primary" onClick={close}>Done</button>
      </div>
    </>
  );
}

/* ---- Plan ahead ---- */

function Planner({ pattern, hasTimetable, byDate, todayIso, counts, goal, loading, onImport, subjectName }) {
  const [weeks, setWeeks] = useState(2);
  const [choice, setChoice] = useState({});      // date → "skip" | "off" (anything else: going)
  const [extra, setExtra] = useState({});        // date → classes, days added by hand
  const [adding, setAdding] = useState("");
  const [withLeave, setWithLeave] = useState(true);

  /* Today (if the register has nothing for it yet) and the days after,
     on the subject's class weekdays, plus any day added by hand. */
  const days = useMemo(() => {
    const out = [];
    const start = parse(todayIso);
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i);
      const s = iso(d);
      if (i === 0 && byDate[s]) continue;
      const n = extra[s] || pattern[d.getDay()] || 0;
      if (n) out.push({ date: s, n, added: !!extra[s] && !pattern[d.getDay()] });
    }
    for (const [s, n] of Object.entries(extra)) if (!out.some((x) => x.date === s)) out.push({ date: s, n, added: true });
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }, [weeks, pattern, byDate, todayIso, extra]);

  const held = counts.total;
  const present = withLeave ? counts.attended + counts.dl + counts.ml : counts.attended;
  const nowPct = held ? (present / held) * 100 : 0;
  let go = 0, skip = 0;
  for (const d of days) {
    if (choice[d.date] === "off") continue;
    if (choice[d.date] === "skip") skip += d.n; else go += d.n;
  }
  const planned = go + skip;
  const thenPct = held + planned ? ((present + go) / (held + planned)) * 100 : 0;
  /* How many of the planned classes can be skipped and still end at goal. */
  const canSkip = Math.max(0, Math.min(planned, Math.floor(present + planned - (goal / 100) * (held + planned) + 1e-9)));
  const recover = classesToRecover(present + go, held + planned, goal);
  const safe = thenPct >= goal;

  const set = (date, value) => setChoice((c) => {
    const next = { ...c };
    if (value === "go") delete next[date]; else next[date] = value;
    return next;
  });
  const setAll = (value) => setChoice(value === "go" ? {} : Object.fromEntries(days.map((d) => [d.date, value])));

  function addDay(e) {
    e.preventDefault();
    if (!adding || adding < todayIso) return;
    const wd = parse(adding).getDay();
    setExtra((x) => ({ ...x, [adding]: (x[adding] || pattern[wd] || 0) + 1 }));
    setChoice((c) => { const next = { ...c }; delete next[adding]; return next; });
    setAdding("");
  }

  if (loading && !hasTimetable) return <p className="text-small muted" style={{ margin: 0 }}>Reading your classes…</p>;

  let say = "";
  if (planned > 0) {
    say = !skip ? "Going to all " + planned + ". " : !go ? "Skipping all " + planned + ". " : "Going to " + go + ", skipping " + skip + ". ";
    if (!safe) say += "That's under " + goal + "%" + (recover ? ": you'd then need " + plural(recover, "more class", "more classes") + ", attending every one." : ".");
    else if (canSkip > skip) say += "You could skip " + (canSkip - skip) + " more and still be at " + goal + "%.";
    else if (skip > 0) say += "That's the most you can skip and stay at " + goal + "%.";
  }

  return (
    <div className="attplan">
      <div className={"attplan-result" + (planned ? (safe ? " is-safe" : " is-danger") : "")} aria-live="polite">
        <div className="attplan-result__nums">
          <span className="attplan-result__now"><b>{nowPct.toFixed(1) + "%"}</b><small>now</small></span>
          <Icon name="arrowRight" size={18} />
          <span className="attplan-result__then"><b>{(planned ? thenPct : nowPct).toFixed(1) + "%"}</b><small>{planned ? "after " + plural(planned, "class", "classes") : "nothing planned"}</small></span>
        </div>
        {say && <p className="attplan-result__say">{say}</p>}
      </div>

      <div className="attplan-controls">
        <div className="segmented segmented--sm" role="group" aria-label="How far ahead">
          {RANGES.map((r) => (
            <button key={r.weeks} type="button" className={weeks === r.weeks ? "is-active" : ""} aria-pressed={weeks === r.weeks} onClick={() => setWeeks(r.weeks)}>{r.label}</button>
          ))}
        </div>
        <label className="check-row attplan-leave">
          <input type="checkbox" checked={withLeave} onChange={(e) => setWithLeave(e.target.checked)} />
          <span>Count DL / ML as present</span>
        </label>
      </div>

      {!hasTimetable && (
        <div className="attplan-source">
          <Icon name="info" size={15} />
          <span>
            {Object.keys(pattern).length
              ? "Class days are guessed from your last four weeks on Chalkpad. Import this week's timetable for the exact days."
              : "No recent classes for " + (subjectName || "this subject") + " on Chalkpad. Import this week's timetable to plan."}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onImport}>Import timetable</button>
        </div>
      )}

      {days.length > 0 ? (
        <>
          <div className="attplan-bulk">
            <span className="text-small muted">{plural(days.length, "class day", "class days")}</span>
            <button type="button" className="link-btn" onClick={() => setAll("go")}>Go to all</button>
            <button type="button" className="link-btn" onClick={() => setAll("skip")}>Skip all</button>
          </div>
          <ul className="attplan-days">
            {days.map((d) => {
              const v = choice[d.date] || "go";
              return (
                <li key={d.date} className={"attplan-day is-" + v}>
                  <div className="attplan-day__when">
                    <strong>{d.date === todayIso ? "Today" : dayLabel(d.date)}</strong>
                    <span>{plural(d.n, "class", "classes") + (d.added ? " · added" : "")}</span>
                  </div>
                  <div className="attplan-choice" role="radiogroup" aria-label={dayLabel(d.date)}>
                    {[["go", "Go"], ["skip", "Skip"], ["off", "No class"]].map(([value, label]) => (
                      <button key={value} type="button" role="radio" aria-checked={v === value}
                        className={"attplan-choice__btn attplan-choice__btn--" + value + (v === value ? " is-on" : "")}
                        onClick={() => set(d.date, value)}>{label}</button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-small muted" style={{ margin: 0 }}>No class days for this subject in that time.</p>
      )}

      <form className="attplan-add" onSubmit={addDay}>
        <label className="text-small" htmlFor="attplan-add">An extra class, like a makeup day?</label>
        <input id="attplan-add" className="input input--sm" type="date" min={todayIso} value={adding} onChange={(e) => setAdding(e.target.value)} />
        <button type="submit" className="btn btn--ghost btn--sm" disabled={!adding}>Add</button>
      </form>
    </div>
  );
}

/* ---- Day by day (the register) ---- */

function History({ entries, byDate, todayIso, failed, loading }) {
  const today = parse(todayIso);
  /* Opens on the month of the latest class (this month, once it has one). */
  const latest = entries.length ? parse(entries.reduce((m, e) => (e[0] > m ? e[0] : m), entries[0][0])) : today;
  const [view, setView] = useState({ y: latest.getFullYear(), m: latest.getMonth() });
  const [picked, setPicked] = useState(null);

  if (failed) return <p className="text-small muted" style={{ margin: 0 }}>Couldn't load the day-by-day register. Try again after the next sync.</p>;
  if (loading) return <p className="text-small muted" style={{ margin: 0 }}>Loading the register…</p>;
  if (!entries.length) return <p className="text-small muted" style={{ margin: 0 }}>Chalkpad's day-by-day register for this subject isn't here yet. It arrives with the next sync.</p>;

  const first = entries.reduce((m, e) => (e[0] < m ? e[0] : m), entries[0][0]);
  const firstDate = parse(first);
  const minKey = firstDate.getFullYear() * 12 + firstDate.getMonth();
  const maxKey = today.getFullYear() * 12 + today.getMonth();
  const key = view.y * 12 + view.m;
  const move = (delta) => {
    const k = Math.min(maxKey, Math.max(minKey, key + delta));
    setView({ y: Math.floor(k / 12), m: k % 12 });
    setPicked(null);
  };
  const tally = { P: 0, A: 0, DL: 0, ML: 0 };
  for (const [, , mark] of entries) tally[mark] = (tally[mark] || 0) + 1;

  return (
    <div>
      <div className="cal__head attcal-head">
        <span className="cal__month">{MONTHS[view.m] + " " + view.y}</span>
        <div className="cal__nav">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => move(-1)} disabled={key <= minKey}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => move(1)} disabled={key >= maxKey}>
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
      </div>
      <div className="attcal" role="grid" aria-label={"Attendance in " + MONTHS[view.m] + " " + view.y}>
        {DOW.map((d) => <span key={d} className="cal-dow">{d}</span>)}
        {monthCells(view.y, view.m).map((d, i) => {
          if (!d) return <span key={"x" + i} />;
          const s = iso(d);
          const marks = byDate[s] || [];
          const cls = "attcal__day" + (s === todayIso ? " is-today" : "") + (marks.length ? " has-classes" : "") + (picked === s ? " is-picked" : "");
          const said = marks.length ? marks.map((m) => MARK[m.mark]).join(", ") : "no class";
          const body = (
            <>
              <span className="attcal__num">{d.getDate()}</span>
              {marks.length > 0 && (
                <span className="attcal__marks" aria-hidden="true">
                  {marks.map((m, j) => <i key={j} className={"attcal__mark attcal__mark--" + m.mark.toLowerCase()} />)}
                </span>
              )}
            </>
          );
          return marks.length ? (
            <button key={s} type="button" className={cls} onClick={() => setPicked(picked === s ? null : s)} aria-label={d.toDateString() + ": " + said}>{body}</button>
          ) : (
            <span key={s} className={cls} role="gridcell" aria-label={d.toDateString() + ": " + said}>{body}</span>
          );
        })}
      </div>
      {picked && byDate[picked] && (
        <p className="attcal-detail">
          <strong>{dayLabel(picked)}</strong>
          {byDate[picked].map((m, i) => (
            <span key={i} className={"attcal-detail__mark is-" + m.mark.toLowerCase()}>{"Period " + m.period + ": " + MARK[m.mark]}</span>
          ))}
        </p>
      )}
      <div className="attcal-legend" aria-hidden="true">
        <span><i className="attcal__mark attcal__mark--p" />Present</span>
        <span><i className="attcal__mark attcal__mark--a" />Absent</span>
        <span><i className="attcal__mark attcal__mark--dl" />DL / ML</span>
      </div>
      <p className="text-small muted" style={{ margin: "8px 0 0" }}>
        {tally.P + " present, " + tally.A + " absent" + (tally.DL + tally.ML ? ", " + (tally.DL + tally.ML) + " on leave" : "") +
          " since " + firstDate.toLocaleDateString(undefined, { day: "numeric", month: "short" }) + ". Tap a day to see its periods."}
      </p>
    </div>
  );
}
