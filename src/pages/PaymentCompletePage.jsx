// Where Stripe sends the customer back after a payment that needed the bank's own page (FPX online banking…):
// /payment-complete?payment_intent=pi_…&redirect_status=succeeded|failed. The address is cleaned at once, then
// the server checks the payment with Stripe and writes the order or booking (POST /api/payments/complete).
import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { T, cardStyle } from "../theme";
import { Button, Callout, IconBadge } from "../components/ui";
import { TicketModal } from "../components/BookingTicket";
import { useAuth } from "../auth/AuthContext";
import { completePayment } from "../payments/stripeClient";
import { paidWith } from "../payments/paymentText";
import { money, saveCheckout } from "../shop/ShopContext";

export default function PaymentCompletePage() {
  const { user, token, status } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  // Read once, then take Stripe's parameters out of the address bar
  const [intentId] = useState(() => searchParams.get("payment_intent"));
  const [failed] = useState(() => searchParams.get("redirect_status") === "failed");
  const [showTicket, setShowTicket] = useState(false);
  const [state, setState] = useState(() => (!intentId || failed ? { phase: "failed" } : { phase: "checking" }));

  useEffect(() => {
    if (searchParams.size) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!intentId || failed || status !== "ready" || !token) return;
    let live = true;
    completePayment(intentId, token)
      .then((result) => {
        if (result.status === "completed" && result.purpose === "order") saveCheckout(null); // the /checkout page is done
        if (live) setState({ phase: result.status === "processing" ? "processing" : "done", result });
      })
      .catch((err) => live && setState({ phase: "error", message: err.message }));
    return () => {
      live = false;
    };
  }, [intentId, failed, status, token]);

  if (status === "checking") return <p style={{ maxWidth: 1100, margin: "3rem auto", padding: "0 1.5rem", color: T.muted }}>Loading…</p>;
  if (!user) return <Navigate to="/account" replace />;

  const r = state.result;
  return (
    <div style={{ maxWidth: 520, margin: "0 auto", padding: "3rem 1.5rem" }}>
      <div style={{ ...cardStyle, padding: "2rem 1.75rem", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        {state.phase === "checking" && (
          <>
            <IconBadge icon="refresh" size={56} />
            <h1 style={titleStyle}>Confirming your payment…</h1>
            <p style={textStyle}>This only takes a moment.</p>
          </>
        )}

        {state.phase === "processing" && (
          <>
            <IconBadge icon="clock" size={56} tone="info" />
            <h1 style={titleStyle}>Your bank is still confirming</h1>
            <p style={textStyle}>We&apos;ll finish it as soon as the payment is confirmed. Check My account in a few minutes.</p>
            <Button to="/profile?tab=orders" variant="secondary">
              Go to My account
            </Button>
          </>
        )}

        {state.phase === "done" && r.purpose === "order" && r.order && (
          <>
            <IconBadge icon="check" size={56} tone="success" />
            <h1 style={titleStyle}>Order placed</h1>
            <p style={textStyle}>
              Order <strong style={{ color: T.ink }}>{r.order.id}</strong> · {money(Number(r.order.total))} paid with {paidWith(r.order)}.
            </p>
            <Button to="/profile?tab=orders">Follow your order</Button>
          </>
        )}

        {state.phase === "done" && r.purpose !== "order" && r.booking && (
          <>
            <IconBadge icon="check" size={56} tone="success" />
            <h1 style={titleStyle}>Booking confirmed</h1>
            <p style={textStyle}>
              {r.booking.serviceLabel} · code <strong style={{ color: T.ink }}>{r.booking.code}</strong> · {money(r.booking.paidOnline)} paid with {paidWith(r.booking)}.
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
              <Button icon="ticket" onClick={() => setShowTicket(true)}>
                View &amp; download ticket
              </Button>
              <Button variant="secondary" to={`/profile?tab=history&booking=${r.booking.code}`}>
                Track this booking
              </Button>
            </div>
            {showTicket && <TicketModal booking={r.booking} onClose={() => setShowTicket(false)} />}
          </>
        )}

        {(state.phase === "failed" || state.phase === "error") && (
          <>
            <IconBadge icon="alert" size={56} tone="danger" />
            <h1 style={titleStyle}>{state.phase === "failed" ? "The payment didn't go through" : "We couldn't finish this"}</h1>
            <div style={{ width: "100%", textAlign: "left" }}>
              <Callout tone={state.phase === "failed" ? "warning" : "danger"} icon="alert">
                {state.phase === "failed" ? "Nothing was charged. You can try again with another bank or a card." : state.message}
              </Callout>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <Button to="/products" variant="secondary">
                Back to the shop
              </Button>
              <Button to="/booking" variant="secondary">
                Book a service
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const titleStyle = { fontSize: 22, fontWeight: 700, color: T.ink, margin: "4px 0 0" };
const textStyle = { fontSize: 14, color: T.muted, margin: 0, lineHeight: 1.6 };
