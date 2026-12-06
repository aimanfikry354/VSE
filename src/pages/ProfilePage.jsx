// "My account" for customers: account details/password and saved delivery addresses (the first tab; each address
// is asked for part by part), orders, service booking history (with a live status tracker, and repair prices to accept or
// decline) and saved racket recommendations. The tab comes from the URL (?tab=history&booking=CODE), so
// notification links open the right booking. Staff are sent to the admin.
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { T, cardStyle, eyebrowStyle } from "../theme";
import Icon from "../components/Icon";
import { Badge, Button, Callout, Chip, EmptyState, Field, Modal, PageHeader, Tabs } from "../components/ui";
import { api } from "../api";
import ProfilePhoto from "../components/ProfilePhoto";
import { isStaff, useAuth } from "../auth/AuthContext";
import { BookingStatus, OrderStatus } from "../admin/AdminUI";
import { ORDER_FLOWS } from "../admin/adminData";
import {
  ADDRESS_LABELS,
  BOOKING_ENDED,
  BOOKING_FLOW,
  DEFAULT_COUNTRY,
  MALAYSIA_STATES,
  MAX_ADDRESSES,
  MAX_REVIEW_POINTS,
  MIN_REVIEW_PHOTOS,
  QUOTE_VALID_DAYS,
  REPAIR_FLOW,
  REVIEW_POINTS,
  SERVICES,
  fixedRepairTime,
  formatAddress,
  postcodeOk,
} from "../constants";
import SchedulePicker from "../components/SchedulePicker";
import { EMPTY_SCHEDULE, scheduleFee, scheduleFields, scheduleReady } from "../bookingSchedule";
import { stringingSummary } from "../stringingText";
import { TicketModal } from "../components/BookingTicket";
import { hasTicket } from "../bookingTicket";
import { MAX_REC_NAME, deleteRecommendation, loadSavedRecommendations, renameRecommendation, savedQuiz } from "../recommendation";
import { useCatalog } from "../data/CatalogContext";
import { finalPrice } from "../data/catalog";
import { ProductImage } from "../shop/ShopUI";
import StripePayment from "../payments/StripePayment";
import { startPayment } from "../payments/stripeClient";
import { paidWith } from "../payments/paymentText";
import { usePaymentsEnabled } from "../payments/usePayments";
import { ReviewForm, Stars } from "../reviews/ReviewUI";
import ChangePasswordForm from "../components/ChangePasswordForm";
import { PointsEarnedPopup } from "../points/PointsUI";
import { money } from "../shop/ShopContext";

function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function ProfilePage() {
  const { user, token, status } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const TABS = ["details", "orders", "history", "recommendations"];
  const tab = TABS.includes(searchParams.get("tab")) ? searchParams.get("tab") : "details";
  const setTab = (id) => setSearchParams(id === "details" ? {} : { tab: id }, { replace: true });

  if (status === "checking") return <p style={{ maxWidth: 1100, margin: "3rem auto", padding: "0 1.5rem", color: T.muted }}>Loading…</p>;
  if (!user) return <Navigate to="/account?next=/profile" replace />;
  if (isStaff(user)) return <Navigate to="/admin" replace />;

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1.5rem 3rem" }}>
      <PageHeader eyebrow="My account" title={`Hi, ${user.name.split(" ")[0]}`} subtitle={user.email} actions={<ProfilePhoto size={64} />} />

      <div style={{ marginBottom: "1.5rem" }}>
        <Tabs
          tabs={[
            { id: "details", label: "Account details", icon: "user" },
            { id: "orders", label: "Orders", icon: "package" },
            { id: "history", label: "History", icon: "calendar" },
            { id: "recommendations", label: "Recommendations", icon: "sparkles" },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      <div key={tab} className="ui-fade">
        {tab === "details" && <DetailsTab />}
        {tab === "orders" && <OrdersTab token={token} highlight={searchParams.get("order")} />}
        {tab === "history" && <HistoryTab token={token} highlight={searchParams.get("booking")} />}
        {tab === "recommendations" && <RecommendationsTab />}
      </div>
    </div>
  );
}

// ===================================================================
// History — service bookings and repair requests with a live status tracker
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
          text="Book racket stringing or send photos of a repair, and follow every step here — we'll notify you along the way."
          action={<Button to="/booking">Book a service</Button>}
        />
      </div>
    );
  }

  const active = bookings.filter((b) => !BOOKING_ENDED.includes(b.status));
  const past = bookings.filter((b) => BOOKING_ENDED.includes(b.status));
  const waitingForYou = active.filter((b) => b.status === "Quoted" && !b.quote?.expired).length;
  const refresh = () => setReload((n) => n + 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {waitingForYou > 0 && (
        <Callout tone="info" icon="tag" title={`${waitingForYou} repair price${waitingForYou > 1 ? "s" : ""} waiting for you`}>
          Accept a price to choose your drop-off time and pick-up day, and pay it online.
        </Callout>
      )}
      <section>
        <p style={{ ...eyebrowStyle, marginBottom: 10 }}>In progress ({active.length})</p>
        {active.length === 0 ? (
          <div style={{ ...cardStyle, padding: "1.25rem", color: T.muted, fontSize: 14 }}>
            Nothing in the workshop right now. <Link to="/booking" style={{ color: T.brand, fontWeight: 600 }}>Book a service</Link>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {active.map((b) => (
              <BookingCard key={b.code} booking={b} token={token} highlighted={b.code === highlight} onChange={refresh} />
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
      <style>{HISTORY_CSS}</style>
    </div>
  );
}

const STEP_TEXT = {
  "Awaiting review": "Photos sent",
  Quoted: "Price",
  Booked: "Booked",
  Received: "Dropped off",
  "In progress": "Being worked on",
  Ready: "Ready to collect",
  Collected: "Collected",
};

const fmtDay = (iso, opts = { weekday: "short", day: "numeric", month: "short" }) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", opts);

function BookingCard({ booking: b, token, highlighted, compact, onChange }) {
  const [open, setOpen] = useState(!compact);
  const [cancelling, setCancelling] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [showTicket, setShowTicket] = useState(false);
  const service = SERVICES.find((s) => s.id === b.service);
  const flow = b.isRepair ? REPAIR_FLOW : BOOKING_FLOW;
  const reached = Object.fromEntries(b.history.map((h) => [h.status, h.at]));
  const at = flow.indexOf(b.status);
  const stopped = ["Cancelled", "Not repairable", "Declined"].includes(b.status);
  const lastNote = [...b.history].reverse().find((h) => h.note && h.byRole !== "customer" && h.status !== "Quoted");
  const job = b.service === "stringing" ? [b.sport === "Tennis" ? "Tennis" : null, stringingSummary(b)].filter(Boolean).join(" · ") : b.issue;
  // A stringing drop-off that has passed is settled by the shop (no-show: labour kept, the rest refunded)
  const canCancel = ["Awaiting review", "Quoted", "Booked"].includes(b.status) && !(b.service === "stringing" && b.dropOffPassed);

  const canCollect = b.status === "Ready" && !(b.amountDue > 0);

  async function markCollected() {
    if (!window.confirm(`Have you collected your ${b.itemName || "item"} (${b.code})?

This marks the booking as collected.`)) return;
    setCollecting(true);
    try {
      await api.post(`/bookings/${encodeURIComponent(b.code)}/collected`, {}, { token });
      onChange?.();
    } catch (err) {
      window.alert(err.message);
    } finally {
      setCollecting(false);
    }
  }

  async function cancel() {
    const what = b.date ? `booking ${b.code} on ${fmtDay(b.date)} at ${b.time}` : `repair request ${b.code}`;
    const refund = b.paidOnline > 0 && b.paymentStatus === "Paid" ? `\n\nYour ${money(b.paidOnline)} payment will be refunded to ${paidWith(b)}.` : "";
    if (!window.confirm(`Cancel ${what}?${refund}`)) return;
    setCancelling(true);
    try {
      const res = await api.post(`/bookings/${encodeURIComponent(b.code)}/cancel`, {}, { token });
      if (res.refunded) window.alert(`Cancelled. ${money(b.paidOnline)} is on its way back to ${paidWith(b)}; it usually arrives within 5–10 working days.`);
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
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <BookingStatus status={b.status === "Quoted" && b.quote?.expired ? "Price expired" : b.status} />
              {hasTicket(b) && (
                <button
                  type="button"
                  className="pf-ticket-btn"
                  onClick={() => setShowTicket(true)}
                  aria-label={`Show the ticket for ${b.code}`}
                  title="Show and download your ticket"
                  style={ticketButton}
                >
                  <Icon name="ticket" size={16} />
                  Ticket
                </button>
              )}
            </span>
          </div>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: T.muted }}>
            <span style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: T.text }}>{b.code}</span> · {b.item || (service?.unit === "pair" ? "Shoes" : "Racket")}
            {job && ` · ${job}`}
          </p>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: T.muted, display: "flex", gap: 12, flexWrap: "wrap" }}>
            {b.date ? (
              <>
                <span>
                  Drop-off {fmtDay(b.date)}, {b.time}
                </span>
                {!b.pickupDate && !b.isRepair && <span>Pick-up when it&apos;s ready</span>}
                {b.pickupDate && <span>{b.pickupTime ? `Pick-up ${fmtDay(b.pickupDate)}, ${b.pickupTime}` : `Pick-up from ${fmtDay(b.pickupDate)}`}{b.priority ? " · same-day priority" : ""}</span>}
                {b.rackets > 1 && <span>{b.rackets} rackets</span>}
              </>
            ) : (
              <span>Sent {fmtShort(b.createdAt)}</span>
            )}
          </p>
        </div>
      </div>

      {b.status === "Awaiting review" && (
        <div style={{ marginTop: 12 }}>
          <Callout icon="hourglass" title="We're checking your photos">
            You'll get a notification with the price, usually within 1 working day. Don't bring your {b.itemName} in yet.
          </Callout>
        </div>
      )}

      {b.status === "Quoted" && <QuoteOffer booking={b} token={token} onChange={onChange} />}

      {b.status === "Not repairable" && (
        <div style={{ marginTop: 12 }}>
          <Callout tone="danger" icon="x" title="We can't repair this one">
            {b.history.at(-1)?.note || "After checking your photos, we're unable to repair it."} Nothing to pay.
          </Callout>
        </div>
      )}

      {b.status === "Ready" && (
        <div style={{ marginTop: 12 }}>
          <Callout tone="success" icon="check" title="Ready for collection">
            Collect it Mon – Sat, 11 AM – 7 PM with code <strong>{b.code}</strong>.{" "}
            {b.amountDue > 0 ? (
              <>
                Pay {money(b.amountDue)} at the counter{b.paidOnline > 0 && " (extra work)"}; we mark it as collected once it&apos;s paid.
              </>
            ) : (
              "Already paid online."
            )}
          </Callout>
          {canCollect && (
            <div className="pf-collect" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <Button icon="check" onClick={markCollected} disabled={collecting}>
                {collecting ? "Saving…" : "I've collected it"}
              </Button>
              <span style={{ fontSize: 13, color: T.muted }}>Got your {b.itemName || "item"} back? Let us know.</span>
            </div>
          )}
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
          {stopped ? (
            <p style={{ margin: "14px 0 0", fontSize: 13, color: b.status === "Declined" ? T.muted : T.danger }}>
              {b.status} {fmtDate(reached[b.status] || b.updatedAt)}
              {b.status === "Cancelled" && b.history.at(-1)?.note && b.history.at(-1).byRole !== "customer" && ` — “${b.history.at(-1).note}”`}
            </p>
          ) : (
            <ol className="pf-track" style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gridTemplateColumns: `repeat(${flow.length}, 1fr)` }}>
              {flow.map((s, i) => {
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
                    <span className="pf-track-label" style={{ display: "block", marginTop: 6, fontWeight: i === at ? 700 : 500, color: done ? T.ink : T.muted }}>
                      {STEP_TEXT[s]}
                    </span>
                    {reached[s] && (
                      <span className="pf-track-date" style={{ display: "block", fontSize: 11, color: T.faint, marginTop: 2 }}>
                        {fmtShort(reached[s])}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {b.isRepair && b.photos.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 14 }}>
              {b.photos.map((url, i) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" title="Open full size">
                  <img src={url} alt={`Your photo ${i + 1}`} style={{ width: 52, height: 52, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.line}`, display: "block" }} />
                </a>
              ))}
            </div>
          )}

          {lastNote && b.status !== "Not repairable" && (
            <p style={{ margin: "14px 0 0", fontSize: 13, color: T.text, background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 10, padding: "8px 12px" }}>
              <strong>Note from the shop:</strong> {lastNote.note}
            </p>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.line}` }}>
            <span style={{ fontSize: 13, color: T.muted }}>
              {b.paymentStatus === "Refunded" ? (
                <>
                  Refunded <strong style={{ color: T.ink }}>{money(b.refundAmount ?? b.paidOnline)}</strong> to {paidWith(b)}
                  {b.noShow && <> · missed drop-off, {money(Math.max(0, b.paidOnline - (b.refundAmount || 0)))} labour kept</>}
                </>
              ) : b.paidOnline > 0 ? (
                <>
                  Paid online <strong style={{ color: T.ink }}>{money(b.paidOnline)}</strong> · {paidWith(b)}
                  {b.amountDue > 0 && (
                    <>
                      {" "}
                      · <strong style={{ color: T.ink }}>{money(b.amountDue)}</strong> extra at the counter
                    </>
                  )}
                </>
              ) : b.paymentStatus === "Paid" ? (
                <>
                  Paid <strong style={{ color: T.ink }}>{money(b.total)}</strong>
                </>
              ) : stopped ? (
                "Nothing to pay"
              ) : b.status === "Awaiting review" ? (
                "Price: after we check the photos"
              ) : b.status === "Quoted" ? (
                "Pay online when you accept the price"
              ) : (
                <>
                  Pay at collection: <strong style={{ color: T.ink }}>{money(b.total)}</strong>
                  {b.extraCharge > 0 && ` (incl. ${money(b.extraCharge)} extra)`}
                </>
              )}
            </span>
            {canCancel && (
              <Button size="sm" variant="secondary" icon="x" disabled={cancelling} onClick={cancel}>
                {cancelling ? "Cancelling…" : b.status === "Booked" ? "Cancel booking" : "Cancel request"}
              </Button>
            )}
          </div>
        </>
      )}
      {showTicket && <TicketModal booking={b} onClose={() => setShowTicket(false)} />}
    </article>
  );
}

// The shop's price for a repair: accept it (then choose drop-off + pick-up) or decline it
function QuoteOffer({ booking: b, token, onChange }) {
  const [mode, setMode] = useState(null); // null | "accept" | "pay" | "decline"
  const [intent, setIntent] = useState(null); // the Stripe payment once the chosen time is checked
  const paymentsOff = usePaymentsEnabled() === false; // no Stripe keys: the price can't be paid yet
  const [schedule, setSchedule] = useState(EMPTY_SCHEDULE);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const q = b.quote;
  const fixedTime = fixedRepairTime(b.service); // shoes / badminton rackets: no pick-up date, we notify them
  const ready = scheduleReady(schedule);
  const toPay = Number(q?.amount || 0) + Number(b.addonsTotal || 0) + scheduleFee(schedule); // the price + new string / grip + the pick-up fee

  if (q?.expired) {
    return (
      <div style={{ marginTop: 12 }}>
        <Callout tone="warning" icon="clock" title="This price has expired">
          The price of {money(q.amount)} was valid for {QUOTE_VALID_DAYS} days. We'll send you a new one — or call the shop.
        </Callout>
      </div>
    );
  }

  // The server checks the price and the time slot, then the payment opens; it's booked once paid
  async function accept() {
    setError("");
    setSaving(true);
    try {
      setIntent(await startPayment({ purpose: "repair", code: b.code, ...scheduleFields(schedule) }, token));
      setMode("pay");
    } catch (err) {
      setError(err.message);
      if (err.status === 409) setSchedule((s) => ({ ...s, time: null }));
    }
    setSaving(false);
  }

  async function decline() {
    setError("");
    setSaving(true);
    try {
      await api.post(`/bookings/${encodeURIComponent(b.code)}/decline`, { reason: reason.trim() || undefined }, { token });
      onChange?.();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div style={{ marginTop: 14, border: `1.5px solid ${T.brand}`, borderRadius: 14, overflow: "hidden" }}>
      <div style={{ background: T.brandSoft, padding: "1rem 1.1rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p style={{ ...eyebrowStyle, color: T.brand, marginBottom: 4 }}>Price from the shop</p>
          <p style={{ margin: 0, fontSize: 24, fontWeight: 800, color: T.ink, letterSpacing: "-0.01em" }}>{money(Number(q.amount) + Number(b.addonsTotal || 0))}</p>
          {b.addonsTotal > 0 && (
            <p style={{ margin: "2px 0 0", fontSize: 12, color: T.muted }}>
              Repair {money(q.amount)}
              {b.stringType && ` + ${b.stringType} ${money(b.stringPrice)}`}
              {b.gripType && ` + ${b.gripType} ${money(b.gripPrice)}`}
            </p>
          )}
          <p style={{ margin: "2px 0 0", fontSize: 13, color: T.text }}>
            Takes {q.time} · paid online when you accept
          </p>
        </div>
        {mode === null && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="secondary" onClick={() => setMode("decline")}>
              Decline
            </Button>
            <Button icon="calendar" onClick={() => setMode("accept")} disabled={paymentsOff} title={paymentsOff ? "Online payment isn't set up yet" : undefined}>
              Accept & pick a date
            </Button>
          </div>
        )}
      </div>
      <div style={{ padding: "0.9rem 1.1rem", display: "flex", flexDirection: "column", gap: 12 }}>
        {q.note && (
          <p style={{ margin: 0, fontSize: 13, color: T.text }}>
            <strong>Note from the shop:</strong> {q.note}
          </p>
        )}
        <p style={{ margin: 0, fontSize: 12, color: T.muted }}>Valid until {fmtShort(q.expiresAt)}</p>
        {paymentsOff && (
          <Callout tone="warning" icon="alert">
            Online payment isn&apos;t set up yet, so this price can&apos;t be accepted right now. Please try again later or call the shop.
          </Callout>
        )}
        {error && <Callout tone="danger" icon="alert">{error}</Callout>}

        {mode === "accept" && (
          <>
            <SchedulePicker minDays={q.days || 0} pickup={!fixedTime} readyText={fixedTime} item={SERVICES.find((s) => s.id === b.service)?.unit === "pair" ? "shoes" : undefined} value={schedule} onChange={setSchedule} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button variant="secondary" onClick={() => setMode(null)}>
                Back
              </Button>
              <Button iconRight="arrowRight" disabled={!ready || saving} onClick={accept}>
                {saving ? "Checking…" : ready ? `Accept & pay ${money(toPay)}` : fixedTime ? "Choose a drop-off time" : "Choose drop-off and pick-up"}
              </Button>
            </div>
          </>
        )}

        {mode === "pay" && intent && (
          <>
            <p style={{ margin: 0, fontSize: 14, color: T.text }}>
              Drop-off <strong>{fmtDay(isoDay(schedule.date))}</strong> at <strong>{schedule.time}</strong> ·{" "}
              {schedule.pickup ? (
                <>
                  pick-up <strong>{fmtDay(isoDay(schedule.pickup))}</strong> at <strong>{schedule.pickupTime}</strong>
                </>
              ) : (
                "pick-up when it's ready (we'll tell you)"
              )}
            </p>
            <StripePayment
              intent={intent}
              onPaid={() => onChange?.()}
              onBack={() => {
                setIntent(null);
                setMode("accept");
              }}
              backLabel="Change dates"
            />
          </>
        )}

        {mode === "decline" && (
          <>
            <Field
              multiline
              rows={2}
              label={
                <>
                  Tell us why <span style={{ color: T.faint, fontWeight: 400 }}>(optional)</span>
                </>
              }
              placeholder="e.g. Too expensive for me right now."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <Button variant="secondary" onClick={() => setMode(null)}>
                Back
              </Button>
              <Button variant="danger" icon="x" disabled={saving} onClick={decline}>
                {saving ? "Sending…" : "Decline price"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function fmtShort(d) {
  return new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// The ticket button on a booking card (opens <TicketModal>)
const ticketButton = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  padding: "4px 10px",
  borderRadius: 999,
  border: `1.5px solid ${T.brand}`,
  background: T.brandSoft,
  color: T.brand,
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
};

const toggleLink = { marginTop: 10, padding: 0, border: "none", background: "none", color: T.brand, fontSize: 13, fontWeight: 600, cursor: "pointer" };

const HISTORY_CSS = `
  .pf-ticket-btn { transition: background .12s ease, color .12s ease; }
  .pf-ticket-btn:hover { background: ${T.brand} !important; color: #fff !important; }
  .pf-ticket-btn:focus-visible { outline: 2px solid ${T.brand}; outline-offset: 2px; }
  @media (max-width: 560px) {
    .pf-track-label { font-size: 10px !important; }
    .pf-track-date { display: none !important; }
  }
`;

// ===================================================================
// Orders
// ===================================================================

function OrdersTab({ token, highlight }) {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/orders/mine", { token })
      .then((d) => !cancelled && setOrders(d.orders))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  // Opened from a notification (?tab=orders&order=ORD-…): scroll to that order
  useEffect(() => {
    if (!orders || !highlight) return;
    document.getElementById(`order-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [orders, highlight]);

  if (error) return <Callout tone="danger" icon="alert">{error}</Callout>;
  if (!orders) return <p style={{ color: T.muted }}>Loading your orders…</p>;
  if (orders.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState icon="package" title="No orders yet" text="When you buy something, it shows up here with its status." action={<Button to="/products">Browse the shop</Button>} />
      </div>
    );
  }

  const toReview = orders.filter((o) => o.status === "Completed").flatMap((o) => o.items.filter((i) => !i.review)).length;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {toReview > 0 && (
        <Callout tone="info" icon="star" title={`${toReview} product${toReview === 1 ? "" : "s"} to review`}>
          Review what you bought to earn points: text +{REVIEW_POINTS.text}, {MIN_REVIEW_PHOTOS}+ photos +{REVIEW_POINTS.photos}, a video +{REVIEW_POINTS.video} (up to {MAX_REVIEW_POINTS} each). 1 point = RM 0.10 off your next order.
        </Callout>
      )}
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} token={token} highlighted={o.id === highlight} onChange={() => setReload((n) => n + 1)} />
      ))}
    </div>
  );
}

// Which review parts weren't included, from the points a review earned: "2+ photos and a video"
function missingForFullPoints(earned) {
  const combos = [];
  for (const text of [0, 1]) for (const photos of [0, 1]) for (const video of [0, 1]) combos.push({ text, photos, video });
  const got = combos.find((c) => c.text * REVIEW_POINTS.text + c.photos * REVIEW_POINTS.photos + c.video * REVIEW_POINTS.video === earned) ?? {};
  const missing = [!got.text && "text", !got.photos && `${MIN_REVIEW_PHOTOS}+ photos`, !got.video && "a video"].filter(Boolean);
  return missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0];
}

function OrderCard({ order: o, token, highlighted, onChange }) {
  const flow = ORDER_FLOWS[o.delivery];
  const step = flow.indexOf(o.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [reviewing, setReviewing] = useState(null); // the item being reviewed
  const [earned, setEarned] = useState(null); // { earned, points } after a review
  const canReceive = o.status === "Shipped" || o.status === "Ready for pickup";

  async function received() {
    const what = o.status === "Shipped" ? "arrived" : "been collected";
    if (!window.confirm(`Has order ${o.id} ${what}?\n\nAfter confirming you can review each product and earn points.`)) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/orders/${encodeURIComponent(o.id)}/received`, {}, { token });
      onChange();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function copyTracking() {
    try {
      await navigator.clipboard.writeText(o.trackingNo);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the number is on screen to copy by hand
    }
  }

  return (
    <article
      id={`order-${o.id}`}
      style={{ ...cardStyle, padding: "1.25rem", boxShadow: highlighted ? `0 0 0 3px ${T.brandRing}` : cardStyle.boxShadow, borderColor: highlighted ? T.brand : undefined }}
    >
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

      {/* Tracking, given when the shop ships it */}
      {o.courier && o.trackingNo && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            background: T.brandSoft,
            border: "1px solid #D5E0E5",
            borderRadius: 12,
            padding: "10px 14px",
            marginBottom: "1rem",
          }}
        >
          <Icon name="truck" size={22} style={{ color: T.brand }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 12, color: T.muted }}>
              {o.courier} · shipped {o.shippedAt ? fmtDate(o.shippedAt) : ""}
            </p>
            <p style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", letterSpacing: "0.04em", wordBreak: "break-all" }}>
              {o.trackingNo}
            </p>
          </div>
          <Button size="sm" variant="secondary" icon={copied ? "check" : "copy"} onClick={copyTracking}>
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}

      <div style={{ borderTop: `1px solid ${T.line}`, paddingTop: 10 }}>
        {o.items.map((i) => (
          <div key={i.sku + (i.variant || "")} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "6px 0", fontSize: 14, flexWrap: "wrap" }}>
            <span style={{ color: T.text, flex: 1, minWidth: 160 }}>
              {i.name}
              {i.variant && <span style={{ color: T.muted }}> · {i.variant}</span>}
              <span style={{ color: T.muted }}> × {i.qty}</span>
            </span>
            {o.status === "Completed" &&
              (i.review ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted }}>
                  <Stars value={i.review.rating} size={13} /> Reviewed{i.review.points > 0 && ` · +${i.review.points} pts`}
                </span>
              ) : (
                <Button size="sm" variant="secondary" icon="star" onClick={() => setReviewing(i)}>
                  Review · up to +{MAX_REVIEW_POINTS}
                </Button>
              ))}
            <span style={{ fontVariantNumeric: "tabular-nums", minWidth: 80, textAlign: "right" }}>{money(i.price * i.qty)}</span>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", borderTop: `1px dashed ${T.lineStrong}`, marginTop: 8, paddingTop: 10, fontSize: 13, color: T.muted }}>
        <span>{o.delivery === "Pickup" ? "Collect from VSE Sport Centre, Parit Raja" : `Deliver to ${o.address}`}</span>
        <span style={{ textAlign: "right" }}>
          {o.payment === "Refunded" ? `Refunded to ${paidWith(o)} · ` : `Paid with ${paidWith(o)} · `}
          <strong style={{ color: T.ink, fontSize: 15 }}>{money(o.total)}</strong> <span>(incl. {money(o.sst)} SST)</span>
          {o.pointsUsed > 0 && (
            <span style={{ display: "block", marginTop: 2 }}>
              {o.pointsUsed} points used · −{money(o.pointsDiscount)}
              {o.payment === "Refunded" && " (given back)"}
            </span>
          )}
        </span>
      </div>

      {/* What the customer can do next */}
      {(canReceive || error) && (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
          {error && <span style={{ fontSize: 13, color: T.danger, flex: 1 }}>{error}</span>}
          {canReceive && (
            <Button icon="check" disabled={busy} onClick={received}>
              {busy ? "Saving…" : "Order received"}
            </Button>
          )}
        </div>
      )}

      {reviewing && (
        <ReviewForm
          orderNo={o.id}
          item={reviewing}
          onClose={() => setReviewing(null)}
          onDone={(r) => {
            setReviewing(null);
            setEarned(r);
          }}
        />
      )}
      {earned && (
        <PointsEarnedPopup
          earned={earned.earned}
          points={earned.points}
          title={earned.earned > 0 ? "Thanks for your review!" : "Review posted"}
          text={
            earned.earned >= MAX_REVIEW_POINTS
              ? "Text, photos and a video: you earned the full points."
              : earned.earned > 0
                ? `Next time add ${missingForFullPoints(earned.earned)} to earn all ${MAX_REVIEW_POINTS} points.`
                : `Add text, photos or a video next time to earn up to ${MAX_REVIEW_POINTS} points.`
          }
          onClose={() => {
            setEarned(null);
            onChange();
          }}
        />
      )}
    </article>
  );
}


// ===================================================================
// Recommendations (saved in this browser; moves to the database in step 3)
// ===================================================================

function RecommendationsTab() {
  const [recs, setRecs] = useState(loadSavedRecommendations);
  const [removing, setRemoving] = useState(null); // the entry waiting for "Delete?" confirmation
  const { products } = useCatalog();
  if (recs.length === 0) {
    return (
      <div style={cardStyle}>
        <EmptyState icon="sparkles" title="No recommendations yet" text="Take the racket quiz to get a personalised racket, string and tension." action={<Button to="/recommendation">Take the quiz</Button>} />
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {recs.map((r) => (
        <SavedRecommendation key={r.id} rec={r} products={products} onRename={(name) => setRecs(renameRecommendation(r.id, name))} onDelete={() => setRemoving(r)} />
      ))}
      <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>
        Saved on this device. Open one to see the result and the rackets in the shop today; name them to keep results for other people.{" "}
        <Link to="/recommendation" style={{ color: T.brand, fontWeight: 600 }}>Take the quiz again</Link>
      </p>
      {removing && (
        <Modal onClose={() => setRemoving(null)} maxWidth={420}>
          <h3 style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 700, color: T.ink }}>Delete this result?</h3>
          <p style={{ margin: "0 0 1.25rem", fontSize: 14, color: T.muted }}>
            {removing.name ? `${removing.name}'s` : "The"} {removing.racket} match from {removing.date} will be removed from this device. This can&apos;t be undone.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                setRecs(deleteRecommendation(removing.id));
                setRemoving(null);
              }}
            >
              Delete
            </Button>
          </div>
        </Modal>
      )}
      <style>{`.pf-rec-card { transition: border-color 0.15s ease, box-shadow 0.15s ease; }
.pf-rec-card:hover { border-color: ${T.lineStrong} !important; box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08) !important; }
.pf-rec-open:focus-visible { outline: 3px solid ${T.brandRing}; outline-offset: 2px; border-radius: 10px; }
.pf-rec-open:hover .pf-rec-title { color: ${T.brand} !important; }`}</style>
    </div>
  );
}

// One saved quiz. Every entry opens (/recommendation?saved=ID): with its answers it shows the full result again,
// older ones show their summary + the shop's rackets for that balance. It can be named ("for Ali") and deleted.
function SavedRecommendation({ rec: r, products, onRename, onDelete }) {
  const product = products.find((p) => (r.sku ? p.sku === r.sku : p.name === r.racket));
  const full = savedQuiz(r.id) !== null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(r.name || "");
  const body = (
    <>
      <div style={{ width: 56, height: 56, borderRadius: 12, overflow: "hidden", flexShrink: 0, background: T.subtle, border: `1px solid ${T.line}` }}>
        {product ? (
          <ProductImage product={product} size="sm" />
        ) : (
          <span style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: T.brand }}>
            <Icon name="racket" size={24} />
          </span>
        )}
      </div>
      <div style={{ flex: 1, minWidth: 180 }}>
        {r.name && (
          <p style={{ margin: "0 0 2px", display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: T.brand, background: T.brandSoft, padding: "2px 8px", borderRadius: 999 }}>
            <Icon name="user" size={12} /> For {r.name}
          </p>
        )}
        <p className="pf-rec-title" style={{ margin: 0, fontSize: 15, fontWeight: 700, color: T.ink }}>{r.racket}</p>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: T.muted }}>
          {r.skill} · {r.style} · plays {r.freq?.toLowerCase()}
        </p>
        {product && (
          <p style={{ margin: "4px 0 0", fontSize: 13, color: T.text }}>
            {money(finalPrice(product))} in the shop
            {!product.variants?.some((v) => v.stock > 0) && <span style={{ color: T.muted }}> · out of stock</span>}
          </p>
        )}
      </div>
      <div style={{ textAlign: "right", fontSize: 13, color: T.text }}>
        <div>
          {r.balance} · {r.tension}
          {r.match != null && <strong style={{ color: T.brand }}> · {r.match}% match</strong>}
        </div>
        <div style={{ color: T.faint, fontSize: 12 }}>{r.date}</div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 13, fontWeight: 600, color: T.brand }}>
          {full ? "See result & rackets" : "See summary & rackets"} <Icon name="chevronRight" size={15} />
        </span>
      </div>
    </>
  );
  return (
    <div className="pf-rec-card" style={{ ...cardStyle, padding: "0.9rem 1.1rem" }}>
      <Link
        to={`/recommendation?saved=${encodeURIComponent(r.id)}`}
        className="pf-rec-open"
        style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", textDecoration: "none", color: "inherit" }}
        aria-label={`Open ${r.name ? `${r.name}'s ` : ""}result: ${r.racket}, ${r.date}`}
      >
        {body}
      </Link>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.line}` }}>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRename(draft);
              setEditing(false);
            }}
            style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1 }}
          >
            <Field aria-label="Who is this result for?" icon="user" value={draft} maxLength={MAX_REC_NAME} autoFocus placeholder="e.g. Me, Ali" onChange={(e) => setDraft(e.target.value)} style={{ flex: "1 1 200px", maxWidth: 300 }} />
            <Button type="submit" size="sm">
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              icon="pencil"
              onClick={() => {
                setDraft(r.name || "");
                setEditing(true);
              }}
            >
              {r.name ? "Rename" : "Add a name"}
            </Button>
            <Button variant="ghost" size="sm" icon="trash" onClick={onDelete} style={{ color: T.danger }}>
              Delete
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

// ===================================================================
// Account details & password
// ===================================================================

function DetailsTab() {
  const { user, token, setUser } = useAuth();
  const [form, setForm] = useState({ name: user.name, phone: user.phone || "" });
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="pf-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", gap: "1.25rem", alignItems: "start" }}>
      <form onSubmit={saveDetails} style={{ ...cardStyle, padding: "1.5rem", display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={eyebrowStyle}>Your details</p>
        {msg && <Callout tone={msg.tone} icon={msg.tone === "success" ? "check" : "alert"}>{msg.text}</Callout>}
        <Field label="Full name" icon="user" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label="Email" icon="mail" value={user.email} disabled hint="Contact the shop to change your email." />
        <Field label="Phone number" icon="phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Button type="submit" icon="check" disabled={saving}>
          {saving ? "Saving…" : "Save details"}
        </Button>
      </form>

      <div style={{ ...cardStyle, padding: "1.5rem" }}>
        <ChangePasswordForm token={token} title={<p style={{ ...eyebrowStyle, margin: 0 }}>Change password</p>} />
      </div>

      <AddressBook />

      <style>{`@media (max-width: 760px) { .pf-grid { grid-template-columns: 1fr !important; } }
@media (max-width: 420px) { .pf-address-row { grid-template-columns: 1fr !important; } }
.pf-address-card { transition: border-color 0.15s ease, box-shadow 0.15s ease; }
.pf-address-card:hover { border-color: ${T.lineStrong} !important; }`}</style>
    </div>
  );
}

// ===================================================================
// Address book: several delivery addresses (up to MAX_ADDRESSES), one default. The default is what
// checkout fills in first; the others can be picked there too.
// ===================================================================

function AddressBook() {
  const { user, token, setUser } = useAuth();
  const [addresses, setAddresses] = useState(null); // null while loading
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(null); // null, "new" or an address
  const [removing, setRemoving] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api
      .get("/addresses", { token })
      .then((d) => setAddresses(d.addresses))
      .catch((err) => setLoadError(err.message));
  }, [token]);

  // Every address route answers with the whole list and the default address line
  function apply(d, text) {
    setAddresses(d.addresses);
    if (d.address !== user.address) setUser({ ...user, address: d.address });
    setMsg(text ? { tone: "success", text } : null);
  }

  async function makeDefault(a) {
    setBusyId(a.id);
    try {
      apply(await api.post(`/addresses/${a.id}/default`, {}, { token }), `“${a.label}” is now your default address.`);
    } catch (err) {
      setMsg({ tone: "danger", text: err.message });
    }
    setBusyId(null);
  }

  async function remove(a) {
    setBusyId(a.id);
    try {
      apply(await api.del(`/addresses/${a.id}`, { token }), `“${a.label}” was removed.`);
      setRemoving(null);
    } catch (err) {
      setMsg({ tone: "danger", text: err.message });
    }
    setBusyId(null);
  }

  const full = addresses && addresses.length >= MAX_ADDRESSES;
  // Saved before the address book existed, as one line: offer to enter it again in parts
  const oldAddress = addresses && addresses.length === 0 && user.address ? user.address : null;

  return (
    <section style={{ ...cardStyle, padding: "1.5rem", gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p style={eyebrowStyle}>Delivery addresses</p>
          <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>
            Save up to {MAX_ADDRESSES} addresses, like home and office. Your default is filled in at checkout, and you can pick another there.
          </p>
        </div>
        <Button size="sm" icon="plus" disabled={!addresses || full} onClick={() => setEditing("new")} title={full ? `You can save up to ${MAX_ADDRESSES} addresses` : undefined}>
          Add address
        </Button>
      </div>

      {msg && <Callout tone={msg.tone} icon={msg.tone === "success" ? "check" : "alert"}>{msg.text}</Callout>}
      {loadError && <Callout tone="danger" icon="alert">{loadError}</Callout>}
      {oldAddress && (
        <Callout tone="info" icon="info">
          Your saved address is “{oldAddress}”. Add it again with <strong>Add address</strong>, one part at a time, so it is complete.
        </Callout>
      )}

      {addresses === null && !loadError && <p style={{ color: T.muted, fontSize: 14, margin: 0 }}>Loading your addresses…</p>}
      {addresses?.length === 0 && !oldAddress && (
        <EmptyState icon="pin" title="No addresses yet" text="Add your delivery address so checkout is quicker." />
      )}
      {addresses?.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {addresses.map((a) => (
            <AddressCard
              key={a.id}
              address={a}
              busy={busyId === a.id}
              onEdit={() => setEditing(a)}
              onDefault={() => makeDefault(a)}
              onRemove={() => setRemoving(a)}
            />
          ))}
        </div>
      )}
      {full && <p style={{ fontSize: 12, color: T.muted, margin: 0 }}>You have saved {MAX_ADDRESSES} addresses, the most allowed. Remove one to add another.</p>}

      {editing && (
        <AddressForm
          address={editing === "new" ? null : editing}
          first={addresses?.length === 0}
          prefill={editing === "new" ? oldAddress : null}
          onClose={() => setEditing(null)}
          onSaved={(d, text) => {
            apply(d, text);
            setEditing(null);
          }}
        />
      )}

      {removing && (
        <Modal onClose={() => busyId === null && setRemoving(null)} maxWidth={420}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: T.ink, margin: "0 0 8px" }}>Remove “{removing.label}”?</h2>
          <p style={{ fontSize: 14, color: T.muted, margin: "0 0 6px", lineHeight: 1.5 }}>{removing.full}</p>
          {removing.isDefault && addresses.length > 1 && (
            <p style={{ fontSize: 13, color: T.muted, margin: "0 0 6px" }}>This is your default. Your next saved address will become the default.</p>
          )}
          <p style={{ fontSize: 13, color: T.muted, margin: "0 0 1.25rem" }}>Orders already sent to this address are not affected.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <Button variant="secondary" onClick={() => setRemoving(null)} disabled={busyId !== null} style={{ flex: 1 }}>
              Keep it
            </Button>
            <Button variant="danger" icon="trash" onClick={() => remove(removing)} disabled={busyId !== null} style={{ flex: 1 }}>
              {busyId !== null ? "Removing…" : "Remove"}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function AddressCard({ address: a, busy, onEdit, onDefault, onRemove }) {
  return (
    <div
      className="pf-address-card"
      style={{
        border: `1.5px solid ${a.isDefault ? T.brand : T.line}`,
        borderRadius: 14,
        padding: "14px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        background: T.surface,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Icon name="pin" size={16} style={{ color: T.brand }} />
        <strong style={{ fontSize: 15, color: T.ink }}>{a.label}</strong>
        {a.isDefault && <Badge tone="brand" icon="check">Default</Badge>}
      </div>
      <p style={{ margin: 0, fontSize: 14, color: T.text, lineHeight: 1.55, flex: 1 }}>
        {a.line1}
        {a.line2 && <><br />{a.line2}</>}
        <br />
        {a.postcode} {a.city}, {a.state}
        <br />
        {a.country}
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <Button size="sm" variant="secondary" icon="pencil" onClick={onEdit} disabled={busy}>
          Edit
        </Button>
        {!a.isDefault && (
          <Button size="sm" variant="ghost" icon="check" onClick={onDefault} disabled={busy}>
            Make default
          </Button>
        )}
        <Button size="sm" variant="ghost" icon="trash" onClick={onRemove} disabled={busy} aria-label={`Remove ${a.label}`} title="Remove" style={{ marginLeft: "auto", color: T.danger }} />
      </div>
    </div>
  );
}

// Add or edit one address, part by part (numbered steps)
function AddressForm({ address, first, prefill, onClose, onSaved }) {
  const { token } = useAuth();
  const [addr, setAddr] = useState(() => ({
    label: address?.label ?? (first ? "Home" : ""),
    line1: address?.line1 ?? "",
    line2: address?.line2 ?? "",
    postcode: address?.postcode ?? "",
    city: address?.city ?? "",
    state: address?.state ?? "",
    country: address?.country ?? DEFAULT_COUNTRY,
    isDefault: address?.isDefault ?? first,
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const setPart = (key) => (e) => setAddr({ ...addr, [key]: key === "postcode" ? e.target.value.toUpperCase() : e.target.value });
  const inMalaysia = addr.country.trim().toLowerCase() === DEFAULT_COUNTRY.toLowerCase();
  const preview = addr.line1.trim() ? formatAddress(addr) : "";
  const customLabel = !ADDRESS_LABELS.includes(addr.label);

  async function save(e) {
    e.preventDefault();
    setError("");
    if (!addr.label.trim()) return setError("Give this address a name, e.g. Home or Office.");
    if (!addr.line1.trim() || !addr.postcode.trim() || !addr.city.trim() || !addr.state.trim() || !addr.country.trim()) {
      return setError("Please fill in every step except the area, which is optional.");
    }
    if (!postcodeOk(addr.postcode, addr.country)) return setError(inMalaysia ? "A Malaysian postcode has 5 digits, e.g. 86400." : "Enter a valid postcode.");
    setSaving(true);
    try {
      const d = address ? await api.put(`/addresses/${address.id}`, addr, { token }) : await api.post("/addresses", addr, { token });
      onSaved(d, address ? `“${addr.label.trim()}” was updated.` : `“${addr.label.trim()}” was added to your addresses.`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Modal onClose={() => !saving && onClose()} maxWidth={560}>
      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ paddingRight: 36 }}>
          <h2 style={{ fontSize: 19, fontWeight: 700, color: T.ink, margin: 0 }}>{address ? "Edit address" : "Add a delivery address"}</h2>
          <p style={{ fontSize: 13, color: T.muted, margin: "4px 0 0" }}>Fill it in step by step so your parcel reaches you.</p>
        </div>
        {prefill && (
          <Callout tone="info" icon="info">
            Your old saved address: “{prefill}”
          </Callout>
        )}
        {error && <Callout tone="danger" icon="alert">{error}</Callout>}

        <div>
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: T.ink, marginBottom: 8 }}>
            <AddressStep n={1}>Name this address</AddressStep>
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {ADDRESS_LABELS.map((l) => (
              <Chip key={l} selected={addr.label === l} onClick={() => setAddr({ ...addr, label: l })}>
                {l}
              </Chip>
            ))}
            <Chip selected={customLabel} onClick={() => !customLabel && setAddr({ ...addr, label: "" })}>
              Other
            </Chip>
          </div>
          {customLabel && (
            <Field
              placeholder="e.g. Hostel, Mum's house"
              maxLength={40}
              value={addr.label}
              onChange={(e) => setAddr({ ...addr, label: e.target.value })}
              style={{ marginTop: 10 }}
              aria-label="Address name"
            />
          )}
        </div>
        <Field
          label={<AddressStep n={2}>House / unit number and street</AddressStep>}
          placeholder="e.g. No. 48, Jalan SR 1/1C"
          autoComplete="address-line1"
          value={addr.line1}
          onChange={setPart("line1")}
        />
        <Field
          label={<AddressStep n={3} optional>Area, taman or building</AddressStep>}
          placeholder="e.g. Taman Saujana Rawang"
          autoComplete="address-line2"
          value={addr.line2}
          onChange={setPart("line2")}
        />
        <div className="pf-address-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.8fr) minmax(0, 1.2fr)", gap: 12 }}>
          <Field
            label={<AddressStep n={4}>Postcode</AddressStep>}
            placeholder={inMalaysia ? "e.g. 48000" : "Postcode"}
            autoComplete="postal-code"
            inputMode={inMalaysia ? "numeric" : "text"}
            maxLength={inMalaysia ? 5 : 10}
            hint={inMalaysia ? "5 digits" : undefined}
            value={addr.postcode}
            onChange={setPart("postcode")}
          />
          <Field label={<AddressStep n={5}>City / town</AddressStep>} placeholder="e.g. Rawang" autoComplete="address-level2" value={addr.city} onChange={setPart("city")} />
        </div>
        <div className="pf-address-row" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <Field
            label={<AddressStep n={6}>State</AddressStep>}
            placeholder={inMalaysia ? "Choose or type" : "State / region"}
            autoComplete="address-level1"
            list={inMalaysia ? "pf-states" : undefined}
            value={addr.state}
            onChange={setPart("state")}
          />
          <Field label={<AddressStep n={7}>Country</AddressStep>} autoComplete="country-name" value={addr.country} onChange={setPart("country")} />
        </div>
        <datalist id="pf-states">
          {MALAYSIA_STATES.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        {preview && (
          <div style={{ background: T.subtle, border: `1px solid ${T.line}`, borderRadius: 12, padding: "10px 14px", fontSize: 13, color: T.text, lineHeight: 1.5 }}>
            <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: T.muted, marginBottom: 2 }}>Shown at checkout as</span>
            {preview}
          </div>
        )}

        {!(address?.isDefault || first) && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: T.text, cursor: "pointer" }}>
            <input type="checkbox" checked={addr.isDefault} onChange={(e) => setAddr({ ...addr, isDefault: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.brand }} />
            Make this my default address
          </label>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" onClick={onClose} disabled={saving} style={{ flex: 1 }}>
            Cancel
          </Button>
          <Button type="submit" icon="check" disabled={saving} style={{ flex: 1 }}>
            {saving ? "Saving…" : address ? "Save changes" : "Save address"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// A numbered label for one part of the address
function AddressStep({ n, optional, children }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span
        aria-hidden="true"
        style={{ width: 20, height: 20, borderRadius: "50%", background: T.brandSoft, color: T.brand, fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
      >
        {n}
      </span>
      {children}
      {optional && <span style={{ fontWeight: 400, color: T.muted }}>(optional)</span>}
    </span>
  );
}
