// One sign-in page for everyone. Customers register here; boss and worker accounts are created by
// the boss in the admin. After signing in, the account's role decides where you go.
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { destinationFor, useAuth } from "../auth/AuthContext";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, Field, Logo, Tabs } from "../components/ui";

const BENEFITS = [
  "Book stringing & repairs online",
  "Track your orders and bookings",
  "Save your racket recommendations",
];

// Only allow redirects within this site (e.g. ?next=/products/YNX-AX99P)
function safeNext(next) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export default function AccountPage() {
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const { user, login, register } = useAuth();
  const [isRegister, setIsRegister] = useState(searchParams.get("mode") === "register");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
    contact_number: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  function switchMode(register) {
    setIsRegister(register);
    setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (isRegister && form.password !== form.password_confirmation) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      let account;
      if (isRegister) {
        // UC-1 Alternative Flow A.1: Register New Account
        account = await register({ name: form.name, email: form.email, phone: form.contact_number, password: form.password });
      } else {
        // UC-1 Normal Flow: Verify the user — the account's role decides where they go
        account = await login(form.email, form.password);
      }
      navigate(destinationFor(account, next), { replace: true });
    } catch (err) {
      // UC-1 Exception E.1: Invalid Credentials
      setError(err.message || "Invalid email or password.");
      setLoading(false);
    }
  }

  // Already signed in → straight to the right place
  if (user && !loading) return <Navigate to={destinationFor(user, next)} replace />;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "3rem 1.5rem" }}>
      <div
        className="acc-grid ui-fade"
        style={{
          ...cardStyle,
          padding: 0,
          overflow: "hidden",
          display: "grid",
          gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04), 0 20px 48px rgba(15, 23, 42, 0.08)",
        }}
      >
        {/* Brand panel */}
        <div
          className="acc-panel"
          style={{
            padding: "2.5rem",
            color: "#fff",
            display: "flex",
            flexDirection: "column",
            background: `radial-gradient(500px 260px at 0% 0%, rgba(255,255,255,0.12) 0%, transparent 70%), linear-gradient(160deg, ${T.brand} 0%, ${T.ink} 100%)`,
          }}
        >
          <Logo light />
          <h2 style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.2, margin: "2.5rem 0 0.75rem" }}>
            Welcome to VSE Sport Centre
          </h2>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: "rgba(255,255,255,0.75)", margin: "0 0 2rem" }}>
            One account for shopping, service bookings and personalised equipment advice.
          </p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14 }}>
            {BENEFITS.map((b) => (
              <li key={b} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 14 }}>
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,0.14)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon name="check" size={14} strokeWidth={2.5} />
                </span>
                {b}
              </li>
            ))}
          </ul>
          <div
            style={{
              marginTop: "auto",
              paddingTop: "2.5rem",
              display: "flex",
              gap: "1.25rem",
              flexWrap: "wrap",
              fontSize: 13,
              color: "rgba(255,255,255,0.7)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="clock" size={15} /> Mon – Sat · 11 AM – 7 PM
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="pin" size={15} /> Parit Raja
            </span>
          </div>
        </div>

        {/* Form panel */}
        <div style={{ padding: "2.5rem" }} className="acc-form">
          <Tabs
            full
            tabs={[
              { id: "signin", label: "Sign In" },
              { id: "register", label: "Create Account" },
            ]}
            active={isRegister ? "register" : "signin"}
            onChange={(id) => switchMode(id === "register")}
          />

          <h1 style={{ fontSize: 24, fontWeight: 700, color: T.ink, letterSpacing: "-0.01em", margin: "1.75rem 0 4px" }}>
            {isRegister ? "Create your account" : "Welcome back"}
          </h1>
          <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem" }}>
            {isRegister ? "It takes less than a minute." : "Sign in to manage your orders and bookings."}
          </p>

          {error && (
            <div style={{ marginBottom: "1rem" }}>
              <Callout tone="danger" icon="alert">{error}</Callout>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {isRegister && (
              <Field
                label="Full name"
                icon="user"
                required
                placeholder="Enter your name"
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            )}

            <Field
              label="Email"
              icon="mail"
              required
              type="email"
              placeholder="email@example.com"
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />

            {isRegister && (
              <Field
                label="Phone number (optional)"
                icon="phone"
                type="tel"
                placeholder="+60 12-345 6789"
                autoComplete="tel"
                value={form.contact_number}
                onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
              />
            )}

            <Field
              label="Password"
              icon="lock"
              required
              type="password"
              placeholder="••••••••"
              minLength={isRegister ? 8 : undefined}
              autoComplete={isRegister ? "new-password" : "current-password"}
              hint={isRegister ? "At least 8 characters, with a letter and a number." : undefined}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />

            {isRegister && (
              <Field
                label="Confirm password"
                icon="lock"
                required
                type="password"
                placeholder="••••••••"
                minLength={8}
                autoComplete="new-password"
                value={form.password_confirmation}
                onChange={(e) => setForm({ ...form, password_confirmation: e.target.value })}
              />
            )}

            <Button type="submit" size="lg" full disabled={loading} iconRight={loading ? undefined : "arrowRight"} style={{ marginTop: 6 }}>
              {loading ? "Please wait..." : isRegister ? "Create Account" : "Sign In"}
            </Button>
          </form>

          {/* Sign in / Sign up toggle */}
          <p style={{ textAlign: "center", fontSize: 14, color: T.muted, margin: "1.25rem 0 0" }}>
            {isRegister ? "Already have an account?" : "Don't have an account?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(!isRegister)}
              style={{ background: "none", border: "none", padding: 0, color: T.brand, cursor: "pointer", fontWeight: 600, fontSize: 14 }}
            >
              {isRegister ? "Sign In" : "Sign Up"}
            </button>
          </p>

          {!isRegister && (
            <p style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: T.muted, margin: "1.5rem 0 0", paddingTop: "1rem", borderTop: `1px solid ${T.line}` }}>
              <Icon name="info" size={15} style={{ marginTop: 1 }} />
              Staff sign in here too, with the account the shop owner created for you.
            </p>
          )}
        </div>
      </div>

      <style>{ACCOUNT_CSS}</style>
    </div>
  );
}

// Responsive rules (inline styles can't express these)
const ACCOUNT_CSS = `
  @media (max-width: 760px) {
    .acc-grid { grid-template-columns: 1fr !important; }
    .acc-panel { display: none !important; }
    .acc-form { padding: 1.75rem 1.5rem !important; }
  }
`;
