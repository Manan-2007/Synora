import { useEffect, useState } from "react";
import Icon from "../components/Icon.jsx";
import usePageMeta from "../hooks/usePageMeta.js";
import { api } from "../lib/api.js";
import { toast } from "../lib/toast.js";
import { ago } from "../lib/portal.js";

/* =========================================================
   Feedback: how Synora feels, what's broken, what's missing.

   One short form: a mood (optional), what kind of message it is,
   and the message. The page and device go along so a problem can
   be reproduced (the student can untick that). Below it, their
   earlier messages and any reply (server/feedback.js); a reply
   also lands in the bell.
   ========================================================= */

const MOODS = [
  { value: 1, face: "😞", label: "Frustrating" },
  { value: 2, face: "🙁", label: "Not great" },
  { value: 3, face: "😐", label: "Okay" },
  { value: 4, face: "🙂", label: "Good" },
  { value: 5, face: "😍", label: "Love it" },
];

const KINDS = [
  { value: "problem", label: "Something's wrong", icon: "alert",
    prompt: "What went wrong? What were you doing when it happened?", placeholder: "e.g. My Java attendance shows 70% but Chalkpad says 72%." },
  { value: "idea", label: "An idea", icon: "sparkle",
    prompt: "What would you like Synora to do?", placeholder: "e.g. Remind me the night before a lab." },
  { value: "other", label: "Anything else", icon: "note",
    prompt: "Tell us anything: what you like, what's confusing, how it feels.", placeholder: "Say it however you like." },
];

const STATUS = { new: "Sent", seen: "Read", done: "Done" };

/* "iPhone · Safari · 390×844": enough to reproduce a layout problem. */
function deviceLine() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? "iPad" : "iPhone") : /Android/.test(ua) ? "Android"
    : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const app = window.matchMedia("(display-mode: standalone)").matches ? " · installed app" : "";
  return os + " · " + browser + " · " + window.innerWidth + "×" + window.innerHeight + app;
}

/* The page they came from (Feedback opened from the sidebar). */
function cameFrom() {
  try {
    const ref = document.referrer && new URL(document.referrer);
    if (ref && ref.origin === location.origin && ref.pathname !== "/feedback") return ref.pathname;
  } catch { /* no referrer */ }
  return sessionStorage.getItem("synora-last-page") || "";
}

export default function Feedback() {
  usePageMeta("Feedback — Synora", "Tell us what's working, what's broken and what you'd like next.");
  const [kind, setKind] = useState("problem");
  const [mood, setMood] = useState(null);
  const [message, setMessage] = useState("");
  const [withInfo, setWithInfo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState(null);
  const [page] = useState(cameFrom);
  const k = KINDS.find((x) => x.value === kind);

  async function loadMine() {
    try {
      const res = await api.feedbackMine(api.token());
      setItems(res.ok && res.body ? res.body.items : []);
    } catch { setItems([]); }
  }
  useEffect(() => { loadMine(); }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (message.trim().length < 3) { setError("Write a few words so we know what you mean."); return; }
    setBusy(true);
    try {
      const res = await api.feedbackSend(api.token(), {
        kind, mood, message: message.trim(),
        page: withInfo ? page : "", device: withInfo ? deviceLine() : "",
      });
      if (!res.ok) {
        setError(res.status === 429 ? "That's a lot of messages today. Try again tomorrow." : res.status === 401
          ? "Sign in again to send feedback." : "Couldn't send it. Try again in a moment.");
        return;
      }
      setMessage("");
      setMood(null);
      toast.success("Thanks for telling us", "Every message is read. If you asked something, the reply shows up in your notifications.");
      loadMine();
    } catch {
      setError("You seem to be offline. Your message is still here; send it when you're back.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page__header">
        <p className="page__subtitle">Something broken, an idea, or just how it feels? Synora is built from what students say here.</p>
      </div>

      <div className="stack" style={{ gap: 24, maxWidth: 720 }}>
        <form className="card card--pad fb-form" onSubmit={submit} noValidate>
          <fieldset className="fb-moods">
            <legend className="field__label">How's Synora for you so far?</legend>
            <div className="fb-moods__row">
              {MOODS.map((m) => (
                <button key={m.value} type="button" className={"fb-mood" + (mood === m.value ? " is-on" : "")} aria-pressed={mood === m.value}
                  onClick={() => setMood(mood === m.value ? null : m.value)}>
                  <span className="fb-mood__face" aria-hidden="true">{m.face}</span>
                  <span className="fb-mood__label">{m.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="fb-kinds" role="radiogroup" aria-label="What kind of message">
            {KINDS.map((x) => (
              <button key={x.value} type="button" role="radio" aria-checked={kind === x.value}
                className={"fb-kind" + (kind === x.value ? " is-on" : "")} onClick={() => setKind(x.value)}>
                <Icon name={x.icon} size={16} />{x.label}
              </button>
            ))}
          </div>

          <label className="field" style={{ margin: 0 }}>
            <span className="field__label">{k.prompt}</span>
            <textarea className="input fb-text" rows={5} maxLength={2000} placeholder={k.placeholder}
              value={message} onChange={(e) => { setMessage(e.target.value); setError(""); }} />
            <span className="field__hint">{message.length > 1600 ? 2000 - message.length + " characters left" : "As much or as little as you like."}</span>
          </label>

          <label className="check-row fb-info">
            <input type="checkbox" checked={withInfo} onChange={(e) => setWithInfo(e.target.checked)} />
            <span>{"Include the page and device (" + deviceLine().split(" · ").slice(0, 2).join(", ") + ") to help fix problems"}</span>
          </label>

          {error && <p className="field__error is-shown" role="alert" style={{ margin: 0 }}>{error}</p>}
          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Sending…" : "Send feedback"}</button>
          </div>
        </form>

        {items && items.length > 0 && (
          <div className="card">
            <div className="card__header"><span className="card__title">What you've sent</span></div>
            <ul className="fb-list">
              {items.map((f) => (
                <li key={f.id} className="fb-item">
                  <div className="fb-item__meta">
                    <span className={"fb-tag is-" + f.kind}>{KINDS.find((x) => x.value === f.kind).label}</span>
                    {f.mood && <span aria-label={MOODS[f.mood - 1].label}>{MOODS[f.mood - 1].face}</span>}
                    <span className="muted">{ago(f.at)}</span>
                    <span className={"fb-status is-" + f.status}>{STATUS[f.status]}</span>
                  </div>
                  <p className="fb-item__text">{f.message}</p>
                  {f.reply && <p className="fb-item__reply"><strong>Reply</strong>{f.reply}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
