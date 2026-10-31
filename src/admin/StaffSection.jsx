// "My account" for everyone in the admin area: change your own password.
// The boss also controls the shared staff account here: set a new password (e.g. when someone leaves) or lock it.
import { useState } from "react";
import { T } from "../theme";
import { Badge, Button, Callout, Field } from "../components/ui";
import ProfilePhoto from "../components/ProfilePhoto";
import { api } from "../api";
import { SectionHeader, TableWrap } from "./AdminUI";
import { fmtDate, relativeDay } from "./format";

// A readable random starting password (letters + digits) the boss can pass on
function suggestPassword() {
  const words = ["Shuttle", "Smash", "Racket", "Court", "Rally", "Drive", "String", "Volley"];
  const bytes = crypto.getRandomValues(new Uint32Array(2));
  return `${words[bytes[0] % words.length]}-${(bytes[1] % 9000) + 1000}`;
}

export function MyAccountSection({ user, token, store }) {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setMessage(null);
    if (form.next !== form.confirm) {
      setMessage({ tone: "danger", text: "The new passwords don't match." });
      return;
    }
    setSaving(true);
    try {
      await api.post("/auth/password", { currentPassword: form.current, newPassword: form.next }, { token });
      setForm({ current: "", next: "", confirm: "" });
      setMessage({ tone: "success", text: "Your password has been changed." });
    } catch (err) {
      setMessage({ tone: "danger", text: err.message });
    }
    setSaving(false);
  }

  return (
    <>
      <SectionHeader title="My account" subtitle={`${user.name} · ${user.email}`} actions={<ProfilePhoto size={56} color={user.role === "boss" ? T.brand : T.chart} />} />
      <div className="ad-split" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 460px))", gap: "1.5rem", alignItems: "start" }}>
        <TableWrap>
          <form onSubmit={submit} style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: 0 }}>Change password</h2>
            {message && <Callout tone={message.tone} icon={message.tone === "success" ? "check" : "alert"}>{message.text}</Callout>}
            <Field label="Current password" type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
            <Field label="New password" type="password" autoComplete="new-password" hint="At least 8 characters with a letter and a number." value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
            <Field label="Repeat new password" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
            <Button type="submit" icon="lock" disabled={saving}>
              {saving ? "Saving…" : "Change password"}
            </Button>
          </form>
        </TableWrap>
        {user.role === "boss" && store && <StaffAccounts store={store} />}
      </div>
    </>
  );
}

// The shared staff account(s) — staff can't change these settings themselves
function StaffAccounts({ store }) {
  const workers = store.staff.filter((s) => s.role === "worker");
  return (
    <TableWrap>
      <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: T.ink, margin: 0 }}>Staff account</h2>
          <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>
            The account your staff share. When someone leaves, set a new password and tell the others.
          </p>
        </div>
        {workers.length === 0 ? (
          <Callout icon="info">There's no staff account yet.</Callout>
        ) : (
          workers.map((w) => <StaffAccountCard key={w.id} member={w} store={store} />)
        )}
      </div>
    </TableWrap>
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
    <div style={{ border: `1px solid ${T.line}`, borderRadius: 12, padding: "1rem", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontWeight: 600, color: T.ink }}>{member.name}</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>{member.email}</p>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: T.faint }}>
            {member.lastLoginAt ? `Last signed in ${fmtDate(member.lastLoginAt)} (${relativeDay(member.lastLoginAt)})` : "Never signed in"}
          </p>
        </div>
        {member.isActive ? <Badge tone="success" icon="check">Active</Badge> : <Badge tone="danger" icon="lock">Locked</Badge>}
      </div>

      {message && <Callout tone={message.tone} icon={message.tone === "success" ? "check" : "alert"}>{message.text}</Callout>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({ password }, "New password saved. Browsers already signed in keep working for up to 8 hours — lock the account to sign everyone out now.");
        }}
        style={{ display: "flex", flexDirection: "column", gap: 8 }}
      >
        <Field label="New staff password" type="text" autoComplete="off" hint="At least 8 characters with a letter and a number." value={password} onChange={(e) => setPassword(e.target.value)} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button type="submit" size="sm" icon="lock" disabled={saving || !password}>
            Set password
          </Button>
          <Button size="sm" variant="ghost" icon="refresh" onClick={() => setPassword(suggestPassword())}>
            Suggest one
          </Button>
        </div>
      </form>

      <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: 12 }}>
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
    </div>
  );
}
