import { useState } from "react";
import Icon from "../Icon.jsx";
import { REPEAT, repeatOf, toggleSubtask } from "../../lib/tasks.js";
import { daysUntil, relativeDay } from "../../lib/util.js";
import { store } from "../../lib/storage.js";
import { subjectVar } from "../../lib/colors.js";

/* One task row — the Tasks page, the dashboard and the calendar's day
   dialog all use it. One line of title and one quiet line under it:
   subject · when · (High / Critical only). With onEdit the row opens
   the task to edit (delete lives in that dialog); without, it's view-only. */
export default function TaskRow({ task, onToggle, onEdit }) {
  const done = task.status === "completed";
  const [open, setOpen] = useState(false);
  const steps = task.subtasks || [];
  const stepsDone = steps.filter((st) => st.done).length;
  const repeat = repeatOf(task);
  const urgent = !done && (task.priority === "critical" || task.priority === "high");

  let due = null;
  if (task.deadline && !done) {
    const days = daysUntil(task.deadline);
    due = <span className={days < 0 ? "due-over" : days <= 1 ? "due-soon" : ""}>{relativeDay(task.deadline)}</span>;
  }
  const color = task.subject ? store.subjects.colorOfName(task.subject) : null;

  const open_ = onEdit ? () => onEdit(task) : undefined;
  return (
    <div className={"titem" + (done ? " is-done" : "") + (onEdit ? " is-editable" : "")}>
      <button type="button" className="tcheck" aria-label={done ? "Mark not done" : "Mark done"} aria-pressed={done}
        onClick={() => onToggle(task.id)}>
        <Icon name="check" size={12} />
      </button>
      <div className="titem__main" role={onEdit ? "button" : undefined} tabIndex={onEdit ? 0 : undefined}
        aria-label={onEdit ? "Edit " + task.title : undefined} onClick={open_}
        onKeyDown={onEdit ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open_(); } } : undefined}>
        <span className="titem__title">{task.title}</span>
        <span className="titem__meta">
          {task.subject && (
            <span className="titem__subject" style={subjectVar(color || "stone")}><i className="subject-dot" aria-hidden="true" />{task.subject}</span>
          )}
          {due}
          {urgent && <span className={"titem__prio is-" + task.priority}>{task.priority === "critical" ? "Critical" : "High"}</span>}
          {repeat !== "none" && (
            <span className="titem__repeat" title={REPEAT[repeat].label}><Icon name="repeat" size={12} />{REPEAT[repeat].short}</span>
          )}
          {steps.length > 0 && (
            <button type="button" className={"titem__steps" + (stepsDone === steps.length ? " is-complete" : "")}
              aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
              aria-label={stepsDone + " of " + steps.length + " steps done. " + (open ? "Hide" : "Show") + " checklist"}>
              <Icon name="list" size={12} />{stepsDone}/{steps.length}
            </button>
          )}
          {(task.attachments || []).length > 0 && (
            <span className="titem__repeat" title={task.attachments.length + " attached"}>
              <Icon name="paperclip" size={12} />{task.attachments.length}
            </span>
          )}
        </span>
        {open && steps.length > 0 && (
          <ul className="titem__checklist" onClick={(e) => e.stopPropagation()}>
            {steps.map((st) => (
              <li key={st.id}>
                <label className={st.done ? "is-done" : ""}>
                  <input type="checkbox" checked={st.done} onChange={() => toggleSubtask(task.id, st.id)} />
                  <span>{st.text}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      {onEdit && <span className="titem__chev" aria-hidden="true"><Icon name="chevronRight" size={16} /></span>}
    </div>
  );
}
