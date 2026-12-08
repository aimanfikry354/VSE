// The payment step: Stripe's Payment Element (card, and FPX online banking when the Stripe account offers it)
// inside the site's own card, with a "Pay RM …" button. The caller starts the payment first with
// startPayment() and passes the result as `intent`. After Stripe confirms it, the server writes the order or
// booking (completePayment) and `onPaid(result)` gets { purpose, order | booking }.
// Payments that need the bank's own page leave the site and come back to /payment-complete.
import { useEffect, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { T } from "../theme";
import Icon from "../components/Icon";
import { Button, Callout } from "../components/ui";
import { useAuth } from "../auth/AuthContext";
import { money } from "../shop/ShopContext";
import { RETURN_PATH, completePayment, getStripe, paymentConfig, stripeAppearance } from "./stripeClient";
import { useThemeMode } from "../themeMode";

// intent: { clientSecret, amount }; onBack: leave the payment step (e.g. to change the order)
export default function StripePayment({ intent, onPaid, onBack, backLabel = "Back" }) {
  const [testMode, setTestMode] = useState(false);
  const [mode] = useThemeMode();
  useEffect(() => {
    let live = true;
    paymentConfig()
      .then((c) => live && setTestMode(Boolean(c.publishableKey?.startsWith("pk_test_"))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <Elements stripe={getStripe()} options={{ clientSecret: intent.clientSecret, appearance: stripeAppearance(mode), loader: "auto" }}>
      <PayForm amount={intent.amount} testMode={testMode} onPaid={onPaid} onBack={onBack} backLabel={backLabel} />
    </Elements>
  );
}

function PayForm({ amount, testMode, onPaid, onBack, backLabel }) {
  const stripe = useStripe();
  const elements = useElements();
  const { token } = useAuth();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [refunded, setRefunded] = useState(false); // paid, but couldn't be fulfilled and was refunded

  async function pay(e) {
    e.preventDefault();
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setError("");
    const { error: payError, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}${RETURN_PATH}` },
      redirect: "if_required",
    });
    if (payError) {
      // Card declined, wrong details, bank page closed…: nothing was charged, they can try again
      setError(payError.message || "The payment didn't go through. Please try again.");
      setBusy(false);
      return;
    }
    try {
      const result = await completePayment(paymentIntent.id, token);
      if (result.status === "processing") {
        setProcessing(true);
        setBusy(false);
        return;
      }
      onPaid(result);
    } catch (err) {
      setError(err.message);
      if (err.status === 409) setRefunded(true);
      setBusy(false);
    }
  }

  if (processing) {
    return (
      <Callout tone="info" icon="clock" title="Your bank is still confirming the payment">
        This can take a minute. We&apos;ll finish your order or booking as soon as it&apos;s confirmed — check My account shortly.
      </Callout>
    );
  }

  return (
    <form onSubmit={pay} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && (
        <Callout tone="danger" icon="alert" title={refunded ? "We couldn't complete this" : undefined}>
          {error}
        </Callout>
      )}
      {testMode && !refunded && (
        <Callout tone="info" icon="info" title="Test payment">
          Stripe test mode: no real money is taken. Use card 4242 4242 4242 4242, any future expiry date and any CVC.
        </Callout>
      )}

      {!refunded && (
        <div style={{ minHeight: ready ? 0 : 140 }}>
          <PaymentElement onReady={() => setReady(true)} options={{ layout: "tabs" }} />
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        {onBack && (
          <Button variant="secondary" onClick={onBack} disabled={busy} style={{ flex: refunded ? 1 : "0 0 auto" }}>
            {backLabel}
          </Button>
        )}
        {!refunded && (
          <Button type="submit" icon="lock" disabled={!stripe || !ready || busy} style={{ flex: 1 }}>
            {busy ? "Paying…" : `Pay ${money(Number(amount))}`}
          </Button>
        )}
      </div>
      <p style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.muted, margin: 0 }}>
        <Icon name="shield" size={14} /> Payments are handled by Stripe. Your card details never reach our server.
      </p>
    </form>
  );
}
