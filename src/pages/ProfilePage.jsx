// "My account" for customers: orders, service booking history (with a live status tracker), saved racket
// recommendations, and account details/password. The tab comes from the URL (?tab=history&booking=CODE),
// so notification links open the right booking. Staff are sent to the admin.
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout, EmptyState, Field, PageHeader, Tabs } from "../components/ui";
import { api } from "../api";
import { isStaff, useAuth } from "../auth/AuthContext";
import { BookingStatus, OrderStatus } from "../admin/AdminUI";
import { ORDER_FLOWS } from "../admin/adminData";
import { BOOKING_FLOW, SERVICES } from "../constants";
import { loadSavedRecommendations } from "../recommendation";
import { money } from "../shop/ShopContext";

function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function ProfilePage() {
  const { user, token, status } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const TABS = ["orders", "history", "recommendations", "details"];
  const tab = TABS.includes(searchParams.get("tab")) ? searchParams.get("tab") : "orders";
  const setTab = (id) => setSearchParams(id === "orders" ? {} : { tab: id }, { replace: true });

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
            { id: "history", label: "History", icon: "calendar" },
            { id: "recommendations", label: "Recommendations", icon: "sparkles" },
            { id: "details", label: "Account details", icon: "user" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div key={tab} className="ui-fade">
        {tab === "orders" && <OrdersTab token={token} />}
        {tab === "history" && <HistoryTab token={token} highlight={searchParams.get("booking")} />}
        {tab === "recommendations" && <RecommendationsTab />}
        {tab === "details" && <DetailsTab />}
      </div>
    </div>
  );
}

// ===================================================================
// History — service bookings with a live status tracker
// ===================================================================

function HistoryTab({ token, highlight }) {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/bookings/mine", { token })
      .then((d) => !cancelled && setBookings(d.bookings))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  // Bring the booking from a notification link into view
  useEffect(() => {
    if (bookings && highlight) document.getElementById(`booking-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [bookings, highlight]);

  if (error) return <Callout tone="danger" icon="alert">{error}</Callout>;
  if (!bookings) return <p style={{ color: T.muted }}>Loading your bookings…</p>;
  if (bookings.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState
          icon="calendar"
          title="No bookings yet"
          text="Book a stringing or repair service and follow every step here — we'll notify you when it's ready."
          action={<Button to="/booking">Book a service</Button>}
        />
      </div>
    );
  }

  const active = bookings.filter((b) => !["Collected", "Cancelled"].includes(b.status));
  const past = bookings.filter((b) => ["Collected", "Cancelled"].includes(b.status));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <section>
        <p style={{ ...eyebrowStyle, marginBottom: 10 }}>In progress ({active.length})</p>
        {active.length === 0 ? (
          <div style={{ ...cardStyle, padding: "1.25rem", color: T.muted, fontSize: 14 }}>
            Nothing in the workshop right now. <Link to="/booking" style={{ color: T.brand, fontWeight: 600 }}>Book a service</Link>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {active.map((b) => (
              <BookingCard key={b.code} booking={b} token={token} highlighted={b.code === highlight} onChange={() => setReload((n) => n + 1)} />
            ))}
          </div>
        )}
      </section>
      {past.length > 0 && (
        <section>
          <p style={{ ...eyebrowStyle, marginBottom: 10 }}>Past bookings ({past.length})</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {past.map((b) => (
              <BookingCard key={b.code} booking={b} token={token} highlighted={b.code === highlight} compact />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const STEP_TEXT = {
  Booked: "Booked",
  Received: "Dropped off",
  "In progress": "Being worked on",
  Ready: "Ready to collect",
  Collected: "Collected",
};

function BookingCard({ booking: b, token, highlighted, compact, onChange }) {
  const [open, setOpen] = useState(!compact);
  const [cancelling, setCancelling] = useState(false);
  const service = SERVICES.find((s) => s.id === b.service);
  const reached = Object.fromEntries(b.history.map((h) => [h.status, h.at]));
  const at = BOOKING_FLOW.indexOf(b.status);
  const lastNote = [...b.history].reverse().find((h) => h.note && h.byRole !== "customer");
  const when = new Date(`${b.date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const job = b.service === "stringing" ? [b.stringType, b.tension].filter(Boolean).join(" · ") : b.issue;

  async function cancel() {
    if (!window.confirm(`Cancel booking ${b.code} on ${when} at ${b.time}?`)) return;
    setCancelling(true);
    try {
      await api.post(`/bookings/${encodeURIComponent(b.code)}/cancel`, {}, { token });
      onChange?.();
    } catch (err) {
      window.alert(err.message);
      setCancelling(false);
    }
  }

  return (
    <article
      id={`booking-${b.code}`}
      style={{ ...cardStyle, padding: "1.1rem 1.25rem", boxShadow: highlighted ? `0 0 0 3px ${T.brandRing}` : cardStyle.boxShadow, borderColor: highlighted ? T.brand : undefined }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span style={{ width: 42, height: 42, borderRadius: 12, background: T.brandSoft, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon name={service?.icon || "calendar"} size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ fontSize: 15, color: T.ink }}>{b.serviceLabel}</strong>
            <BookingStatus status={b.status} />
          </div>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: T.muted }}>
            <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: T.text }}>{b.code}</span> · {b.item || (service?.unit === "pair" ? "Shoes" : "Racket")}
            {job && ` · ${job}`}
          </p>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: T.muted }}>
            Drop-off {when}, {b.time}
          </p>
        </div>
      </div>

      {b.status === "Ready" && (
        <div style={{ marginTop: 12 }}>
          <Callout tone="success" icon="check" title="Ready for collection">
            Collect it Mon – Sat, 11 AM – 7 PM with code <strong>{b.code}</strong>. Pay {money(b.total)} at the counter.
          </Callout>
        </div>
      )}

      {compact && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={toggleLink}>
          {open ? "Hide details" : "Show details"}
        </button>
      )}

      {open && (
        <>
          {/* Tracker */}
          {b.status === "Cancelled" ? (
            <p style={{ margin: "14px 0 0", fontSize: 13, color: T.danger }}>
              Cancelled {fmtDate(reached.Cancelled || b.updatedAt)}
              {b.history.at(-1)?.note && b.history.at(-1).byRole !== "customer" && ` — “${b.history.at(-1).note}”`}
            </p>
          ) : (
            <ol className="pf-track" style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gridTemplateColumns: `repeat(${BOOKING_FLOW.length}, 1fr)` }}>
              {BOOKING_FLOW.map((s, i) => {
                const done = i <= at;
                return (
                  <li key={s} style={{ position: "relative", textAlign: "center", fontSize: 12 }}>
                    {i > 0 && <span style={{ position: "absolute", top: 11, right: "50%", width: "100%", height: 3, background: done ? T.brand : T.line, zIndex: 0 }} />}
                    <span
                      style={{
                        position: "relative",
                        zIndex: 1,
                        width: 24,
                        height: 24,
                        margin: "0 auto",
                        borderRadius: "50%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: done ? T.brand : T.surface,
                        border: `2px solid ${done ? T.brand : T.lineStrong}`,
                        color: "#fff",
                        boxShadow: i === at ? `0 0 0 4px ${T.brandRing}` : "none",
                      }}
                    >
                      {done && <Icon name="check" size={13} strokeWidth={3} />}
                    </span>
                    <span style={{ display: "block", marginTop: 6, fontWeight: i === at ? 700 : 500, color: done ? T.ink : T.muted }}>{STEP_TEXT[s]}</span>
                    {reached[s] && <span style={{ display: "block", fontSize: 11, color: T.faint, marginTop: 2 }}>{fmtShort(reached[s])}</span>}
                  </li>
                );
              })}
            </ol>
          )}

          {lastNote && (
            <p style={{ margin: "14px 0 0", fontSize: 13, color: T.text, background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 10, padding: "8px 12px" }}>
              <strong>Note from the shop:</strong> {lastNote.note}
            </p>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.line}` }}>
            <span style={{ fontSize: 13, color: T.muted }}>
              {b.paymentStatus === "Paid" ? (
                <>
                  Paid <strong style={{ color: T.ink }}>{money(b.total)}</strong>
                </>
              ) : b.status === "Cancelled" ? (
                "Nothing to pay"
              ) : (
                <>
                  Pay at collection: <strong style={{ color: T.ink }}>{money(b.total)}</strong>
                  {b.extraCharge > 0 && ` (incl. ${money(b.extraCharge)} extra)`}
                </>
              )}
            </span>
            {b.status === "Booked" && (
              <Button size="sm" variant="secondary" icon="x" disabled={cancelling} onClick={cancel}>
                {cancelling ? "Cancelling…" : "Cancel booking"}
              </Button>
            )}
          </div>
        </>
      )}
    </article>
  );
}

function fmtShort(d) {
  return new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const toggleLink = { marginTop: 10, padding: 0, border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 600, cursor: "pointer" };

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
