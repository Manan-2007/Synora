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

  const shown = months.flatMap((m) => m.all);
  const overall = tallyOf(shown);
  const todayIso = iso(new Date());
  const yesterdayIso = iso(new Date(Date.now() - 864e5));

  let body;
  if (failed) body = <p className="text-small muted" style={{ margin: 0 }}>Couldn't load the register. Try again after the next sync.</p>;
  else if (!data) body = <p className="text-small muted" style={{ margin: 0 }}>Loading the register…</p>;
  else if (!subjects.length) body = <p className="text-small muted" style={{ margin: 0 }}>Chalkpad's register isn't here yet. It arrives with the next sync.</p>;
  else {
    body = (
      <>
        <div className="areg-filters">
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
          <label className="check-row areg-absent">
            <input type="checkbox" checked={absences} onChange={(e) => setAbsences(e.target.checked)} />
            <span>Only days I was absent</span>
          </label>
        </div>

        <p className="text-small muted" style={{ margin: 0 }} role="status">
          {absences
            ? plural(months.reduce((n, m) => n + m.days.length, 0), "day", "days") + " with an absence"
            : tallyText(overall)}
        </p>

        {months.length === 0 ? (
          <p className="areg-empty">{absences ? "No absences here. Nice." : "No classes yet."}</p>
        ) : months.map((m) => {
          const t = tallyOf(m.all);
          return (
            <section key={m.key} className="areg-month" aria-label={m.label}>
              <header className="areg-month__head">
                <strong>{m.label}</strong>
                {!absences && <span>{tallyText(t)}</span>}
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
