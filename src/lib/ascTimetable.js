/* =========================================================
   The college's weekly timetable PDF (aSc Timetables export,
   "Class_Wise_Time_Table_<date>.pdf"): one page per class, e.g.
   "CSE-AIML 3G3", a grid of days × numbered periods with the
   period times printed in the header.

   Read in the browser, from the PDF's own text (pdf.js): no AI,
   no upload, exact. Each page becomes
     { name: "CSE-AIML 3G3", classes: [{ day, start, end, subject,
       room, teacher }] }
   and weekFor() turns one class's page into Synora timetable
   rows: labs folded into their subject ("SDE Lab" is SDE — the
   college takes one attendance for both) and back-to-back slots
   of the same subject joined into one block.

   How a cell is read: its subject name is centred in the cell,
   the room sits at its left edge and the teacher at its right.
   So the room gives the first period, and the centre (mirrored)
   gives the last.
   ========================================================= */

const DAY_LABELS = { mo: "Monday", tu: "Tuesday", we: "Wednesday", th: "Thursday", fr: "Friday", sa: "Saturday", su: "Sunday" };
const TIME_RE = /(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})/;

/* "1:00" on a college timetable is 1 pm: hours before 7 are afternoon. */
const hhmm = (h, m) => String(Number(h) < 7 ? Number(h) + 12 : Number(h)).padStart(2, "0") + ":" + m;

/* items: [{ s, x, y, w, size }] in PDF points, y measured up from the bottom. */
export function parseAscPage(raw) {
  /* The footer ("Timetable generated: …", "aSc Timetables") sits just under the grid. */
  const items = raw.map((i) => ({ ...i, s: String(i.s).trim() }))
    .filter((i) => i.s && !/^(asc timetables|timetable generated)/i.test(i.s));
  if (items.length < 10) return null;

  /* Period header: a number with its time just below. */
  const times = items.filter((i) => TIME_RE.test(i.s));
  const cols = items
    .filter((i) => /^\d{1,2}$/.test(i.s) && i.size >= 9)
    .map((n) => {
      const cx = n.x + n.w / 2;
      const t = times.find((t) => Math.abs(t.x + t.w / 2 - cx) < 30 && n.y - t.y > 0 && n.y - t.y < 40);
      if (!t) return null;
      const m = TIME_RE.exec(t.s);
      return { n: Number(n.s), cx, y: n.y, start: hhmm(m[1], m[2]), end: hhmm(m[3], m[4]) };
    })
    .filter(Boolean)
    .sort((a, b) => a.cx - b.cx);
  if (cols.length < 3) return null;
  const gaps = cols.slice(1).map((c, i) => c.cx - cols[i].cx).sort((a, b) => a - b);
  const colW = gaps[Math.floor(gaps.length / 2)];
  cols.forEach((c) => { c.left = c.cx - colW / 2; c.right = c.cx + colW / 2; });
  const gridLeft = cols[0].left, headerY = Math.min(...cols.map((c) => c.y));

  /* Day rows, from the labels down the left side. */
  const days = items
    .filter((i) => DAY_LABELS[i.s.toLowerCase()] && i.x + i.w <= gridLeft + 2 && i.y < headerY)
    .sort((a, b) => b.y - a.y);
  if (!days.length) return null;
  const rowGap = days.length > 1 ? (days[0].y - days[days.length - 1].y) / (days.length - 1) : 90;
  const rows = days.map((d, i) => ({
    day: DAY_LABELS[d.s.toLowerCase()],
    top: i ? (days[i - 1].y + d.y) / 2 : d.y + rowGap / 2,
    bottom: i < days.length - 1 ? (d.y + days[i + 1].y) / 2 : d.y - rowGap * 0.45,
  }));

  /* The class's name: the biggest text above the grid. */
  const title = items
    .filter((i) => i.y > headerY + 10 && !TIME_RE.test(i.s))
    .sort((a, b) => b.size - a.size)[0];

  const inGrid = items.filter((i) => i.x + i.w / 2 > gridLeft && i.y < headerY - 5 && !TIME_RE.test(i.s));
  const bigSize = Math.max(...inGrid.map((i) => i.size), 0);
  const small = inGrid.filter((i) => i.size < bigSize * 0.6);

  const classes = [];
  for (const row of rows) {
    const inRow = (i) => i.y <= row.top && i.y > row.bottom;
    /* Subject names, with words the PDF split up joined back together. */
    const labels = [];
    for (const i of inGrid.filter((i) => inRow(i) && i.size >= bigSize * 0.6).sort((a, b) => a.x - b.x)) {
      const last = labels[labels.length - 1];
      if (last && Math.abs(last.y - i.y) < 2 && i.x - (last.x + last.w) < i.size * 0.8) {
        last.s += " " + i.s;
        last.w = i.x + i.w - last.x;
      } else labels.push({ ...i });
    }
    /* A long name wraps onto two or three lines in one cell ("PA using" /
       "AI"): lines stacked on the same centre are one label, read top down. */
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i], b = labels[j];
        const ca = a.x + a.w / 2, cb = b.x + b.w / 2;
        if (Math.abs(ca - cb) < colW / 3 && Math.abs(a.y - b.y) > 2 && Math.abs(a.y - b.y) < a.size * 3) {
          const [top, bottom] = a.y > b.y ? [a, b] : [b, a];
          const x = Math.min(a.x, b.x);
          labels[i] = { ...top, s: top.s + " " + bottom.s, x, w: Math.max(a.x + a.w, b.x + b.w) - x, y: top.y };
          labels.splice(j, 1);
          j = i;
        }
      }
    }
    labels.sort((a, b) => a.x - b.x);
    const notes = small.filter(inRow);
    let cursor = gridLeft - 2;
    for (const label of labels) {
      const c = label.x + label.w / 2;
      const room = notes.filter((n) => n.x >= cursor - 2 && n.x <= c).sort((a, b) => a.x - b.x)[0];
      const startCol = cols.findIndex((col) => (room ? room.x : c) < col.right) ;
      if (startCol < 0) continue;
      const mirror = 2 * c - cols[startCol].left;
      let endCol = startCol;
      cols.forEach((col, k) => { if (k >= startCol && Math.abs(col.right - mirror) < Math.abs(cols[endCol].right - mirror)) endCol = k; });
      const left = cols[startCol].left, right = cols[endCol].right;
      cursor = right;
      const inCell = notes.filter((n) => n.x >= left - 2 && n.x < right).sort((a, b) => a.x - b.x);
      let roomText = room ? room.s : "";
      let teacher = inCell.filter((n) => n !== room).map((n) => n.s).join(" ");
      /* Narrow cells can print both in one run: "MB LH-301 Dr. Nikita (AS)". */
      const both = /^(.*?\d[\w-]*)\s+((?:Dr|Mr|Ms|Mrs|Prof|T)[.\s-].*)$/.exec(roomText);
      if (both && !teacher) { roomText = both[1]; teacher = both[2]; }
      classes.push({
        day: row.day, start: cols[startCol].start, end: cols[endCol].end, subject: label.s,
        room: roomText, teacher: teacher.replace(/^T-\s*/, ""), periods: [cols[startCol].n, cols[endCol].n],
      });
    }
  }
  return { name: title ? title.s : "", classes };
}

/* pdf.js text items → the shape parseAscPage reads. */
export function itemsFromTextContent(content) {
  return content.items.filter((it) => it.str && it.str.trim()).map((it) => {
    const [a, b, , , e, f] = it.transform;
    return { s: it.str, x: e, y: f, w: it.width, size: Math.hypot(a, b) };
  });
}

/* ---- One class's week → Synora rows ---- */

const LAB_RE = /\s*[-(]?\s*(lab|labs|laboratory|practical|prac|tutorial|tut)\.?\)?\s*$/i;
/* Rows that aren't a subject: left unticked in the review. */
const NOT_A_SUBJECT = /\b(mentor(ing)?|library|sports?|counsel(l)?ing|club|free|break|lunch|assembly|seminar hall)\b/i;

export const subjectBase = (label) => String(label).replace(LAB_RE, "").trim() || String(label).trim();

export function weekFor(page) {
  const rows = page.classes
    .map((c) => ({ ...c, subject: subjectBase(c.subject), label: c.subject, skip: NOT_A_SUBJECT.test(c.subject) }));
  /* parseAscPage lists them day by day, left to right: already in order. */
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.day === r.day && last.subject.toLowerCase() === r.subject.toLowerCase() && last.end === r.start) {
      last.end = r.end;
      last.label += " + " + r.label;
      if (!last.teacher && r.teacher) last.teacher = r.teacher;
    } else out.push({ ...r });
  }
  return out;
}
