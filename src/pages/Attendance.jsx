import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useSearchParams } from "react-router";
import Icon from "../components/Icon.jsx";
import ProgressRing from "../components/ProgressRing.jsx";
import { useModal, useModalClose } from "../components/modal/ModalProvider.jsx";
import useStore from "../hooks/useStore.js";
import { store } from "../lib/storage.js";
import { derive, refresh } from "../lib/engine.js";
import { analyse, attendanceTarget, countsFor, isSynced, setCounts, stepCount } from "../lib/attendance.js";
import { portalState, subscribePortal, loadPortal, syncPortalNow, ago } from "../lib/portal.js";
import { toastSyncResult, ReconnectDialog } from "../components/PortalCard.jsx";
import AttendanceCalendar from "../components/AttendanceCalendar.jsx";
import AttendanceRegister from "../components/AttendanceRegister.jsx";
import { clamp } from "../lib/util.js";
import { toast } from "../lib/toast.js";
import { subjectVar } from "../lib/colors.js";
import EmptyArt from "../components/EmptyArt.jsx";

/* =========================================================
   Attendance — the subjects with trackAttendance = true, and
   only those. A subject with the flag off is absent from this
   page, its chart and the warnings, but keeps its credits and
   grade for CGPA. There is deliberately no "track a subject"
   button: a subject is something you already have.
   ========================================================= */

/* Edit — the major changes: name, credits, whether it takes a register
   at all, and a direct correction of the counts (held, attended, DL, ML). It edits the SUBJECT,
   so a rename here shows up in CGPA and the timetable too. */
function EditSubjectForm({ subject }) {
  const close = useModalClose();
  const row = countsFor(subject.id);
  /* Counts from the college portal can't be corrected here: the next sync
     would put the portal's numbers back. */
  const synced = isSynced(subject.id);
  const [values, setValues] = useState({
    name: subject.name,
    total: String(row.total),
    attended: String(row.attended),
    dl: String(row.dl || 0),
    ml: String(row.ml || 0),
    credits: String(subject.credits || ""),
    track: subject.trackAttendance,
  });
  const [errors, setErrors] = useState({});

  const bind = (name) => ({
    value: values[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })),
  });
  const fail = (field, message) => setErrors({ [field]: message });

  function submit() {
    const name = values.name.trim();
    const total = parseInt(values.total, 10);
    const attended = parseInt(values.attended, 10);
    const dl = parseInt(values.dl, 10);
    const ml = parseInt(values.ml, 10);
    const credits = parseInt(values.credits, 10);

    if (!name) return fail("name", "Give the subject a name.");
    const clash = store.subjects.all().some((other) =>
      other.id !== subject.id && other.name.toLowerCase() === name.toLowerCase());
    if (clash) return fail("name", "You already have a subject with that name.");
    if (synced) {
      if (isNaN(credits) || credits < 0) return fail("credits", "Enter the subject's credit value.");
      store.subjects.save({ id: subject.id, name, credits, trackAttendance: values.track });
      close();
      toast.success("Subject updated", name);
      return;
    }
    if (isNaN(total) || total < 0) return fail("total", "Enter how many classes have been held.");
    if (isNaN(attended) || attended < 0) return fail("attended", "Enter how many you attended.");
    if (attended > total) return fail("attended", "You can't attend more classes than were held.");
    if (isNaN(dl) || dl < 0) return fail("dl", "Enter your duty leave (0 if none).");
    if (isNaN(ml) || ml < 0) return fail("ml", "Enter your medical leave (0 if none).");
    if (attended + dl + ml > total) {
      return fail(dl ? "dl" : "ml", "Leave only covers classes you missed: at most " + (total - attended) + " here.");
    }
    if (isNaN(credits) || credits < 0) return fail("credits", "Enter the subject's credit value.");

    store.subjects.save({ id: subject.id, name, credits, trackAttendance: values.track });
    setCounts(subject.id, total, attended, dl, ml);
    close();
    toast.success("Subject updated", values.track ? name : name + " — attendance tracking is now off");
  }

  const fieldClass = (name) => "field" + (errors[name] ? " is-invalid" : "");

  return (
    <>
      <div className="modal__body">
        <form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className={fieldClass("name")} style={{ margin: 0 }}>
            <label className="field__label" htmlFor="ae-name">Subject name</label>
            <input className="input" id="ae-name" maxLength={100} {...bind("name")} />
            <p className="field__hint">Renaming updates this subject everywhere — attendance, CGPA and your timetable.</p>
            <p className="field__error">{errors.name || ""}</p>
          </div>
          <fieldset className="form-grid" disabled={synced} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <div className={fieldClass("total")} style={{ margin: 0 }}>
              <label className="field__label" htmlFor="ae-total">Classes held</label>
              <input className="input" type="number" min="0" id="ae-total" {...bind("total")} />
              <p className="field__error">{errors.total || ""}</p>
            </div>
            <div className={fieldClass("attended")} style={{ margin: 0 }}>
              <label className="field__label" htmlFor="ae-attended">Classes attended</label>
              <input className="input" type="number" min="0" id="ae-attended" {...bind("attended")} />
              <p className="field__error">{errors.attended || ""}</p>
            </div>
            <div className={fieldClass("dl")} style={{ margin: 0 }}>
              <label className="field__label" htmlFor="ae-dl">Duty leave (DL)</label>
              <input className="input" type="number" min="0" id="ae-dl" {...bind("dl")} />
              <p className="field__error">{errors.dl || ""}</p>
            </div>
            <div className={fieldClass("ml")} style={{ margin: 0 }}>
              <label className="field__label" htmlFor="ae-ml">Medical leave (ML)</label>
              <input className="input" type="number" min="0" id="ae-ml" {...bind("ml")} />
              <p className="field__error">{errors.ml || ""}</p>
            </div>
          </fieldset>
          <p className="field__hint" style={{ margin: 0 }}>
            {synced ? "These counts come from Chalkpad and update by themselves. Disconnect it in Settings to keep them by hand."
              : "Classes you missed that the college counts as present. Attended stays what you sat in."}
          </p>
          <div className={fieldClass("credits")} style={{ margin: 0 }}>
            <label className="field__label" htmlFor="ae-credits">Credits</label>
            <input className="input" type="number" min="0" max="20" id="ae-credits" {...bind("credits")} />
            <p className="field__hint">Used by CGPA, not by attendance.</p>
            <p className="field__error">{errors.credits || ""}</p>
          </div>
          <label className="check-row" style={{ alignItems: "flex-start" }}>
            <input type="checkbox" id="ae-track" checked={values.track}
              onChange={(e) => setValues((v) => ({ ...v, track: e.target.checked }))} />
            <span>
              <strong>Record attendance for this subject</strong>
              <span className="text-small muted" style={{ display: "block" }}>
                Turn this off and the subject leaves this page and its chart. It keeps its credits and grade for CGPA.
              </span>
            </span>
          </label>
          <p className="text-small muted" style={{ margin: 0 }}>
            {"Your target is " + attendanceTarget() + "% for every subject. Change it in Settings."}
          </p>
        </form>
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--ghost" onClick={close}>Cancel</button>
        <button type="button" className="btn btn--primary" onClick={submit}>Save changes</button>
      </div>
    </>
  );
}

function listPhrase(items) {
  if (items.length === 1) return items[0];
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

/* A labelled number with a − and a + either side of it. `title` spells
   out a short label (DL → duty leave) for the tooltip and screen readers. */
function Stepper({ subjectId, which, label, title, value, subjectName }) {
  const labelId = "lbl-" + which + "-" + subjectId;
  const said = (title || label).toLowerCase();
  return (
    <div className="att-step">
      <span className="att-step__label" id={labelId} title={title}>{label}</span>
      <div className="att-step__controls">
        <button type="button" className="att-step__btn" aria-label={"One fewer " + said + " for " + subjectName}
          onClick={() => stepCount(subjectId, which, -1)}>−</button>
        <output className="att-step__value" aria-labelledby={labelId}>{value}</output>
        <button type="button" className="att-step__btn" aria-label={"One more " + said + " for " + subjectName}
          onClick={() => stepCount(subjectId, which, 1)}>+</button>
      </div>
    </div>
  );
}

/* A count the portal fills in: the same row, without the buttons. */
function Count({ label, title, value }) {
  return (
    <div className="att-step att-step--fixed">
      <span className="att-step__label" title={title}>{label}</span>
      <span className="att-step__value">{value}</span>
    </div>
  );
}

/* The y axis is fixed at 0–100%, never scaled to the data — a chart that
   stretched to its tallest bar would make 83% look like a full house. The
   dashed line is the target, read from the profile. */
function AttendanceChart({ subjects, goal }) {
  if (!subjects.length) return <p className="muted text-small">Record some classes to see the chart.</p>;

  const ticks = [100, 80, 60, 40, 20, 0];
  const summary = "Attendance by subject against a " + goal + "% target. " +
    subjects.map((s) => s.subject + " " + s.pct.toFixed(0) + "%").join(", ") + ".";

  return (
    <>
      <div className="chart" role="img" aria-label={summary}>
        <div className="chart__y" aria-hidden="true">
          {ticks.map((t) => <span key={t}>{t + "%"}</span>)}
        </div>
        <div className="chart__plot" aria-hidden="true">
          <div className="chart__grid">{ticks.map((t) => <i key={t}></i>)}</div>
          <div className="chart__target" style={{ bottom: goal + "%" }}>
            <span className="chart__target-tag">{goal + "%"}</span>
          </div>
          <div className="chart__bars">
            {subjects.map((s) => (
              <div className="chart__col" key={s.subjectId}>
                <span className="chart__value">{s.pct.toFixed(0) + "%"}</span>
                <div className={"chart__bar" + (s.pct < goal ? " chart__bar--danger" : " chart__bar--subject")}
                  style={{ height: clamp(s.pct, 0, 100) + "%", ...subjectVar(s.color) }}></div>
              </div>
            ))}
          </div>
        </div>
        <div className="chart__corner" aria-hidden="true"></div>
        <div className="chart__x" aria-hidden="true">
          {subjects.map((s) => <span key={s.subjectId} title={s.subject}>{s.subject}</span>)}
        </div>
      </div>
      <p className="chart__caption">
        {"Subjects along the bottom, attendance from 0% to 100%. The dashed line is your " + goal + "% target."}
      </p>
    </>
  );
}

export default function Attendance() {
  useStore();
  const modal = useModal();
  const portal = useSyncExternalStore(subscribePortal, portalState);
  const [syncing, setSyncing] = useState(false);
  useEffect(() => { loadPortal(); }, []);
  const link = portal.link;
  const linked = !!(link && link.state === "active" && link.mapped);
  const openReconnect = () => modal.open({ title: "Reconnect Chalkpad", size: "sm", content: <ReconnectDialog /> });
  /* The "Reconnect Chalkpad" push opens /attendance?reconnect=1. */
  const [params] = useSearchParams();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || params.get("reconnect") !== "1" || !link) return;
    asked.current = true;
    /* Drop the ?reconnect=1 quietly: a route change would close the dialog. */
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (link.state === "expired") openReconnect();
  });

  /* Portal course code of a subject (the subject map runs code → subject). */
  const codeOf = (subjectId) => {
    const map = (link && link.map) || {};
    return Object.keys(map).find((c) => map[c] === subjectId) || null;
  };
  /* The last day Chalkpad has attendance for, per subject (the "TO" date on
     its attendance page): how far the teacher has uploaded. */
  const markedTo = (subjectId) => {
    const code = codeOf(subjectId);
    const p = code && ((link && link.subjects) || []).find((x) => x.code === code);
    return p && p.to ? p.to : null;
  };
  /* A subject whose last class is three weeks behind the newest one has
     finished (OOP ending mid-semester), rather than waiting on a teacher. */
  const latestMarked = ((link && link.subjects) || []).reduce((m, x) => (x.to && x.to > m ? x.to : m), "");
  const finished = (date) => !!latestMarked && (new Date(latestMarked) - new Date(date)) / 864e5 > 21;
  const markedLabel = (date) => {
    const d = new Date(date + "T00:00:00");
    const days = Math.round((new Date(new Date().toDateString()) - d) / 864e5);
    const when = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
    if (finished(date)) return "Classes ended " + when;
    return "Marked till " + when + (days === 0 ? " (today)" : days === 1 ? " (yesterday)" : days > 1 ? " (" + days + " days ago)" : "");
  };
  function openCalendar(subjectId) {
    const subject = store.subjects.byId(subjectId);
    if (!subject) return;
    modal.open({ title: subject.name, content: <AttendanceCalendar subjectId={subjectId} code={codeOf(subjectId)} /> });
  }

  function openRegister() {
    modal.open({ title: "Attendance register", size: "lg", content: <AttendanceRegister /> });
  }

  async function syncNow() {
    setSyncing(true);
    toastSyncResult(await syncPortalNow());
    setSyncing(false);
  }
  const data = derive.attendance();
  const rows = data.subjects;
  const untracked = store.subjects.all().length - rows.length;
  const recorded = rows.filter((s) => s.recorded);

  function openEdit(subjectId) {
    const subject = store.subjects.byId(subjectId);
    if (!subject) return;
    modal.open({ title: "Edit " + subject.name, content: <EditSubjectForm subject={subject} /> });
  }

  /* Delete removes the SUBJECT, not just its counts — and says exactly
     what will be lost rather than asking about an unnamed amount of data. */
  async function confirmDelete(subjectId) {
    const subject = store.subjects.byId(subjectId);
    if (!subject) return;
    const timetableCount = store.get("timetable").filter((c) => c.subjectId === subjectId).length;
    const graded = (store.get("cgpa").subjects || []).some((g) => g.subjectId === subjectId && g.grade);

    const losing = ["its attendance record"];
    if (timetableCount) losing.push(timetableCount + " timetable " + (timetableCount === 1 ? "entry" : "entries"));
    if (graded) losing.push("its grade");

    const ok = await modal.confirm({
      title: "Delete " + subject.name + "?",
      message: "This removes the subject itself, along with " + listPhrase(losing) + ". This can't be undone.",
      confirmLabel: "Delete subject",
      danger: true,
    });
    if (!ok) return;
    store.subjects.remove(subjectId);
    refresh();
    toast("Deleted " + subject.name);
  }

  const val = data.overall;
  const below = val !== null && val < data.target;
  const color = val === null ? "var(--color-secondary)" : below ? "var(--status-high)" : "var(--status-low)";
  /* A good overall can hide one subject under target, so the header also
     counts those (skipping subjects whose classes have ended, as Home does). */
  const atRisk = rows.filter((r) => {
    const to = markedTo(r.subjectId);
    return !(to && finished(to)) && analyse(r).status === "danger";
  }).map((r) => (store.subjects.byId(r.subjectId) || {}).name).filter(Boolean);

  return (
    <>
      <div className="page__header">
        <p className="page__subtitle">Know exactly how many classes you can afford to miss.</p>
      </div>

      <div>
        <div className="card card--pad" style={{ marginBottom: 24 }}>
          <div className="summary-row">
            <ProgressRing frac={val === null ? 0 : clamp(val / 100, 0, 1)} color={color}
              value={val === null ? "—" : val.toFixed(0) + "%"} label="overall" />
            <div style={{ flex: 1, minWidth: 220 }}>
              <p style={{ fontFamily: "var(--font-heading)", fontSize: "1.1rem", fontWeight: 700 }}>
                {val === null ? "No classes recorded yet"
                  : below ? "Below your " + data.target + "% target"
                  : atRisk.length ? atRisk.length + (atRisk.length === 1 ? " subject" : " subjects") + " below " + data.target + "%"
                  : "On track"}
              </p>
              <p className="muted text-small" style={{ marginTop: 4 }}>
                {linked && val === null ? "Chalkpad hasn't recorded any classes yet."
                  : val === null ? "Use the + buttons below as classes happen."
                  : below ? "Attend upcoming classes to pull your average back up."
                  : atRisk.length ? "Overall you're above target, but " + listPhrase(atRisk) + (atRisk.length === 1 ? " needs" : " need") + " more classes."
                  : "Nice — you're keeping above target across your subjects."}
              </p>
              <p className="text-small muted" style={{ marginTop: 12 }}>
                Target: <strong>{data.target + "%"}</strong> · <Link className="card__link" to="/settings">Change</Link>
              </p>
              {linked ? (
                <div className="att-card__source">
                  <span className="att-card__source-text">
                    <Icon name="cloudCheck" size={15} />
                    <span>{"From Chalkpad" + (link.sessionName ? " (" + link.sessionName + ")" : "") + " · updated " + (link.lastOkAt ? ago(link.lastOkAt) : "—")}</span>
                  </span>
                  <span className="att-card__source-actions">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={syncNow} disabled={syncing}>
                      {syncing ? "Syncing…" : "Sync now"}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={openRegister}>
                      <Icon name="list" size={15} />Register
                    </button>
                  </span>
                </div>
              ) : link && link.state === "active" && !link.mapped ? (
                <p className="att-card__source">
                  <Icon name="info" size={15} />
                  <span>{link.subjects && link.subjects.length ? "Chalkpad has new subjects to match." : "Waiting for the college to upload this semester's attendance."}</span>
                  <Link className="card__link" to="/settings#portal">Open</Link>
                </p>
              ) : link && link.state === "expired" ? (
                <p className="att-card__source">
                  <Icon name="alert" size={15} />
                  <span>The Chalkpad session ended. You can edit your saved totals while you wait to reconnect.</span>
                  <button type="button" className="btn btn--primary btn--sm" onClick={openReconnect}>Reconnect</button>
                </p>
              ) : portal.online && portal.ready && !link ? (
                <p className="att-card__source">
                  <Icon name="sparkle" size={15} />
                  <span>Tired of + and −? Synora can read these from Chalkpad.</span>
                  <Link className="card__link" to="/settings#portal">Connect</Link>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card__header">
            <span className="card__title">Subjects</span>
            <span className="text-small muted">
              {untracked > 0
                ? untracked + " more " + (untracked === 1 ? "subject is" : "subjects are") + " not tracked for attendance"
                : ""}
            </span>
          </div>
          <div className="card__body">
            {rows.length ? (
              /* A card per tracked subject. Credits are deliberately not
                 shown: they are a CGPA fact and say nothing about attendance. */
              <div className="att-grid">
                {rows.map((r) => {
                  const a = analyse(r);
                  const fromPortal = isSynced(r.subjectId);
                  return (
                    <article key={r.subjectId} className={"att-card" + (a.status === "danger" ? " att-card--danger" : "")}>
                      <header className="att-card__head">
                        <div className="att-card__title">
                          <h2 className="att-card__name">{r.subject}</h2>
                          {fromPortal && <span className="att-card__tag" title="Filled in from Chalkpad"><Icon name="cloudCheck" size={12} />Chalkpad</span>}
                          {fromPortal && markedTo(r.subjectId) && (
                            <span className={"att-card__marked" + (!finished(markedTo(r.subjectId)) && Math.round((Date.now() - new Date(markedTo(r.subjectId) + "T00:00:00")) / 864e5) > 7 ? " is-stale" : "")}
                              title="The last day your teacher has uploaded attendance for, on Chalkpad">
                              <Icon name="calendar" size={12} />{markedLabel(markedTo(r.subjectId))}
                            </span>
                          )}
                        </div>
                        <div className="att-card__actions">
                          <button type="button" className="icon-btn" aria-label={"Edit " + r.subject}
                            onClick={() => openEdit(r.subjectId)}>
                            <Icon name="edit" size={15} />
                          </button>
                          <button type="button" className="icon-btn" aria-label={"Delete " + r.subject}
                            onClick={() => confirmDelete(r.subjectId)}>
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </header>

                      {fromPortal ? (
                        <div className="att-card__counts">
                          <Count label="Held" value={a.total} />
                          <Count label="Attended" value={a.attended} />
                          <div className="att-card__leave">
                            <Count label="DL" title="Duty leave" value={a.dl} />
                            <Count label="ML" title="Medical leave" value={a.ml} />
                          </div>
                        </div>
                      ) : (
                      <div className="att-card__counts">
                        <Stepper subjectId={r.subjectId} which="held" label="Held" value={a.total} subjectName={r.subject} />
                        <Stepper subjectId={r.subjectId} which="attended" label="Attended" value={a.attended} subjectName={r.subject} />
                        <div className="att-card__leave">
                          <Stepper subjectId={r.subjectId} which="dl" label="DL" title="Duty leave" value={a.dl} subjectName={r.subject} />
                          <Stepper subjectId={r.subjectId} which="ml" label="ML" title="Medical leave" value={a.ml} subjectName={r.subject} />
                        </div>
                      </div>
                      )}

                      <div className="att-card__pct">
                        <span className="att-card__pct-label">Attendance</span>
                        <span className={"att-card__pct-value" + (a.recorded ? (a.status === "danger" ? " is-danger" : " is-safe") : " is-none")}>
                          {a.recorded ? a.pct.toFixed(2) + "%" : "—"}
                        </span>
                      </div>
                      {a.recorded && (
                        /* The percentage as a bar, with the target marked on it. */
                        <div className={"att-card__bar" + (a.status === "danger" ? " is-danger" : "")} aria-hidden="true">
                          <span style={{ width: Math.min(100, a.pct) + "%" }} />
                          <i style={{ left: attendanceTarget() + "%" }} />
                        </div>
                      )}

                      {a.dl + a.ml > 0 && (
                        <p className="att-card__leave-note">
                          {a.attended + " attended + " + [a.dl && a.dl + " DL", a.ml && a.ml + " ML"].filter(Boolean).join(" + ") +
                            " = " + a.present + " of " + a.total + " count as present"}
                        </p>
                      )}

                      <p className="att-card__msg">{a.message}</p>

                      {fromPortal && (
                        <button type="button" className="btn btn--ghost btn--sm btn--block att-card__plan" onClick={() => openCalendar(r.subjectId)}>
                          <Icon name="calendar" size={15} />Calendar · plan ahead
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty" style={{ padding: "40px 24px" }}>
                <EmptyArt name="attendance" />
                <p className="empty__title">No subjects are tracked for attendance</p>
                <p className="empty__text">
                  Attendance follows your subject list. Turn on "Record attendance" for a subject in Settings and it
                  will appear here.
                </p>
                <Link className="btn btn--primary" to="/settings">Open Settings</Link>
              </div>
            )}
          </div>
        </div>

        <div className="card" style={{ marginTop: 24 }}>
          <div className="card__header">
            <span className="card__title">Attendance by subject</span>
            <span className="text-small muted">{recorded.length ? "Target " + data.target + "%" : ""}</span>
          </div>
          <div className="card__body"><AttendanceChart subjects={recorded} goal={data.target} /></div>
        </div>
      </div>
    </>
  );
}
