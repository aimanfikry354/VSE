// Online payments with Stripe: shop orders, stringing bookings, and repairs whose price the customer accepts.
//   GET  /api/payments/config     { enabled, publishableKey } for the browser (public)
//   POST /api/payments/intent     check what is being paid for, fix its price and start a Stripe PaymentIntent
//                                 body: { purpose: "order", items, delivery, address, usePoints?, useWallet? }  (points / wallet paying
//                                       everything: the order is placed at once → { completed, amount: 0 })
//                                     | { purpose: "stringing", sport, stringVariant, tension, rackets, stringVariant2?, tension2?, gripVariant?, gripVariant2?, notes2?, item?, item2?, notes?, date, time, pickupDate?, pickupTime? }
//                                     | { purpose: "repair", code, date, time, pickupDate?, pickupTime? }
//                                 → { clientSecret, paymentId, amount }
//   POST /api/payments/complete   body: { paymentIntentId } — after the browser confirmed the payment (or came
//                                 back from a bank page): writes the order / booking → { status, purpose, order | booking }
//   POST /api/payments/webhook    Stripe's own call (raw body, signed with STRIPE_WEBHOOK_SECRET; mounted in index.js)
//
// Nothing is written to orders or bookings until Stripe says the money was taken. The checked request waits
// in the payments table meanwhile. When it is completed, stock and drop-off slots are checked again under
// lock: if the last unit sold or the slot filled in between, the payment is refunded at once and the customer
// is told why. Completing is idempotent (the browser and the webhook may both do it).
import { Router } from "express";
import { MIN_CARD_PAYMENT, walletForOrder } from "../../src/constants.js";
import { pool, withTransaction } from "../db.js";
import { HttpError, requireAuth, requireRole, route, text } from "../lib/http.js";
import { fixedRepairTime, pickupFee } from "../../src/constants.js";
import { acceptQuote, checkSchedule, checkSlot, insertBooking, loadBookings, paidColumns, quotedRepair, stringingRequest } from "../lib/bookings.js";
import { code, createOrder, loadOrders, orderPlacedNotice, parseOrderRequest, priceOrder } from "../lib/orders.js";
import { pointsBalance } from "../lib/points.js";
import { walletBalance } from "../lib/wallet.js";
import { checkBookingStock } from "../lib/serviceStock.js";
import { CURRENCY, paymentDetails, publishableKey, refundPayment, requireStripe, stripeEnabled, toSen } from "../lib/stripe.js";

const router = Router();
const MIN_AMOUNT = MIN_CARD_PAYMENT; // RM: Stripe's smallest charge in MYR
const rm = (n) => `RM ${Number(n).toFixed(2)}`;

router.get(
  "/config",
  route(async (req, res) => {
    res.json({ enabled: stripeEnabled(), publishableKey: stripeEnabled() ? publishableKey() : null });
  })
);

// What the customer is paying for: { payload (kept until the payment completes), amount, description }
async function checkRequest(userId, body) {
  switch (body.purpose) {
    case "order": {
      // usePoints: take as many of the customer's points off as allowed (see pointsForOrder)
      const balance = body.usePoints === true ? await pointsBalance(pool, userId) : null;
      const priced = await priceOrder(pool, parseOrderRequest(body), balance);
      // useWallet: the wallet pays what it can after the points (all of it, or leaves at least MIN_CARD_PAYMENT for the card)
      priced.walletUsed = body.useWallet === true ? walletForOrder(priced.total, await walletBalance(pool, userId)) : 0;
      const units = priced.lines.reduce((s, l) => s + l.qty, 0);
      return { payload: priced, amount: Math.round((priced.total - priced.walletUsed) * 100) / 100, description: `VSE Sport Centre order (${units} item${units === 1 ? "" : "s"})` };
    }
    case "stringing": {
      const fields = await stringingRequest(pool, body, userId);
      return { payload: { fields }, amount: fields.fee, description: `Racket stringing (${fields.rackets}) on ${fields.slot_date} ${fields.slot_time}` };
    }
    case "repair": {
      const code = text(body.code, "Booking", { max: 20 });
      const b = await quotedRepair(pool, code, userId, { lock: false });
      // Repairs with a fixed time (shoes 1–3 days, badminton rackets 2–3 weeks): drop-off only, we notify when ready
      const schedule = fixedRepairTime(b.service) ? checkSchedule({ date: body.date, time: body.time }, 0) : checkSchedule(body, b.quote_days || 0);
      await checkSlot(pool, schedule.date, schedule.time, userId, 1, { lock: false });
      await checkBookingStock(pool, b); // the new string / grip are still in stock
      // The repair price + the pick-up fee (same day / a chosen day)
      const amount = Math.round((Number(b.fee) + pickupFee(schedule.date, schedule.pickup)) * 100) / 100;
      return { payload: { code, schedule, fee: Number(b.fee) }, amount, description: `Repair ${code}` };
    }
    default:
      throw new HttpError(400, "Unknown payment.");
  }
}

router.post(
  "/intent",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    const { payload, amount, description } = await checkRequest(req.user.id, req.body);

    // Points and / or the wallet pay for the whole order: place it now, no card payment → { completed: { order } }
    if (req.body.purpose === "order" && amount === 0) {
      let orderNo;
      let sendReceipt = () => {};
      await withTransaction(async (db) => {
        const wallet = payload.walletUsed > 0;
        orderNo = await createOrder(db, req.user.id, payload, { ref: code(wallet ? "WLT-" : "PTS-"), method: wallet ? "wallet" : "points", last4: null });
        sendReceipt = await orderPlacedNotice(db, orderNo, req.user.id, payload, wallet ? "your wallet" : "points");
      });
      sendReceipt();
      const order = (await loadOrders(pool, { userId: req.user.id })).find((o) => o.id === orderNo);
      return res.status(201).json({ completed: { status: "completed", purpose: "order", order }, amount: 0 });
    }

    const stripe = requireStripe();
    if (amount < MIN_AMOUNT) throw new HttpError(400, `Online payments start at ${rm(MIN_AMOUNT)}.`);

    const [r] = await pool.query("INSERT INTO payments (user_id, purpose, amount, payload) VALUES (?, ?, ?, ?)", [
      req.user.id,
      req.body.purpose,
      amount,
      JSON.stringify(payload),
    ]);
    let intent;
    try {
      intent = await stripe.paymentIntents.create(
        {
          amount: toSen(amount),
          currency: CURRENCY,
          automatic_payment_methods: { enabled: true },
          description,
          metadata: { payment_id: String(r.insertId), purpose: req.body.purpose, user_id: String(req.user.id) },
        },
        { idempotencyKey: `payment-${r.insertId}` }
      );
    } catch (err) {
      await pool.query("DELETE FROM payments WHERE id = ?", [r.insertId]);
      console.error("Stripe PaymentIntent failed:", err.message);
      throw new HttpError(502, "We couldn't start the payment with Stripe. Please try again.");
    }
    await pool.query("UPDATE payments SET stripe_intent = ? WHERE id = ?", [intent.id, r.insertId]);
    res.status(201).json({ clientSecret: intent.client_secret, paymentId: r.insertId, amount });
  })
);

// The finished order or booking for a completed payment
async function resultOf(row) {
  if (row.purpose === "order") {
    const order = (await loadOrders(pool, { userId: row.user_id })).find((o) => o.id === row.result_ref) ?? null;
    return { status: "completed", purpose: row.purpose, order };
  }
  const booking = (await loadBookings(pool, { code: row.result_ref }))[0] ?? null;
  return { status: "completed", purpose: row.purpose, booking };
}

// Writes the order / booking for a successful payment. userId: only that customer's payment (null = webhook).
export async function completePayment(intentId, { userId = null } = {}) {
  const stripe = requireStripe();
  const [[row]] = await pool.query("SELECT * FROM payments WHERE stripe_intent = ?", [intentId]);
  if (!row || (userId !== null && row.user_id !== userId)) throw new HttpError(404, "Payment not found.");
  if (row.status === "completed") return resultOf(row);
  if (row.status === "refunded") throw new HttpError(409, row.error);

  const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ["payment_method"] });
  if (intent.status === "processing") return { status: "processing", purpose: row.purpose };
  if (intent.status !== "succeeded") throw new HttpError(402, "The payment hasn't gone through. Please try again or use another payment method.");
  if (intent.amount !== toSen(row.amount) || intent.currency !== CURRENCY || intent.metadata?.payment_id !== String(row.id)) {
    console.error(`Payment ${row.id} doesn't match its PaymentIntent ${intentId}`);
    throw new HttpError(409, "This payment doesn't match the order. Please contact the shop.");
  }

  const { method, last4 } = paymentDetails(intent);
  const payment = { ref: intent.id, method, last4, amount: Number(row.amount) };
  const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
  let sendEmail = () => {};
  try {
    await withTransaction(async (db) => {
      const [[locked]] = await db.query("SELECT status FROM payments WHERE id = ? FOR UPDATE", [row.id]);
      if (locked.status !== "pending") return; // the browser and the webhook raced; the other one did it
      let ref;
      if (row.purpose === "order") {
        ref = await createOrder(db, row.user_id, payload, payment);
        sendEmail = await orderPlacedNotice(db, ref, row.user_id, payload, last4 ? `card ending ${last4}` : method || "card");
      } else if (row.purpose === "stringing") {
        const made = await insertBooking(db, row.user_id, { ...payload.fields, ...paidColumns(payment) });
        ref = made.code;
        sendEmail = made.sendEmail;
      } else {
        const b = await quotedRepair(db, payload.code, row.user_id);
        if (Math.round((Number(b.fee) + pickupFee(payload.schedule.date, payload.schedule.pickup ?? null)) * 100) / 100 !== Number(row.amount)) throw new HttpError(409, "The price of this repair changed while you were paying.");
        sendEmail = (await acceptQuote(db, b, payload.schedule, payment, row.user_id)).sendEmail;
        ref = payload.code;
      }
      await db.query("UPDATE payments SET status = 'completed', result_ref = ? WHERE id = ?", [ref, row.id]);
    });
  } catch (err) {
    // Sold out / slot full / price expired meanwhile: give the money back and say why.
    // Anything unexpected (database down…) leaves the payment pending so it can be completed later.
    if (!(err instanceof HttpError) || err.status >= 500) throw err;
    await refundPayment(intent.id, `refund-payment-${row.id}`);
    const message = `${err.message} Your payment of ${rm(row.amount)} has been refunded.`.slice(0, 255);
    await pool.query("UPDATE payments SET status = 'refunded', error = ? WHERE id = ? AND status = 'pending'", [message, row.id]);
  }
  sendEmail();

  const [[done]] = await pool.query("SELECT * FROM payments WHERE id = ?", [row.id]);
  if (done.status === "refunded") throw new HttpError(409, done.error);
  return resultOf(done);
}

router.post(
  "/complete",
  requireAuth,
  requireRole("customer"),
  route(async (req, res) => {
    const intentId = text(req.body.paymentIntentId, "Payment", { max: 64 });
    res.json(await completePayment(intentId, { userId: req.user.id }));
  })
);

// Stripe → us, so a payment still completes if the customer closes the tab right after paying (e.g. on the
// bank's FPX page). Needs the raw body for the signature check, so index.js mounts it before express.json().
export async function stripeWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !stripeEnabled()) return res.status(404).json({ error: "Not found" });
  let event;
  try {
    event = requireStripe().webhooks.constructEvent(req.body, req.get("stripe-signature"), secret);
  } catch (err) {
    return res.status(400).json({ error: `Webhook signature check failed: ${err.message}` });
  }
  if (event.type === "payment_intent.succeeded") {
    try {
      await completePayment(event.data.object.id);
    } catch (err) {
      // Not one of ours, or refunded because it couldn't be fulfilled: nothing for Stripe to retry
      if (!(err instanceof HttpError) || err.status >= 500) {
        console.error("Webhook couldn't complete payment:", err.message);
        return res.status(500).json({ error: "Try again later" });
      }
    }
  }
  res.json({ received: true });
}

export default router;
