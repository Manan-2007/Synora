/* =========================================================
   Classes ("CSE-AIML 3G3"): the name printed at the top of each
   page of the college's weekly timetable PDF. A student's class
   lives in their profile (profile.className), asked once at
   setup, so an imported PDF goes straight to their page.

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

/* The classes most likely to be the student's: same branch (from the
   program, "B.E. CSE-AI&ML" → CSE-AIML) and semester ("3" → 3G1…).
   Empty when nothing narrows it down. */
export function likelyClasses(program, semester) {
  const all = allClasses();
  const prog = classKey(String(program || "").replace(/&/g, ""));
  const sem = String(semester || "").trim();
  const branchOf = (n) => classKey(n.split(/\s+/)[0]);   // "CSE-AIML 3G3" → "cseaiml"
  const groupOf = (n) => n.split(/\s+/).slice(1).join(" ");   // → "3G3"
  return all.filter((n) => {
    const b = branchOf(n);
    if (!prog || !b || !prog.includes(b)) return false;
    return !sem || groupOf(n).startsWith(sem);
  });
}
