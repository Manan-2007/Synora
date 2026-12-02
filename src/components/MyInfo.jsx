import { useState } from "react";
import Icon from "./Icon.jsx";
import ClassField from "./ClassField.jsx";
import { useModal, useModalClose } from "./modal/ModalProvider.jsx";
import useStore from "../hooks/useStore.js";
import { profile, store } from "../lib/storage.js";
import { syncPortalNow, ago } from "../lib/portal.js";
import usePortal from "../hooks/usePortal.js";
import { currentClass, sameClass } from "../lib/classes.js";
import { toast } from "../lib/toast.js";

/* =========================================================
   "My info": the student as Chalkpad knows them, for any
   stream — program, branch, batch, semester, group and the
   semester's subjects with their credits (server/portal.js
   studentInfo). Read-only: Chalkpad is the source, and the
   next sync (or the next semester) updates it by itself.

   The one thing Synora asks is the class on the college's
   timetable, kept for the semester it was picked in.
   ========================================================= */

/* Chalkpad's details, loading them the first time they're needed. */
export function useStudent() {
  const portal = usePortal();
  const link = portal.link;
  return { loaded: portal.loaded, link, student: link && link.student ? link.student : null };
}

const title = (s) => String(s || "").toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/* The facts, as a definition list. */
export function StudentFacts({ student }) {
  const p = profile.get();
  const rows = [
    ["Name", p.fullName || title(student && student.name)],
    ["Roll number", p.rollNo || (student && student.rollNo)],
    ["Program", student ? student.degree || student.program : p.program],
    ["Branch", student && student.branch],
    ["Batch", student && student.batch],
    ["Semester", (student && student.semester) || p.semester],
    ["Group", student && student.group],
  ].filter(([, v]) => v);
  return (
    <dl className="myinfo-facts">
      {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

/* The semester's subjects: Chalkpad's list, with what Synora does with each. */
export function StudentSubjects({ student }) {
  useStore();
  const list = student && Array.isArray(student.subjects) ? student.subjects : null;
  if (!list) return null;
  const total = list.reduce((n, s) => n + (s.optional ? 0 : Number(s.credits) || 0), 0);
  return (
    <div className="myinfo-subjects">
      <div className="myinfo-subjects__head">
        <strong>{"Semester " + (student.semester || "") + " subjects"}</strong>
        <span>{list.length + " subjects · " + total + " credits"}</span>
      </div>
      <ul>
        {list.map((s) => {
          const mine = s.subjectId ? store.subjects.byId(s.subjectId) : null;
          const note = s.optional ? "Optional" : !mine ? "Not added" : mine.trackAttendance === false ? "No classes yet" : "Attendance from Chalkpad";
          return (
            <li key={s.code}>
              <span className="myinfo-subjects__name">
                {s.name}
                <small>{[s.code, s.type].filter(Boolean).join(" · ")}</small>
              </span>
              <span className="myinfo-subjects__credits">{s.credits ? s.credits + " cr" : "—"}</span>
              <span className={"myinfo-subjects__note" + (note === "Attendance from Chalkpad" ? " is-synced" : "")}>{note}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* Change the timetable class (Settings). */
function ClassDialog({ student }) {
  const close = useModalClose();
  const p = profile.get();
  const semester = String(p.semester || (student && student.semester) || "");
  const [value, setValue] = useState(currentClass(p));

  function save() {
    const name = value.trim().replace(/\s+/g, " ");
    if (!sameClass(name, currentClass(p))) profile.save({ className: name, classSem: name ? semester : "" });
    close();
    toast.success(name ? "Class saved" : "Class cleared", name ? "The timetable import opens on " + name + "." : "");
  }

  return (
    <>
      <div className="modal__body">
        <ClassField id="mi-class" value={value} program={p.program} semester={semester} group={student && student.group}
          onChange={setValue} label="Your class on the college timetable" />
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--ghost" onClick={close}>Cancel</button>
        <button type="button" className="btn btn--primary" onClick={save}>Save</button>
      </div>
    </>
  );
}

/* Settings → My info. */
export default function MyInfoCard() {
  useStore();
  const modal = useModal();
  const { loaded, link, student } = useStudent();
  const [busy, setBusy] = useState(false);
  const p = profile.get();
  if (!p.rollNo) return null;
  const cls = currentClass(p);
  const stale = p.className && !cls;   // picked last semester

  async function refreshNow() {
    setBusy(true);
    const r = await syncPortalNow();
    setBusy(false);
    if (r.ok) toast.success("Checked with Chalkpad", "Your details are up to date.");
    else toast.error("Couldn't reach Chalkpad", "Try again in a moment.");
  }

  return (
    <div className="card" id="my-info">
      <div className="card__header">
        <span className="card__title">My info</span>
        <span className="text-small muted">
          {student && student.checkedAt ? "From Chalkpad · checked " + ago(student.checkedAt) : "From Chalkpad"}
        </span>
      </div>
      <div className="card__body stack" style={{ gap: 20 }}>
        {!loaded ? (
          <p className="text-small muted" style={{ margin: 0 }}>Loading your details…</p>
        ) : !student ? (
          <p className="text-small muted" style={{ margin: 0 }}>
            {link && link.state === "active"
              ? "Chalkpad's details arrive with the next sync. "
              : "Connect Chalkpad (below) and your program, semester and subjects fill themselves in. "}
          </p>
        ) : null}
        {loaded && <StudentFacts student={student} />}

        <div className="myinfo-class">
          <div>
            <span className="myinfo-class__label">Class on the timetable</span>
            <strong>{cls || "Not set"}</strong>
            <span className="text-small muted">
              {cls ? "For semester " + (p.classSem || p.semester) + ". Asked again next semester."
                : stale ? "You were in " + p.className + " last semester. It's asked when you import this semester's timetable."
                  : "Asked the first time you import the college timetable."}
            </span>
          </div>
          <button type="button" className="btn btn--ghost btn--sm"
            onClick={() => modal.open({ title: "Your class", size: "sm", content: <ClassDialog student={student} /> })}>
            {cls ? "Change" : "Set it now"}
          </button>
        </div>

        <StudentSubjects student={student} />

        {link && link.state === "active" && (
          <p className="text-small muted" style={{ margin: 0 }}>
            These come straight from Chalkpad and update themselves, including when the next semester starts.{" "}
            <button type="button" className="link-btn" onClick={refreshNow} disabled={busy}>
              <Icon name="syncing" size={13} />{busy ? " Checking…" : " Check now"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
