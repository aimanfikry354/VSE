// Change or remove the signed-in account's profile photo (customers in My Profile, staff in My account).
// Uploads to POST /api/auth/me/photo and updates the signed-in user, so the photo shows everywhere at once.
import { useState } from "react";
import { T } from "../theme";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import Icon from "./Icon";
import { Avatar } from "./ui";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 2;

export default function ProfilePhoto({ size = 88, color }) {
  const { user, token, setUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file) {
    if (!file) return;
    setError("");
    if (!TYPES.includes(file.type)) return setError("Choose a JPG, PNG or WebP photo.");
    if (file.size > MAX_MB * 1024 * 1024) return setError(`The photo must be ${MAX_MB} MB or smaller.`);
    const form = new FormData();
    form.append("photo", file);
    setBusy(true);
    try {
      const res = await api.upload("/auth/me/photo", form, { token });
      setUser(res.user);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  async function remove() {
    setError("");
    setBusy(true);
    try {
      const res = await api.del("/auth/me/photo", { token });
      setUser(res.user);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <label className="ui-avatar-edit" title="Change profile photo" style={{ position: "relative", cursor: busy ? "wait" : "pointer", borderRadius: "50%", flexShrink: 0 }}>
        <span style={{ opacity: busy ? 0.5 : 1, display: "block" }}>
          <Avatar user={user} size={size} color={color} />
        </span>
        <span
          style={{
            position: "absolute",
            right: -2,
            bottom: -2,
            width: Math.max(28, size * 0.34),
            height: Math.max(28, size * 0.34),
            borderRadius: "50%",
            background: T.surface,
            border: `1px solid ${T.line}`,
            color: T.ink,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 2px 6px rgba(15, 23, 42, 0.12)",
          }}
        >
          <Icon name="camera" size={15} />
        </span>
        <input
          type="file"
          accept={TYPES.join(",")}
          aria-label="Upload a profile photo"
          disabled={busy}
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
          style={{ position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" }}
        />
      </label>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{busy ? "Saving photo…" : "Profile photo"}</p>
        <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>JPG, PNG or WebP, up to {MAX_MB} MB.</p>
        {user?.avatar && !busy && (
          <button type="button" onClick={remove} style={{ marginTop: 4, padding: 0, border: "none", background: "none", color: T.danger, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            Remove photo
          </button>
        )}
        {error && <p style={{ margin: "4px 0 0", fontSize: 12, color: T.danger }}>{error}</p>}
      </div>
    </div>
  );
}
