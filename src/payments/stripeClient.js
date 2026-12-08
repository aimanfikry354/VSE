// Stripe in the browser. The publishable key comes from the API (GET /api/payments/config), so it lives only
// in server/.env next to the secret key. Stripe.js is loaded once, the first time a payment form opens.
import { loadStripe } from "@stripe/stripe-js";
import { api } from "../api";
import { palette } from "../theme";

// Where Stripe sends the customer back after a payment that needs a bank page (FPX…)
export const RETURN_PATH = "/payment-complete";

let configPromise = null;
let stripePromise = null;

// { enabled, publishableKey }; a failed request is retried next time
export function paymentConfig() {
  if (!configPromise) {
    configPromise = api.get("/payments/config").catch((err) => {
      configPromise = null;
      throw err;
    });
  }
  return configPromise;
}

export function getStripe() {
  if (!stripePromise) {
    stripePromise = paymentConfig().then((c) =>
      c.enabled ? loadStripe(c.publishableKey) : null,
    );
    stripePromise.catch(() => (stripePromise = null));
  }
  return stripePromise;
}

// Starts a payment on the server: { clientSecret, paymentId, amount }. body: see routes/payments.js
export const startPayment = (body, token) =>
  api.post("/payments/intent", body, { token });

// After Stripe confirmed it: the server writes the order / booking → { status, purpose, order | booking }
export const completePayment = (paymentIntentId, token) =>
  api.post("/payments/complete", { paymentIntentId }, { token });

// Stripe's payment box in the site's colours, for the light or dark mode (it needs real colours, not CSS variables)
export const stripeAppearance = (mode) => {
  const T = palette(mode);
  return {
    theme: mode === "dark" ? "night" : "stripe",
    variables: {
      colorPrimary: T.brand,
      colorText: T.ink,
      colorTextSecondary: T.muted,
      colorDanger: T.danger,
      colorBackground: T.surface,
      fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      fontSizeBase: "15px",
      borderRadius: "10px",
      spacingUnit: "4px",
    },
    rules: {
      ".Input": { border: `1px solid ${T.line}`, boxShadow: "none" },
      ".Input:focus": {
        border: `1px solid ${T.brand}`,
        boxShadow: `0 0 0 3px ${T.brandRing}`,
      },
      ".Label": { fontWeight: "600", color: T.ink },
      ".Tab": { border: `1px solid ${T.line}`, boxShadow: "none" },
      ".Tab--selected": {
        borderColor: T.brand,
        boxShadow: `0 0 0 1px ${T.brand}`,
      },
    },
  };
};
