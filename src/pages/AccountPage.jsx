// One sign-in page for everyone. Customers register here; boss and worker accounts are created by
// the boss in the admin. After signing in, the account's role decides where you go.
// "Forgot password?" (also ?mode=forgot) emails a 6-digit code to any account; the code and the new password are typed on this same page.
// "Continue with Google" (customers) signs in, or creates the account, with one click — see GoogleSignIn.jsx.
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { destinationFor, useAuth } from "../auth/AuthContext";
import { T } from "../theme";
import Icon from "../components/Icon";
import GoogleSignIn from "../components/GoogleSignIn";
import { Button, Callout, Field } from "../components/ui";
import { useCatalog } from "../data/CatalogContext";
import { useCleanPhotos } from "../shop/cleanPhotos";

// Sports-brand look (matches the homepage): a dark panel with an angled edge and a racket from the shop
// on the light panel, then the form with underline tabs, uppercase headings and square buttons.
const BENEFITS = [
  { title: "Book online", desc: "Stringing and repairs, at a drop-off hour that suits you." },
  { title: "Track everything", desc: "Your orders and bookings, with a bell when they change." },
  { title: "Save your matches", desc: "Racket recommendations for you, your family and friends." },
];

// A badminton racket from the shop with a clean photo for the panel (the first few, best sellers first)
function usePanelRacket() {
  const { products } = useCatalog();
  const rackets = products
    .filter((p) => p.category === "racket" && p.sport === "Badminton" && p.image && p.variants.some((v) => v.stock > 0))
    .sort((a, b) => (a.badge === "bestseller" ? 0 : 1) - (b.badge === "bestseller" ? 0 : 1))
    .slice(0, 6);
  const clean = useCleanPhotos(rackets);
  const racket = clean && rackets.find((p) => clean[p.sku]);
  return racket ? clean[racket.sku] : null;
}

// Only allow redirects within this site (e.g. ?next=/products/YNX-AX99P)
function safeNext(next) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export default function AccountPage() {
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const { user, login, loginWithGoogle, register } = useAuth();
  const [isRegister, setIsRegister] = useState(searchParams.get("mode") === "register");
  const [forgot, setForgot] = useState(searchParams.get("mode") === "forgot");
  const [resetEmail, setResetEmail] = useState(""); // set once a new password was saved with the emailed code
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    password_confirmation: "",
    contact_number: "",
    preferred_name: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const racketPhoto = usePanelRacket();

  function switchMode(register) {
    setIsRegister(register);
    setForgot(false);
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
        account = await register({ name: form.name, preferredName: form.preferred_name, email: form.email, phone: form.contact_number, password: form.password });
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

  // Google's button hands us an ID token; the API checks it and signs in (or creates) the customer account
  async function handleGoogle(credential) {
    setError("");
    setLoading(true);
    try {
      const account = await loginWithGoogle(credential);
      navigate(destinationFor(account, next), { replace: true });
    } catch (err) {
      setError(err.message || "Google sign-in failed. Please try again.");
      setLoading(false);
    }
  }

  // Already signed in → straight to the right place
  if (user && !loading) return <Navigate to={destinationFor(user, next)} replace />;

  return (
    <div className="acc-page ui-fade" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", minHeight: "calc(100vh - 102px)", background: T.surface }}>
      {/* Brand panel: dark, with an angled edge and a racket on the light panel */}
      <div className="acc-panel" style={{ position: "relative", background: T.night, color: "#fff", clipPath: "polygon(0 0, 100% 0, 92% 100%, 0 100%)", overflow: "hidden" }}>
        <div style={{ maxWidth: 540, marginLeft: "auto", padding: "3.5rem 4.5rem 0 1.5rem", display: "flex", flexDirection: "column", height: "100%", boxSizing: "border-box" }}>
          <p style={{ ...eyebrow, color: "rgba(255,255,255,0.65)" }}>VSE Sport Centre · Members</p>
          <h2 style={{ fontSize: "clamp(30px, 3.6vw, 46px)", fontWeight: 800, lineHeight: 1.04, textTransform: "uppercase", margin: "14px 0 16px" }}>
            One account.
            <br />
            Everything on court.
          </h2>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: "rgba(255,255,255,0.75)", margin: "0 0 2rem", maxWidth: 400 }}>
            Shop, book your stringing and keep your racket advice in one place.
          </p>
          <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 16 }}>
            {BENEFITS.map((b, i) => (
              <li key={b.title} style={{ display: "flex", gap: 14 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "rgba(255,255,255,0.5)", minWidth: 22, paddingTop: 2 }}>0{i + 1}</span>
                <span>
                  <strong style={{ display: "block", fontSize: 13, letterSpacing: "0.1em", textTransform: "uppercase" }}>{b.title}</strong>
                  <span style={{ fontSize: 14, color: "rgba(255,255,255,0.7)" }}>{b.desc}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="acc-racket" style={{ position: "relative", marginTop: "auto", paddingTop: "2.5rem" }}>
            <div style={{ position: "relative", height: 210, background: T.panel, clipPath: "polygon(0 18%, 100% 0, 100% 100%, 0 100%)" }}>
              {racketPhoto && (
                <img src={racketPhoto} alt="" style={{ position: "absolute", left: "50%", top: "50%", width: 250, height: 640, objectFit: "contain", mixBlendMode: "multiply", transform: "translate(-50%, -44%) rotate(-66deg)" }} />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="acc-form-wrap" style={{ display: "flex", alignItems: "center", padding: "3.5rem 1.5rem 3.5rem 3rem" }}>
        <div style={{ width: "100%", maxWidth: 440 }} className="acc-form">
          {forgot ? (
            <ForgotPassword
              initialEmail={form.email}
              onBack={() => switchMode(false)}
              onDone={(mail) => {
                setForm((f) => ({ ...f, email: mail, password: "" }));
                setResetEmail(mail);
                switchMode(false);
              }}
            />
          ) : (
            <>
              <div role="tablist" aria-label="Sign in or create an account" style={{ display: "flex", borderBottom: `1px solid ${T.line}` }}>
                {[
                  { id: "signin", label: "Sign in" },
                  { id: "register", label: "Create account" },
                ].map((t) => {
                  const selected = (t.id === "register") === isRegister;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className="acc-tab"
                      onClick={() => switchMode(t.id === "register")}
                      style={{
                        flex: 1,
                        padding: "14px 8px",
                        background: "none",
                        border: "none",
                        boxShadow: selected ? `inset 0 -3px 0 ${T.brand}` : "none",
                        color: selected ? T.ink : T.muted,
                        fontSize: 12.5,
                        fontWeight: 700,
                        letterSpacing: "0.14em",
                        textTransform: "uppercase",
                        cursor: "pointer",
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <h1 style={formTitle}>
                {isRegister ? "Create your account" : "Welcome back"}
              </h1>
              <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem" }}>
                {isRegister ? "It takes less than a minute." : "Sign in to manage your orders and bookings."}
              </p>

              {resetEmail && !isRegister && !error && (
                <div style={{ marginBottom: "1rem" }}>
                  <Callout tone="success" icon="check" title="Password changed">
                    Sign in with your new password.
                  </Callout>
                </div>
              )}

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
                    placeholder="e.g. Muhammad Ali bin Ahmad"
                    autoComplete="name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                )}

                {isRegister && (
                  <Field
                    label="What should we call you? (optional)"
                    icon="user"
                    placeholder={form.name.trim() ? `e.g. ${form.name.trim().split(" ")[0]}` : "e.g. Ali"}
                    autoComplete="nickname"
                    maxLength={50}
                    hint="Used to greet you around the site. Leave empty to use your first name."
                    value={form.preferred_name}
                    onChange={(e) => setForm({ ...form, preferred_name: e.target.value })}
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

                {!isRegister && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgot(true);
                      setError("");
                    }}
                    style={{ ...linkButton, alignSelf: "flex-end", marginTop: -6, fontSize: 13 }}
                  >
                    Forgot password?
                  </button>
                )}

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

                <Button type="submit" size="lg" full disabled={loading} iconRight={loading ? undefined : "arrowRight"} style={{ ...squareButton, marginTop: 6 }}>
                  {loading ? "Please wait..." : isRegister ? "Create Account" : "Sign In"}
                </Button>
              </form>

              {/* Sign in / Sign up toggle */}
              <p style={{ textAlign: "center", fontSize: 14, color: T.muted, margin: "1.25rem 0 0" }}>
                {isRegister ? "Already have an account?" : "Don't have an account?"}{" "}
                <button type="button" onClick={() => switchMode(!isRegister)} style={linkButton}>
                  {isRegister ? "Sign In" : "Sign Up"}
                </button>
              </p>

              {/* Continue with Google, under the email form and the Sign in / Sign up switch */}
              <GoogleSignIn
                mode={isRegister ? "signup" : "signin"}
                onCredential={handleGoogle}
                onError={setError}
                divider="or"
                dividerAbove
              />

              {!isRegister && (
                <p style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: T.muted, margin: "1.5rem 0 0", paddingTop: "1rem", borderTop: `1px solid ${T.line}` }}>
                  <Icon name="info" size={15} style={{ marginTop: 1 }} />
                  Staff sign in here too, with the account the shop owner created for you.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <style>{ACCOUNT_CSS}</style>
    </div>
  );
}

// UC-1 Alternative Flow: Forgot password. Step 1: the email. Step 2: the 6-digit code from the email plus the new password,
// typed right here (no link to open). Works for every account (customers, staff and the boss). The answer to step 1 is the
// same whether or not the email has an account, so the form can't be used to find out who is registered.
const RESEND_SECONDS = 60;

function ForgotPassword({ initialEmail, onBack, onDone }) {
  const [mail, setMail] = useState(initialEmail);
  const [sent, setSent] = useState(null); // { email, minutes } once the code was asked for
  const [code, setCode] = useState("");
  const [pw, setPw] = useState({ next: "", confirm: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const offline = (err) => (err.status === 0 ? "Can't reach the shop's server right now. Please try again in a moment." : err.message);

  async function send(e) {
    e?.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.post("/auth/forgot", { email: mail });
      setSent({ email: mail.trim(), minutes: res.minutes });
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(offline(err));
    }
    setLoading(false);
  }

  async function save(e) {
    e.preventDefault();
    setError("");
    if (code.length !== 6) return setError("Enter the 6-digit code from the email.");
    if (pw.next.length < 8 || !/[a-z]/i.test(pw.next) || !/\d/.test(pw.next)) return setError("The new password needs at least 8 characters with a letter and a number.");
    if (pw.next !== pw.confirm) return setError("The two passwords don't match.");
    setLoading(true);
    try {
      const res = await api.post("/auth/reset", { email: sent.email, code, password: pw.next });
      onDone(res.email);
    } catch (err) {
      setError(offline(err));
      setLoading(false);
    }
  }

  return (
    <div className="ui-fade">
      <p style={{ ...eyebrow, color: T.brand, display: "flex", alignItems: "center", gap: 8 }}>
        <Icon name={sent ? "mail" : "lock"} size={16} />
        {sent ? "Code sent" : "Password help"}
      </p>
      <h1 style={formTitle}>{sent ? "Enter your code" : "Forgot your password?"}</h1>

      {error && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="danger" icon="alert">{error}</Callout>
        </div>
      )}

      {sent ? (
        <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <p style={{ fontSize: 14, color: T.muted, margin: 0, lineHeight: 1.6 }}>
            If <strong style={{ color: T.ink }}>{sent.email}</strong> has an account, we've emailed it a 6-digit code. It works once, for {sent.minutes} minutes. Check your
            spam folder if you can't find it.
          </p>
          <Field
            label="6-digit code"
            icon="lock"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            placeholder="123456"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          <Field
            label="New password"
            icon="lock"
            required
            type="password"
            minLength={8}
            autoComplete="new-password"
            placeholder="••••••••"
            hint="At least 8 characters, with a letter and a number."
            value={pw.next}
            onChange={(e) => setPw({ ...pw, next: e.target.value })}
          />
          <Field
            label="Confirm new password"
            icon="lock"
            required
            type="password"
            minLength={8}
            autoComplete="new-password"
            placeholder="••••••••"
            value={pw.confirm}
            onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
          />
          <Button type="submit" size="lg" full disabled={loading || code.length !== 6} iconRight={loading ? undefined : "check"} style={squareButton}>
            {loading ? "Saving…" : "Change password"}
          </Button>
          <Button variant="secondary" full disabled={loading || wait > 0} onClick={send} style={{ ...squareButton, fontWeight: 700 }}>
            {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
          </Button>
          <p style={{ textAlign: "center", fontSize: 14, color: T.muted, margin: "0.25rem 0 0" }}>
            <button type="button" onClick={onBack} style={linkButton}>
              Back to sign in
            </button>
          </p>
        </form>
      ) : (
        <>
          <p style={{ fontSize: 14, color: T.muted, margin: "0 0 1.5rem", lineHeight: 1.6 }}>
            Enter the email you sign in with. We'll email you a 6-digit code to confirm it's you, then you choose a new password here. This works for customer,
            staff and admin accounts.
          </p>
          <form onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field
              label="Email"
              icon="mail"
              required
              type="email"
              placeholder="email@example.com"
              autoComplete="email"
              autoFocus
              value={mail}
              onChange={(e) => setMail(e.target.value)}
            />
            <Button type="submit" size="lg" full disabled={loading} iconRight={loading ? undefined : "arrowRight"} style={squareButton}>
              {loading ? "Sending…" : "Email me a code"}
            </Button>
          </form>
          <p style={{ textAlign: "center", fontSize: 14, color: T.muted, margin: "1.25rem 0 0" }}>
            Remembered it?{" "}
            <button type="button" onClick={onBack} style={linkButton}>
              Sign in
            </button>
          </p>
        </>
      )}
    </div>
  );
}

const eyebrow = { margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: T.muted };
const formTitle = { fontSize: 28, fontWeight: 800, color: T.ink, textTransform: "uppercase", letterSpacing: "0.01em", lineHeight: 1.1, margin: "1.75rem 0 8px" };
const squareButton = { borderRadius: 2, fontSize: 13, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase" };

const linkButton = { background: "none", border: "none", padding: 0, color: T.brand, cursor: "pointer", fontWeight: 600, fontSize: 14 };

// Responsive rules (inline styles can't express these)
const ACCOUNT_CSS = `
  .acc-form .ui-input { border-radius: 2px !important; }
  .acc-tab[aria-selected="false"]:hover { color: ${T.ink} !important; box-shadow: inset 0 -3px 0 ${T.lineStrong} !important; }
  @media (max-width: 860px) {
    .acc-page { grid-template-columns: 1fr !important; min-height: 0 !important; }
    .acc-panel { clip-path: none !important; }
    .acc-panel > div { max-width: none !important; margin: 0 !important; padding: 2rem 1.5rem 2rem !important; }
    .acc-panel ol, .acc-racket { display: none !important; }
    .acc-panel h2 { font-size: 28px !important; margin-bottom: 8px !important; }
    .acc-panel p:last-of-type { margin-bottom: 0 !important; }
    .acc-form-wrap { padding: 2rem 1.5rem 2.5rem !important; justify-content: center; }
  }
`;
