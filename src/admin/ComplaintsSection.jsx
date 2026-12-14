// Customer complaints (sent from the profile's Complaints tab).
//   Boss:  every complaint with the customer's name and contact. Tabs New / Shared with staff / Answered by staff /
//          Resolved / All, a Day / Month / Year / All time picker. The drawer shares it with the staff section (with a
//          note for staff) or takes it back, shows staff's answer, and replies to the customer, which closes it.
//   Staff: only complaints the boss shared, without who sent them; they write their side for the boss.
import { useState } from "react";
import { T, TONES, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Drawer, Field, Tabs } from "../components/ui";
import { PeriodBar } from "./BossSections";
import { periodBounds } from "./analytics";
import { TODAY } from "./adminData";
import { SearchBox, SectionHeader } from "./AdminUI";
import { fmtDateTime, relativeDay } from "./format";

const BOSS_TABS = [
  { id: "new", label: "New", test: (c) => c.status === "Open" && !c.shared },
  { id: "shared", label: "Shared with staff", test: (c) => c.status === "Open" && c.shared && !c.staffResponse },
  { id: "answered", label: "Staff answered", test: (c) => c.status === "Open" && Boolean(c.staffResponse) },
  { id: "resolved", label: "Resolved", test: (c) => c.status === "Resolved" },
  { id: "all", label: "All", test: () => true },
];

const STAFF_TABS = [
  { id: "todo", label: "To review", test: (c) => !c.staffResponse && c.status === "Open" },
  { id: "done", label: "Answered", test: (c) => Boolean(c.staffResponse) || c.status === "Resolved" },
  { id: "all", label: "All", test: () => true },
];

// One line describing where a complaint is
function stage(c, boss) {
  if (c.status === "Resolved") return { tone: "success", icon: "check", text: "Resolved" };
  if (c.staffResponse) return { tone: "info", icon: "message", text: boss ? "Staff answered" : "You answered" };
  if (c.shared) return { tone: "warning", icon: "hourglass", text: boss ? "With staff" : "Waiting for your answer" };
  return { tone: "danger", icon: "alert", text: "New" };
}

export function ComplaintsSection({ store, mode }) {
  const boss = mode === "boss";
  const tabs = boss ? BOSS_TABS : STAFF_TABS;
  const [kind, setKind] = useState("all");
  const [anchor, setAnchor] = useState(TODAY);
  const [tab, setTab] = useState(tabs[0].id);
  const [query, setQuery] = useState("");
  const [openCode, setOpenCode] = useState(null);

  const visible = boss ? store.complaints : store.complaints.filter((c) => c.shared);
  const bounds = kind === "all" ? null : periodBounds(kind, anchor);
  const q = query.trim().toLowerCase();
  const inPeriod = visible.filter(
    (c) =>
      (!bounds || (c.createdAt >= bounds.start && c.createdAt < bounds.end)) &&
      (!q || `${c.code} ${c.subject} ${c.message} ${c.topic} ${c.staffName || ""} ${c.ref || ""} ${c.customer?.name || ""}`.toLowerCase().includes(q))
  );
  const current = tabs.find((t) => t.id === tab);
  const shown = inPeriod.filter(current.test).sort((a, b) => b.createdAt - a.createdAt);
  const open = store.complaints.find((c) => c.code === openCode);

  return (
    <>
      <SectionHeader
        title="Complaints"
        subtitle={
          boss
            ? "What customers told you about the shop and the staff. Only you see who sent them. Share one with the staff section to let staff review it, then reply to the customer."
            : "Complaints the boss shared with you to review. Read them and write your side; the boss replies to the customer."
        }
      />
      <PeriodBar kind={kind} anchor={anchor} onKind={setKind} onAnchor={setAnchor} allowAll />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: "1rem" }}>
        <Tabs tabs={tabs.map((t) => ({ id: t.id, label: t.label, count: inPeriod.filter(t.test).length }))} active={tab} onChange={setTab} />
        <SearchBox value={query} onChange={setQuery} placeholder={boss ? "Search code, customer, staff or words…" : "Search code, staff or words…"} />
      </div>

      {shown.length === 0 ? (
        <div style={{ ...cardStyle, padding: "2.5rem 1rem", textAlign: "center", color: T.muted, fontSize: 14 }}>
          {visible.length === 0 ? (boss ? "No complaints yet." : "The boss hasn't shared any complaints with you.") : "Nothing here for this period."}
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
          {shown.map((c, i) => (
            <ComplaintRow key={c.code} complaint={c} boss={boss} last={i === shown.length - 1} onOpen={() => setOpenCode(c.code)} />
          ))}
        </div>
      )}

      {open && <ComplaintDrawer key={open.code} complaint={open} boss={boss} store={store} onClose={() => setOpenCode(null)} />}
    </>
  );
}

function ComplaintRow({ complaint: c, boss, last, onOpen }) {
  const s = stage(c, boss);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mgr-jobrow"
      style={{
        display: "flex",
        gap: 12,
        alignItems: "flex-start",
        width: "100%",
        padding: "0.85rem 1.1rem",
        border: "none",
        borderBottom: last ? "none" : `1px solid ${T.line}`,
        borderLeft: `4px solid ${TONES[s.tone].color}`,
        background: T.surface,
        textAlign: "left",
        cursor: "pointer",
        flexWrap: "wrap",
      }}
    >
      <span style={{ flex: "1 1 260px", minWidth: 0 }}>
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 4 }}>
          <Badge tone={s.tone} icon={s.icon}>
            {s.text}
          </Badge>
          <Badge tone="neutral">{c.topic}</Badge>
          {c.staffName && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: T.muted }}>
              <Icon name="user" size={12} /> About: {c.staffName}
            </span>
          )}
        </span>
        <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, color: T.ink }}>{c.subject}</span>
        <span style={{ display: "block", marginTop: 2, fontSize: 13, color: T.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.message}</span>
      </span>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, fontSize: 12.5, color: T.muted, minWidth: 130 }}>
        {boss && <strong style={{ color: T.ink, fontSize: 13 }}>{c.customer?.name}</strong>}
        <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{c.code}</span>
        <span>{relativeDay(c.createdAt)}</span>
      </span>
    </button>
  );
}

function ComplaintDrawer({ complaint: c, boss, store, onClose }) {
  const s = stage(c, boss);
  return (
    <Drawer onClose={onClose} title={c.subject} subtitle={`${c.code} · ${fmtDateTime(c.createdAt)}`}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: "1rem" }}>
        <Badge tone={s.tone} icon={s.icon}>
          {s.text}
        </Badge>
        <Badge tone="neutral">{c.topic}</Badge>
      </div>

      {/* What the customer wrote */}
      <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "0.9rem 1rem", marginBottom: "1rem" }}>
        <p style={{ margin: 0, fontSize: 14, color: T.text, lineHeight: 1.6, whiteSpace: "pre-line" }}>{c.message}</p>
        <dl style={{ margin: "10px 0 0", display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: 12.5 }}>
          {c.staffName && <Detail label="About" value={c.staffName} />}
          {c.happenedOn && <Detail label="When" value={new Date(`${c.happenedOn}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} />}
          {c.ref && <Detail label="Order / booking" value={c.ref} />}
          {boss ? (
            <Detail label="From" value={[c.customer.name, c.customer.email, c.customer.phone].filter(Boolean).join(" · ")} />
          ) : (
            <Detail label="From" value="A customer (kept private by the boss)" />
          )}
        </dl>
      </div>

      {boss ? <BossPanels complaint={c} store={store} /> : <StaffPanel complaint={c} store={store} />}
    </Drawer>
  );
}

function Detail({ label, value }) {
  return (
    <>
      <dt style={{ color: T.muted }}>{label}</dt>
      <dd style={{ margin: 0, color: T.ink, fontWeight: 500, overflowWrap: "anywhere" }}>{value}</dd>
    </>
  );
}

// Boss: 1. share with staff (or not)  2. staff's answer  3. reply to the customer
function BossPanels({ complaint: c, store }) {
  const [note, setNote] = useState(c.bossNote || "");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  async function run(what, fn) {
    setBusy(what);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    }
    setBusy(null);
  }

  return (
    <>
      <p style={{ ...eyebrowStyle, margin: "0 0 8px" }}>1 · Staff section</p>
      {c.shared ? (
        <div style={{ marginBottom: "1.25rem" }}>
          <Callout tone="info" icon="message" title={`Shared with staff ${relativeDay(c.sharedAt).toLowerCase()}`}>
            Staff see the complaint without your customer's name or contact details.
            {c.bossNote && (
              <>
                {" "}
                Your note: <em>“{c.bossNote}”</em>
              </>
            )}
          </Callout>
          <div style={{ marginTop: 8 }}>
            <Button size="sm" variant="secondary" icon="eyeOff" disabled={Boolean(busy)} onClick={() => run("unshare", () => store.shareComplaint(c.code, false))}>
              {busy === "unshare" ? "Taking back…" : "Take back from staff"}
            </Button>
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: "1.25rem" }}>
          <p style={{ margin: "0 0 8px", fontSize: 13.5, color: T.text, lineHeight: 1.5 }}>
            Should staff see this? They'll get an alert and can write their side. Your customer's name and contact details stay hidden.
          </p>
          <Field multiline rows={2} label="Note for staff (optional)" placeholder="e.g. Please tell me what happened on that day." value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <Button size="sm" icon="upload" disabled={Boolean(busy)} onClick={() => run("share", () => store.shareComplaint(c.code, true, note.trim()))}>
              {busy === "share" ? "Sharing…" : "Share with staff"}
            </Button>
            <span style={{ fontSize: 12.5, color: T.muted, alignSelf: "center" }}>Or keep it private: just reply below.</span>
          </div>
        </div>
      )}

      <p style={{ ...eyebrowStyle, margin: "0 0 8px" }}>2 · Staff's answer</p>
      {c.staffResponse ? (
        <div style={{ border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.info}`, borderRadius: 10, padding: "0.7rem 0.9rem", marginBottom: "1.25rem" }}>
          <p style={{ margin: 0, fontSize: 13.5, color: T.text, lineHeight: 1.55, whiteSpace: "pre-line" }}>{c.staffResponse}</p>
          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: T.faint }}>{fmtDateTime(c.staffResponseAt)} · only you see this</p>
        </div>
      ) : (
        <p style={{ margin: "0 0 1.25rem", fontSize: 13, color: T.muted }}>{c.shared ? "Staff haven't answered yet." : "Not shared with staff."}</p>
      )}

      <p style={{ ...eyebrowStyle, margin: "0 0 8px" }}>3 · Reply to the customer</p>
      {c.status === "Resolved" ? (
        <Callout tone="success" icon="check" title={`Answered ${relativeDay(c.resolvedAt).toLowerCase()}`}>
          <span style={{ whiteSpace: "pre-line" }}>{c.reply}</span>
        </Callout>
      ) : (
        <>
          <Field
            multiline
            rows={4}
            label={`Your reply to ${c.customer.name.split(" ")[0]}`}
            placeholder="Thank them, say what you found out and what you've done about it…"
            value={reply}
            maxLength={1000}
            onChange={(e) => setReply(e.target.value)}
          />
          <p style={{ margin: "6px 0 8px", fontSize: 12, color: T.muted }}>They get a notification and an email. This closes the complaint.</p>
          <Button icon="mail" disabled={Boolean(busy) || reply.trim().length < 2} onClick={() => run("reply", () => store.replyComplaint(c.code, reply.trim()))}>
            {busy === "reply" ? "Sending…" : "Send reply and close"}
          </Button>
        </>
      )}
      {error && <p style={{ margin: "10px 0 0", fontSize: 13, color: T.danger }}>{error}</p>}
    </>
  );
}

// Staff: the boss's note, then their side of the story
function StaffPanel({ complaint: c, store }) {
  const [text, setText] = useState(c.staffResponse || "");
  const [editing, setEditing] = useState(!c.staffResponse);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      await store.respondComplaint(c.code, text.trim());
      setEditing(false);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <>
      {c.bossNote && (
        <div style={{ marginBottom: "1rem" }}>
          <Callout icon="user" title="Note from the boss">
            {c.bossNote}
          </Callout>
        </div>
      )}
      <p style={{ ...eyebrowStyle, margin: "0 0 8px" }}>Your answer to the boss</p>
      {!editing ? (
        <div style={{ border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.info}`, borderRadius: 10, padding: "0.7rem 0.9rem" }}>
          <p style={{ margin: 0, fontSize: 13.5, color: T.text, lineHeight: 1.55, whiteSpace: "pre-line" }}>{c.staffResponse}</p>
          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: T.faint }}>Sent {fmtDateTime(c.staffResponseAt)}</p>
          {c.status === "Open" && (
            <Button size="sm" variant="secondary" icon="pencil" onClick={() => setEditing(true)} style={{ marginTop: 8 }}>
              Change answer
            </Button>
          )}
        </div>
      ) : (
        <>
          <Field
            multiline
            rows={4}
            label="What happened, and what you'll do differently"
            placeholder="Only the boss reads this; the customer doesn't."
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
          />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Button icon="message" disabled={busy || text.trim().length < 2} onClick={save}>
              {busy ? "Sending…" : "Send to the boss"}
            </Button>
            {c.staffResponse && (
              <Button variant="secondary" disabled={busy} onClick={() => (setText(c.staffResponse), setEditing(false))}>
                Cancel
              </Button>
            )}
          </div>
        </>
      )}
      {c.status === "Resolved" && (
        <p style={{ margin: "12px 0 0", fontSize: 13, color: T.muted }}>
          <Icon name="check" size={13} /> The boss has answered the customer and closed this complaint.
        </p>
      )}
      {error && <p style={{ margin: "10px 0 0", fontSize: 13, color: T.danger }}>{error}</p>}
    </>
  );
}
