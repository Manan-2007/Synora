import { useMemo } from "react";
import { allClasses, likelyClasses, sameClass } from "../lib/classes.js";

/* "Which class are you in?" — the name on the college's weekly timetable
   ("CSE-AIML 3G3"). Typed, picked from the list, or tapped from the few
   that fit what Chalkpad says (program, semester, group). Kept for one
   semester (profile.classSem): the timetable import asks again in the
   next. Used by the timetable import and Settings. */
export default function ClassField({ id, value, program, semester, group, onChange, label = "Which class are you in?", hint }) {
  const all = useMemo(() => allClasses(), []);
  const likely = useMemo(() => likelyClasses(program, semester, group).slice(0, 8), [program, semester, group]);
  return (
    <div className="field" style={{ margin: 0 }}>
      <label className="field__label" htmlFor={id}>{label}</label>
      <input className="input" id={id} maxLength={40} list={id + "-list"} placeholder="As printed on the timetable"
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        value={value || ""} onChange={(e) => onChange(e.target.value)} />
      <datalist id={id + "-list"}>
        {all.map((c) => <option key={c} value={c}></option>)}
      </datalist>
      {likely.length > 0 && (
        <div className="class-picks" role="group" aria-label="Classes that match your course">
          {likely.map((c) => (
            <button key={c} type="button" className={"class-pick" + (sameClass(c, value) ? " is-on" : "")}
              aria-pressed={sameClass(c, value)} onClick={() => onChange(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
      <p className="field__hint">
        {hint || "As printed at the top of your page of the college timetable." + (semester ? " Kept for semester " + semester + "." : "")}
      </p>
    </div>
  );
}
