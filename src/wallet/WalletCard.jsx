// "Wallet" on the profile's Account details: the money the shop returned (e.g. a cancelled booking), what it was
// spent on, and a withdraw request the boss pays out. The amount leaves the wallet when the request is sent.
import { useEffect, useState } from "react";
import { T, cardStyle } from "../theme";
import { api } from "../api";
import { Badge, Button, Callout, Field } from "../components/ui";
import { MIN_WITHDRAWAL } from "../constants";

const rm = (n) => `RM ${Number(n).toFixed(2)}`;
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const STATUS_TONE = { Pending: "warning", Paid: "success", Rejected: "danger" };
const REASON = { refund: "Refund", order: "Paid an order", withdraw: "Withdraw request", withdraw_back: "Withdrawal returned" };
const EMPTY = { amount: "", bankName: "", accountName: "", accountNo: "" };

export default function WalletCard({ token }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    let cancelled = false;
    api
      .get("/wallet", { token })
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function withdraw(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { withdrawal, balance } = await api.post("/wallet/withdraw", { ...form, amount: Number(form.amount) }, { token });
      const fresh = await api.get("/wallet", { token });
      setData(fresh);
      setForm(EMPTY);
      setOpen(false);
      setDone(`Request ${withdrawal.code} sent. ${rm(balance)} is left in your wallet. The shop will pay ${rm(withdrawal.amount)} to your account and tell you.`);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (!data) return error ? <Callout tone="danger" icon="alert">{error}</Callout> : <p style={{ color: T.muted }}>Loading your wallet…</p>;
  const small = data.balance < MIN_WITHDRAWAL;

  return (
    <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
      <div style={{ padding: "1.25rem 1.5rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.muted }}>Balance</p>
          <p style={{ margin: "4px 0 0", fontSize: 30, fontWeight: 800, color: T.ink }}>{rm(data.balance)}</p>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: T.muted }}>Use it at checkout (shop orders), or withdraw it (from {rm(MIN_WITHDRAWAL)}).</p>
        </div>
        {!open && (
          <Button size="sm" icon="wallet" disabled={small} onClick={() => { setOpen(true); setDone(""); }}>
            Withdraw
          </Button>
        )}
      </div>

      {done && <div style={{ padding: "0 1.5rem 1rem" }}><Callout tone="success" icon="check">{done}</Callout></div>}
      {error && <div style={{ padding: "0 1.5rem 1rem" }}><Callout tone="danger" icon="alert">{error}</Callout></div>}

      {open && (
        <form onSubmit={withdraw} style={{ padding: "0 1.5rem 1.25rem", display: "grid", gap: 10, maxWidth: 420 }}>
          <Field label="Amount (RM)" type="number" inputMode="decimal" min={MIN_WITHDRAWAL} max={data.balance} step="0.01" value={form.amount} onChange={set("amount")} hint={`Between ${rm(MIN_WITHDRAWAL)} and ${rm(data.balance)}.`} />
          <Field label="Bank" value={form.bankName} onChange={set("bankName")} placeholder="e.g. Maybank" />
          <Field label="Account name" value={form.accountName} onChange={set("accountName")} />
          <Field label="Account number" inputMode="numeric" value={form.accountNo} onChange={set("accountNo")} />
          <div style={{ display: "flex", gap: 8 }}>
            <Button type="submit" size="sm" disabled={busy || !form.amount || !form.bankName || !form.accountName || !form.accountNo}>
              {busy ? "Sending…" : "Send request"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {data.withdrawals.length > 0 && (
        <Block title="Withdraw requests">
          {data.withdrawals.map((w) => (
            <Line key={w.code} left={`${w.code} · ${w.bankName}`} sub={`${day(w.createdAt)}${w.note ? ` · ${w.note}` : ""}`} right={rm(w.amount)} badge={<Badge tone={STATUS_TONE[w.status]}>{w.status}</Badge>} />
          ))}
        </Block>
      )}

      <Block title="History">
        {data.history.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: T.muted }}>Nothing yet. When the shop returns money for a cancelled booking, it shows here.</p>
        ) : (
          data.history.map((h, i) => (
            <Line key={i} left={REASON[h.reason] || h.reason} sub={`${day(h.at)}${h.note ? ` · ${h.note}` : ""}`} right={`${h.amount > 0 ? "+" : "−"}${rm(Math.abs(h.amount))}`} good={h.amount > 0} />
          ))
        )}
      </Block>
    </div>
  );
}

function Block({ title, children }) {
  return (
    <div style={{ borderTop: `1px solid ${T.line}`, padding: "1rem 1.5rem", display: "grid", gap: 10 }}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: T.muted }}>{title}</p>
      {children}
    </div>
  );
}

function Line({ left, sub, right, badge, good }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: T.ink }}>{left}</p>
        <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted, overflowWrap: "anywhere" }}>{sub}</p>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {badge}
        <strong style={{ fontSize: 14, color: good ? T.success : T.ink }}>{right}</strong>
      </div>
    </div>
  );
}
