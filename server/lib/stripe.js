// Stripe, when STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY are set in server/.env (test keys sk_test_… /
// pk_test_… for the project). Without them nothing can be paid online: the payment routes answer 503.
// Amounts are RM in the database and sen (RM × 100) at Stripe; the currency is MYR.
import Stripe from "stripe";
import { HttpError } from "./http.js";

const secretKey = process.env.STRIPE_SECRET_KEY;
const stripe = secretKey ? new Stripe(secretKey) : null;

export const CURRENCY = "myr";
export const publishableKey = () => process.env.STRIPE_PUBLISHABLE_KEY || null;
export const stripeEnabled = () => Boolean(stripe && publishableKey());
export const toSen = (rm) => Math.round(Number(rm) * 100);

export function requireStripe() {
  if (!stripeEnabled()) throw new HttpError(503, "Online payment isn't set up yet. Please contact the shop.");
  return stripe;
}

// True for a real Stripe payment; orders from before Stripe have simulated PAY-… references
export const isStripeRef = (ref) => typeof ref === "string" && ref.startsWith("pi_");

// Refunds a payment in full, or `amount` RM of it. The idempotency key makes a retry (or a second click) return the same refund.
export async function refundPayment(intentId, idempotencyKey, amount = null) {
  if (!isStripeRef(intentId)) return null;
  try {
    return await requireStripe().refunds.create({ payment_intent: intentId, ...(amount ? { amount: toSen(amount) } : {}) }, { idempotencyKey });
  } catch (err) {
    if (err.code === "charge_already_refunded") return null;
    console.error(`Stripe refund failed for ${intentId}:`, err.message);
    throw new HttpError(502, "The refund couldn't be sent to Stripe. Nothing was changed; please try again.");
  }
}

// How it was paid, from the PaymentIntent's payment method: { method: "card", last4: "4242" }
export function paymentDetails(intent) {
  const pm = intent.payment_method && typeof intent.payment_method === "object" ? intent.payment_method : null;
  return { method: pm?.type ?? null, last4: pm?.card?.last4 ?? null };
}

export { stripe };
