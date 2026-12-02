import { useCallback, useRef, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { useModal, useModalClose } from "../../components/modal/ModalProvider.jsx";
import { store, profile } from "../../lib/storage.js";
import { api } from "../../lib/api.js";
import { refresh } from "../../lib/engine.js";
import { toast } from "../../lib/toast.js";
import { shrinkImage, FILE_MAX } from "../../lib/files.js";
import { DAYS, allClasses } from "../../lib/timetable.js";
import { uid } from "../../lib/util.js";
import { session } from "../../lib/storage.js";
import { weekFor, subjectBase } from "../../lib/ascTimetable.js";
import { bestSubject, norm } from "../../lib/subjectMatch.js";
import { portalState } from "../../lib/portal.js";
import { learnClasses, sameClass, currentClass, likelyClasses } from "../../lib/classes.js";
import ClassField from "../../components/ClassField.jsx";
import usePortal from "../../hooks/usePortal.js";

/* =========================================================
   This week's timetable, from the college PDF or a photo.

   The college's class-wise PDF (aSc Timetables, one page per
   class) is read right here in the browser, exactly:
     1. pick the PDF (on a phone: from Files, WhatsApp, Mail…)
     2. it opens on your class's page (profile.className); the first
        time each semester you pick it, best guesses first (Chalkpad's
        group, program and semester), and it's kept for that semester
     3. labs fold into their subject ("SDE Lab" is SDE: one
        attendance for both), back-to-back slots join up
   Anything else (a photo, a screenshot, another PDF) goes to the
   API, which reads it with an AI model (Gemini or Claude), told
   which class to read: asked here, kept for the semester too.

   Either way everything is shown for checking: untick, fix a
   time, pick the right subject, then replace the timetable or add
   to it. Subjects the timetable names but the account doesn't
   have yet are created on save (3 credits, attendance on).
   ========================================================= */

const NEW = "__new__";

/* Remembered per account on this device: which subject each timetable
   name turned out to be. (The class itself lives in the profile.) */
const aliasKey = () => "synora-tt-alias:" + (session.username() || "");
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };

/* A timetable name → an existing subject id, when one clearly matches:
   what it was last time, else the subject's own name or, for a subject
   Chalkpad fills in, the portal's full name ("FEE" ↔ "Front End
   Engineering-II"). */
function matchSubject(name, subjects) {
  const known = readStore(aliasKey(), {})[norm(subjectBase(name))];
  if (known && subjects.some((s) => s.id === known)) return known;
  const link = portalState().link;
  const portalNames = {};
  if (link && link.map) {
    for (const p of link.subjects || []) if (link.map[p.code] && link.map[p.code] !== "skip") portalNames[link.map[p.code]] = p.name;
  }
  return bestSubject(name, subjects.map((s) => ({ id: s.id, names: [s.name, portalNames[s.id]].filter(Boolean) }))) || NEW;
}

const ERRORS = {
  401: "Sign in again to scan a timetable.",
  500: "Something went wrong on the server. Please try again.",
  504: "That timetable took too long to read. Try a photo of just one week, cropped close, or a screenshot or PDF.",
  413: "That file is too big: the limit is 3.5 MB.",
  415: "Use a photo (JPG, PNG, WebP) or a PDF.",
  429: "That's a lot of scans today. Try again tomorrow, or add classes by hand.",
  502: "Couldn't read that timetable just now. Try again, or try a clearer photo.",
  503: "Timetable scanning isn't set up on this server yet (it needs a Gemini API key).",
};

/* Why the AI service said no (server/scan.js). */
const REASONS = {
  key: "The scanning service rejected the server's API key. The key in Vercel (GEMINI_API_KEY) needs checking.",
  quota: "The scanning service's limit was reached (the free tier allows a few scans a minute). Wait a minute and try again.",
  model: "The scanning model isn't available for this API key. Set GEMINI_MODEL in Vercel to a model the key can use.",
  slow: "That timetable took too long to read. Try a photo of just one week, cropped close, or a screenshot or PDF.",
};

function ScanDialog() {
  const close = useModalClose();
  const input = useRef(null);
  const [stage, setStage] = useState("pick");      // pick | reading | class | review
  const [pages, setPages] = useState([]);          // the college PDF's classes
  const me = profile.get();
  const portal = usePortal();
  const student = (portal.link || {}).student || null;
  const semester = String(me.semester || (student && student.semester) || "");
  const group = student ? student.group : "";
  const [className, setClassName] = useState(() => currentClass(me));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState("");
  const [mode, setMode] = useState(allClasses().length ? "replace" : "add");
  const subjects = store.subjects.all();

  async function choose(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    if (isPdf) {
      /* The college's class-wise PDF? Then it is read here, no upload. */
      setStage("reading");
      try {
        const { readAscPdf } = await import("../../lib/readPdf.js");
        const found = await readAscPdf(f);
        if (found.length) {
          setPages(found);
          setFile(f);
          setPreview(null);
          learnClasses(found.map((p) => p.name));
          /* Your class is in it: straight to your week. */
          const mine = found.find((p) => sameClass(p.name, className));
          if (mine) { showWeek(mine); return; }
          /* Not picked yet this semester (or not in this PDF): the best guess
             from Chalkpad's group, else the class whose subjects are most
             like yours. You confirm it once. */
          const likely = likelyClasses(me.program, semester, group, found.map((p) => p.name));
          const fit = (p) => new Set(weekFor(p).filter((c) => !c.skip && matchSubject(c.subject, subjects) !== NEW).map((c) => c.subject)).size;
          setClassName(likely[0] || found.reduce((best, p) => (fit(p) > fit(best) ? p : best), found[0]).name);
          setStage("class");
          return;
        }
      } catch (err) {
        console.warn("Synora: couldn't read the PDF here, the scanner will try", err);
      }
      setStage("pick");
    }
    const ready = isPdf ? f : await shrinkImage(f, 2000, 0.85, true);
    if (ready.size > FILE_MAX) { setError(ERRORS[413]); return; }
    setFile(ready);
    setPreview(ready.type.startsWith("image/") ? URL.createObjectURL(ready) : null);
  }

  /* The class picked on the "Your class" step is kept for this semester. */
  function keepClass(name) {
    const now = profile.get();
    if (sameClass(currentClass(now), name)) return;
    profile.save({ className: name, classSem: semester });
    toast.info("Saved " + name + " as your class" + (semester ? " for semester " + semester : ""),
      "Next week's timetable opens on it straight away. Change it in Settings → My info.");
  }

  function pickClass() {
    const page = pages.find((p) => p.name === className);
    if (!page) return;
    keepClass(page.name);
    showWeek(page);
  }

  /* One class's page → rows to check. */
  function showWeek(page) {
    setClassName(page.name);
    setNote("");
    setRows(weekFor(page).map((c) => ({
      day: c.day, start: c.start, end: c.end, subject: c.subject, label: c.label, room: c.room, teacher: c.teacher,
      key: uid("scan"), keep: !c.skip, subjectId: matchSubject(c.subject, subjects),
    })));
    setMode(allClasses().length ? "replace" : "add");
    setStage("review");
  }

  async function read() {
    const token = api.token();
    if (!token) { setError("Scanning needs your account to be connected to the database. Check the status pill at the top."); return; }
    const cls = String(className || "").trim().replace(/\s+/g, " ");
    if (cls) keepClass(cls);
    setStage("reading");
    setError("");
    try {
      const q = new URLSearchParams({ type: file.type || "image/jpeg", subjects: subjects.map((s) => s.name).join("\n"),
        class: cls });
      const res = await fetch("/api/timetable/scan?" + q, {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/octet-stream" },
        body: file,
      });
      if (!res.ok) {
        const why = res.status === 502 ? ((await res.json().catch(() => ({}))).reason || "") : "";
        throw new Error(REASONS[why] || ERRORS[res.status] || ERRORS[502]);
      }
      const data = await res.json();
      setNote(data.note || "");
      setRows(data.classes.map((c) => ({ ...c, key: uid("scan"), keep: true, subjectId: matchSubject(c.subject, subjects) })));
      setStage("review");
    } catch (err) {
      setError(err.message === "Failed to fetch" ? "You seem to be offline." : err.message);
      setStage("pick");
    }
  }

  const edit = (key, patch) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const kept = rows.filter((r) => r.keep && r.start);

  function save() {
    /* New subjects first: one per distinct new name. */
    const made = {};
    for (const r of kept) {
      if (r.subjectId !== NEW) continue;
      const key = r.subject.trim().toLowerCase();
      if (!made[key]) made[key] = store.subjects.add(r.subject.trim(), 3, true).id;
    }
    const entries = kept.map((r) => ({
      id: uid("cls"), subjectId: r.subjectId === NEW ? made[r.subject.trim().toLowerCase()] : r.subjectId,
      day: r.day, startTime: r.start, endTime: r.end || "", room: r.room || "", teacher: r.teacher || "",
    }));
    /* Next week's PDF says "FEE" again: remember which subject that was. */
    const alias = readStore(aliasKey(), {});
    kept.forEach((r, i) => { alias[norm(subjectBase(r.subject))] = entries[i].subjectId; });
    writeStore(aliasKey(), alias);
    store.set("timetable", mode === "replace" ? entries : [...allClasses(), ...entries]);
    refresh();
    close();
    const n = Object.keys(made).length;
    toast.success("Timetable saved", entries.length + " classes" + (n ? ", " + n + " new " + (n === 1 ? "subject" : "subjects") + " (check credits in Settings)" : "") + ".");
  }

  if (stage === "class") {
    const page = pages.find((p) => p.name === className) || pages[0];
    const likelyPages = likelyClasses(me.program, semester, group, pages.map((p) => p.name)).slice(0, 4);
    const week = weekFor(page);
    const days = [...new Set(week.map((c) => c.day))];
    return (
      <>
        <div className="modal__body scan stack" style={{ gap: 14 }}>
          <p className="text-small" style={{ margin: 0 }}>
            {"This is the college's timetable for " + pages.length + (pages.length === 1 ? " class" : " classes") +
              ". Which one is yours? Synora remembers it" + (semester ? " for semester " + semester + " and asks again next semester." : ".")}
          </p>
          {likelyPages.length > 0 && (
            <div className="class-picks" role="group" aria-label="Most likely your class">
              {likelyPages.map((n) => (
                <button key={n} type="button" className={"class-pick" + (n === page.name ? " is-on" : "")} aria-pressed={n === page.name}
                  onClick={() => setClassName(n)}>{n}</button>
              ))}
            </div>
          )}
          <label className="field" style={{ margin: 0 }}>
            <span className="field__label">{likelyPages.length ? "Or any class in the PDF" : "Your class"}</span>
            <select className="select" value={page.name} onChange={(e) => setClassName(e.target.value)}>
              {pages.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </label>
          <div className="tt-pdf-week">
            {days.map((d) => (
              <div key={d} className="tt-pdf-week__day">
                <strong>{d.slice(0, 3)}</strong>
                <span>{week.filter((c) => c.day === d).map((c) => c.subject + (c.skip ? " (skipped)" : "")).join(" · ")}</span>
              </div>
            ))}
          </div>
          <p className="text-small muted" style={{ margin: 0 }}>
            Labs count as their subject (SDE Lab is SDE), as on Chalkpad. You can check every class next.
          </p>
        </div>
        <div className="modal__footer">
          <button type="button" className="btn btn--ghost" onClick={() => { setPages([]); setFile(null); setStage("pick"); }}>Back</button>
          <button type="button" className="btn btn--primary" onClick={pickClass}>{"Use " + page.name}</button>
        </div>
      </>
    );
  }

  if (stage === "review") {
    const days = new Set(kept.map((r) => r.day)).size;
    return (
      <>
        <div className="modal__body scan">
          {rows.length ? (
            <p className="text-small" style={{ margin: "0 0 12px" }}>
              {pages.length > 0 && <><strong>{className}</strong>: </>}
              found <strong>{rows.length}</strong> classes{days ? " on " + days + (days === 1 ? " day" : " days") : ""}. Check them, untick anything wrong, then save.
              {pages.length > 1 && <> <button type="button" className="link-btn" onClick={() => setStage("class")}>Not your class?</button></>}
            </p>
          ) : (
            <p className="text-small" style={{ margin: 0 }}>No classes found in that picture.{note ? " " + note : ""} Try a clearer photo, or add classes by hand.</p>
          )}
          {note && rows.length > 0 && <p className="text-small muted" style={{ margin: "0 0 12px" }}>{note}</p>}
          <div className="scan__rows">
            {rows.map((r) => (
              <div key={r.key} className={"scan__row" + (r.keep ? "" : " is-off")}>
                <input type="checkbox" className="scan__keep" checked={r.keep} aria-label={"Keep " + r.subject + " on " + r.day}
                  onChange={(e) => edit(r.key, { keep: e.target.checked })} />
                <label className="scan__field scan__subject">
                  <span>{r.label && norm(r.label) !== norm(r.subject) ? "Subject · " + r.label : "Subject"}</span>
                  <select className="select select--sm" value={r.subjectId} onChange={(e) => edit(r.key, { subjectId: e.target.value })}>
                    {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    <option value={NEW}>New: {r.subject}</option>
                  </select>
                </label>
                <label className="scan__field scan__day"><span>Day</span>
                  <select className="select select--sm" value={r.day} onChange={(e) => edit(r.key, { day: e.target.value })}>
                    {DAYS.map((d) => <option key={d} value={d}>{d.slice(0, 3)}</option>)}
                  </select>
                </label>
                <label className="scan__field scan__start"><span>Starts</span>
                  <input className="input input--sm" type="time" value={r.start} onChange={(e) => edit(r.key, { start: e.target.value })} />
                </label>
                <label className="scan__field scan__end"><span>Ends</span>
                  <input className="input input--sm" type="time" value={r.end} onChange={(e) => edit(r.key, { end: e.target.value })} />
                </label>
                <label className="scan__field scan__room"><span>Room</span>
                  <input className="input input--sm" placeholder="Room" value={r.room} maxLength={100} onChange={(e) => edit(r.key, { room: e.target.value })} />
                </label>
              </div>
            ))}
          </div>
          {rows.length > 0 && allClasses().length > 0 && (
            <div className="segmented segmented--sm scan__mode" role="group" aria-label="What to do with your current timetable">
              <button type="button" className={mode === "replace" ? "is-active" : ""} aria-pressed={mode === "replace"} onClick={() => setMode("replace")}>Replace my timetable</button>
              <button type="button" className={mode === "add" ? "is-active" : ""} aria-pressed={mode === "add"} onClick={() => setMode("add")}>Add to it</button>
            </div>
          )}
        </div>
        <div className="modal__footer">
          <button type="button" className="btn btn--ghost" onClick={() => setStage(pages.length ? "class" : "pick")}>Back</button>
          <button type="button" className="btn btn--primary" disabled={!kept.length} onClick={save}>Save {kept.length} classes</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="modal__body scan">
        <p className="text-small muted" style={{ marginTop: 0 }}>
          Pick this week's timetable PDF from the college (the class-wise one), or take a photo or screenshot of your
          timetable. Synora lists every class for you to check before anything changes.
        </p>
        <input ref={input} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={choose} />
        <button type="button" className="scan__drop" onClick={() => input.current.click()} disabled={stage === "reading"}>
          {preview ? <img src={preview} alt="The chosen timetable" />
            : file ? <span className="scan__file"><Icon name="file" size={28} />{file.name}</span>
            : <><Icon name="file" size={28} /><strong>Choose the PDF or a photo</strong><span>The college's class-wise PDF is read on this device; photos up to 3.5 MB</span></>}
        </button>
        {file && stage !== "reading" && (
          <div style={{ marginTop: 16 }}>
            <ClassField id="scan-class" value={className} program={me.program} semester={semester} group={group}
              onChange={setClassName} label="Which class is this timetable for?"
              hint={"Synora reads that class's classes from the picture" + (semester ? " and remembers it for semester " + semester + "." : ".")} />
          </div>
        )}
        {stage === "reading" && <p className="scan__reading" role="status"><span className="scan__spin" />{file || !pages ? "Reading your timetable… this can take up to half a minute." : "Reading the PDF…"}</p>}
        {error && <p className="att__error" role="alert">{error}</p>}
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--ghost" onClick={close}>Cancel</button>
        <button type="button" className="btn btn--primary" disabled={!file || stage === "reading"} onClick={read}>
          <Icon name="sparkle" size={16} />Read timetable
        </button>
      </div>
    </>
  );
}

export function useScanTimetable() {
  const modal = useModal();
  return useCallback(() => modal.open({ title: "This week's timetable", size: "lg", content: <ScanDialog /> }), [modal]);
}
