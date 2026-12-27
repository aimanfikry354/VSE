// Boss only: customers' wallet withdrawals. The amount already left the customer's wallet when they asked.
// Pay it by bank transfer or cash, then press "Mark as paid"; or reject it (with a reason) and the money goes
// back into their wallet. The customer gets a notification and an email either way.
import { useState } from "react";
import { T, cardStyle } from "../theme";
import { Badge, Button, Callout, Field, Tabs } from "../components/ui";
import { SectionHeader } from "./AdminUI";
import { fmtDateTime } from "./format";

const rm = (n) => `RM ${Number(n).toFixed(2)}`;
const TONE = { Pending: "warning", Paid: "success", Rejected: "danger" };

export function WithdrawalsSection({ store }) {
  const [tab, setTab] = useState("Pending");
  const all = store.withdrawals;
  const shown = tab === "All" ? all : all.filter((w) => w.status === tab);
  const count = (s) => all.filter((w) => w.status === s).length;

  return (
    <>
      <SectionHeader title="Withdrawals" subtitle="Customers asking to take money out of their wallet" />
      <div style={{ marginBottom: "1rem" }}>
        <Tabs
          tabs={[
            { id: "Pending", label: "To pay", count: count("Pending") },
            { id: "Paid", label: "Paid" },
            { id: "Rejected", label: "Rejected" },
            { id: "All", label: "All" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>
      {shown.length === 0 ? (
        <Callout icon="info">{tab === "Pending" ? "No withdrawals waiting." : "Nothing here."}</Callout>
      ) : (
        <div style={{ display: "grid", gap: 12, maxWidth: 720 }}>
          {shown.map((w) => (
            <Card key={w.code} w={w} store={store} />
          ))}
        </div>
      )}
    </>
  );
}

function Card({ w, store }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(kind) {
    setError("");
    if (kind === "reject" && !note.trim()) return setError("Tell the customer why it isn't paid.");
    if (kind === "paid" && !window.confirm(`Have you paid ${rm(w.amount)} to ${w.accountName} (${w.bankName} ${w.accountNo})?`)) return;
    setBusy(true);
    try {
      await (kind === "paid" ? store.payWithdrawal(w.code, note.trim()) : store.rejectWithdrawal(w.code, note.trim()));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div style={{ ...cardStyle, padding: "1rem 1.25rem", display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <p style={{ margin: 0, fontWeight: 700, color: T.ink }}>{w.customerName}</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>{w.customerEmail} · {w.code} · {fmtDateTime(w.createdAt)}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 800, color: T.ink }}>{rm(w.amount)}</p>
          <Badge tone={TONE[w.status]}>{w.status}</Badge>
        </div>
      </div>
      <div style={{ background: T.subtle, borderRadius: 10, padding: "10px 12px", fontSize: 14, color: T.text, lineHeight: 1.6 }}>
        <div>Bank: <strong>{w.bankName}</strong></div>
        <div>Account name: <strong>{w.accountName}</strong></div>
        <div>Account number: <strong style={{ fontFamily: "ui-monospace, monospace" }}>{w.accountNo}</strong></div>
      </div>
      {w.status === "Pending" ? (
        <>
          {error && <Callout tone="danger" icon="alert">{error}</Callout>}
          <Field label="Note to the customer (needed to reject)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sent by bank transfer / The account name doesn't match" />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button size="sm" icon="check" disabled={busy} onClick={() => act("paid")}>Mark as paid</Button>
            <Button size="sm" variant="danger" icon="x" disabled={busy} onClick={() => act("reject")}>Reject and return to wallet</Button>
          </div>
        </>
      ) : (
        <p style={{ margin: 0, fontSize: 13, color: T.muted }}>
          {w.status} {w.processedAt ? fmtDateTime(w.processedAt) : ""}
          {w.note ? ` · ${w.note}` : ""}
        </p>
      )}
    </div>
  );
}
