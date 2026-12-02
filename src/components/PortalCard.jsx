import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Icon from "./Icon.jsx";
import { useModal, useModalClose } from "./modal/ModalProvider.jsx";
import { store, profile } from "../lib/storage.js";
import { toast } from "../lib/toast.js";
import {
  portalState, subscribePortal, loadPortal, connectPortal, verifyPortalOtp, savePortalMap,
  syncPortalNow, disconnectPortal, portalMessage, ago,
} from "../lib/portal.js";

/* =========================================================
   Settings → College portal. Connect Synora to Chalkpad Pro
   once (roll number, password, the OTP the college emails),
   match its subjects to yours, and attendance fills itself in
   from then on (server/portal.js).
   ========================================================= */

/* "DBMS: 2 present · Java: 1 absent → 79.7%" */
export function describePortalChanges(changes) {
  return (changes || []).map((c) => {
    const parts = [];
    if (c.present > 0) parts.push(c.present + " present");
    if (c.absent > 0) parts.push(c.absent + " absent");
    if (c.present < 0 || c.absent < 0) parts.push("corrected");
    return c.name + ": " + parts.join(", ") + " → " + c.pct.toFixed(1) + "%";
  }).join(" · ");
}

/* The answer to a "Sync now", as toasts: the server words what changed
   ("DBMS · Mon 1 Dec: present ×2 → 81.8%", a new semester, new results). */
export function toastSyncResult(r) {
  if (!r.ok) return toast.error("Couldn't sync", portalMessage(r));
  if (r.notes && r.notes.length) {
    r.notes.slice(0, 3).forEach((n) => toast.success(n.title, n.body));
    return undefined;
  }
  if (r.changes && r.changes.length) return toast.success("Attendance updated", describePortalChanges(r.changes));
  return toast.info("Already up to date", "Chalkpad has nothing new since the last check.");
}

/* Which of your subjects each portal subject is. Opens after connecting,
   and later from the card to change the answer. */
export function SubjectMatchForm({ subjects, map, suggestions }) {
  const close = useModalClose();
  const mine = store.subjects.all();
  const ids = new Set(mine.map((s) => s.id));
  const [choice, setChoice] = useState(() => Object.fromEntries(subjects.map((p) => {
    const saved = map && map[p.code];
    if (saved === "skip" || ids.has(saved)) return [p.code, saved];
    const guess = suggestions && suggestions[p.code];
    return [p.code, ids.has(guess) ? guess : "new"];
  })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const picked = Object.values(choice).filter((v) => v !== "new" && v !== "skip");
    if (new Set(picked).size !== picked.length) {
      return setError("Two portal subjects point at the same Synora subject. Give each its own.");
    }
    setBusy(true);
    const r = await savePortalMap(choice);
    setBusy(false);
    if (!r.ok) return setError(portalMessage(r));
    close();
    const n = Object.values(choice).filter((v) => v !== "skip").length;
    toast.success("Attendance now comes from Chalkpad", n + (n === 1 ? " subject" : " subjects") + " filled in. No more + and −.");
  }

  return (
    <>
      <div className="modal__body stack" style={{ gap: 16 }}>
        <p className="text-small muted" style={{ margin: 0 }}>
          Chalkpad lists these subjects. Pick the Synora subject each one is, or add it as a new one. Its counts
          then come from the portal.
        </p>
        <div className="portal-match">
          {subjects.map((p) => (
            <div className="portal-match__row" key={p.code}>
              <div className="portal-match__name">
                <strong>{p.name}</strong>
                <span className="text-small muted">{p.code + " · " + p.attended + " of " + p.held + " attended"}</span>
              </div>
              <select className="select" aria-label={"Synora subject for " + p.name} value={choice[p.code]}
                onChange={(e) => { setError(""); setChoice((c) => ({ ...c, [p.code]: e.target.value })); }}>
                <option value="new">Add as a new subject</option>
                {mine.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                <option value="skip">Don't track</option>
              </select>
            </div>
          ))}
        </div>
        {error && <p className="field__error is-shown" style={{ margin: 0 }}>{error}</p>}
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--ghost" onClick={close}>Later</button>
        <button type="button" className="btn btn--primary" onClick={submit} disabled={busy}>
          {busy ? "Saving…" : "Use these"}
        </button>
      </div>
    </>
  );
}

export default function PortalCard() {
  const s = useSyncExternalStore(subscribePortal, portalState);
  const modal = useModal();
  const cardRef = useRef(null);
  const [step, setStep] = useState("form");          // "form" | "otp" | "restart"
  const [rollNo, setRollNo] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const link = s.link;

  useEffect(() => { loadPortal(); }, []);
  /* Settings#portal (from the Attendance page and the "Reconnect" push)
     lands on this card. After the page's own scroll reset. */
  useEffect(() => {
    if (window.location.hash !== "#portal") return undefined;
    const t = setTimeout(() => cardRef.current && cardRef.current.scrollIntoView({ block: "start", behavior: "smooth" }), 150);
    return () => clearTimeout(t);
  }, []);
  /* The roll number this account signs in with, or last linked. */
  useEffect(() => {
    const known = (link && link.rollNo) || profile.get().rollNo;
    if (known && !rollNo) setRollNo(known);
  }, [link, rollNo]);

  const openMatch = (subjects, map, suggestions) =>
    modal.open({ title: "Match your subjects", content: <SubjectMatchForm subjects={subjects} map={map} suggestions={suggestions} /> });

  async function connect(e) {
    e.preventDefault();
    setError("");
    if (!rollNo.trim() || !password) return setError("Enter your roll number and Chalkpad password.");
    setBusy(true);
    const r = await connectPortal(rollNo.trim(), password);
    setBusy(false);
    setPassword("");
    if (!r.ok) return setError(portalMessage(r));
    if (r.otp) { setHint(r.hint || ""); setOtp(""); setStep("otp"); return; }
    done(r);
  }

  async function verify(e) {
    e.preventDefault();
    setError("");
    if (!/^\d{3,8}$/.test(otp.trim())) return setError("Enter the code from the email.");
    setBusy(true);
    const r = await verifyPortalOtp(otp.trim());
    setBusy(false);
    if (!r.ok) {
      if (r.error === "otp-expired") setStep("form");
      return setError(portalMessage(r));
    }
    done(r);
  }

  function done(r) {
    setStep("form");
    setOtp("");
    if (r.needsMap) openMatch(r.subjects, {}, r.suggestions);
    else toast.success("Chalkpad reconnected", "Attendance is updating again.");
  }

  async function syncNow() {
    setBusy(true);
    const r = await syncPortalNow();
    setBusy(false);
    toastSyncResult(r);
  }

  async function disconnect() {
    const ok = await modal.confirm({
      title: "Disconnect Chalkpad?",
      message: "Synora stops reading attendance from the college portal and forgets its session. Your current counts stay, and you can update them by hand again.",
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    const r = await disconnectPortal();
    if (r.ok) toast.info("Chalkpad disconnected", "Attendance is back to hand-kept counts.");
    else toast.error("Couldn't disconnect", portalMessage(r));
  }

  const active = link && link.state === "active";
  const waitingForOtp = step === "otp" || (step !== "restart" && link && link.waitingForOtp && !active);
  const badge = active && link.mapped ? <span className="badge badge--done">Connected</span>
    : link && link.state === "expired" ? <span className="badge badge--high">Signed out</span> : null;

  let body;
  if (!s.loaded) {
    body = <p className="text-small muted" style={{ margin: 0 }}>Checking…</p>;
  } else if (!s.online) {
    body = (
      <p className="text-small muted" style={{ margin: 0 }}>
        This needs your Synora account saved online, and right now it's only on this device. It connects by itself
        when the site's database is reachable.
      </p>
    );
  } else if (!s.ready) {
    body = <p className="text-small muted" style={{ margin: 0 }}>Chalkpad sync isn't switched on for this site yet.</p>;
  } else if (active) {
    body = (
      <>
        <p className="text-small" style={{ margin: 0 }}>
          {"Connected as " + link.rollNo + (link.sessionName ? ", semester " + link.sessionName : "") + ". "}
          {link.lastOkAt ? "Attendance last read from Chalkpad " + ago(link.lastOkAt) + "." : ""}
        </p>
        {link.lastError && (
          <p className="text-small reminders-push" style={{ margin: 0 }}>
            <Icon name="info" size={15} /><span>The last check couldn't reach Chalkpad. Synora tries again by itself.</span>
          </p>
        )}
        {link.mapped ? (
          <p className="text-small muted" style={{ margin: 0 }}>
            Synora checks the portal about every two hours from 7 am to 8 pm and tells you when your attendance
            changes. "Did you attend?" questions stop for these subjects.
          </p>
        ) : link.subjects && link.subjects.length ? (
          <p className="text-small" style={{ margin: 0 }}>
            <strong>One more step:</strong> tell Synora which of your subjects each Chalkpad subject is.
          </p>
        ) : (
          <p className="text-small" style={{ margin: 0 }}>
            {"The college hasn't uploaded attendance for " + (link.sessionName || "this semester") +
              " yet. Synora keeps checking and lets you know when your subjects appear."}
          </p>
        )}
        <div className="row row--wrap" style={{ gap: 12 }}>
          {link.mapped ? (
            <button type="button" className="btn btn--primary" onClick={syncNow} disabled={busy}>
              <Icon name="repeat" size={16} />{busy ? "Syncing…" : "Sync now"}
            </button>
          ) : (
            <button type="button" className="btn btn--primary" disabled={!link.subjects || !link.subjects.length}
              onClick={() => openMatch(link.subjects, link.map, link.suggestions)}>
              Match subjects
            </button>
          )}
          {link.mapped && (
            <button type="button" className="btn btn--ghost" onClick={() => openMatch(link.subjects, link.map, null)}>
              Change subject matches
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={disconnect}>Disconnect</button>
        </div>
      </>
    );
  } else if (waitingForOtp) {
    body = (
      <form className="stack" style={{ gap: 12 }} noValidate onSubmit={verify}>
        <p className="text-small" style={{ margin: 0 }}>
          {"Chalkpad emailed a sign-in code" + (hint ? " to " + hint : " to your college email") + ". Enter it here."}
        </p>
        <div className={"field" + (error ? " is-invalid" : "")} style={{ margin: 0, maxWidth: 220 }}>
          <label className="field__label" htmlFor="portal-otp">Code from the email</label>
          <input className="input" id="portal-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
            value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} autoFocus />
          <p className="field__error">{error}</p>
        </div>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Checking…" : "Verify"}</button>
          <button type="button" className="btn btn--ghost" onClick={() => { setStep("restart"); setError(""); }}>
            Start again
          </button>
        </div>
      </form>
    );
  } else {
    body = (
      <form className="stack" style={{ gap: 12 }} noValidate onSubmit={connect}>
        {link && link.state === "expired" ? (
          <p className="text-small" style={{ margin: 0 }}>
            Chalkpad signed Synora out, so attendance has stopped updating. Sign in again to pick up where it left off.
          </p>
        ) : (
          <p className="text-small muted" style={{ margin: 0 }}>
            Connect your Chalkpad Pro account and Synora fills in your attendance itself, straight from the college
            portal. No more + and −, no more "Did you attend?".
          </p>
        )}
        <div className="form-grid">
          <div className="field" style={{ margin: 0 }}>
            <label className="field__label" htmlFor="portal-roll">Roll number</label>
            <input className="input" id="portal-roll" autoComplete="off" maxLength={20} value={rollNo}
              onChange={(e) => setRollNo(e.target.value)} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label className="field__label" htmlFor="portal-password">Chalkpad password</label>
            <input className="input" id="portal-password" type="password" autoComplete="off" maxLength={100}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        </div>
        {error && <p className="field__error is-shown" style={{ margin: 0 }}>{error}</p>}
        <p className="text-small reminders-push" style={{ margin: 0 }}>
          <Icon name="lock" size={15} />
          <span>Your password goes to Chalkpad once, to sign in, and is never stored.
          Synora keeps the session Chalkpad hands back, encrypted, and only reads your attendance. This uses the
          same connection as the Chalkpad Pro app; it isn't a college service.</span>
        </p>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Signing in…" : link && link.state === "expired" ? "Reconnect" : "Connect Chalkpad"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="card" id="portal" ref={cardRef}>
      <div className="card__header">
        <span className="card__title">College portal</span>
        {badge}
      </div>
      <div className="card__body stack" style={{ gap: 12 }}>{body}</div>
    </div>
  );
}

/* Reconnect where the student is (the Attendance page, the "Reconnect
   Chalkpad" push): the roll number is known, so it asks only for the
   password, then the emailed code if Chalkpad wants one. */
export function ReconnectDialog() {
  const close = useModalClose();
  const s = portalState();
  const rollNo = (s.link && s.link.rollNo) || profile.get().rollNo || "";
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState("password");
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function finished(r) {
    close();
    if (r.needsMap) toast.info("Chalkpad reconnected", "Match your subjects in Settings → College portal.");
    else toast.success("Chalkpad reconnected", "Attendance is updating again.");
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    if (step === "password") {
      if (!password) { setBusy(false); return setError("Enter your Chalkpad password."); }
      const r = await connectPortal(rollNo, password);
      setBusy(false);
      setPassword("");
      if (!r.ok) return setError(portalMessage(r));
      if (r.otp) { setHint(r.hint || ""); setStep("otp"); return; }
      return finished(r);
    }
    if (!/^\d{3,8}$/.test(otp.trim())) { setBusy(false); return setError("Enter the code from the email."); }
    const r = await verifyPortalOtp(otp.trim());
    setBusy(false);
    if (!r.ok) {
      if (r.error === "otp-expired") setStep("password");
      return setError(portalMessage(r));
    }
    finished(r);
  }

  return (
    <form noValidate onSubmit={submit}>
      <div className="modal__body stack" style={{ gap: 12 }}>
        {step === "password" ? (
          <>
            <p className="text-small" style={{ margin: 0 }}>
              {"Chalkpad ended Synora's session for " + (rollNo || "your roll number") + ", so attendance stopped updating. Your password brings it back; it goes to Chalkpad and isn't stored."}
            </p>
            <div className="field" style={{ margin: 0 }}>
              <label className="field__label" htmlFor="reconnect-password">Chalkpad password</label>
              <input className="input" id="reconnect-password" type="password" autoComplete="current-password" autoFocus maxLength={100}
                value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} />
            </div>
          </>
        ) : (
          <>
            <p className="text-small" style={{ margin: 0 }}>{"Chalkpad emailed a code" + (hint ? " to " + hint : "") + "."}</p>
            <div className="field" style={{ margin: 0 }}>
              <label className="field__label" htmlFor="reconnect-otp">Code from the email</label>
              <input className="input" id="reconnect-otp" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8}
                value={otp} onChange={(e) => { setOtp(e.target.value.replace(/\D/g, "")); setError(""); }} />
            </div>
          </>
        )}
        {error && <p className="field__error is-shown" style={{ margin: 0 }}>{error}</p>}
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--ghost" onClick={close}>Later</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Checking with Chalkpad…" : step === "password" ? "Reconnect" : "Verify"}</button>
      </div>
    </form>
  );
}
