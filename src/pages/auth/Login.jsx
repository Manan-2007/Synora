import { useEffect, useRef, useState } from "react";
import AuthLayout from "../../layouts/AuthLayout.jsx";
import AuthField from "./AuthField.jsx";
import AuthDone from "./AuthDone.jsx";
import FormAlert from "./FormAlert.jsx";
import usePageMeta from "../../hooks/usePageMeta.js";
import { ensureDemoAccount, signIn, looksLikeRoll, rollSignIn, rollOtp, rollCreate } from "../../lib/auth.js";
import { MESSAGES } from "../../lib/portal.js";
import { demo } from "../../lib/demo.js";
import { profile } from "../../lib/storage.js";

const ASIDE = {
  photo: "login",
  quote: "Know where you stand before the next class.",
  points: ["Attendance straight from Chalkpad, every couple of hours", "A timetable that fills itself from your register", "How many classes you can bunk, and a holiday planner"],
};

/* What a roll-number sign-in can answer, in words. */
const ROLL_MESSAGES = {
  ...MESSAGES,
  "wrong-credentials": "Chalkpad didn't accept that roll number and password.",
  "needs-internet": "Signing in needs the internet: Chalkpad has to check your password.",
  "too-many-attempts": "Too many tries. Wait ten minutes, then try again.",
};
const rollMessage = (code) => ROLL_MESSAGES[code] || "Something went wrong. Try again in a moment.";

/* One way in: the Chalkpad roll number and password (src/lib/auth.js,
   rollSignIn). The first time, Chalkpad emails a code and the account is
   made right after it; from then on the password alone signs in.
   The shared demo account still signs in by its username. */
export default function Login() {
  usePageMeta("Sign in — Synora", "Sign in to Synora with your Chalkpad roll number and password.");
  const [step, setStep] = useState("form");   // form | otp
  const [values, setValues] = useState({ username: "", password: "" });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [done, setDone] = useState(null);     // { name, primary, created }
  const [busy, setBusy] = useState(false);
  const [roll, setRoll] = useState(null);     // { ticket, hint }
  const [code, setCode] = useState("");
  const submitRef = useRef(null);

  // "Use the demo account" must work on a browser that has never opened Synora.
  useEffect(() => { ensureDemoAccount(); }, []);

  function change(e) {
    const { name, value } = e.target;
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((err) => ({ ...err, [name]: undefined }));
    setAlert("");
  }

  function finished(user, created = false) {
    const p = profile.get();
    setDone({ name: p.firstName || user.username, primary: p.onboarded ? "dashboard" : "onboarding", created });
  }

  /* One answer from a roll-number step: signed in, or a code to enter. A
     roll number Synora hasn't seen is verified, then its account is made. */
  async function handleRoll(r) {
    if (r.verified) r = await rollCreate(r.ticket);
    if (r.error) {
      if (r.error === "ticket-expired" || r.error === "otp-expired") setStep("form");
      setAlert(rollMessage(r.error));
      return;
    }
    if (r.user) { finished(r.user, r.created); return; }
    if (r.otp) { setRoll({ ticket: r.ticket, hint: r.hint }); setCode(""); setStep("otp"); }
  }

  async function run(fn) {
    if (busy) return;
    setAlert("");
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  function submit(e) {
    e.preventDefault();
    setErrors({});
    const username = values.username.trim();
    if (!username) { setErrors({ username: "Enter your roll number." }); return; }
    if (!values.password) { setErrors({ password: "Enter your Chalkpad password." }); return; }
    run(async () => {
      if (looksLikeRoll(username)) { await handleRoll(await rollSignIn(username, values.password)); return; }
      /* Not a roll number: only the demo account signs in this way. */
      const user = await signIn(username, values.password);
      if (!user) setAlert("Use your Chalkpad roll number: digits only, as on your ID card.");
      else finished(user);
    });
  }

  function submitCode(e) {
    e.preventDefault();
    if (!/^\d{3,8}$/.test(code.trim())) { setAlert("Enter the code from the college's email."); return; }
    run(async () => handleRoll(await rollOtp(roll.ticket, code)));
  }

  function resend() {
    run(async () => handleRoll(await rollSignIn(values.username, values.password)));
  }

  function startOver() {
    setStep("form");
    setRoll(null);
    setAlert("");
  }

  function fillDemo() {
    setErrors({});
    setAlert("");
    setValues({ username: demo.username, password: demo.password });
    submitRef.current.focus();
  }

  return (
    <AuthLayout aside={ASIDE}>
      <div className="auth-view" id="form-view" hidden={done !== null}>
        {step === "form" && (
          <>
            <div className="auth-head">
              <h1>Sign in with Chalkpad</h1>
              <p>Your Chalkpad roll number and password. No separate account to make.</p>
            </div>

            {/* noValidate: our own messages instead of the browser's bubbles. */}
            <form className="auth-form" id="login-form" noValidate onSubmit={submit}>
              <FormAlert message={alert} />

              <AuthField name="username" label="Roll number" error={errors.username} inputProps={{
                type: "text", /* Digits keep the number pad up the whole time: switching it on the
                   length of what's typed made the keyboard flip between key presses. */
                inputMode: /\D/.test(values.username) ? "text" : "numeric",
                autoComplete: "username", placeholder: "2510990000", required: true, autoFocus: true,
                autoCapitalize: "none", spellCheck: false, value: values.username, onChange: change,
              }} />

              <AuthField name="password" label="Chalkpad password" error={errors.password} inputProps={{
                type: showPassword ? "text" : "password", autoComplete: "current-password", required: true,
                value: values.password, onChange: change,
              }} />

              <div className="auth-options">
                <span className="check-row">
                  <input type="checkbox" id="show-password" checked={showPassword}
                    onChange={(e) => setShowPassword(e.target.checked)} />
                  <label htmlFor="show-password">Show password</label>
                </span>
                <span className="auth-forgot auth-forgot--plain">Forgot it? Reset on Chalkpad</span>
              </div>

              <button type="submit" className="btn btn--primary btn--lg btn--block" ref={submitRef} disabled={busy}>
                {busy ? (looksLikeRoll(values.username) ? "Checking with Chalkpad…" : "Signing in…") : "Sign in"}
              </button>
              <p className="auth-note">
                Synora sends your password to Chalkpad to check it and never stores it. The first time, Chalkpad
                emails a code to your college address.
              </p>
            </form>

            {/* A public demo credential: it unlocks nothing but the shared
                sample workspace. */}
            <div className="auth-demo">
              <p className="auth-demo__title">Just looking around?</p>
              <p className="auth-demo__text">
                Open the sample workspace for <strong>Arshpreet Kaur</strong> —
                a semester's worth of tasks, notes, attendance and grades already in place.
              </p>
              <button type="button" className="btn btn--ghost btn--block" id="use-demo" onClick={fillDemo}>
                Use the demo account
              </button>
            </div>
          </>
        )}

        {step === "otp" && (
          <>
            <div className="auth-head">
              <h1>Check your college email</h1>
              <p>
                Chalkpad sent a sign-in code{roll && roll.hint ? <> to <strong>{roll.hint}</strong></> : ""}.
                You'll only need it this once on Synora.
              </p>
            </div>
            <form className="auth-form" noValidate onSubmit={submitCode}>
              <FormAlert message={alert} />
              <AuthField name="otp" label="Code from the email" inputProps={{
                type: "text", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 8, autoFocus: true,
                placeholder: "1234", value: code, onChange: (e) => { setCode(e.target.value.replace(/\D/g, "")); setAlert(""); },
              }} />
              <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
                {busy ? "Setting things up…" : "Verify and sign in"}
              </button>
            </form>
            <div className="auth-steps">
              <button type="button" className="btn btn--ghost btn--sm" onClick={resend} disabled={busy}>Send a new code</button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={startOver} disabled={busy}>Use another roll number</button>
            </div>
          </>
        )}
      </div>

      <AuthDone name={done ? done.name : null} lead={done && done.created ? "Welcome to Synora," : "Welcome back,"}
        primary={done ? done.primary : "dashboard"} />
    </AuthLayout>
  );
}
