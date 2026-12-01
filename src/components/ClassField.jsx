import { useMemo } from "react";
import { allClasses, likelyClasses, sameClass } from "../lib/classes.js";

/* "Which class are you in?" — the name on the college's weekly timetable
   ("CSE-AIML 3G3"). Typed, picked from the list, or tapped from the few
   that fit the program and semester. Used at setup and in Settings; the
   timetable import reads it (profile.className). */
export default function ClassField({ id, value, program, semester, onChange }) {
  const all = useMemo(() => allClasses(), []);
  const likely = useMemo(() => likelyClasses(program, semester).slice(0, 10), [program, semester]);
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>Which class are you in?</label>
      <input className="input" id={id} maxLength={40} list={id + "-list"} placeholder="e.g. CSE-AIML 3G3"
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
              {c.split(/\s+/).slice(1).join(" ") || c}
            </button>
          ))}
        </div>
      )}
      <p className="field__hint">As printed at the top of your page of the college timetable. Importing the weekly PDF then opens your page by itself.</p>
    </div>
  );
}
