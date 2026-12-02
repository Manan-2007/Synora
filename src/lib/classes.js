/* =========================================================
   Classes ("CSE-AIML 3G3"): the name printed at the top of each
   page of the college's weekly timetable PDF. A student's class
   lives in their profile (profile.className, with classSem, the
   semester it was picked for), asked the first time they import a
   timetable each semester, so later PDFs open on their page.

   KNOWN lists the classes in the PDFs seen so far; every PDF read
   on this device adds its own (another department's, next
   semester's), so suggestions keep up.
   ========================================================= */

import { readJSON, writeJSON } from "./storage.js";

/* Class_Wise_Time_Table_30-11-2026.pdf (CSE-AI departments). */
const KNOWN = [
  "CSE-AIML G1", "CSE-AIML G2", "CSE-AIML G3", "CSE-AIML G4", "CSE-AIML G5", "CSE-AIML G6", "CSE-AIML G7", "CSE-AIML G8",
  "CSE-AIML 3G1", "CSE-AIML 3G2", "CSE-AIML 3G3", "CSE-AIML 3G4", "CSE-AIML 3G5", "CSE-AIML 3G6", "CSE-AIML 3G7",
  "CSE-AIML 5-UCA", "CSE-AIML 5-iOS", "CSE-AIML 5G1", "CSE-AIML 5G2", "CSE-AIML 5G3", "CSE-AIML 5G4", "CSE-AIML 5G5",
  "CSE-AI 7A", "CSE-AIFT 1A", "CSE-AIFT 1B", "CSE-AIFT 3A", "CSE-AIFT 3B", "CSE-AIFT 3C", "CSE-AIFT 3D",
  "CSE-AIFT 5A", "CSE-AIFT 5B", "CSE-AIFT 5C", "CSE-AIFT 5D", "DEAKIN 5", "Psychology 3",
];
const SEEN_KEY = "synora-classes-seen";   // not per account: class names aren't personal

/* "CSE-AIML 3G3", "cse aiml 3g3" and "CSE-AIML  3G3" are the same class. */
export const classKey = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const sameClass = (a, b) => !!classKey(a) && classKey(a) === classKey(b);

export function allClasses() {
  const seen = readJSON(SEEN_KEY, []);
  const out = new Map();
  for (const n of [...KNOWN, ...(Array.isArray(seen) ? seen : [])]) if (n && !out.has(classKey(n))) out.set(classKey(n), n);
  return [...out.values()];
}

/* Remember the classes a PDF listed. */
export function learnClasses(names) {
  const seen = readJSON(SEEN_KEY, []);
  const list = Array.isArray(seen) ? seen : [];
  const have = new Set(list.map(classKey));
  const fresh = names.filter((n) => n && !have.has(classKey(n)));
  if (fresh.length) writeJSON(SEEN_KEY, [...list, ...fresh].slice(-300));
}

/* The class the student picked, while it still counts: classes change
   every semester, so one picked for semester 3 is asked again in 4. */
export function currentClass(p) {
  if (!p || !p.className) return "";
  return !p.semester || !p.classSem || String(p.classSem) === String(p.semester) ? p.className : "";
}

/* The classes most likely to be the student's, best first, from what
   Chalkpad says: the group ("25AIML-G3" → AIML, G3), the branch in the
   program ("B.E. CSE-AI&ML" → CSE-AIML) and the semester ("3" → 3G…).
   Works for any department's names, as long as they share some of those
   words. Empty when nothing narrows it down. `among` limits it to the
   classes of one PDF. */
export function likelyClasses(program, semester, group, among) {
  const all = among || allClasses();
  const prog = classKey(String(program || "").replace(/&/g, ""));
  const sem = String(semester || "").trim();
  const parts = String(group || "").replace(/^\d+/, "").split(/[^A-Za-z0-9]+/).map(classKey).filter((x) => x.length >= 2);
  const scored = all.map((n) => {
    const key = classKey(n);
    const branch = classKey(n.split(/\s+/)[0]);            // "CSE-AIML 3G3" → "cseaiml"
    const rest = n.split(/\s+/).slice(1).join(" ");         // → "3G3"
    let score = 0;
    for (const part of parts) {
      if (key.includes(part)) score += 2;
      if (sem && key.endsWith(classKey(sem + part))) score += 3;
    }
    if (prog && branch && prog.includes(branch)) score += 2;
    if (sem && rest.startsWith(sem) && score > 0) score += 1;
    return { n, score };
  });
  return scored.filter((x) => x.score >= 3).sort((a, b) => b.score - a.score).map((x) => x.n);
}
