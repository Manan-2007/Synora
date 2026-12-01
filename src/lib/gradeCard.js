/* =========================================================
   The Chalkpad grade card, kept in step with Synora.

   The server reads the grade card at each sync (server/portal.js)
   and hands it over as
     { semesters: [{ sem, sgpa, cgpa, subjects: [{ code, name, credits, grade }] }],
       current: 3, map: { code: subjectId } }

   syncGradeCard() writes it into the workspace by itself, so the
   CGPA everywhere (dashboard included) is the official one:
     • finished semesters → the semester history ("Semester 1"…)
     • grades already out this semester → those subjects' grades,
       with the official credits

   Grades the student EXPECTS for the rest of the semester are a
   what-if, never mixed into the real CGPA: they stay on this
   device (expected()).
   ========================================================= */

import { api } from "./api.js";
import { store, session } from "./storage.js";
import { GRADES } from "./grades.js";
import { allSemesters, saveSemester } from "./semesters.js";
import { portalState } from "./portal.js";
import { uid } from "./util.js";

/* Chalkpad's 10-point scale, with the letters Synora's own scale lacks. */
export const POINTS = { O: 10, "A+": 9, A: 8, "B+": 7, B: 6, C: 5, P: 4, F: 0, E1: 0, E2: 0, E3: 0 };
/* What a student picks from, best first. */
export const PICKS = ["O", "A+", "A", "B+", "B", "C", "F"];

/* Chalkpad rounds SGPA and CGPA up at the second decimal. */
export const roundUp = (x) => (x === null ? null : Math.ceil(x * 100 - 1e-6) / 100);

export function sums(rows) {
  let credits = 0, points = 0, count = 0;
  for (const r of rows) {
    const c = Number(r.credits) || 0;
    const p = POINTS[r.grade];
    if (c > 0 && p !== undefined) { credits += c; points += c * p; count++; }
  }
  return { credits, points, count, value: credits ? points / credits : null };
}

let cache = { key: null, data: null };
export async function loadGradeCard() {
  const link = portalState().link || {};
  const key = link.lastOkAt || "none";
  if (cache.key === key && cache.data) return cache.data;
  const res = await api.portalGrades(api.token());
  if (!res.ok || !res.body || res.body.error) throw new Error((res.body && res.body.error) || "grades " + res.status);
  cache = { key, data: res.body };
  return res.body;
}

const semNumber = (name) => {
  const m = /^\s*sem(?:ester)?[\s-]*0?(\d{1,2})\s*$/i.exec(String(name || ""));
  return m ? Number(m[1]) : null;
};

/* Bring the workspace in line with the grade card. Only what differs is
   written, so calling it on every visit costs nothing. */
export function syncGradeCard(data) {
  if (!data || !Array.isArray(data.semesters)) return 0;
  let changed = 0;
  const existing = allSemesters();
  for (const s of data.semesters) {
    if (data.current !== null && data.current !== undefined && s.sem >= data.current) continue;
    const target = existing.find((e) => e.id === "sem-chalkpad-" + s.sem) || existing.find((e) => semNumber(e.name) === s.sem);
    const subjects = s.subjects.map((r) => ({ name: r.name, credits: r.credits, grade: GRADES[r.grade] ? r.grade : "" }));
    const same = target && target.subjects.length === subjects.length &&
      target.subjects.every((r, i) => r.name === subjects[i].name && Number(r.credits) === subjects[i].credits && (r.grade || "") === subjects[i].grade);
    if (same) continue;
    saveSemester({ id: target ? target.id : "sem-chalkpad-" + s.sem, name: target ? target.name : "Semester " + s.sem, subjects });
    changed++;
  }
  if (changed) {
    store.update("semesters", (list) => (list.every((s) => semNumber(s.name) !== null)
      ? [...list].sort((a, b) => semNumber(a.name) - semNumber(b.name)) : list));
  }
  const current = data.semesters.find((s) => s.sem === data.current);
  for (const r of current ? current.subjects : []) {
    const subject = store.subjects.byId((data.map || {})[r.code]);
    if (!subject || !GRADES[r.grade]) continue;
    const row = (store.get("cgpa").subjects || []).find((g) => g.subjectId === subject.id);
    if (!row || row.grade !== r.grade) {
      store.update("cgpa", (c) => {
        c.subjects = c.subjects || [];
        let g = c.subjects.find((x) => x.subjectId === subject.id);
        if (!g) { g = { id: uid("grd"), subjectId: subject.id, grade: "" }; c.subjects.push(g); }
        g.grade = r.grade;
        return c;
      });
      changed++;
    }
    if (Number(subject.credits) !== r.credits) { store.subjects.save({ ...subject, credits: r.credits }); changed++; }
  }
  return changed;
}

/* ---- Expected grades: this device only ---- */
const expectedKey = () => "synora-expected:" + (session.username() || "");
export function expected() {
  try { return JSON.parse(localStorage.getItem(expectedKey())) || {}; } catch { return {}; }
}
export function saveExpected(map) {
  try { localStorage.setItem(expectedKey(), JSON.stringify(map)); } catch { /* storage blocked */ }
}
