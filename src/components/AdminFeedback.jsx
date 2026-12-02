import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { ago } from "../lib/portal.js";
import usePortal from "../hooks/usePortal.js";
import { toast } from "../lib/toast.js";

/* =========================================================
   Settings → Feedback inbox. Only for SYNORA_ADMINS: what
   students sent from the Feedback page (server/feedback.js)
   and the landing page's contact form. Mark each read or done;
   a reply goes to the student's notifications.
   ========================================================= */

const FACES = ["", "😞", "🙁", "😐", "🙂", "😍"];
const KIND = { problem: "Problem", idea: "Idea", other: "Feedback" };

function Item({ f, onChange }) {
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(f.reply || "");
  const [busy, setBusy] = useState(false);

  async function save(patch) {
    setBusy(true);
    try {
      const res = await api.adminFeedbackAnswer(api.token(), f.id, patch);
      if (!res.ok) throw new Error();
      if (patch.reply) toast.success("Reply sent", "It's in their notifications.");
      setReplying(false);
      onChange();
    } catch { toast.error("Couldn't save that", "Try again in a moment."); } finally { setBusy(false); }
  }

  return (
    <li className={"fb-item" + (f.status === "new" ? " is-new" : "")}>
      <div className="fb-item__meta">
        <span className={"fb-tag is-" + f.kind}>{KIND[f.kind]}</span>
        {f.mood && <span>{FACES[f.mood]}</span>}
        <strong>{f.from || "deleted account"}</strong>
        <span className="muted">{ago(f.at)}</span>
        <span className={"fb-status is-" + f.status}>{f.status === "new" ? "New" : f.status === "seen" ? "Read" : "Done"}</span>
      </div>
      <p className="fb-item__text">{f.message}</p>
      {(f.page || f.device) && <p className="fb-item__ctx">{[f.page, f.device].filter(Boolean).join(" · ")}</p>}
      {f.reply && !replying && <p className="fb-item__reply"><strong>Your reply</strong>{f.reply}</p>}
      {replying && (
        <div className="fb-reply">
          <textarea className="input" rows={3} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)}
            placeholder="Goes to their notifications" />
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn--primary btn--sm" disabled={busy || reply.trim().length < 2}
              onClick={() => save({ reply: reply.trim(), status: "done" })}>Send reply</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setReplying(false)}>Cancel</button>
          </div>
        </div>
      )}
      {!replying && (
        <div className="fb-item__actions">
          {f.status === "new" && <button type="button" className="link-btn" disabled={busy} onClick={() => save({ status: "seen" })}>Mark read</button>}
          {f.status !== "done" && <button type="button" className="link-btn" disabled={busy} onClick={() => save({ status: "done" })}>Done</button>}
          {f.status === "done" && <button type="button" className="link-btn" disabled={busy} onClick={() => save({ status: "seen" })}>Reopen</button>}
          {f.from && <button type="button" className="link-btn" onClick={() => setReplying(true)}>{f.reply ? "Edit reply" : "Reply"}</button>}
        </div>
      )}
    </li>
  );
}

export default function AdminFeedback() {
  const portal = usePortal();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("open");   // open | all | contact

  async function load() {
    setError("");
    try {
      const res = await api.adminFeedback(api.token());
      if (res.ok) setData(res.body); else setError("Couldn't load (" + res.status + ").");
    } catch { setError("You seem to be offline."); }
  }
  useEffect(() => { if (portal.admin) load(); }, [portal.admin]);
  if (!portal.admin) return null;

  const items = data ? data.items.filter((f) => show === "all" || f.status !== "done") : [];
  return (
    <div className="card" id="feedback-inbox">
      <div className="card__header">
        <span className="card__title">
          Feedback inbox{data && data.counts.fresh ? " · " + data.counts.fresh + " new" : ""}
        </span>
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}>Refresh</button>
      </div>
      <div className="card__body stack" style={{ gap: 12 }}>
        {error && <p className="text-small" style={{ margin: 0 }}>{error}</p>}
        {!data && !error && <p className="text-small muted" style={{ margin: 0 }}>Loading…</p>}
        {data && (
          <>
            <p className="text-small muted" style={{ margin: 0 }}>
              {data.counts.total + (data.counts.total === 1 ? " message" : " messages") + (data.counts.mood !== null ? " · average mood " + data.counts.mood + " / 5" : "") +
                ". New ones also arrive as a push on your phone."}
            </p>
            <div className="segmented segmented--sm" role="group" aria-label="Show">
              {[["open", "To do"], ["all", "Everything"], ["contact", "Contact form (" + data.contact.length + ")"]].map(([v, l]) => (
                <button key={v} type="button" className={show === v ? "is-active" : ""} aria-pressed={show === v} onClick={() => setShow(v)}>{l}</button>
              ))}
            </div>
            {show === "contact" ? (
              data.contact.length ? (
                <ul className="fb-list">
                  {data.contact.map((c) => (
                    <li key={c.id} className="fb-item">
                      <div className="fb-item__meta"><strong>{c.name}</strong><span className="muted">{c.email}</span><span className="muted">{ago(c.at)}</span></div>
                      <p className="fb-item__text">{c.message}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-small muted" style={{ margin: 0 }}>No contact-form messages.</p>
            ) : items.length ? (
              <ul className="fb-list">{items.map((f) => <Item key={f.id} f={f} onChange={load} />)}</ul>
            ) : (
              <p className="text-small muted" style={{ margin: 0 }}>{show === "open" ? "Nothing to do. 🎉" : "No feedback yet."}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
