// "My account" for everyone in the admin area: change your own password (verified with a code emailed to you).
// The boss also controls the shared staff account here: set a new password (e.g. when someone leaves) or lock it.
import { useState } from "react";
import { T, cardStyle } from "../theme";
import { Badge, Button, Callout, Field, Modal } from "../components/ui";
import ProfilePhoto from "../components/ProfilePhoto";
import ChangePasswordForm from "../components/ChangePasswordForm";
import { SectionHeader } from "./AdminUI";
import { fmtDate, relativeDay } from "./format";

// A readable random starting password (letters + digits) the boss can pass on
function suggestPassword() {
  const words = ["Shuttle", "Smash", "Racket", "Court", "Rally", "Drive", "String", "Volley"];
  const bytes = crypto.getRandomValues(new Uint32Array(2));
  return `${words[bytes[0] % words.length]}-${(bytes[1] % 9000) + 1000}`;
}

// Change an account's sign-in email. Nothing is sent until the person confirms in the pop-up.
// `own`: also asks for the current password (the boss changing their own email).
function EmailChange({ current, own, onSave }) {
  const [value, setValue] = useState("");
  const [password, setPassword] = useState("");
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const next = value.trim().toLowerCase();

  async function confirm() {
    setSaving(true);
    try {
      await onSave(next, password);
      setMessage({ tone: "success", text: `Email changed to ${next}. Sign in with it from now on.` });
      setValue("");
      setPassword("");
      setAsking(false);
    } catch (err) {
      setMessage({ tone: "danger", text: err.message });
      setAsking(false);
    }
    setSaving(false);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setMessage(null);
        setAsking(true);
      }}
      style={{ display: "flex", flexDirection: "column", gap: 8 }}
    >
      {message && <Callout tone={message.tone} icon={message.tone === "success" ? "check" : "alert"}>{message.text}</Callout>}
      <Field label="New email" type="email" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
      {own && <Field label="Your current password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      <div>
        <Button type="submit" size="sm" icon="mail" disabled={!next || next === String(current).toLowerCase() || (own && !password)}>
          Change email
        </Button>
      </div>
      {asking && (
        <Modal onClose={() => !saving && setAsking(false)}>
          <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: T.ink, margin: 0 }}>Change this email?</h2>
            <p style={{ margin: 0, fontSize: 14, color: T.muted, lineHeight: 1.6 }}>
              <strong style={{ color: T.ink }}>{current}</strong> will become <strong style={{ color: T.ink }}>{next}</strong>. From now on {own ? "you" : "they"} sign in with the new email; the password stays the same. A notice goes to both addresses.
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button variant="secondary" disabled={saving} onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button disabled={saving} onClick={confirm}>
                {saving ? "Changing…" : "Yes, change email"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </form>
  );
}

// One line of the page: label, current value, a "Change" button that opens the form underneath
function Row({ label, value, children, action = "Change" }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ padding: "14px 0", borderBottom: `1px solid ${T.line}` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 12, color: T.muted }}>{label}</p>
          {value && <p style={{ margin: "2px 0 0", fontSize: 15, color: T.ink, overflowWrap: "anywhere" }}>{value}</p>}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>
          {open ? "Close" : action}
        </Button>
      </div>
      {open && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  );
}

// A boxed group, so the boss's own settings and the staff account's settings never look alike
function Box({ title, badge, tone, children }) {
  return (
    <div style={{ ...cardStyle, padding: "1rem 1.25rem 1.25rem", marginTop: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingBottom: 4, borderBottom: `2px solid ${T.ink}` }}>
        <h2 style={{ fontSize: 13, fontWeight: 700, color: T.ink, margin: 0, textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</h2>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      {children}
    </div>
  );
}

export function MyAccountSection({ user, token, store, setUser }) {
  const boss = user.role === "boss";
  const workers = boss && store ? store.staff.filter((s) => s.role === "worker") : [];
  return (
    <div style={{ maxWidth: 560 }}>
      <SectionHeader title="VSE Admin" subtitle={user.email} actions={<ProfilePhoto size={56} color={boss ? T.brand : T.chart} />} />
      <Box title="Your account" badge={boss ? "Boss" : "Staff"} tone="brand">
      {boss && store && (
        <Row label="Email" value={user.email}>
          <EmailChange
            own
            current={user.email}
            onSave={async (newEmail, currentPassword) => {
              await store.updateStaff(user.id, { email: newEmail, currentPassword });
              setUser({ ...user, email: newEmail });
            }}
          />
        </Row>
      )}
      <Row label="Password" value="••••••••">
        <ChangePasswordForm token={token} showIcons={false} buttonVariant="primary" />
      </Row>
      </Box>
      {boss && store && (
        <Box title="Staff account" badge="Staff" tone="info">
          {workers.length === 0 && <p style={{ fontSize: 14, color: T.muted }}>There's no staff account yet.</p>}
          {workers.map((w) => <StaffAccountCard key={w.id} member={w} store={store} />)}
        </Box>
      )}
    </div>
  );
}

function StaffAccountCard({ member, store }) {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(patch, success) {
    setSaving(true);
    setMessage(null);
    try {
      await store.updateStaff(member.id, patch);
      setMessage({ tone: "success", text: success });
      if (patch.password) setPassword("");
    } catch (err) {
      setMessage({ tone: "danger", text: err.message });
    }
    setSaving(false);
  }

  return (
    <>
      <div style={{ padding: "14px 0", borderBottom: `1px solid ${T.line}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 15, color: T.ink }}>{member.name}</p>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
            {member.lastLoginAt ? `Last signed in ${fmtDate(member.lastLoginAt)} (${relativeDay(member.lastLoginAt)})` : "Never signed in"}
          </p>
        </div>
        {member.isActive ? <Badge tone="success" icon="check">Active</Badge> : <Badge tone="danger" icon="lock">Locked</Badge>}
      </div>
      {message && <div style={{ marginTop: 10 }}><Callout tone={message.tone} icon={message.tone === "success" ? "check" : "alert"}>{message.text}</Callout></div>}
      <Row label="Staff email" value={member.email}>
        <EmailChange current={member.email} onSave={(newEmail) => store.updateStaff(member.id, { email: newEmail })} />
      </Row>
      <Row label="Staff password" value="••••••••" action="Set new">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ password }, "New password saved. Browsers already signed in keep working for up to 8 hours — lock the account to sign everyone out now.");
          }}
          style={{ display: "flex", flexDirection: "column", gap: 8 }}
        >
          <Field label="New staff password" type="text" autoComplete="off" hint="At least 8 characters with a letter and a number." value={password} onChange={(e) => setPassword(e.target.value)} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button type="submit" size="sm" icon="lock" disabled={saving || !password}>Set password</Button>
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => setPassword(suggestPassword())}>Suggest one</Button>
          </div>
        </form>
      </Row>
      <div style={{ paddingTop: 14 }}>
        <Button
          size="sm"
          variant={member.isActive ? "danger" : "secondary"}
          icon={member.isActive ? "lock" : "check"}
          disabled={saving}
          onClick={() => {
            if (member.isActive && !window.confirm(`Lock ${member.email}? Staff can't sign in until you unlock it.`)) return;
            save({ isActive: !member.isActive }, member.isActive ? "Account locked — staff can't sign in." : "Account unlocked.");
          }}
        >
          {member.isActive ? "Lock account" : "Unlock account"}
        </Button>
      </div>
    </>
  );
}
