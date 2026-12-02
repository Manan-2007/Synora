import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import Icon from "../components/Icon.jsx";
import { UserAvatar } from "../components/AvatarArt.jsx";
import TaskRow from "../components/tasks/TaskRow.jsx";
import { useTaskForm } from "../components/tasks/TaskForm.jsx";
import useStore from "../hooks/useStore.js";
import { profile, store, session } from "../lib/storage.js";
import { derive } from "../lib/engine.js";
import { allTasks, toggleComplete } from "../lib/tasks.js";
import { daysUntil, clamp, toISODate } from "../lib/util.js";
import { subjectVar } from "../lib/colors.js";
import { InstallBanner } from "../components/InstallGuide.jsx";
import Tour from "../components/Tour.jsx";
import { overall } from "../lib/semesters.js";
import { classesToMark, markClass, analyse, classHours } from "../lib/attendance.js";
import ProgressRing from "../components/ProgressRing.jsx";
import AttendanceCalendar from "../components/AttendanceCalendar.jsx";
import { useModal } from "../components/modal/ModalProvider.jsx";
import usePortal from "../hooks/usePortal.js";
import { ago } from "../lib/portal.js";
import { isAutoTimetable } from "../lib/schedule.js";
import { toast } from "../lib/toast.js";
import { formatTime } from "../lib/time.js";

/* =========================================================
   Home. Attendance first, because that's what students open
   Synora for:

     1. a short hello (name, date, course)
     2. attendance: overall, then every subject riskiest first,
        each with what it can afford ("can bunk 6" / "attend 3");
        tap one for its calendar and planner
     3. today's classes, each marked safe to skip or not
     4. tasks due soon, only when there are some

   Everything else (badges, focus, notes, the calendar) lives on
   its own page, a tap away in the menu.
   ========================================================= */

/* Late night (midnight–5am) is still "evening", not morning. */
/* After a class ends: did you go? One tap updates the attendance counts
   (lib/attendance.js markClass) by the class's length in hours; each class
   is asked about once a day. */
/* ---- End of the week: same timetable next week? ----
   From Friday noon to Sunday, if there is a timetable, ask once per week
   (remembered on this device). "It changed" opens the timetable import:
   the college's class-wise PDF (read on the device, labs folded into
   their subject) or a photo — or the timetable page to edit by hand. */
function nextMonday(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((8 - now.getDay()) % 7 || 7));
  return toISODate(d);
}
const weekKey = () => "synora-tt-week:" + (session.username() || "");

function WeekCheck() {
  const navigate = useNavigate();
  const [now] = useState(() => new Date());
  const [answered, setAnswered] = useState(() => {
    try { return localStorage.getItem(weekKey()) === nextMonday(now); } catch { return true; }
  });
  const [changed, setChanged] = useState(false);
  const day = now.getDay();
  const endOfWeek = day === 6 || day === 0 || (day === 5 && now.getHours() >= 12);
  const list = store.get("timetable");
  /* A timetable Synora keeps filled from Chalkpad needs no weekly check. */
  if (answered || !endOfWeek || !list.length || isAutoTimetable(list)) return null;

  function remember() {
    try { localStorage.setItem(weekKey(), nextMonday(now)); } catch { /* storage blocked */ }
    setAnswered(true);
  }

  return (
    <div className="card attend-ask week-check">
      <h2 className="attend-ask__title">Same timetable next week?</h2>
      {!changed ? (
        <>
          <p className="text-small muted" style={{ margin: "0 0 12px" }}>Keeps your classes, reminders and attendance prompts right.</p>
          <div className="attend-ask__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => { remember(); toast.success("Got it", "Next week keeps the same timetable."); }}>
              Yes, same as this week
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setChanged(true)}>No, it changed</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-small muted" style={{ margin: "0 0 12px" }}>Pick the college's new timetable PDF (or a photo of it), or change the classes by hand.</p>
          <div className="attend-ask__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => { remember(); navigate("/timetable?scan=1"); }}>
              <Icon name="file" size={14} />Upload the new timetable
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => { remember(); navigate("/timetable"); }}>Edit by hand</button>
          </div>
        </>
      )}
    </div>
  );
}

const hoursLabel = (h) => (h > 1 ? h + " hours" : "1 hour");

/* Records one answer and says what it did. */
function answerClass(classId, subject, outcome, date) {
  const r = markClass(classId, outcome, date);
  if (!r) return false;
  if (outcome === "cancelled") toast("Not counted", subject + " wasn't held, so attendance is unchanged.");
  else toast.success(outcome === "attended" ? "Marked present" : "Marked absent",
    subject + " counts as " + hoursLabel(r.hours) + " · now " + r.pct.toFixed(0) + "% (" + (r.attended + r.dl + r.ml) + " of " + r.total + ").");
  return true;
}

function AttendancePrompt() {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60000);   // classes finish while the page is open
    return () => clearInterval(t);
  }, []);

  /* A tap on a notification's "Attended" / "Missed" button lands here as
     /dashboard?attend=<class id>&date=<day>&outcome=<answer> (public/sw.js). */
  const [params, setParams] = useSearchParams();
  const handled = useRef(false);
  useEffect(() => {
    const id = params.get("attend");
    if (!id || handled.current) return;
    handled.current = true;
    const entry = store.get("timetable").find((c) => c.id === id);
    const subject = entry ? store.subjects.nameOf(entry.subjectId) || "That class" : "That class";
    const done = answerClass(id, subject, params.get("outcome"), params.get("date") || undefined);
    if (!done && entry) toast("Already recorded", subject + " was answered for that day, so nothing changed.");
    setParams({}, { replace: true });
  }, [params, setParams]);

  const list = classesToMark();
  if (!list.length) return null;
  const answer = (c, outcome) => answerClass(c.id, c.subject, outcome);

  return (
    <section className="card card--pad attend-ask" aria-labelledby="attend-ask-title">
      <h2 className="attend-ask__title" id="attend-ask-title">Did you attend?</h2>
      <div className="attend-ask__list">
        {list.map((c) => (
          <div className="attend-ask__row" key={c.id}>
            <span className="subject-dot" style={subjectVar(c.color)} aria-hidden="true"></span>
            <span className="attend-ask__what">
              <strong>{c.subject}</strong>
              <span className="text-small muted">{" " + c.time + (c.room ? " · " + c.room : "") + (c.hours > 1 ? " · counts as " + c.hours : "")}</span>
            </span>
            <span className="attend-ask__actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => answer(c, "attended")}>Attended</button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => answer(c, "missed")}>Missed</button>
              <button type="button" className="btn btn--ghost btn--sm attend-ask__skip" onClick={() => answer(c, "cancelled")}
                aria-label={"Class cancelled: " + c.subject}>Cancelled</button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* First steps for a new workspace. Each ticks itself off from what's
   actually there; the card goes away once all are done, or when closed
   (remembered in meta, so on every device). */
function GettingStarted() {
  const meta = store.get("meta");
  if (meta.checklistDismissed) return null;
  const steps = [
    { done: store.subjects.all().length > 0, label: "Add your subjects and their credits", to: "/settings" },
    { done: store.get("timetable").length > 0, label: "Set up your weekly timetable", to: "/timetable" },
    { done: allTasks().length > 0, label: "Add your first task or deadline", to: "/tasks" },
    { done: store.get("attendance").some((a) => Number(a.total) > 0), label: "Record your attendance so far", to: "/attendance" },
    { done: (store.get("cgpa").subjects || []).some((g) => g.grade), label: "Enter a grade to see your CGPA", to: "/cgpa" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const close = () => store.update("meta", (m) => ({ ...m, checklistDismissed: true }));

  return (
    <section className="card card--pad checklist" aria-labelledby="checklist-title">
      <div className="checklist__head">
        <div>
          <h2 className="checklist__title" id="checklist-title">Get started with Synora</h2>
          <p className="text-small muted" style={{ margin: 0 }}>{done + " of " + steps.length + " done"}</p>
        </div>
        <button type="button" className="icon-btn" aria-label="Hide this checklist" onClick={close}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="checklist__bar" aria-hidden="true"><span style={{ width: (done / steps.length) * 100 + "%" }}></span></div>
      <ol className="checklist__list">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? "is-done" : ""}>
            <span className="checklist__mark" aria-hidden="true">{s.done && <Icon name="check" size={12} />}</span>
            {s.done
              ? <span>{s.label}<span className="visually-hidden"> (done)</span></span>
              : <Link to={s.to}>{s.label}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function greeting(now) {
  const h = now.getHours();
  if (h >= 5 && h < 12) return "Good morning";
  if (h >= 12 && h < 17) return "Good afternoon";
  return "Good evening";
}

/* Shown while the page opens, then faded out — as dashboard.html did. */
function DashboardLoader() {
  const [phase, setPhase] = useState("shown");
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPhase("hidden"));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (phase !== "hidden") return undefined;
    const timer = window.setTimeout(() => setPhase("gone"), 400);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "gone") return null;
  return (
    <div className={"loader" + (phase === "hidden" ? " is-hidden" : "")} id="app-loader">
      <span className="loader__mark">Synora</span>
      <span className="loader__tag">organize · focus · progress</span>
      <span className="loader__dots" aria-hidden="true"><span></span><span></span><span></span></span>
    </div>
  );
}

/* ---- Attendance: overall, then each subject, riskiest first ---- */

const SAFE = "var(--status-low)", RISK = "var(--status-high)";

/* What a subject can afford, in a few words. */
function afford(a, ended) {
  if (ended) return { text: "Classes ended", tone: "muted" };
  if (!a.recorded) return { text: "No classes yet", tone: "muted" };
  if (a.status === "danger") return { text: "Attend " + a.need + " in a row", tone: "risk" };
  if (!a.canMiss) return { text: "Don't bunk the next one", tone: "warn" };
  return { text: "Can bunk " + a.canMiss, tone: "safe" };
}

function AttendanceHome({ att, link, onOpen }) {
  const p = profile.get();
  const linked = !!(link && link.state === "active" && link.mapped);
  /* Subjects Chalkpad stopped marking three weeks before the rest have ended. */
  const marked = {};
  for (const s of (link && link.subjects) || []) if (s.to && link.map && link.map[s.code]) marked[link.map[s.code]] = s.to;
  const newest = Object.values(marked).reduce((m, d) => (d > m ? d : m), "");
  const ended = (id) => !!(newest && marked[id] && (new Date(newest) - new Date(marked[id])) / 864e5 > 21);

  const rows = att.subjects.map((r) => ({ r, a: analyse(r), ended: ended(r.subjectId) }));
  const rank = ({ a, ended: e }) => (e ? 3 : !a.recorded ? 2 : a.status === "danger" ? 0 : 1);
  rows.sort((x, y) => rank(x) - rank(y) || (rank(x) === 0 ? x.a.pct - y.a.pct : (x.a.canMiss ?? 0) - (y.a.canMiss ?? 0)));

  const val = att.overall;
  const below = val !== null && val < att.target;
  const atRisk = rows.filter((x) => !x.ended && x.a.status === "danger").length;
  const total = overall();

  return (
    <section className="card home-att" aria-labelledby="home-att-title">
      <div className="home-att__top">
        <ProgressRing frac={val === null ? 0 : clamp(val / 100, 0, 1)} color={val === null ? undefined : below ? RISK : SAFE}
          value={val === null ? "—" : val.toFixed(1) + "%"} label="attendance" />
        <div className="home-att__sum">
          <h2 id="home-att-title" className="home-att__title">
            {val === null ? "No attendance yet" : atRisk ? atRisk + (atRisk === 1 ? " subject" : " subjects") + " below " + att.target + "%" : "All subjects above " + att.target + "%"}
          </h2>
          <p className="home-att__line">
            {linked ? <><Icon name="cloudCheck" size={14} />{"From Chalkpad · updated " + (link.lastOkAt ? ago(link.lastOkAt) : "—")}</>
              : val === null ? "Connect Chalkpad in Settings and it fills itself in." : "Target " + att.target + "%"}
          </p>
          {total.value !== null && (
            <Link className="home-att__cgpa" to="/cgpa">CGPA <strong>{total.value.toFixed(2)}</strong><Icon name="chevronRight" size={14} /></Link>
          )}
        </div>
      </div>

      {rows.length > 0 ? (
        <ul className="home-subjects">
          {rows.map(({ r, a, ended: e }) => {
            const f = afford(a, e);
            const tone = e || !a.recorded ? "" : a.status === "danger" ? " is-risk" : " is-safe";
            return (
              <li key={r.subjectId}>
                <button type="button" className="home-subject" style={subjectVar(r.color)} onClick={() => onOpen(r.subjectId)}
                  aria-label={r.subject + ": " + (a.recorded ? a.pct.toFixed(1) + "%, " : "") + f.text + ". Open its calendar"}>
                  <span className="home-subject__name">{r.subject}</span>
                  <span className={"home-subject__pct" + tone}>{a.recorded ? a.pct.toFixed(1) + "%" : "—"}</span>
                  <span className="home-subject__bar" aria-hidden="true">
                    <span className={"home-subject__fill" + tone} style={{ width: clamp(a.pct, 0, 100) + "%" }} />
                    <span className="home-subject__goal" style={{ left: att.target + "%" }} />
                  </span>
                  <span className={"home-subject__afford is-" + f.tone}>{f.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-small muted" style={{ margin: "16px 0 0" }}>
          {p.rollNo ? "Your subjects arrive with the first sync from Chalkpad." : "Add your subjects in Settings to track attendance."}
        </p>
      )}
      <Link className="home-att__all" to="/attendance">All attendance details<Icon name="chevronRight" size={16} /></Link>
    </section>
  );
}

/* ---- Today's classes, each marked safe to skip or not ---- */

function TodayClasses({ att, now }) {
  const classes = derive.todaysClasses();
  const bySubject = Object.fromEntries(att.subjects.map((r) => [r.subjectId, analyse(r)]));
  const hhmm = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  const weekday = now.toLocaleDateString(undefined, { weekday: "long" });
  return (
    <section className="card home-today" aria-labelledby="home-today-title">
      <div className="card__header">
        <span className="card__title" id="home-today-title">{"Today · " + weekday}</span>
        <Link className="card__link" to="/timetable">Timetable</Link>
      </div>
      <div className="card__body">
        {classes.length ? (
          <ul className="home-classes">
            {classes.map((c) => {
              const a = bySubject[c.subjectId];
              const hours = classHours({ startTime: c.start, endTime: c.end });
              const done = c.end && c.end <= hhmm;
              const ok = a && a.recorded && a.status === "safe" && (a.canMiss || 0) >= hours;
              return (
                <li key={c.id} className={"home-class" + (done ? " is-done" : "")}>
                  <span className="home-class__time">{formatTime(c.start)}</span>
                  <span className="subject-dot" style={subjectVar(c.color)} aria-hidden="true" />
                  <span className="home-class__name">{c.subject}<small>{hours > 1 ? hours + " classes" : "1 class"}{c.room ? " · " + c.room : ""}</small></span>
                  {a && a.recorded && !done && (
                    <span className={"home-class__skip" + (ok ? " is-ok" : " is-no")}>{ok ? "Safe to skip" : "Don't skip"}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-small muted" style={{ margin: 0 }}>No classes today.</p>
        )}
      </div>
    </section>
  );
}

/* ---- Tasks due soon (only when there are some) ---- */

function DueSoon({ onAdd }) {
  const soon = allTasks().filter((t) => t.status !== "completed" && t.deadline && daysUntil(t.deadline) <= 7)
    .sort((a, b) => (a.deadline < b.deadline ? -1 : 1)).slice(0, 4);
  if (!soon.length) return null;
  return (
    <section className="card" aria-labelledby="home-due-title">
      <div className="card__header">
        <span className="card__title" id="home-due-title">Due soon</span>
        <button type="button" className="card__link link-btn" onClick={onAdd}>+ Add task</button>
      </div>
      <div className="card__body" style={{ padding: "8px 24px" }}>
        <div className="tlist">{soon.map((t) => <TaskRow key={t.id} task={t} onToggle={toggleComplete} />)}</div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  useStore();
  const openTaskForm = useTaskForm();
  const modal = useModal();
  const portal = usePortal();
  const [now] = useState(() => new Date());

  const p = profile.get();
  const name = p.firstName || p.username || "there";
  const att = derive.attendance();
  const course = [p.program, p.semester ? "Semester " + p.semester : ""].filter(Boolean).join(" · ");
  const link = portal.link;

  function openSubject(subjectId) {
    const subject = store.subjects.byId(subjectId);
    if (!subject) return;
    const map = (link && link.map) || {};
    const code = Object.keys(map).find((c) => map[c] === subjectId) || null;
    modal.open({ title: subject.name, content: <AttendanceCalendar subjectId={subjectId} code={code} /> });
  }

  return (
    <>
      <DashboardLoader />
      <div className="home">
        {/* Unfinished setup is OFFERED here, not enforced by a redirect. */}
        {!p.onboarded && (
          <div className="card card--pad dash-setup">
            <div>
              <p className="dash-setup__title">Finish setting up your workspace</p>
              <p className="dash-setup__text muted text-small">
                A photo, your attendance target and a look: under a minute, and you can leave halfway.
              </p>
            </div>
            <Link className="btn btn--primary" to="/onboarding">Personalize Synora</Link>
          </div>
        )}
        {p.onboarded && !p.rollNo && <GettingStarted />}
        {p.onboarded && <Tour />}
        <AttendancePrompt />
        <WeekCheck />

        <header className="home-head">
          <UserAvatar size={44} />
          <div>
            <h2 className="home-head__greet">{greeting(now) + ", " + name}</h2>
            <p className="home-head__sub">{[now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }), course].filter(Boolean).join(" · ")}</p>
          </div>
        </header>

        <div className="home-grid">
          <AttendanceHome att={att} link={link} onOpen={openSubject} />
          <div className="stack home-side">
            <TodayClasses att={att} now={now} />
            <DueSoon onAdd={() => openTaskForm(null)} />
          </div>
        </div>
        <InstallBanner />
      </div>
    </>
  );
}
