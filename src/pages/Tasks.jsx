import { useState } from "react";
import Icon from "../components/Icon.jsx";
import TaskRow from "../components/tasks/TaskRow.jsx";
import { useTaskForm } from "../components/tasks/TaskForm.jsx";
import useStore from "../hooks/useStore.js";
import { PRIORITY, allTasks, toggleComplete } from "../lib/tasks.js";
import { daysUntil } from "../lib/util.js";
import EmptyArt from "../components/EmptyArt.jsx";

/* =========================================================
   Tasks: what's left, in deadline order, grouped by when it's
   due (Overdue, Today, Tomorrow, This week, Later, No date).
   One switch for To do / Done; tap a task to edit or delete it.
   A search box appears once the list is long enough to need it.
   ========================================================= */

const SEARCH_FROM = 8;

function groupOf(t) {
  if (!t.deadline) return "none";
  const d = daysUntil(t.deadline);
  return d < 0 ? "overdue" : d === 0 ? "today" : d === 1 ? "tomorrow" : d <= 7 ? "week" : "later";
}
const GROUPS = [
  ["overdue", "Overdue"], ["today", "Today"], ["tomorrow", "Tomorrow"],
  ["week", "This week"], ["later", "Later"], ["none", "No date"],
];

/* Deadline first; on the same day, the more urgent first. */
const byDeadline = (a, b) => {
  const da = a.deadline || "9999", db = b.deadline || "9999";
  return da < db ? -1 : da > db ? 1 : PRIORITY[a.priority].order - PRIORITY[b.priority].order;
};
const byDoneAt = (a, b) => String(b.completedAt || b.updatedAt || "").localeCompare(String(a.completedAt || a.updatedAt || ""));

export default function Tasks() {
  useStore();
  const openTaskForm = useTaskForm();
  const [view, setView] = useState("todo");
  const [query, setQuery] = useState("");

  const all = allTasks();
  const todo = all.filter((t) => t.status !== "completed");
  const done = all.filter((t) => t.status === "completed");
  const match = (t) => !query || (t.title + " " + (t.subject || "")).toLowerCase().includes(query);
  const list = (view === "todo" ? todo : done).filter(match).sort(view === "todo" ? byDeadline : byDoneAt);
  const overdue = todo.filter((t) => groupOf(t) === "overdue").length;

  const row = (t) => <TaskRow key={t.id} task={t} onToggle={toggleComplete} onEdit={openTaskForm} />;

  return (
    <div className="tasks">
      <div className="tasks-bar">
        <div className="tasks-switch" role="tablist" aria-label="Which tasks">
          <button type="button" role="tab" aria-selected={view === "todo"} className={view === "todo" ? "is-on" : ""} onClick={() => setView("todo")}>
            To do<span className={"tasks-switch__n" + (overdue ? " is-over" : "")}>{todo.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={view === "done"} className={view === "done" ? "is-on" : ""} onClick={() => setView("done")}>
            Done<span className="tasks-switch__n">{done.length}</span>
          </button>
        </div>
        <button type="button" className="btn btn--primary btn--sm tasks-new" onClick={() => openTaskForm(null)}>
          <Icon name="plus" size={16} />New
        </button>
      </div>

      {all.length >= SEARCH_FROM && (
        <label className="search tasks-search">
          <span className="visually-hidden">Search tasks</span>
          <Icon name="search" size={16} />
          <input className="input" type="search" placeholder="Search tasks" value={query}
            onChange={(e) => setQuery(e.target.value.toLowerCase())} />
        </label>
      )}

      {!list.length ? (
        <div className="empty tasks-empty">
          <EmptyArt name="tasks" />
          <p className="empty__title">
            {query ? "No tasks match" : view === "todo" ? (all.length ? "All done" : "No tasks yet") : "Nothing done yet"}
          </p>
          <p className="empty__text">
            {query ? "Try another word." : view === "todo" ? (all.length ? "Nothing left on your plate. Nice." : "Add an assignment, a lab record, anything with a deadline.")
              : "Tasks you tick off collect here."}
          </p>
          {view === "todo" && !query && (
            <button type="button" className="btn btn--primary" onClick={() => openTaskForm(null)}><Icon name="plus" size={16} />Add a task</button>
          )}
        </div>
      ) : view === "done" ? (
        <section className="tasks-group">
          <div className="tasks-card">{list.map(row)}</div>
        </section>
      ) : (
        GROUPS.map(([key, label]) => {
          const items = list.filter((t) => groupOf(t) === key);
          if (!items.length) return null;
          return (
            <section key={key} className={"tasks-group is-" + key} aria-label={label}>
              <h2 className="tasks-group__title">{label}<span>{items.length}</span></h2>
              <div className="tasks-card">{items.map(row)}</div>
            </section>
          );
        })
      )}
    </div>
  );
}
