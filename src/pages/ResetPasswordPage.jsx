// Opened from the "reset your password" email: /reset-password?token=… (any account — customer, staff or boss).
// The token is checked first (GET /api/auth/reset), then the new password is saved with it (POST /api/auth/reset).
// The token is taken out of the address bar straight away so it doesn't stay in the browser history.
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Field } from "../components/ui";

export default function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [token] = useState(() => searchParams.get("token") || "");
  const [check, setCheck] = useState({ status: "checking" }); // checking | valid (email) | invalid (message)
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (searchParams.has("token")) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    api.get(`/auth/reset?token=${encodeURIComponent(token)}`).then(
      (d) => !cancelled && setCheck({ status: "valid", email: d.email }),
      (err) =>
        !cancelled &&
        setCheck({ status: "invalid", message: err.status === 0 ? "Can't reach the shop's server right now. Please try again in a moment." : err.message })
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function save(e) {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) return setError("The two passwords don't match.");
    setSaving(true);
    try {
      const res = await api.post("/auth/reset", { token, password: form.password });
      navigate("/account", { replace: true, state: { resetEmail: res.email } });
    } catch (err) {
      setError(err.status === 0 ? "Can't reach the shop's server right now. Please try again in a moment." : err.message);
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: "3rem 1.5rem" }}>
      <div className="ui-fade" style={{ ...cardStyle, padding: "2.25rem", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 20px 48px rgba(15, 23, 42, 0.08)" }}>
        <span style={{ width: 52, height: 52, borderRadius: 14, background: T.brandSoft, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name="lock" size={24} />
        </span>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em", margin: "1.25rem 0 4px" }}>Choose a new password</h1>

        {check.status === "checking" && <p style={{ fontSize: 14, color: T.muted, margin: "0.5rem 0 0" }}>Checking your link…</p>}

        {check.status === "invalid" && (
          <>
            <div style={{ margin: "1rem 0 1.5rem" }}>
              <Callout tone="danger" icon="alert" title="This link can't be used">
                {check.message}
              </Callout>
            </div>
            <Button full size="lg" to="/account?mode=forgot" icon="mail">
              Send me a new link
            </Button>
          </>
        )}

        {check.status === "valid" && (
          <>
            <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem", lineHeight: 1.6 }}>
              For the account <strong style={{ color: T.ink }}>{check.email}</strong>. After saving, sign in with the new password.
            </p>
            {error && (
              <div style={{ marginBottom: "1rem" }}>
                <Callout tone="danger" icon="alert">{error}</Callout>
              </div>
            )}
            <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field
                label="New password"
                icon="lock"
                required
                type="password"
                minLength={8}
                autoComplete="new-password"
                autoFocus
                placeholder="••••••••"
                hint="At least 8 characters, with a letter and a number."
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <Field
                label="Confirm new password"
                icon="lock"
                required
                type="password"
                minLength={8}
                autoComplete="new-password"
                placeholder="••••••••"
                value={form.confirm}
                onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              />
              <Button type="submit" size="lg" full disabled={saving} iconRight={saving ? undefined : "check"} style={{ marginTop: 6 }}>
                {saving ? "Saving…" : "Save new password"}
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
