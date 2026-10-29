// "My account" for customers: real orders from MySQL, account details and password, saved
// racket recommendations. Bookings are connected in step 2. Staff are sent to the admin.
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, EmptyState, Field, PageHeader, Tabs } from "../components/ui";
import { api } from "../api";
import { isStaff, useAuth } from "../auth/AuthContext";
import { OrderStatus } from "../admin/AdminUI";
import { ORDER_FLOWS } from "../admin/adminData";
import { loadSavedRecommendations } from "../recommendation";
import { money } from "../shop/ShopContext";

function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function ProfilePage() {
  const { user, token, status } = useAuth();
  const [tab, setTab] = useState("orders");

  if (status === "checking") return <p style={{ maxWidth: 1100, margin: "3rem auto", padding: "0 1.5rem", color: T.muted }}>Loading…</p>;
  if (!user) return <Navigate to="/account?next=/profile" replace />;
  if (isStaff(user)) return <Navigate to="/admin" replace />;

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <PageHeader eyebrow="My account" title={`Hi, ${user.name.split(" ")[0]}`} subtitle={user.email} />

      <div style={{ marginBottom: "1.5rem" }}>
        <Tabs
          tabs={[
            { id: "orders", label: "Orders", icon: "package" },
            { id: "bookings", label: "Bookings", icon: "calendar" },
            { id: "recommendations", label: "Recommendations", icon: "sparkles" },
            { id: "details", label: "Account details", icon: "user" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div key={tab} className="ui-fade">
        {tab === "orders" && <OrdersTab token={token} />}
        {tab === "bookings" && (
          <div style={cardStyle}>
            <EmptyState
              icon="calendar"
              title="Bookings are coming next"
              text="Stringing and repair bookings will appear here once they're saved to your account (step 2)."
              action={<Button to="/booking" variant="secondary">Book a service</Button>}
            />
          </div>
        )}
        {tab === "recommendations" && <RecommendationsTab />}
        {tab === "details" && <DetailsTab />}
      </div>
    </div>
  );
}

// ===================================================================
// Orders
// ===================================================================

function OrdersTab({ token }) {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .get("/orders/mine", { token })
      .then((d) => !cancelled && setOrders(d.orders))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (error) return <Callout tone="danger" icon="alert">{error}</Callout>;
  if (!orders) return <p style={{ color: T.muted }}>Loading your orders…</p>;
  if (orders.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState icon="package" title="No orders yet" text="When you buy something, it shows up here with its status." action={<Button to="/products">Browse the shop</Button>} />
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} />
      ))}
    </div>
  );
}

function OrderCard({ order: o }) {
  const flow = ORDER_FLOWS[o.delivery];
  const step = flow.indexOf(o.status);
  return (
    <article style={{ ...cardStyle, padding: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: "1rem" }}>
        <div>
          <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: T.ink, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{o.id}</p>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>
            Ordered {fmtDate(o.date)} · {o.delivery === "Pickup" ? "Pick up in store" : "Delivery"}
          </p>
        </div>
        <OrderStatus status={o.status} />
      </div>

      {/* Progress through the order's steps */}
      {o.status !== "Cancelled" && (
        <ol style={{ display: "flex", listStyle: "none", padding: 0, margin: "0 0 1rem", gap: 6 }}>
          {flow.map((s, i) => (
            <li key={s} style={{ flex: 1 }}>
              <div style={{ height: 6, borderRadius: 3, background: i <= step ? T.brand : T.line }} />
              <span style={{ display: "block", fontSize: 11, marginTop: 4, color: i <= step ? T.ink : T.faint, fontWeight: i === step ? 600 : 400 }}>{s}</span>
            </li>
          ))}
        </ol>
      )}

      <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: 10 }}>
        {o.items.map((i) => (
          <div key={i.sku + (i.variant || "")} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "5px 0", fontSize: 14 }}>
            <span style={{ color: T.text }}>
              {i.name}
              {i.variant && <span style={{ color: T.muted }}> · {i.variant}</span>}
              <span style={{ color: T.muted }}> × {i.qty}</span>
            </span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{money(i.price * i.qty)}</span>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderTop: `1px dashed ${T.lineStrong}`, marginTop: 8, paddingTop: 10, fontSize: 13, color: T.muted }}>
        <span>{o.delivery === "Pickup" ? "Collect from VSE Sport Centre, Parit Raja" : `Deliver to ${o.address}`}</span>
        <span>
          {o.payment === "Refunded" ? "Refunded · " : `Paid with card ending ${o.cardLast4} · `}
          <strong style={{ color: T.ink, fontSize: 15 }}>{money(o.total)}</strong> <span>(incl. {money(o.sst)} SST)</span>
        </span>
      </div>
    </article>
  );
}

// ===================================================================
// Recommendations (saved in this browser; moves to the database in step 3)
// ===================================================================

function RecommendationsTab() {
  const [recs] = useState(loadSavedRecommendations);
  if (recs.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState icon="sparkles" title="No recommendations yet" text="Take the racket quiz to get a personalised racket, string and tension." action={<Button to="/recommendation">Take the quiz</Button>} />
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {recs.map((r, i) => (
        <div key={i} style={{ ...cardStyle, padding: "1.1rem 1.25rem", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: T.ink }}>{r.racket}</p>
            <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>
              {r.skill} · {r.style} · plays {r.freq?.toLowerCase()}
            </p>
          </div>
          <div style={{ textAlign: "right", fontSize: 13, color: T.text }}>
            <div>
              {r.balance} · {r.tension}
              {r.match != null && <strong style={{ color: T.brand }}> · {r.match}% match</strong>}
            </div>
            <div style={{ color: T.faint, fontSize: 12 }}>{r.date}</div>
          </div>
        </div>
      ))}
      <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>
        Saved on this device. <Link to="/recommendation" style={{ color: T.brand, fontWeight: 600 }}>Take the quiz again</Link>
      </p>
    </div>
  );
}

// ===================================================================
// Account details & password
// ===================================================================

function DetailsTab() {
  const { user, token, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, phone: user.phone || "", address: user.address || "" });
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwMsg, setPwMsg] = useState(null);
  const [pwSaving, setPwSaving] = useState(false);

  async function saveDetails(e) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const { user: updated } = await api.put("/auth/me", form, { token });
      setUser(updated);
      setMsg({ tone: "success", text: "Your details have been saved." });
    } catch (err) {
      setMsg({ tone: "danger", text: err.message });
    }
    setSaving(false);
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwMsg(null);
    if (pw.next !== pw.confirm) {
      setPwMsg({ tone: "danger", text: "The new passwords don't match." });
      return;
    }
    setPwSaving(true);
    try {
      await api.post("/auth/password", { currentPassword: pw.current, newPassword: pw.next }, { token });
      setPw({ current: "", next: "", confirm: "" });
      setPwMsg({ tone: "success", text: "Your password has been changed." });
    } catch (err) {
      setPwMsg({ tone: "danger", text: err.message });
    }
    setPwSaving(false);
  }

  return (
    <div className="pf-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", gap: "1.25rem", alignItems: "start" }}>
      <form onSubmit={saveDetails} style={{ ...cardStyle, padding: "1.5rem", display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={eyebrowStyle}>Your details</p>
        {msg && <Callout tone={msg.tone} icon={msg.tone === "success" ? "check" : "alert"}>{msg.text}</Callout>}
        <Field label="Full name" icon="user" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label="Email" icon="mail" value={user.email} disabled hint="Contact the shop to change your email." />
        <Field label="Phone number" icon="phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Field multiline rows={3} label="Default delivery address" placeholder="Used to pre-fill checkout" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <Button type="submit" icon="check" disabled={saving}>
          {saving ? "Saving…" : "Save details"}
        </Button>
      </form>

      <form onSubmit={changePassword} style={{ ...cardStyle, padding: "1.5rem", display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={eyebrowStyle}>Change password</p>
        {pwMsg && <Callout tone={pwMsg.tone} icon={pwMsg.tone === "success" ? "check" : "alert"}>{pwMsg.text}</Callout>}
        <Field label="Current password" icon="lock" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
        <Field label="New password" icon="lock" type="password" autoComplete="new-password" hint="At least 8 characters with a letter and a number." value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        <Field label="Repeat new password" icon="lock" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
        <Button type="submit" variant="secondary" icon="lock" disabled={pwSaving}>
          {pwSaving ? "Saving…" : "Change password"}
        </Button>
        <p style={{ display: "flex", gap: 6, fontSize: 12, color: T.muted, margin: 0 }}>
          <Icon name="shield" size={14} /> Passwords are stored encrypted (hashed), never as plain text.
        </p>
      </form>

      <style>{`@media (max-width: 760px) { .pf-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
