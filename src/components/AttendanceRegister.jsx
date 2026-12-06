import { useEffect, useMemo, useState } from "react";
import { useModalClose } from "./modal/ModalProvider.jsx";
import { store } from "../lib/storage.js";
import { portalState } from "../lib/portal.js";
import { subjectVar } from "../lib/colors.js";
import { loadRegister } from "../lib/schedule.js";

/* =========================================================
   The attendance register, every subject at once.

   Chalkpad shows it as one wide table per subject: a column per
   class, numbered, scrolled sideways. Here it reads top to
   bottom instead, newest day first, grouped by month:

     27  Thu   Database Management System   P P
               Statistics and Data Eng.     A

   Each day says its weekday; each class is a coloured mark
   (P present, A absent, DL / ML leave). Filter to one subject
   or to absences only.
   ========================================================= */

const MARK = { P: "Present", A: "Absent", DL: "Duty leave", ML: "Medical leave" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

function tallyOf(classes) {
  const t = { held: 0, P: 0, A: 0, leave: 0 };
  for (const c of classes) {
    t.held++;
    if (c.mark === "P") t.P++; else if (c.mark === "A") t.A++; else t.leave++;
  }
  return t;
}

/* "45 of 48 present · 3 absent" */
function tallyText(t) {
  return t.P + " of " + plural(t.held, "class", "classes") + " present" +
    (t.A ? " · " + t.A + " absent" : "") + (t.leave ? " · " + t.leave + " on leave" : "");
}

export default function AttendanceRegister() {
  const close = useModalClose();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [only, setOnly] = useState("all");      // "all" or a course code
  const [absences, setAbsences] = useState(false);

  useEffect(() => {
    let live = true;
    loadRegister((portalState().link || {}).lastOkAt).then((d) => { if (live) setData(d); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  /* Course code → { name, color }, from the student's own subjects where the
     code is matched to one, else Chalkpad's name. */
  const subjects = useMemo(() => {
    if (!data || !data.register) return [];
    const map = data.map || {};
    const portalNames = Object.fromEntries((((portalState().link || {}).subjects) || []).map((s) => [s.code, s.name]));
    return Object.keys(data.register).filter((code) => data.register[code].length).map((code) => {
      const mine = map[code] && store.subjects.byId(map[code]);
      return { code, name: mine ? mine.name : portalNames[code] || code, color: mine ? mine.color : null };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);

  /* Newest month first; each month's days newest first; each day's classes
     grouped by subject, in period order. */
  const months = useMemo(() => {
    if (!data || !data.register) return [];
    const byDay = {};
    for (const s of subjects) {
      if (only !== "all" && s.code !== only) continue;
      for (const [date, period, mark] of data.register[s.code]) (byDay[date] ||= []).push({ code: s.code, period, mark });
    }
    const out = [];
    for (const date of Object.keys(byDay).sort().reverse()) {
      let classes = byDay[date].sort((a, b) => a.period - b.period);
      if (absences && !classes.some((c) => c.mark === "A")) continue;
      const d = parse(date);
      const key = d.getFullYear() * 12 + d.getMonth();
      if (!out.length || out[out.length - 1].key !== key) out.push({ key, label: MONTHS[d.getMonth()] + " " + d.getFullYear(), days: [], all: [] });
      const month = out[out.length - 1];
      month.all.push(...classes);
      const groups = [];
      for (const s of subjects) {
        const mine = classes.filter((c) => c.code === s.code);
        if (mine.length) groups.push({ subject: s, classes: mine });
      }
      month.days.push({ date, d, groups, absent: classes.some((c) => c.mark === "A") });
    }
    return out;
  }, [data, subjects, only, absences]);

  /* Totals for the chosen subject, whichever days are shown. */
  const { overallAll, absentDays } = useMemo(() => {
    const all = [], days = new Set();
    if (data && data.register) {
      for (const sub of subjects) {
        if (only !== "all" && sub.code !== only) continue;
        for (const [date, , mark] of data.register[sub.code]) { all.push({ mark }); if (mark === "A") days.add(date); }
      }
    }
    return { overallAll: tallyOf(all), absentDays: days.size };
  }, [data, subjects, only]);
  const todayIso = iso(new Date());
  const yesterdayIso = iso(new Date(Date.now() - 864e5));

  let body;
  if (failed) body = <p className="text-small muted" style={{ margin: 0 }}>Couldn't load the register. Try again after the next sync.</p>;
  else if (!data) body = <p className="text-small muted" style={{ margin: 0 }}>Loading the register…</p>;
  else if (!subjects.length) body = <p className="text-small muted" style={{ margin: 0 }}>Chalkpad's register isn't here yet. It arrives with the next sync.</p>;
  else {
    body = (
      <>
        {/* The day filter is the main control: a switch with the count of
            absent days, so it's seen, not a checkbox under the chips. */}
        <div className="areg-bar">
          <div className="areg-view" role="group" aria-label="Which days">
            <button type="button" className={!absences ? "is-on" : ""} aria-pressed={!absences} onClick={() => setAbsences(false)}>
              All days
            </button>
            <button type="button" className={"is-absent" + (absences ? " is-on" : "")} aria-pressed={absences} onClick={() => setAbsences(true)}>
              Absent days<span className="areg-view__n">{absentDays}</span>
            </button>
          </div>
          <div className="areg-chips" role="group" aria-label="Subject">
            <button type="button" className={"areg-chip" + (only === "all" ? " is-on" : "")} aria-pressed={only === "all"} onClick={() => setOnly("all")}>
              All subjects
            </button>
            {subjects.map((s) => (
              <button key={s.code} type="button" className={"areg-chip" + (only === s.code ? " is-on" : "")} aria-pressed={only === s.code}
                style={subjectVar(s.color)} onClick={() => setOnly(only === s.code ? "all" : s.code)}>
                <i className="areg-dot" aria-hidden="true" />{s.name}
              </button>
            ))}
          </div>
        </div>

        <div className="areg-stats" role="status">
          <div className="areg-stat"><strong>{overallAll.held ? ((overallAll.P / overallAll.held) * 100).toFixed(1) + "%" : "—"}</strong><span>Attended</span></div>
          <div className="areg-stat is-p"><strong>{overallAll.P}</strong><span>{"Present of " + overallAll.held}</span></div>
          <div className="areg-stat is-a"><strong>{overallAll.A}</strong><span>Absent</span></div>
          <div className="areg-stat is-l"><strong>{overallAll.leave}</strong><span>On leave (DL / ML)</span></div>
        </div>

        {months.length === 0 ? (
          <p className="areg-empty">{absences ? "No absent days here. Nice." : "No classes yet."}</p>
        ) : months.map((m) => {
          const t = tallyOf(m.all);
          return (
            <section key={m.key} className="areg-month" aria-label={m.label}>
              <header className="areg-month__head">
                <strong>{m.label}</strong>
                <span>{absences ? plural(m.days.length, "absent day", "absent days") : tallyText(t)}</span>
              </header>
              <ol className="areg-days">
                {m.days.map((day) => (
                  <li key={day.date} className={"areg-day" + (day.absent ? " has-absence" : "") + (day.date === todayIso ? " is-today" : "")}>
                    <div className="areg-date">
                      <span className="areg-date__num">{day.d.getDate()}</span>
                      <span className="areg-date__dow">{DAYS[day.d.getDay()]}</span>
                      {(day.date === todayIso || day.date === yesterdayIso) && (
                        <span className="areg-date__rel">{day.date === todayIso ? "Today" : "Yesterday"}</span>
                      )}
                    </div>
                    <div className="areg-classes">
                      {day.groups.map((g) => (
                        <div key={g.subject.code} className="areg-class" style={subjectVar(g.subject.color)}>
                          {only === "all" && <span className="areg-class__name"><i className="areg-dot" aria-hidden="true" />{g.subject.name}</span>}
                          <span className="areg-marks">
                            {g.classes.map((c, i) => (
                              <span key={i} className={"areg-mark is-" + c.mark.toLowerCase()} title={"Class " + c.period + ": " + MARK[c.mark]}>
                                <b>{c.mark}</b><span>{MARK[c.mark]}</span>
                              </span>
                            ))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </>
    );
  }

  return (
    <>
      <div className="modal__body stack areg" style={{ gap: 16 }}>{body}</div>
      <div className="modal__footer">
        <button type="button" className="btn btn--primary" onClick={close}>Done</button>
      </div>
    </>
  );
}
