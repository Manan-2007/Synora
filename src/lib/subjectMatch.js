/* "Is this name one of my subjects?" — for names the college writes short
   (a timetable's "FEE", "SDE", "DBMS", "Java") against Synora's subjects and
   the portal's full names ("Front End Engineering-II", "Programming in
   Java"). The same rules as server/portal.js, plus short forms without a
   level, since a timetable says "FEE" for Front End Engineering-II. */

const STOP = new Set(["and", "of", "in", "the", "for", "to", "with", "using", "a", "an", "&"]);
const ROMAN = /^(i|ii|iii|iv|v|vi|1|2|3|4|5|6)$/;
const LEVELS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };

export const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s) => String(s || "").toLowerCase().replace(/[-–/]/g, " ").split(/[^a-z0-9&]+/).filter(Boolean);

function levelOf(name) {
  const w = words(name);
  const last = w.length > 1 ? w[w.length - 1] : "";
  return ROMAN.test(last) ? (LEVELS[last] || Number(last)) : null;
}

function shortForms(name) {
  const w = words(name);
  const level = w.length > 1 && ROMAN.test(w[w.length - 1]) ? w.pop() : "";
  const forms = new Set();
  for (const keepSmall of [false, true]) {
    const ws = keepSmall ? w : w.filter((x) => !STOP.has(x));
    if (!ws.length) continue;
    for (const f of [ws.map((x) => x[0]).join(""), ws.map((x) => (x === "database" ? "db" : x[0])).join("")]) {
      for (const tail of ["", "s"]) { forms.add(f + tail + level); forms.add(f + tail); }
    }
  }
  return forms;
}

export function score(a, b) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;
  const la = levelOf(a), lb = levelOf(b);
  if (la !== null && lb !== null && la !== lb) return 0;
  if (shortForms(a).has(nb) || shortForms(b).has(na)) return 90;
  if (Math.min(na.length, nb.length) >= 3 && (na.includes(nb) || nb.includes(na))) return 70;
  const wa = new Set(words(a).filter((x) => !STOP.has(x)));
  const wb = new Set(words(b).filter((x) => !STOP.has(x)));
  const shared = [...wa].filter((x) => wb.has(x)).length;
  return shared / Math.max(1, Math.min(wa.size, wb.size)) >= 0.6 ? 60 : 0;
}

/* The best subject for `name`: candidates are [{ id, names: [...] }]. */
export function bestSubject(name, candidates) {
  let best = null, top = 0;
  for (const c of candidates) {
    for (const n of c.names) {
      const s = score(name, n);
      if (s > top) { top = s; best = c.id; }
    }
  }
  return top >= 60 ? best : null;
}
