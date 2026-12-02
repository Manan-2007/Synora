import { useRef, useState } from "react";
import { ILLUSTRATIONS, AVATAR_COLORS } from "../data/avatars.js";
import { IllustrationArt, InitialsArt } from "./AvatarArt.jsx";
import Icon from "./Icon.jsx";
import { squarePhoto } from "../lib/photo.js";
import { api } from "../lib/api.js";
import usePortal from "../hooks/usePortal.js";

/* The avatar picker shared by onboarding and Settings.

   Both kinds of avatar are ONE radio group, so "exactly one avatar" is
   enforced by the browser rather than by a flag someone has to clear.
   Real radio inputs: arrow keys, a checked state and labels come free.

   First comes the student's own photo: one they upload (cropped to a
   square, lib/photo.js) or the one on their Chalkpad profile. */
export default function AvatarPicker({ name, value, onChange, initials, artSize, note, ...fieldsetProps }) {
  const isSelected = (type, id) => !!value && value.type === type && value.id === id;
  /* The photo stays on offer after picking an illustration, to switch back. */
  const [photo, setPhoto] = useState(value && value.type === "photo" ? value.src : null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef(null);
  const portal = usePortal();
  const linked = !!(portal.link && portal.link.state === "active");

  function pickPhoto(src) {
    setPhoto(src);
    onChange({ type: "photo", src });
  }

  async function upload(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setError("");
    setBusy("upload");
    try { pickPhoto(await squarePhoto(f)); } catch (err) { setError(err.message); } finally { setBusy(""); }
  }

  async function fromChalkpad() {
    setError("");
    setBusy("chalkpad");
    try {
      const res = await api.portalPhoto(api.token());
      if (!res.ok || !res.body || !res.body.photo) {
        throw new Error(res.status === 404 ? "There's no photo on your Chalkpad profile." : "Couldn't get your Chalkpad photo just now. Try again in a moment.");
      }
      pickPhoto(await squarePhoto(res.body.photo));
    } catch (err) {
      setError(err.message === "Failed to fetch" ? "You seem to be offline." : err.message);
    } finally { setBusy(""); }
  }

  return (
    <fieldset {...fieldsetProps}>
      <legend className="picker-legend">Your photo</legend>
      <div className="photo-pick">
        {photo ? (
          <label className={"avatar-option photo-pick__current" + (value && value.type === "photo" ? " is-selected" : "")}>
            <input type="radio" name={name} value="photo" checked={!!value && value.type === "photo"} onChange={() => pickPhoto(photo)} />
            <span className="avatar-option__art"><img src={photo} alt="Your photo" width={artSize} height={artSize} /></span>
            <span className="avatar-option__check" aria-hidden="true">✓</span>
          </label>
        ) : (
          <span className="photo-pick__empty" aria-hidden="true"><Icon name="camera" size={22} /></span>
        )}
        <div className="photo-pick__actions">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={upload} />
          <button type="button" className="btn btn--ghost btn--sm" disabled={!!busy} onClick={() => fileRef.current.click()}>
            <Icon name="camera" size={15} />{busy === "upload" ? "Preparing…" : photo ? "Upload another" : "Upload a photo"}
          </button>
          {linked && (
            <button type="button" className="btn btn--ghost btn--sm" disabled={!!busy} onClick={fromChalkpad}>
              <Icon name="user" size={15} />{busy === "chalkpad" ? "Getting it…" : "Use my Chalkpad photo"}
            </button>
          )}
          <p className="photo-pick__note">Cropped to a circle. It's only shown to you, on this account.</p>
        </div>
      </div>
      {error && <p className="field__error is-shown" role="alert" style={{ marginTop: 8 }}>{error}</p>}

      <div className="picker-or"><span>or</span></div>

      <legend className="picker-legend">Illustrations</legend>
      <div className="avatar-grid">
        {ILLUSTRATIONS.map((a) => {
          const checked = isSelected("illustration", a.id);
          return (
            <label key={a.id} className={"avatar-option" + (checked ? " is-selected" : "")}>
              <input type="radio" name={name} value={"illustration:" + a.id} checked={checked}
                onChange={() => onChange({ type: "illustration", id: a.id })} />
              <span className="avatar-option__art"><IllustrationArt id={a.id} size={artSize} /></span>
              <span className="avatar-option__check" aria-hidden="true">✓</span>
              <span className="visually-hidden">{a.label}</span>
            </label>
          );
        })}
      </div>

      <div className="picker-or"><span>or</span></div>

      <legend className="picker-legend">Use your initials</legend>
      {note && <p className="picker-legend__note">{note}</p>}
      <div className="avatar-swatches">
        {AVATAR_COLORS.map((c) => {
          const checked = isSelected("initials", c.id);
          return (
            <label key={c.id} className={"avatar-swatch" + (checked ? " is-selected" : "")}>
              <input type="radio" name={name} value={"initials:" + c.id} checked={checked}
                onChange={() => onChange({ type: "initials", id: c.id })} />
              <span className="avatar-swatch__art"><InitialsArt colorId={c.id} size={56} initials={initials} /></span>
              <span className="avatar-swatch__check" aria-hidden="true">✓</span>
              <span className="visually-hidden">{"Your initials on " + c.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
