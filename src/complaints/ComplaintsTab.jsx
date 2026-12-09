// Profile → Complaints: tell the boss about a problem (e.g. a staff member) and follow the answer.
// Only the boss reads it first; the customer sees "Sent" → "Answered" with the boss's reply. (Whether the boss
// shares it with staff, and what staff say, is never shown here.) Opened with ?tab=complaints&complaint=CMP-… from
// the "We answered your complaint" notification.
import { useEffect, useState } from "react";
import { T, cardStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, EmptyState, Field, Select } from "../components/ui";
import { api } from "../api";
import { COMPLAINT_TOPICS } from "../constants";

const EMPTY = { topic: "", staffName: "", happenedOn: "", ref: "", subject: "", message: "" };
const STAFF_TOPIC = COMPLAINT_TOPICS[0];

// Today as YYYY-MM-DD in local time (the latest date allowed)
function localToday() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const fmtDay = (v) => new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function ComplaintsTab({ token, highlight }) {
  const [complaints, setComplaints] = useState(null);
  const [error, setError] = useState("");
  const [writing, setWriting] = useState(false);
  const [sent, setSent] = useState(null); // code just sent

  useEffect(() => {
    let live = true;
    api
      .get("/complaints", { token })
      .then((d) => live && setComplaints(d.complaints))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    if (!complaints || !highlight) return;
    document.getElementById(`complaint-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [complaints, highlight]);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: "1.25rem" }}>
        <div>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.16em", textTransform: "uppercase", color: T.muted }}>Tell the boss</p>
          <h2 style={{ margin: "6px 0 4px", fontSize: 24, fontWeight: 800, textTransform: "uppercase", color: T.ink }}>Complaints</h2>
          <p style={{ margin: 0, fontSize: 14, color: T.muted, maxWidth: 560, lineHeight: 1.5 }}>
            Not happy with a staff member, a stringing job, an order or how long you waited? Tell us. Only the owner reads it, and your name is never shown to staff.
          </p>
        </div>
        {!writing && (
          <Button icon="plus" onClick={() => (setWriting(true), setSent(null))}>
            Make a complaint
          </Button>
        )}
      </div>

      {sent && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout tone="success" icon="check" title={`Complaint ${sent} sent`}>
            Thank you for telling us. The owner will read it and reply here; you'll get a notification and an email.
          </Callout>
        </div>
      )}

      {writing && (
        <ComplaintForm
          token={token}
          onCancel={() => setWriting(false)}
          onSent={(c) => {
            setComplaints((list) => [c, ...(list || [])]);
            setWriting(false);
            setSent(c.code);
          }}
        />
      )}

      {error ? (
        <Callout tone="danger" icon="alert" title="Couldn't load your complaints">
          {error}
        </Callout>
      ) : !complaints ? (
        <p style={{ color: T.muted, fontSize: 14 }}>Loading…</p>
      ) : complaints.length === 0 ? (
        !writing && <EmptyState icon="message" title="No complaints" text="We hope it stays that way. If something went wrong, let us know." />
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {complaints.map((c) => (
            <ComplaintCard key={c.code} complaint={c} highlighted={c.code === highlight} />
          ))}
        </div>
      )}
    </div>
  );
}

function ComplaintCard({ complaint: c, highlighted }) {
  const done = c.status === "Resolved";
  return (
    <article
      id={`complaint-${c.code}`}
      style={{ ...cardStyle, padding: "1.1rem 1.25rem", borderLeft: `4px solid ${done ? T.success : T.warning}`, boxShadow: highlighted ? `0 0 0 3px ${T.brandRing}` : cardStyle.boxShadow, scrollMarginTop: 90 }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            <Badge tone={done ? "success" : "warning"} icon={done ? "check" : "hourglass"}>
              {done ? "Answered" : "Sent · waiting for a reply"}
            </Badge>
            <Badge tone="neutral">{c.topic}</Badge>
          </div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink }}>{c.subject}</h3>
        </div>
        <span style={{ fontSize: 12.5, color: T.muted, textAlign: "right" }}>
          <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{c.code}</span>
          <br />
          Sent {fmtDay(c.createdAt)}
        </span>
      </div>
      <p style={{ margin: "8px 0 0", fontSize: 14, color: T.text, lineHeight: 1.6, whiteSpace: "pre-line" }}>{c.message}</p>
      {(c.staffName || c.happenedOn || c.ref) && (
        <p style={{ margin: "8px 0 0", fontSize: 12.5, color: T.muted }}>
          {[c.staffName && `About: ${c.staffName}`, c.happenedOn && `On ${fmtDay(`${c.happenedOn}T12:00:00`)}`, c.ref && `Ref ${c.ref}`].filter(Boolean).join(" · ")}
        </p>
      )}
      {done && (
        <div style={{ marginTop: 12, background: T.subtle, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.brand}`, borderRadius: 10, padding: "0.75rem 0.95rem" }}>
          <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: T.brand }}>
            <Icon name="message" size={14} /> Reply from VSE Sport Centre · {fmtDay(c.resolvedAt)}
          </p>
          <p style={{ margin: "5px 0 0", fontSize: 14, color: T.text, lineHeight: 1.55, whiteSpace: "pre-line" }}>{c.reply}</p>
        </div>
      )}
    </article>
  );
}

function ComplaintForm({ token, onCancel, onSent }) {
  const [f, setF] = useState(EMPTY);
  const [refs, setRefs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const aboutStaff = f.topic === STAFF_TOPIC;

  // Their own orders and bookings, to point at one (optional)
  useEffect(() => {
    let live = true;
    Promise.all([api.get("/orders/mine", { token }).catch(() => ({ orders: [] })), api.get("/bookings/mine", { token }).catch(() => ({ bookings: [] }))]).then(([o, b]) => {
      if (!live) return;
      setRefs([
        ...(o.orders || []).slice(0, 20).map((x) => ({ value: x.id, label: `Order ${x.id}${x.date ? ` · ${fmtDay(x.date)}` : ""}` })),
        ...(b.bookings || []).slice(0, 20).map((x) => ({ value: x.code, label: `Booking ${x.code} · ${x.serviceLabel}` })),
      ]);
    });
    return () => {
      live = false;
    };
  }, [token]);

  const ready = f.topic && f.subject.trim() && f.message.trim().length >= 10;

  async function send(e) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const { complaint } = await api.post(
        "/complaints",
        { topic: f.topic, subject: f.subject.trim(), message: f.message.trim(), staffName: f.staffName.trim() || null, happenedOn: f.happenedOn || null, ref: f.ref || null },
        { token }
      );
      onSent(complaint);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} style={{ ...cardStyle, padding: "1.4rem", marginBottom: "1.5rem" }}>
      <h3 style={{ margin: "0 0 1rem", fontSize: 17, fontWeight: 700, color: T.ink }}>What went wrong?</h3>
      <div style={{ display: "grid", gap: 14 }}>
        <Select
          label="What is it about?"
          value={f.topic}
          onChange={set("topic")}
          options={[{ value: "", label: "Choose one…", disabled: true }, ...COMPLAINT_TOPICS.map((t) => ({ value: t, label: t }))]}
          required
        />
        <div className="cp-two" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <Field
            label={aboutStaff ? "Which staff member?" : "Staff member (optional)"}
            hint="A name, or what they looked like, if you know"
            placeholder="e.g. the man at the stringing counter"
            value={f.staffName}
            maxLength={80}
            onChange={set("staffName")}
          />
          <Field label="When did it happen? (optional)" type="date" max={localToday()} value={f.happenedOn} onChange={set("happenedOn")} />
        </div>
        {refs.length > 0 && (
          <Select label="Order or booking (optional)" value={f.ref} onChange={set("ref")} options={[{ value: "", label: "Not about a particular order or booking" }, ...refs]} />
        )}
        <Field label="Subject" placeholder="One line, e.g. Rude when I collected my racket" value={f.subject} maxLength={120} onChange={set("subject")} required />
        <Field
          multiline
          rows={5}
          label="Tell us what happened"
          hint={`${f.message.trim().length} / 2000 · at least 10 characters`}
          placeholder="What happened, and what would you like us to do about it?"
          value={f.message}
          maxLength={2000}
          onChange={set("message")}
          required
        />
      </div>
      <p style={{ margin: "12px 0 0", display: "flex", gap: 6, alignItems: "flex-start", fontSize: 12.5, color: T.muted, lineHeight: 1.5 }}>
        <Icon name="shield" size={14} style={{ flexShrink: 0, marginTop: 1 }} /> Only the owner sees your name and contact details. If the owner asks staff about it, they won't know who sent it.
      </p>
      {error && <p style={{ margin: "10px 0 0", fontSize: 13.5, color: T.danger }}>{error}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        <Button type="submit" icon="mail" disabled={!ready || busy}>
          {busy ? "Sending…" : "Send to the owner"}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <style>{`@media (max-width: 600px) { .cp-two { grid-template-columns: 1fr !important; } }`}</style>
    </form>
  );
}
