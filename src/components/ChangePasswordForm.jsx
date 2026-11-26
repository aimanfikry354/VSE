// Change your own password, verified by email (customers in My account, staff in the admin's My account).
// Step 1: current password + new password (twice) → "Email me a code" (POST /api/auth/password/code).
// Step 2: the 6-digit code from the email → "Change password" (POST /api/auth/password).
import { useEffect, useState } from "react";
import { T } from "../theme";
import Icon from "./Icon";
import { Button, Callout, Field } from "./ui";
import { api } from "../api";

const RESEND_SECONDS = 60;

export default function ChangePasswordForm({ token, title, showIcons = true, buttonVariant = "secondary" }) {
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(null); // { sentTo, minutes } once the code is emailed
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // seconds until "Send a new code" works again

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function checkNewPassword() {
    if (!pw.current) return "Enter your current password.";
    if (pw.next.length < 8 || !/[a-z]/i.test(pw.next) || !/\d/.test(pw.next)) return "The new password needs at least 8 characters with a letter and a number.";
    if (pw.next !== pw.confirm) return "The new passwords don't match.";
    if (pw.next === pw.current) return "The new password must be different from the current one.";
    return null;
  }

  async function sendCode(e) {
    e?.preventDefault();
    setMsg(null);
    const problem = checkNewPassword();
    if (problem) return setMsg({ tone: "danger", text: problem });
    setBusy(true);
    try {
      setSent(await api.post("/auth/password/code", { currentPassword: pw.current }, { token }));
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (err) {
      setMsg({ tone: "danger", text: err.message });
    }
    setBusy(false);
  }

  async function change(e) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      await api.post("/auth/password", { currentPassword: pw.current, newPassword: pw.next, code }, { token });
      setPw({ current: "", next: "", confirm: "" });
      setCode("");
      setSent(null);
      setMsg({ tone: "success", text: "Your password has been changed. We've emailed you a confirmation." });
    } catch (err) {
      setMsg({ tone: "danger", text: err.message });
    }
    setBusy(false);
  }

  function startOver() {
    setSent(null);
    setCode("");
    setMsg(null);
  }

  const icon = (name) => (showIcons ? name : undefined);
  return (
    <form onSubmit={sent ? change : sendCode} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {title}
      {msg && <Callout tone={msg.tone} icon={msg.tone === "success" ? "check" : "alert"}>{msg.text}</Callout>}

      {!sent ? (
        <>
          <Field label="Current password" icon={icon("lock")} type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <Field
            label="New password"
            icon={icon("lock")}
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters with a letter and a number."
            value={pw.next}
            onChange={(e) => setPw({ ...pw, next: e.target.value })}
          />
          <Field label="Repeat new password" icon={icon("lock")} type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          <Button type="submit" variant={buttonVariant} icon="mail" disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </Button>
          <p style={{ display: "flex", gap: 6, fontSize: 12, color: T.muted, margin: 0, lineHeight: 1.5 }}>
            <Icon name="shield" size={14} style={{ flexShrink: 0, marginTop: 1 }} /> For your privacy we email you a code to confirm it&apos;s you. Passwords are stored
            encrypted (hashed), never as plain text.
          </p>
        </>
      ) : (
        <>
          <Callout tone="info" icon="mail" title="Check your email">
            We sent a 6-digit code to <strong>{sent.sentTo}</strong>. It works for {sent.minutes} minutes.
          </Callout>
          <Field
            label="Verification code"
            icon={icon("shield")}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputStyle={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: "0.3em", fontSize: 18 }}
            autoFocus
          />
          <Button type="submit" variant={buttonVariant} icon="lock" disabled={busy || code.length !== 6}>
            {busy ? "Saving…" : "Change password"}
          </Button>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
            <button type="button" onClick={startOver} disabled={busy} style={linkButton}>
              Change the new password
            </button>
            <button type="button" onClick={() => sendCode()} disabled={busy || wait > 0} style={{ ...linkButton, color: wait > 0 ? T.faint : T.brand }}>
              {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

const linkButton = { padding: 0, border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 600, cursor: "pointer" };
