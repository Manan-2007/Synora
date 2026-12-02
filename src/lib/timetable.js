/* Timetable — an entry is { id, subjectId, day, startTime, endTime, room, teacher }.
   It stores the subject's ID, not its name, so renaming a subject renames
   it here too and the dashboard can match today's classes to real subjects. */

import { store } from "./storage.js";
import { refresh } from "./engine.js";
import { formatRange } from "./time.js";
import { uid } from "./util.js";
import { AUTO_PREFIX, isAutoTimetable } from "./schedule.js";

/* A timetable Synora filled from Chalkpad becomes the student's own the
   moment they change it, so the next sync doesn't undo their edit. */
function owned(list) {
  if (!list.length || !isAutoTimetable(list)) return list;
  return list.map((c) => ({ ...c, id: uid("cls") }));
}

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/* JS counts Sunday as day 0; the timetable week starts on Monday. */
export function todayName() {
  return DAYS[(new Date().getDay() + 6) % 7];
}

export function allClasses() {
  return store.get("timetable");
}

export function getClass(id) {
  return allClasses().find((c) => c.id === id) || null;
}

export function saveClass(entry) {
  const before = allClasses();
  const auto = before.length > 0 && isAutoTimetable(before);
  const list = owned(before);
  if (auto && String(entry.id).startsWith(AUTO_PREFIX)) {
    const i = before.findIndex((c) => c.id === entry.id);
    entry = { ...entry, id: i >= 0 ? list[i].id : uid("cls") };
  }
  const idx = list.findIndex((c) => c.id === entry.id);
  if (idx >= 0) list[idx] = entry; else list.push(entry);
  store.set("timetable", list);
  refresh();
}

export function removeClass(id) {
  const before = allClasses();
  const list = owned(before);
  store.set("timetable", list.filter((c, i) => before[i].id !== id));
  refresh();
}

/* "9:00–10:00 AM" or "09:00–10:00", per Settings → Appearance (lib/time.js). */
export function timeLabel(entry) {
  return formatRange(entry.startTime, entry.endTime);
}
