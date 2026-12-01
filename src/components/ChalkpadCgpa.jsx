import { useEffect, useState } from "react";
import ProgressRing from "./ProgressRing.jsx";
import useStore from "../hooks/useStore.js";
import { store, profile } from "../lib/storage.js";
import { loadGradeCard, syncGradeCard, sums, roundUp, POINTS, PICKS, expected, saveExpected } from "../lib/gradeCard.js";
import { portalMessage } from "../lib/portal.js";
import { clamp } from "../lib/util.js";

/* =========================================================
   CGPA for a student linked to Chalkpad.

     1. Where you stand: the official CGPA, and this semester's
        SGPA so far, straight from the grade card.
     2. This semester: the grades already out, and for every
        other subject a row of grades to pick from — "what do I
        expect?" — with the SGPA and CGPA they would give, and
        what's needed for a target CGPA.
     3. Every finished semester, its SGPA and its subjects.

   Picked grades are a what-if: kept on this device, never in
   the real CGPA (lib/gradeCard.js).
   ========================================================= */

const fmt = (x) => (x === null || x === undefined ? "—" : Number(x).toFixed(2));

export default function ChalkpadCgpa() {
  useStore();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [picks, setPicks] = useState(() => expected());
  const [open, setOpen] = useState(null);
  const [target, setTarget] = useState("");

  useEffect(() => {
    let live = true;
    loadGradeCard().then((d) => {
      if (!live) return;
      setData(d);
      syncGradeCard(d);
    }).catch((err) => live && setError(portalMessage({ ok: false, error: err.message })));
    return () => { live = false; };
  }, []);

  /* Tapping the picked grade again clears it. */
  const pick = (subjectId, grade) => setPicks((prev) => {
    const next = { ...prev };
    if (!grade || next[subjectId] === grade) delete next[subjectId]; else next[subjectId] = grade;
    saveExpected(next);
    return next;
  });

  if (error) return <div className="card card--pad"><p className="text-small" style={{ margin: 0 }}>{"Couldn't read your grade card: " + error}</p></div>;
  if (!data) return <div className="card card--pad"><p className="text-small muted" style={{ margin: 0 }}>Reading your Chalkpad grade card…</p></div>;

  const cards = [...data.semesters].sort((a, b) => a.sem - b.sem);
  const nowSem = data.current ?? (Number(profile.get().semester) || (cards.length ? cards[cards.length - 1].sem + 1 : 1));
  const thisCard = cards.find((s) => s.sem === nowSem);
  const finished = cards.filter((s) => s.sem < nowSem);

  /* This semester: what Chalkpad has graded, and the subjects still open. */
  const graded = (thisCard ? thisCard.subjects : []).filter((r) => POINTS[r.grade] !== undefined);
  const gradedIds = new Set(graded.map((r) => (data.map || {})[r.code]).filter(Boolean));
  const open_ = store.subjects.all().filter((s) => !gradedIds.has(s.id));
  const missingCredits = open_.filter((s) => !(Number(s.credits) > 0));
  const pickAll = (grade) => {
    const next = grade ? Object.fromEntries(open_.map((s) => [s.id, grade])) : {};
    setPicks(next);
    saveExpected(next);
  };

  const allOfficial = cards.flatMap((s) => s.subjects);
  const official = sums(allOfficial);
  const officialCgpa = cards.length ? cards[cards.length - 1].cgpa ?? roundUp(official.value) : null;
  const semSoFar = sums(graded);

  const pickedRows = open_.filter((s) => picks[s.id]).map((s) => ({ credits: Number(s.credits) || 0, grade: picks[s.id] }));
  const semThen = sums([...graded, ...pickedRows]);
  const cgpaThen = sums([...allOfficial, ...pickedRows]);
  const anyPicked = pickedRows.length > 0;

  /* A target CGPA → the average grade point needed in the open subjects. */
  const openCredits = open_.reduce((a, s) => a + (Number(s.credits) || 0), 0);
  let need = null;
  const t = Number(target);
  if (target !== "" && t > 0 && t <= 10 && openCredits > 0) {
    const avg = (t * (official.credits + openCredits) - official.points) / openCredits;
    const grade = PICKS.slice().reverse().find((g) => POINTS[g] >= avg - 1e-9);
    need = avg > 10 ? { state: "out", best: roundUp((official.points + 10 * openCredits) / (official.credits + openCredits)) }
      : avg <= 0 ? { state: "any" } : { state: "need", avg, grade };
  }

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0,1fr)", gap: 24 }}>
      <div className="card card--pad">
        <div className="summary-row">
          <ProgressRing frac={clamp((officialCgpa || 0) / 10, 0, 1)} value={fmt(officialCgpa)} label="CGPA" />
          <div className="stat-grid" style={{ flex: 1, minWidth: 220 }}>
            <div className="stat-card">
              <div className="stat-card__label">Credits earned</div>
              <div className="stat-card__value">{official.credits}</div>
              <div className="stat-card__foot">graded on Chalkpad</div>
            </div>
            <div className="stat-card">
              <div className="stat-card__label">{"Semester " + nowSem + " SGPA"}</div>
              <div className="stat-card__value">{graded.length ? fmt(thisCard.sgpa ?? roundUp(semSoFar.value)) : "—"}</div>
              <div className="stat-card__foot">{graded.length ? "so far: " + graded.length + " of " + (graded.length + open_.length) + " subjects graded" : "no grades out yet"}</div>
            </div>
            {finished.slice(-1).map((s) => (
              <div key={s.sem} className="stat-card">
                <div className="stat-card__label">{"Semester " + s.sem + " SGPA"}</div>
                <div className="stat-card__value">{fmt(s.sgpa)}</div>
                <div className="stat-card__foot">{s.subjects.length + " subjects"}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card__header">
          <span className="card__title">{"Semester " + nowSem + ": what will you get?"}</span>
          {anyPicked && <button type="button" className="btn btn--ghost btn--sm" onClick={() => pickAll(null)}>Clear</button>}
        </div>
        <div className="card__body cgx">
          <p className="text-small muted" style={{ margin: 0 }}>
            Pick the grade you expect in each subject and see where your SGPA and CGPA would land. Just a what-if:
            it stays on this device and never changes your real CGPA.
          </p>

          {graded.map((r) => (
            <div key={r.code} className="cgx-row is-official">
              <div className="cgx-row__name"><strong>{r.name}</strong><span>{r.credits + " credits · graded on Chalkpad"}</span></div>
              <span className="cgx-grade is-on">{r.grade}</span>
            </div>
          ))}

          {open_.map((s) => (
            <div key={s.id} className="cgx-row">
              <div className="cgx-row__name">
                <strong>{s.name}</strong>
                <span>{Number(s.credits) > 0 ? s.credits + " credits" : "credits not set"}</span>
              </div>
              <div className="cgx-picks" role="radiogroup" aria-label={"Expected grade in " + s.name}>
                {PICKS.map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={picks[s.id] === g}
                    className={"cgx-grade" + (picks[s.id] === g ? " is-on" : "") + (g === "F" ? " is-fail" : "")}
                    onClick={() => pick(s.id, g)}>{g}</button>
                ))}
              </div>
            </div>
          ))}
          {missingCredits.length > 0 && (
            <p className="text-small" style={{ margin: 0, color: "var(--status-medium-text)" }}>
              {missingCredits.map((s) => s.name).join(", ") + (missingCredits.length === 1 ? " has" : " have") +
                " no credits yet, so " + (missingCredits.length === 1 ? "it doesn't" : "they don't") + " count. Set credits in Settings → Subjects."}
            </p>
          )}

          <div className={"cgx-result" + (anyPicked ? " is-live" : "")} role="status">
            <div>
              <span className="cgx-result__label">{"Semester " + nowSem + " SGPA"}</span>
              <span className="cgx-result__value">{anyPicked ? fmt(roundUp(semThen.value)) : "—"}</span>
            </div>
            <div>
              <span className="cgx-result__label">CGPA</span>
              <span className="cgx-result__value">
                {anyPicked ? fmt(roundUp(cgpaThen.value)) : fmt(officialCgpa)}
                {anyPicked && officialCgpa !== null && Math.abs(roundUp(cgpaThen.value) - officialCgpa) >= 0.005 && (
                  <span className={"whatif__delta" + (roundUp(cgpaThen.value) > officialCgpa ? " is-up" : " is-down")}>
                    {(roundUp(cgpaThen.value) > officialCgpa ? "+" : "") + (roundUp(cgpaThen.value) - officialCgpa).toFixed(2)}
                  </span>
                )}
              </span>
            </div>
            <div className="cgx-result__quick">
              <span className="text-small muted">Try all:</span>
              {["O", "A+", "A", "B+"].map((g) => <button key={g} type="button" className="link-btn" onClick={() => pickAll(g)}>{g}</button>)}
            </div>
          </div>

          <div className="cgx-target">
            <label className="field" style={{ margin: 0 }}>
              <span className="field__label">Aiming for a CGPA?</span>
              <input className="input" type="number" inputMode="decimal" min="0" max="10" step="0.05" placeholder="e.g. 9"
                value={target} onChange={(e) => setTarget(e.target.value)} />
            </label>
            {need && (
              <p className="text-small" style={{ margin: 0 }} role="status">
                {need.state === "out" ? "Out of reach this semester: all O grades would give " + fmt(need.best) + "."
                  : need.state === "any" ? "Any passing grades this semester keep you there."
                    : <>You need an average of <strong>{need.avg.toFixed(2)}</strong> points in the {open_.length} open subjects: about <strong>{need.grade}</strong> or better in each.</>}
              </p>
            )}
          </div>
        </div>
      </div>

      {finished.length > 0 && (
        <div className="card">
          <div className="card__header">
            <span className="card__title">Your results</span>
            <span className="text-small muted">From your Chalkpad grade card</span>
          </div>
          <div className="card__body cgx-sems">
            {finished.slice().reverse().map((s) => {
              const isOpen = open === s.sem;
              const credits = s.subjects.reduce((a, r) => a + (Number(r.credits) || 0), 0);
              return (
                <div key={s.sem} className={"cgx-sem" + (isOpen ? " is-open" : "")}>
                  <button type="button" className="cgx-sem__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.sem)}>
                    <strong>{"Semester " + s.sem}</strong>
                    <span className="cgx-sem__meta">{s.subjects.length + " subjects · " + credits + " credits"}</span>
                    <span className="cgx-sem__gpa">{"SGPA " + fmt(s.sgpa)}</span>
                    <span className="cgx-sem__cgpa">{"CGPA " + fmt(s.cgpa)}</span>
                  </button>
                  {isOpen && (
                    <ul className="cgx-sem__list">
                      {s.subjects.map((r) => (
                        <li key={r.code}>
                          <span>{r.name}<small>{r.code + " · " + r.credits + " credits"}</small></span>
                          <span className={"cgx-grade is-on" + (POINTS[r.grade] === 0 ? " is-fail" : "")}>{r.grade || "—"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
