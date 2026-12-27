// Admin endpoints. Staff sign in through /api/auth/login like everyone else; every route here
// needs a token whose account role is worker or boss (customers get 403). Some routes are narrower:
//   both roles  — products & stock: restock, add / edit (incl. prices) / remove products, image upload, suppliers,
//                 history; staff list; orders list and moving orders along / cancelling them
//   both roles  — service bookings: list them, quote repairs from their photos, move them along the workshop
//                 flow, change the pick-up date, cancel them; the strings offered for stringing (add,
//                 rename, available / out of stock, remove)
//   both roles  — product reviews: list them and reply under a review (shown on the product page)
//   boss        — complaints: read all, share one with the staff section (no customer details) or take it back, reply
//                 to the customer (→ Resolved); staff (and the boss) answer a shared complaint
//   boss        — the staff account (password, lock), the activity log, full order money figures
import { randomBytes } from "node:crypto";
import { mkdirSync, unlink } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { logActivity, pool, withTransaction } from "../db.js";
import { HttpError, email, isoDate, money, newPassword, positiveInt, requireAuth, requireRole, route, text } from "../lib/http.js";
import { brandSlug } from "../../src/data/catalog.js";
import { BOOKING_SLOTS, MAX_PRODUCT_PHOTOS, fixedRepairTime, repairTimeText } from "../../src/constants.js";
import { isFinished, isRepairService, loadBookings, nextStatus, noShowBooking, notifyCustomer, refundBooking } from "../lib/bookings.js";
import { loadOrders, notifyOrderCustomer, randomTracking } from "../lib/orders.js";
import { awardPoints } from "../lib/points.js";
import { MAX_REVIEW_POINTS } from "../../src/constants.js";
import { creditWallet } from "../lib/wallet.js";
import { hashPassword, sealPassword, verifyPassword } from "../lib/password.js";
import { loadProducts } from "../lib/products.js";
import { refundPayment } from "../lib/stripe.js";
import { sendMail } from "../lib/mail.js";
import { shortName } from "./reviews.js";
import { returnBookingStock } from "../lib/serviceStock.js";

const router = Router();

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
// A photo path that points at a plain file in our own image folders (used when duplicating a product)
const ownImagePath = (url) => typeof url === "string" && /^\/(uploads\/products|products)\/[A-Za-z0-9._-]+$/.test(url) && !url.includes("..");
const SPORTS = ["Badminton", "Tennis"];
const BADGES = ["bestseller", "new"];

function rm(n) {
  return `RM ${Number(n).toFixed(2)}`;
}

async function productIdBySku(db, sku) {
  const [[row]] = await db.query("SELECT id, name, price, sale_price FROM products WHERE sku = ?", [sku]);
  if (!row) throw new HttpError(404, `Product ${sku} not found.`);
  return row;
}

// Everything here needs a signed-in staff member
router.use(requireAuth, requireRole("worker", "boss"));

// ...whose account is still active with the same role, checked on every request: a locked staff account
// stops working straight away, even in a browser that was already signed in
router.use(
  route(async (req, res, next) => {
    const [[u]] = await pool.query("SELECT role, is_active FROM users WHERE id = ?", [req.user.id]);
    if (!u || !u.is_active || u.role !== req.user.role) throw new HttpError(401, "Please sign in again.");
    next();
  })
);

// ---------------------------------------------------------------------------
// Staff accounts (boss manages; everyone can read names for display)
// ---------------------------------------------------------------------------

router.get(
  "/staff",
  route(async (req, res) => {
    const [staff] = await pool.query(
      `SELECT id, name, email, role, title, is_active AS isActive, created_at AS createdAt, last_login_at AS lastLoginAt
         FROM users WHERE role IN ('worker', 'boss') ORDER BY is_active DESC, role, name`
    );
    res.json({ staff: staff.map((u) => ({ ...u, isActive: Boolean(u.isActive) })) });
  })
);

// body: { name, email, role: "worker" | "boss", title, password } — the boss gives the new staff member a
// starting password, which they can change themselves after signing in.
router.post(
  "/staff",
  requireRole("boss"),
  route(async (req, res) => {
    const name = text(req.body.name, "Name", { max: 100 });
    const mail = email(req.body.email);
    const role = req.body.role === "boss" ? "boss" : "worker";
    const title = text(req.body.title, "Job title", { max: 60, optional: true });
    const password = newPassword(req.body.password, "Starting password");
    const [[exists]] = await pool.query("SELECT id FROM users WHERE email = ?", [mail]);
    if (exists) throw new HttpError(409, "An account with this email already exists.");
    await pool.query("INSERT INTO users (name, email, password_hash, password_sealed, role, title) VALUES (?, ?, ?, ?, ?, ?)", [name, mail, hashPassword(password), sealPassword(password), role, title]);
    await logActivity(pool, req.user.id, "Staff", `Created ${role} account for ${name} (${mail})`);
    res.status(201).json({ ok: true });
  })
);

// body: { role?, title?, isActive?, password? } — password only for staff (worker) accounts, e.g. the shared
// staff account when someone leaves; the boss changes their own password under My account.
router.put(
  "/staff/:id",
  requireRole("boss"),
  route(async (req, res) => {
    const id = positiveInt(req.params.id, "Staff member");
    const [[u]] = await pool.query("SELECT id, name, email, password_hash, role, title, is_active FROM users WHERE id = ? AND role IN ('worker', 'boss')", [id]);
    if (!u) throw new HttpError(404, "Staff member not found.");
    if (req.body.email !== undefined) {
      // Own email needs the current password (the confirmation pop-up on the page asks for it); the staff
      // account's email is the boss's call. Tokens carry the id, so signed-in browsers keep working.
      const mail = email(req.body.email);
      if (id === req.user.id && !verifyPassword(String(req.body.currentPassword || ""), u.password_hash)) throw new HttpError(403, "Your current password is wrong.");
      if (mail === u.email) throw new HttpError(400, "That is already the email.");
      const [[taken]] = await pool.query("SELECT id FROM users WHERE email = ? AND id <> ?", [mail, id]);
      if (taken) throw new HttpError(409, "Another account already uses this email.");
      await pool.query("UPDATE users SET email = ? WHERE id = ?", [mail, id]);
      await logActivity(pool, req.user.id, "Staff", `Changed the email of ${u.name}: ${u.email} → ${mail}`);
      for (const to of [u.email, mail]) {
        sendMail({
          to,
          subject: "Your VSE sign-in email was changed",
          heading: "Sign-in email changed",
          lines: [`The sign-in email of ${u.name}'s VSE Sport Centre account was changed from ${u.email} to ${mail}.`, "If this was not you, tell the shop owner straight away."],
        });
      }
    }
    const role = req.body.role === undefined ? u.role : req.body.role === "boss" ? "boss" : "worker";
    const isActive = req.body.isActive === undefined ? Boolean(u.is_active) : req.body.isActive === true;
    const title = req.body.title === undefined ? u.title : text(req.body.title, "Job title", { max: 60, optional: true });
    if (id === req.user.id && (role !== "boss" || !isActive)) throw new HttpError(400, "You can't remove your own boss access.");
    if (req.body.password !== undefined) {
      if (u.role !== "worker") throw new HttpError(400, "Only staff passwords can be set here. Change your own under My account.");
      const password = newPassword(req.body.password, "New password");
      await pool.query("UPDATE users SET password_hash = ?, password_sealed = ? WHERE id = ?", [hashPassword(password), sealPassword(password), id]);
      await logActivity(pool, req.user.id, "Staff", `Set a new password for ${u.name}`);
    }
    await pool.query("UPDATE users SET role = ?, title = ?, is_active = ? WHERE id = ?", [role, title, isActive ? 1 : 0, id]);
    if (role !== u.role || title !== u.title || isActive !== Boolean(u.is_active)) {
      await logActivity(pool, req.user.id, "Staff", `Updated ${u.name}: ${role}${title ? `, ${title}` : ""}${isActive ? "" : " (locked)"}`);
    }
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------------------
// Wallet withdrawals (boss only): customers ask to take money out of their wallet; the boss pays it by bank
// transfer or cash and marks it Paid, or rejects it (the money goes back into the wallet).
// ---------------------------------------------------------------------------

router.get(
  "/withdrawals",
  requireRole("boss"),
  route(async (req, res) => {
    const [withdrawals] = await pool.query(
      `SELECT w.code, w.amount, w.bank_name AS bankName, w.account_name AS accountName, w.account_no AS accountNo, w.status, w.note,
              w.created_at AS createdAt, w.processed_at AS processedAt, u.name AS customerName, u.email AS customerEmail
         FROM wallet_withdrawals w JOIN users u ON u.id = w.user_id ORDER BY w.status = 'Pending' DESC, w.id DESC LIMIT 200`
    );
    res.json({ withdrawals: withdrawals.map((w) => ({ ...w, amount: Number(w.amount) })) });
  })
);

// body: { note? } — paid: the money was sent; reject: { note } says why, and the amount returns to the wallet
for (const outcome of ["paid", "reject"]) {
  router.post(
    `/withdrawals/:code/${outcome}`,
    requireRole("boss"),
    route(async (req, res) => {
      const note = text(req.body.note, "Note", { max: 255, optional: outcome === "paid" });
      let sendEmail = () => {};
      await withTransaction(async (db) => {
        const [[w]] = await db.query("SELECT * FROM wallet_withdrawals WHERE code = ? FOR UPDATE", [req.params.code]);
        if (!w) throw new HttpError(404, "Withdrawal not found.");
        if (w.status !== "Pending") throw new HttpError(409, `This withdrawal is already ${w.status.toLowerCase()}.`);
        const amount = Number(w.amount);
        const status = outcome === "paid" ? "Paid" : "Rejected";
        await db.query("UPDATE wallet_withdrawals SET status = ?, note = ?, processed_by = ?, processed_at = NOW() WHERE id = ?", [status, note, req.user.id, w.id]);
        if (outcome === "reject") await creditWallet(db, w.user_id, amount, "withdraw_back", `withdraw-back:${w.code}`, `Withdrawal ${w.code} rejected`);
        await logActivity(db, req.user.id, "Wallet", `${w.code}: ${rm(amount)} ${status.toLowerCase()}${note ? ` — ${note}` : ""}`);
        const title = outcome === "paid" ? "Withdrawal paid" : "Withdrawal not paid";
        const message = outcome === "paid" ? `${rm(amount)} was sent to your ${w.bank_name} account (${w.code}).${note ? ` ${note}` : ""}` : `Your withdrawal ${w.code} of ${rm(amount)} was not paid: ${note} The money is back in your wallet.`;
        await db.query("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)", [w.user_id, title, message.slice(0, 255), "/profile?tab=details"]);
        const [[u]] = await db.query("SELECT name, email FROM users WHERE id = ?", [w.user_id]);
        sendEmail = () => sendMail({ to: u?.email, subject: `${title} · ${w.code}`, heading: `Hi ${u?.name?.split(" ")[0] || "there"},`, lines: [message] });
      });
      sendEmail();
      res.json({ ok: true });
    })
  );
}

// ---------------------------------------------------------------------------
// Service bookings: Booked → Received → In progress → Ready → Collected (or Cancelled).
// Repairs come first as photos ("Awaiting review"): staff send a price ("Quoted") or say it can't be repaired.
// Each change is kept in booking_status_history and the customer is notified (bell + email).
// ---------------------------------------------------------------------------

router.get(
  "/bookings",
  route(async (req, res) => {
    res.json({ bookings: await loadBookings(pool) });
  })
);

// body: { amount, days, note? } to send a price, or { repairable: false, note } when it can't be fixed.
// Also used to send a new price after the customer declined, or when the old one expired.
router.post(
  "/bookings/:code/quote",
  route(async (req, res) => {
    const repairable = req.body.repairable !== false;
    const note = text(req.body.note, "Note", { max: 255, optional: true });
    const amount = repairable ? money(req.body.amount, "Price") : null;
    const [[svc]] = await pool.query("SELECT service FROM bookings WHERE booking_code = ?", [req.params.code]);
    const fixedTime = svc ? fixedRepairTime(svc.service) : null; // e.g. "2–3 weeks": no days to enter
    const days = repairable && !fixedTime ? positiveInt(req.body.days, "Days needed") : null;
    if (repairable && amount <= 0) throw new HttpError(400, "Price must be more than RM 0.");
    if (repairable && !fixedTime && days > 30) throw new HttpError(400, "Days needed must be 30 or fewer.");
    if (!repairable && !note) throw new HttpError(400, "Tell the customer why it can't be repaired.");
    let sendEmail;
    await withTransaction(async (db) => {
      const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? FOR UPDATE", [req.params.code]);
      if (!b) throw new HttpError(404, "Booking not found.");
      if (!isRepairService(b.service)) throw new HttpError(400, "Only repairs are quoted.");
      if (!["Awaiting review", "Quoted", "Declined"].includes(b.status)) throw new HttpError(409, `This repair is already ${b.status.toLowerCase()}.`);

      const status = repairable ? "Quoted" : "Not repairable";
      // The customer pays the repair price + the new string / grip they asked for (shop prices when requested)
      const total = repairable ? Math.round((amount + Number(b.string_price || 0) + Number(b.grip_price || 0)) * 100) / 100 : null;
      if (repairable) {
        await db.query(
          "UPDATE bookings SET status = 'Quoted', fee = ?, quote_amount = ?, quote_days = ?, quote_note = ?, quoted_at = NOW(), quoted_by = ? WHERE id = ?",
          [total, amount, days, note, req.user.id, b.id]
        );
        Object.assign(b, { fee: total, quote_days: days });
      } else {
        await db.query("UPDATE bookings SET status = 'Not repairable' WHERE id = ?", [b.id]);
      }
      const summary = repairable ? `${rm(amount)} · ${repairTimeText(b.service, days)}` : null;
      const historyNote = [summary, note].filter(Boolean).join(" — ") || null;
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, ?, ?, ?)", [b.id, status, historyNote, req.user.id]);
      await logActivity(db, req.user.id, "Booking", `${b.booking_code}: ${repairable ? `quoted ${summary}` : "not repairable"}${note ? ` — ${note}` : ""}`);
      sendEmail = await notifyCustomer(db, b, status, note);
    });
    sendEmail();
    res.json({ ok: true });
  })
);

// body: { pickupDate, pickupTime?, note? } — when the workshop is busy or a part is late (same day as drop-off = priority)
router.post(
  "/bookings/:code/pickup",
  route(async (req, res) => {
    const pickup = isoDate(req.body.pickupDate, "Pick-up date");
    const pickupTime = text(req.body.pickupTime, "Pick-up time", { max: 10, optional: true });
    if (pickupTime && !BOOKING_SLOTS.includes(pickupTime)) throw new HttpError(400, "Choose one of the listed pick-up times.");
    const note = text(req.body.note, "Note", { max: 255, optional: true });
    if (new Date(`${pickup}T12:00:00`).getDay() === 0) throw new HttpError(400, "The shop is closed on Sundays.");
    let sendEmail;
    await withTransaction(async (db) => {
      const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? FOR UPDATE", [req.params.code]);
      if (!b) throw new HttpError(404, "Booking not found.");
      if (!["Booked", "Received", "In progress", "Ready"].includes(b.status)) throw new HttpError(409, "Only booked jobs that aren't collected yet have a pick-up date.");
      if (pickup < b.slot_date) throw new HttpError(400, "Pick-up can't be before the drop-off date.");
      if (pickup === b.pickup_date && (pickupTime || null) === b.pickup_time) throw new HttpError(400, "That's already the pick-up time.");
      await db.query("UPDATE bookings SET pickup_date = ?, pickup_time = ? WHERE id = ?", [pickup, pickupTime, b.id]);
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Pick-up changed', ?, ?)", [
        b.id,
        [`Pick-up ${pickup}${pickupTime ? ` ${pickupTime}` : ""}`, note].filter(Boolean).join(" — "),
        req.user.id,
      ]);
      await logActivity(db, req.user.id, "Booking", `${b.booking_code}: pick-up ${[b.pickup_date, b.pickup_time].filter(Boolean).join(" ") || "none"} → ${[pickup, pickupTime].filter(Boolean).join(" ")}`);
      sendEmail = await notifyCustomer(db, { ...b, pickup_date: pickup, pickup_time: pickupTime }, "Pick-up changed", note);
    });
    sendEmail();
    res.json({ ok: true });
  })
);

// body: { status, note?, extraCharge? } — status must be the next step, or "Cancelled" before collection.
// extraCharge (e.g. extra grommets) can be set when marking Ready or Collected; Collected also marks it paid.
router.post(
  "/bookings/:code/status",
  route(async (req, res) => {
    const target = text(req.body.status, "Status", { max: 20 });
    const note = text(req.body.note, "Note", { max: 255, optional: true });
    const extraCharge = req.body.extraCharge === undefined || req.body.extraCharge === "" ? null : money(req.body.extraCharge, "Extra charge");
    let sendEmail;
    await withTransaction(async (db) => {
      const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? FOR UPDATE", [req.params.code]);
      if (!b) throw new HttpError(404, "Booking not found.");
      if (isFinished(b.status)) throw new HttpError(409, `This booking is already ${b.status.toLowerCase()}.`);
      if (target !== "Cancelled" && target !== nextStatus(b.status)) {
        if (!nextStatus(b.status)) throw new HttpError(409, `This repair is ${b.status.toLowerCase()}: it needs a price the customer accepts first.`);
        throw new HttpError(409, `This booking is ${b.status}; the next step is ${nextStatus(b.status)}.`);
      }
      if (target === "Cancelled" && !note) throw new HttpError(400, "Give the customer a reason for cancelling.");
      if (extraCharge !== null && !["Ready", "Collected"].includes(target)) throw new HttpError(400, "Extra charges are added when the job is ready or collected.");

      if (extraCharge !== null) b.extra_charge = extraCharge;
      // Cancelling a booking paid online refunds it through Stripe (rolled back with the rest if Stripe refuses)
      const toWallet = req.body.refundTo === "wallet";
      const refunded = target === "Cancelled" && (await refundBooking(db, b, toWallet ? "wallet" : "card"));
      if (target === "Cancelled") await returnBookingStock(db, b, req.user.id);
      await db.query(
        `UPDATE bookings SET status = ?, extra_charge = ?${target === "Collected" ? ", payment_status = 'Paid', paid_at = COALESCE(paid_at, NOW())" : ""} WHERE id = ?`,
        [target, b.extra_charge, b.id]
      );
      const historyNote = refunded ? `${note} · RM ${Number(b.paid_online).toFixed(2)} refunded${toWallet ? " to the customer's wallet" : ""}` : note;
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, ?, ?, ?)", [b.id, target, historyNote, req.user.id]);
      await logActivity(db, req.user.id, "Booking", `${b.booking_code}: ${b.status} → ${target}${historyNote ? ` — ${historyNote}` : ""}`);
      sendEmail = await notifyCustomer(db, b, target, refunded && toWallet ? `${note} · RM ${Number(b.paid_online).toFixed(2)} was added to your wallet (My account → Account details).` : note);
    });
    sendEmail();
    res.json({ ok: true });
  })
);

// Missed drop-off (stringing still Booked after its drop-off time): cancel it as a no-show, keep the labour and
// refund the strings + pick-up fee. body: { note? }
router.post(
  "/bookings/:code/no-show",
  route(async (req, res) => {
    const note = text(req.body.note, "Note", { max: 255, optional: true });
    let sendEmail;
    let result;
    await withTransaction(async (db) => {
      const [[b]] = await db.query("SELECT * FROM bookings WHERE booking_code = ? FOR UPDATE", [req.params.code]);
      if (!b) throw new HttpError(404, "Booking not found.");
      result = await noShowBooking(db, b);
      const historyNote = [`No-show · ${rm(result.kept)} labour kept${result.refunded > 0 ? ` · ${rm(result.refunded)} refunded` : ""}`, note].filter(Boolean).join(" — ");
      await db.query("INSERT INTO booking_status_history (booking_id, status, note, changed_by) VALUES (?, 'Cancelled', ?, ?)", [b.id, historyNote, req.user.id]);
      await logActivity(db, req.user.id, "Booking", `${b.booking_code}: Booked → Cancelled — ${historyNote}`);
      sendEmail = await notifyCustomer(db, b, "Cancelled", note);
    });
    sendEmail();
    res.json(result);
  })
);

// ---------------------------------------------------------------------------
// Orders (staff process them; the boss can too, from "Do staff work")
// ---------------------------------------------------------------------------

const ORDER_FLOWS = {
  Delivery: ["Paid", "Packed", "Shipped", "Completed"],
  Pickup: ["Paid", "Packed", "Ready for pickup", "Completed"],
};

router.get(
  "/orders",
  route(async (req, res) => {
    const orders = await loadOrders(pool);
    if (req.user.role === "boss") return res.json({ orders });
    // Workers pack and ship orders but don't see sales figures: no prices, costs or totals
    res.json({
      orders: orders.map(({ subtotal, sst, total, ...o }) => ({ ...o, items: o.items.map(({ price, cost, ...i }) => i) })), // eslint-disable-line no-unused-vars
    });
  })
);

// body: { status } — must be the next step in the order's flow, or "Cancelled" while Paid/Packed.
// Cancelling refunds the payment through Stripe (older test orders have nothing to refund), gives back any
// points spent on it and puts the items back into stock. If Stripe refuses the refund, nothing changes.
// Shipped: a courier and tracking number are picked at random (demo) and the customer is notified.
router.post(
  "/orders/:orderNo/status",
  route(async (req, res) => {
    const target = text(req.body.status, "Status", { max: 30 });
    let sendEmail = () => {};
    let shipped = null;
    await withTransaction(async (db) => {
      const [[o]] = await db.query("SELECT id, order_no, user_id, status, delivery_method, payment_ref, points_used, total, wallet_used FROM orders WHERE order_no = ? FOR UPDATE", [req.params.orderNo]);
      if (!o) throw new HttpError(404, "Order not found.");
      const flow = ORDER_FLOWS[o.delivery_method];

      if (target === "Cancelled") {
        if (!["Paid", "Packed"].includes(o.status)) throw new HttpError(409, `An order that is ${o.status} can't be cancelled.`);
        const [items] = await db.query("SELECT variant_id, qty, unit_cost FROM order_items WHERE order_id = ?", [o.id]);
        for (const i of items) {
          if (!i.variant_id) continue; // the product option was deleted since
          await db.query("UPDATE product_variants SET stock = stock + ? WHERE id = ?", [i.qty, i.variant_id]);
          await db.query(
            `INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, order_id, created_by)
             VALUES (?, ?, 'return', ?, CURDATE(), ?, ?, ?)`,
            [i.variant_id, i.qty, i.unit_cost, `Cancelled — ${o.order_no}`, o.id, req.user.id]
          );
        }
        // The card part goes back through Stripe, the part the wallet paid goes back to the wallet
        const walletPart = Number(o.wallet_used || 0);
        if (walletPart > 0) {
          const cardPart = Math.round((Number(o.total) - walletPart) * 100) / 100;
          if (cardPart > 0) await refundPayment(o.payment_ref, `refund-order-${o.id}`, cardPart);
          await creditWallet(db, o.user_id, walletPart, "refund", `refund:${o.order_no}`, `Refund for cancelled order ${o.order_no}`);
        } else await refundPayment(o.payment_ref, `refund-order-${o.id}`);
        await awardPoints(db, o.user_id, o.points_used, "refund", `refund:${o.order_no}`, `Points back from cancelled ${o.order_no}`);
        await db.query("UPDATE orders SET status = 'Cancelled', payment_status = 'Refunded', refunded_at = NOW() WHERE id = ?", [o.id]);
        await logActivity(db, req.user.id, "Order", `Cancelled ${o.order_no} — payment refunded${o.points_used ? `, ${o.points_used} points returned` : ""}, stock returned`);
        sendEmail = await notifyOrderCustomer(
          db,
          o,
          "Order cancelled",
          `Your order ${o.order_no} was cancelled and refunded${Number(o.wallet_used) > 0 ? ` (RM ${Number(o.wallet_used).toFixed(2)} back in your wallet)` : ""}${o.points_used ? `, and your ${o.points_used} points are back` : ""}.`
        );
        return;
      }

      const next = flow[flow.indexOf(o.status) + 1];
      if (!next || target !== next) throw new HttpError(409, `${o.order_no} is ${o.status}; the next step is ${next || "none"}.`);
      if (next === "Shipped") {
        shipped = randomTracking();
        await db.query("UPDATE orders SET status = 'Shipped', courier = ?, tracking_no = ?, shipped_at = NOW() WHERE id = ?", [shipped.courier, shipped.trackingNo, o.id]);
        sendEmail = await notifyOrderCustomer(
          db,
          o,
          `Your order is on its way: ${shipped.courier}`,
          `Order ${o.order_no} has shipped with ${shipped.courier}, tracking number ${shipped.trackingNo}. Press "Order received" in My account when it arrives.`
        );
      } else {
        await db.query("UPDATE orders SET status = ? WHERE id = ?", [next, o.id]);
        if (next === "Packed") {
          sendEmail = await notifyOrderCustomer(
            db,
            o,
            "Your order is packed",
            o.delivery_method === "Pickup" ? `Order ${o.order_no} is packed. We'll tell you when it's ready to collect.` : `Order ${o.order_no} is packed and will ship soon. We'll send you the tracking number.`
          );
        }
        if (next === "Completed") {
          sendEmail = await notifyOrderCustomer(
            db,
            o,
            "Order completed: review it for points",
            `Thanks for collecting order ${o.order_no}! Review each product in My account → Orders to earn up to ${MAX_REVIEW_POINTS} points (text, photos and a video).`
          );
        }
        if (next === "Ready for pickup") {
          sendEmail = await notifyOrderCustomer(db, o, "Ready for pickup", `Order ${o.order_no} is ready to collect at VSE Sport Centre, Parit Raja (Mon – Sat, 11 AM – 7 PM).`);
        }
      }
      await logActivity(db, req.user.id, "Order", `Moved ${o.order_no} from ${o.status} to ${next}${shipped ? ` (${shipped.courier} ${shipped.trackingNo})` : ""}`);
    });
    sendEmail();
    res.json({ ok: true, ...(shipped ?? {}) });
  })
);

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

router.get(
  "/products",
  route(async (req, res) => {
    res.json({ products: await loadProducts(pool, { admin: true }) });
  })
);

router.get(
  "/suppliers",
  route(async (req, res) => {
    const [suppliers] = await pool.query("SELECT id, name FROM suppliers ORDER BY name");
    res.json({ suppliers });
  })
);

// Stock movements + price history for one product
router.get(
  "/products/:sku/history",
  route(async (req, res) => {
    const product = await productIdBySku(pool, req.params.sku);
    const [movements] = await pool.query(
      `SELECT m.id, v.label AS variant, m.qty, m.type, m.movement_date AS date, m.unit_cost AS unitCost, m.note,
              s.name AS supplier, u.name AS byName, m.created_at AS createdAt
         FROM stock_movements m
         JOIN product_variants v ON v.id = m.variant_id
         LEFT JOIN suppliers s ON s.id = m.supplier_id
         LEFT JOIN users u ON u.id = m.created_by
        WHERE v.product_id = ?
        ORDER BY m.movement_date DESC, m.id DESC`,
      [product.id]
    );
    const [prices] = await pool.query(
      `SELECT h.old_price AS oldPrice, h.new_price AS newPrice, h.old_sale AS oldSale, h.new_sale AS newSale, h.changed_at AS date,
              a.name AS byName
         FROM price_history h
         LEFT JOIN users a ON a.id = h.changed_by
        WHERE h.product_id = ?
        ORDER BY h.changed_at DESC`,
      [product.id]
    );
    res.json({ movements, prices });
  })
);

// Add stock to one option. body: { sku, variant, qty, date, supplierId, unitCost, type?, note? }
router.post(
  "/restock",
  route(async (req, res) => {
    const sku = text(req.body.sku, "Product");
    const variant = text(req.body.variant, "Option", { max: 60 });
    const qty = positiveInt(req.body.qty, "Quantity");
    const date = isoDate(req.body.date, "Date received");
    const unitCost = money(req.body.unitCost, "Cost price", { optional: true });
    const supplierId = req.body.supplierId ? positiveInt(req.body.supplierId, "Supplier") : null;
    const type = req.body.type === "purchase_order" ? "purchase_order" : "restock";
    const note = text(req.body.note, "Note", { optional: true });

    await withTransaction(async (db) => {
      const [[row]] = await db.query(
        `SELECT v.id, p.name FROM product_variants v JOIN products p ON p.id = v.product_id
          WHERE p.sku = ? AND v.label = ? FOR UPDATE`,
        [sku, variant]
      );
      if (!row) throw new HttpError(404, `${sku} has no option "${variant}".`);
      await db.query(
        `INSERT INTO stock_movements (variant_id, qty, type, supplier_id, unit_cost, movement_date, note, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, qty, type, supplierId, unitCost, date, note, req.user.id]
      );
      await db.query("UPDATE product_variants SET stock = stock + ? WHERE id = ?", [qty, row.id]);
      await logActivity(db, req.user.id, "Stock", `Restocked ${row.name}${variant !== "Standard" ? ` (${variant})` : ""} +${qty}${note ? ` — ${note}` : ""}`);
    });
    res.status(201).json({ ok: true });
  })
);

// ---------------------------------------------------------------------------
// Products: add, edit (including prices) and remove — staff and boss alike. Every price change is kept in
// price_history and the activity log, so the boss can see who changed what.
// ---------------------------------------------------------------------------

// `brand` is a brand's code ("yonex") or a name typed by staff ("Kawasaki"). A name that isn't in the
// brands table yet adds a new brand (bought through the multi-brand supplier) and logs who added it.
async function lookupIds(db, brand, category, userId) {
  const [[c]] = await db.query("SELECT id FROM categories WHERE slug = ?", [category]);
  if (!c) throw new HttpError(400, "Unknown category.");
  const [[b]] = await db.query("SELECT id FROM brands WHERE slug = ? OR LOWER(name) = LOWER(?) LIMIT 1", [brand, brand]);
  if (b) return { brandId: b.id, categoryId: c.id };

  const name = brand.replace(/\s+/g, " ").trim();
  const slug = brandSlug(name);
  if (!slug || name.length > 50 || !/^[\p{L}\p{N}][\p{L}\p{N} &.'+-]*$/u.test(name)) {
    throw new HttpError(400, "A brand name can use letters, numbers, spaces and & . ' + - (up to 50 characters).");
  }
  const [[sameSlug]] = await db.query("SELECT id FROM brands WHERE slug = ?", [slug]);
  if (sameSlug) return { brandId: sameSlug.id, categoryId: c.id };
  const [[supplier]] = await db.query("SELECT id FROM suppliers WHERE name LIKE '%multi-brand%' ORDER BY id LIMIT 1");
  const [r] = await db.query("INSERT INTO brands (slug, name, supplier_id) VALUES (?, ?, ?)", [slug, name, supplier?.id ?? null]);
  await logActivity(db, userId, "Product", `Added a new brand: ${name}`);
  return { brandId: r.insertId, categoryId: c.id };
}

function readSpecs(specs) {
  if (!Array.isArray(specs)) return [];
  return specs
    .filter((s) => Array.isArray(s) && String(s[0] || "").trim() && String(s[1] || "").trim())
    .map(([label, value]) => [text(label, "Spec name", { max: 60 }), text(value, "Spec value", { max: 150 })]);
}

function readProductFields(body) {
  const sport = SPORTS.includes(body.sport) ? body.sport : null;
  if (!sport) throw new HttpError(400, "Sport must be Badminton or Tennis.");
  return {
    name: text(body.name, "Product name", { max: 150 }),
    brand: text(body.brand, "Brand", { max: 50 }),
    category: text(body.category, "Category", { max: 50 }),
    sport,
    badge: BADGES.includes(body.badge) ? body.badge : null,
    description: text(body.description, "Description", { max: 2000, optional: true }),
    costPrice: money(body.costPrice, "Cost price", { optional: true }),
    specs: readSpecs(body.specs),
    fit: sport === "Badminton" && body.category === "racket" ? readFit(body.fit) : null,
  };
}

// Racket recommendation attributes — optional, but a badminton racket without them isn't recommended by the quiz
function readFit(fit) {
  if (!fit) return null;
  const pick = (value, options, field) => {
    if (!options.includes(value)) throw new HttpError(400, `Choose a ${field} for the racket.`);
    return value;
  };
  const rating = (value, field) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new HttpError(400, `${field} rating must be 1–5.`);
    return n;
  };
  const levels = Array.isArray(fit.levels) ? fit.levels.filter((l) => ["Beginner", "Intermediate", "Advanced"].includes(l)) : [];
  if (levels.length === 0) throw new HttpError(400, "Choose at least one skill level for the racket.");
  return {
    balance: pick(fit.balance, ["heavy", "even", "light"], "balance"),
    weight: pick(fit.weight, ["3U", "4U", "5U"], "weight class"),
    flex: pick(fit.flex, ["flexible", "medium", "stiff"], "shaft flex"),
    levels,
    power: rating(fit.power, "Power"),
    control: rating(fit.control, "Control"),
    speed: rating(fit.speed, "Speed"),
  };
}

async function writeFit(db, productId, fit) {
  await db.query("DELETE FROM racket_fit WHERE product_id = ?", [productId]);
  if (!fit) return;
  await db.query(
    `INSERT INTO racket_fit (product_id, balance, weight_class, flex, levels, power, control, speed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [productId, fit.balance, fit.weight, fit.flex, fit.levels.join(","), fit.power, fit.control, fit.speed]
  );
}

async function writeSpecs(db, productId, specs) {
  await db.query("DELETE FROM product_specs WHERE product_id = ?", [productId]);
  for (const [i, [label, value]] of specs.entries()) {
    await db.query("INSERT INTO product_specs (product_id, label, value, sort_order) VALUES (?, ?, ?, ?)", [productId, label, value, i + 1]);
  }
}

// body: { sku, name, brand, category, sport, price, salePrice, costPrice, badge, description, variants: [{ label, stock }], specs: [[label, value]] }
router.post(
  "/products",
  route(async (req, res) => {
    const sku = text(req.body.sku, "SKU", { max: 40 }).toUpperCase();
    if (!SKU_PATTERN.test(sku)) throw new HttpError(400, "SKU may only use capital letters, numbers and dashes (3–40 characters).");
    const f = readProductFields(req.body);
    const price = money(req.body.price, "Selling price");
    const salePrice = money(req.body.salePrice, "Sale price", { optional: true });
    if (price <= 0) throw new HttpError(400, "Selling price must be above RM 0.");
    if (salePrice !== null && salePrice >= price) throw new HttpError(400, "The sale price must be lower than the selling price.");

    const variants = (Array.isArray(req.body.variants) && req.body.variants.length ? req.body.variants : [{ label: "Standard", stock: 0 }]).map((v) => ({
      label: text(v.label, "Option name", { max: 60 }),
      stock: Number.isInteger(Number(v.stock)) && Number(v.stock) >= 0 ? Number(v.stock) : 0,
    }));
    if (new Set(variants.map((v) => v.label.toLowerCase())).size !== variants.length) throw new HttpError(400, "Option names must be different.");
    // A duplicated product may reuse the original's photos; only plain files in our own image folders are accepted
    const image = ownImagePath(req.body.image) ? req.body.image : `/products/${sku}.webp`;
    const extraImages = (Array.isArray(req.body.images) ? req.body.images : []).filter(ownImagePath).slice(0, MAX_PRODUCT_PHOTOS - 1);

    await withTransaction(async (db) => {
      const [[exists]] = await db.query("SELECT id FROM products WHERE sku = ?", [sku]);
      if (exists) throw new HttpError(409, `SKU ${sku} is already used.`);
      const { brandId, categoryId } = await lookupIds(db, f.brand, f.category, req.user.id);
      const [result] = await db.query(
        `INSERT INTO products (sku, name, brand_id, category_id, sport, price, sale_price, cost_price, badge, description, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [sku, f.name, brandId, categoryId, f.sport, price, salePrice, f.costPrice, f.badge, f.description, image]
      );
      const productId = result.insertId;
      for (const [i, v] of variants.entries()) {
        const [vr] = await db.query("INSERT INTO product_variants (product_id, label, stock, sort_order) VALUES (?, ?, ?, ?)", [productId, v.label, v.stock, i + 1]);
        if (v.stock > 0) {
          await db.query(
            `INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, created_by)
             VALUES (?, ?, 'initial', ?, CURDATE(), 'Opening stock', ?)`,
            [vr.insertId, v.stock, f.costPrice, req.user.id]
          );
        }
      }
      await writeSpecs(db, productId, f.specs);
      await writeFit(db, productId, f.fit);
      for (const [i, url] of extraImages.entries()) {
        await db.query("INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)", [productId, url, i + 1]);
      }
      await logActivity(db, req.user.id, "Product", `Added new product ${f.name} (${sku})`);
    });
    res.status(201).json({ ok: true, sku });
  })
);

// body: same fields as create (except sku), plus isActive, newVariants: ["UK 11"], price, salePrice
router.put(
  "/products/:sku",
  route(async (req, res) => {
    const sku = req.params.sku;
    const f = readProductFields(req.body);
    const isActive = req.body.isActive !== false;
    const newVariants = (Array.isArray(req.body.newVariants) ? req.body.newVariants : []).map((l) => text(l, "Option name", { max: 60 }));
    const sendsPrice = req.body.price !== undefined || req.body.salePrice !== undefined;

    await withTransaction(async (db) => {
      const product = await productIdBySku(db, sku);
      let price = product.price;
      let salePrice = product.sale_price;
      if (sendsPrice) {
        price = money(req.body.price, "Selling price");
        salePrice = money(req.body.salePrice, "Sale price", { optional: true });
      }
      const changesPrice = price !== product.price || salePrice !== product.sale_price;

      const { brandId, categoryId } = await lookupIds(db, f.brand, f.category, req.user.id);
      await db.query(
        `UPDATE products SET name = ?, brand_id = ?, category_id = ?, sport = ?, badge = ?, description = ?, cost_price = ?, is_active = ?, updated_at = NOW()
          WHERE id = ?`,
        [f.name, brandId, categoryId, f.sport, f.badge, f.description, f.costPrice, isActive ? 1 : 0, product.id]
      );
      await writeSpecs(db, product.id, f.specs);
      await writeFit(db, product.id, f.fit);

      const [[{ maxOrder }]] = await db.query("SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM product_variants WHERE product_id = ?", [product.id]);
      for (const [i, label] of newVariants.entries()) {
        await db.query("INSERT IGNORE INTO product_variants (product_id, label, stock, sort_order) VALUES (?, ?, 0, ?)", [product.id, label, maxOrder + i + 1]);
      }

      if (changesPrice) {
        if (price <= 0) throw new HttpError(400, "Selling price must be above RM 0.");
        if (salePrice !== null && salePrice >= price) throw new HttpError(400, "The sale price must be lower than the selling price.");
        await db.query("UPDATE products SET price = ?, sale_price = ? WHERE id = ?", [price, salePrice, product.id]);
        await db.query(
          `INSERT INTO price_history (product_id, old_price, new_price, old_sale, new_sale, changed_by)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [product.id, product.price, price, product.sale_price, salePrice, req.user.id]
        );
        await logActivity(db, req.user.id, "Price", `Changed price of ${f.name} from ${rm(product.sale_price ?? product.price)} to ${rm(salePrice ?? price)}`);
      }
      await logActivity(db, req.user.id, "Product", `Updated product details for ${f.name}${isActive ? "" : " (hidden from shop)"}`);
    });
    res.json({ ok: true });
  })
);

// Remove a product for good: its options, specs, quiz data, stock history and price history go with it.
// Past orders keep their own copy of the name and price (order_items.product_id becomes NULL), so sales
// reports are unaffected. The photo file is left on disk, as a duplicate may still use it.
router.delete(
  "/products/:sku",
  route(async (req, res) => {
    await withTransaction(async (db) => {
      const product = await productIdBySku(db, req.params.sku);
      await db.query("DELETE FROM products WHERE id = ?", [product.id]);
      await logActivity(db, req.user.id, "Product", `Removed product ${product.name} (${req.params.sku})`);
    });
    res.json({ ok: true });
  })
);

// Image upload: multipart field "image", JPG/PNG/WebP up to 2 MB, saved to server/uploads/products/
const uploadDir = fileURLToPath(new URL("../uploads/products/", import.meta.url));
mkdirSync(uploadDir, { recursive: true });
const ALLOWED_IMAGES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    // SKU + time + a random part, so several photos uploaded together never share a name
    filename: (req, file, cb) =>
      cb(null, `${req.params.sku.replace(/[^A-Z0-9-]/gi, "")}-${Date.now()}-${randomBytes(3).toString("hex")}${ALLOWED_IMAGES[file.mimetype] || extname(file.originalname)}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: MAX_PRODUCT_PHOTOS },
  fileFilter: (req, file, cb) => (ALLOWED_IMAGES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Upload a JPG, PNG or WebP image."))),
});

// Deletes uploaded files that no product uses any more (a duplicated product can share its original's photos)
async function removeUnusedFiles(urls) {
  for (const url of urls) {
    if (!url?.startsWith("/uploads/products/")) continue;
    const [[used]] = await pool.query(
      "SELECT (SELECT COUNT(*) FROM products WHERE image_url = ?) + (SELECT COUNT(*) FROM product_images WHERE url = ?) AS n",
      [url, url]
    );
    if (!used.n) unlink(join(uploadDir, basename(url)), () => {});
  }
}

// The files multer saved for a request that then failed are of no use
function discardUploads(req) {
  for (const f of req.files || (req.file ? [req.file] : [])) unlink(f.path, () => {});
}

// Replace the main photo
router.post(
  "/products/:sku/image",
  upload.single("image"),
  route(async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose an image to upload.");
    const product = await productIdBySku(pool, req.params.sku).catch((err) => {
      discardUploads(req);
      throw err;
    });
    const url = `/uploads/products/${req.file.filename}`;
    const [[old]] = await pool.query("SELECT image_url FROM products WHERE id = ?", [product.id]);
    await pool.query("UPDATE products SET image_url = ?, updated_at = NOW() WHERE id = ?", [url, product.id]);
    await removeUnusedFiles([old?.image_url]);
    await logActivity(pool, req.user.id, "Product", `Uploaded a new image for ${product.name}`);
    res.json({ ok: true, image: url, file: join("uploads", "products", req.file.filename) });
  })
);

// Add photos to the gallery: multipart field "images" (several files). If the product has no uploaded main
// photo yet, the first one becomes the main photo.
router.post(
  "/products/:sku/images",
  upload.array("images", MAX_PRODUCT_PHOTOS),
  route(async (req, res) => {
    const files = req.files || [];
    if (!files.length) throw new HttpError(400, "Choose at least one photo to upload.");
    try {
      await withTransaction(async (db) => {
        const [[product]] = await db.query("SELECT id, name, image_url FROM products WHERE sku = ? FOR UPDATE", [req.params.sku]);
        if (!product) throw new HttpError(404, `Product ${req.params.sku} not found.`);
        const [[{ n, last }]] = await db.query("SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), 0) AS last FROM product_images WHERE product_id = ?", [product.id]);
        // A main photo that is only the default /products/<SKU>.webp guess may not exist, so it can be replaced
        const hasMain = product.image_url?.startsWith("/uploads/");
        const room = MAX_PRODUCT_PHOTOS - n - (hasMain ? 1 : 0);
        if (files.length > room) {
          throw new HttpError(400, room > 0 ? `A product can have ${MAX_PRODUCT_PHOTOS} photos. You can add ${room} more.` : `A product can have ${MAX_PRODUCT_PHOTOS} photos. Remove one first.`);
        }
        const urls = files.map((f) => `/uploads/products/${f.filename}`);
        if (!hasMain) await db.query("UPDATE products SET image_url = ? WHERE id = ?", [urls.shift(), product.id]);
        for (const [i, url] of urls.entries()) {
          await db.query("INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)", [product.id, url, last + i + 1]);
        }
        await db.query("UPDATE products SET updated_at = NOW() WHERE id = ?", [product.id]);
        await logActivity(db, req.user.id, "Product", `Added ${files.length} photo${files.length === 1 ? "" : "s"} to ${product.name}`);
      });
    } catch (err) {
      discardUploads(req);
      throw err;
    }
    res.status(201).json({ ok: true });
  })
);

// Make a gallery photo the main photo (the old main photo takes its place in the gallery)
router.post(
  "/products/:sku/images/:id/main",
  route(async (req, res) => {
    await withTransaction(async (db) => {
      const [[photo]] = await db.query(
        `SELECT i.id, i.url, p.id AS product_id, p.name, p.image_url
           FROM product_images i JOIN products p ON p.id = i.product_id
          WHERE i.id = ? AND p.sku = ? FOR UPDATE`,
        [positiveInt(req.params.id, "Photo"), req.params.sku]
      );
      if (!photo) throw new HttpError(404, "That photo was not found. Refresh and try again.");
      if (photo.image_url?.startsWith("/uploads/")) {
        await db.query("UPDATE product_images SET url = ? WHERE id = ?", [photo.image_url, photo.id]);
      } else {
        await db.query("DELETE FROM product_images WHERE id = ?", [photo.id]);
      }
      await db.query("UPDATE products SET image_url = ?, updated_at = NOW() WHERE id = ?", [photo.url, photo.product_id]);
      await logActivity(db, req.user.id, "Product", `Changed the main photo of ${photo.name}`);
    });
    res.json({ ok: true });
  })
);

// Remove a gallery photo
router.delete(
  "/products/:sku/images/:id",
  route(async (req, res) => {
    let url;
    await withTransaction(async (db) => {
      const [[photo]] = await db.query(
        `SELECT i.id, i.url, p.id AS product_id, p.name
           FROM product_images i JOIN products p ON p.id = i.product_id
          WHERE i.id = ? AND p.sku = ? FOR UPDATE`,
        [positiveInt(req.params.id, "Photo"), req.params.sku]
      );
      if (!photo) throw new HttpError(404, "That photo was not found. Refresh and try again.");
      await db.query("DELETE FROM product_images WHERE id = ?", [photo.id]);
      await db.query("UPDATE products SET updated_at = NOW() WHERE id = ?", [photo.product_id]);
      await logActivity(db, req.user.id, "Product", `Removed a photo from ${photo.name}`);
      url = photo.url;
    });
    await removeUnusedFiles([url]);
    res.json({ ok: true });
  })
);

// Remove the main photo: the first gallery photo takes its place (or the shop shows its placeholder)
router.delete(
  "/products/:sku/image",
  route(async (req, res) => {
    let old;
    await withTransaction(async (db) => {
      const [[product]] = await db.query("SELECT id, name, image_url FROM products WHERE sku = ? FOR UPDATE", [req.params.sku]);
      if (!product) throw new HttpError(404, `Product ${req.params.sku} not found.`);
      const [[next]] = await db.query("SELECT id, url FROM product_images WHERE product_id = ? ORDER BY sort_order, id LIMIT 1", [product.id]);
      if (next) await db.query("DELETE FROM product_images WHERE id = ?", [next.id]);
      await db.query("UPDATE products SET image_url = ?, updated_at = NOW() WHERE id = ?", [next?.url ?? null, product.id]);
      await logActivity(db, req.user.id, "Product", `Removed the main photo of ${product.name}`);
      old = product.image_url;
    });
    await removeUnusedFiles([old]);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------------------
// Product reviews: staff and the boss reply under a review (one reply per review, can be edited or removed)
// ---------------------------------------------------------------------------

router.get(
  "/reviews",
  route(async (req, res) => {
    const [rows] = await pool.query(
      `SELECT r.id, r.sku, r.product_name, r.rating, r.body, r.reply, r.replied_at, r.edited_at, r.created_at, u.name, ru.name AS reply_name, p.image_url
         FROM product_reviews r JOIN users u ON u.id = r.user_id
         LEFT JOIN users ru ON ru.id = r.reply_by
         LEFT JOIN products p ON p.id = r.product_id
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT 1000`
    );
    const [media] = rows.length ? await pool.query("SELECT review_id, kind, url FROM review_media WHERE review_id IN (?) ORDER BY id", [rows.map((r) => r.id)]) : [[]];
    res.json({
      reviews: rows.map((r) => ({
        id: r.id,
        sku: r.sku,
        product: r.product_name,
        image: r.image_url,
        customer: shortName(r.name),
        rating: r.rating,
        body: r.body,
        photos: media.filter((m) => m.review_id === r.id && m.kind === "photo").map((m) => m.url),
        video: media.find((m) => m.review_id === r.id && m.kind === "video")?.url ?? null,
        reply: r.reply,
        replyBy: r.reply_name,
        repliedAt: r.replied_at,
        editedAt: r.edited_at,
        createdAt: r.created_at,
      })),
    });
  })
);

// { reply } — empty removes it. The customer gets a notification the first time the shop replies.
router.put(
  "/reviews/:id/reply",
  route(async (req, res) => {
    const reply = text(req.body.reply, "Reply", { max: 1000, optional: true });
    const id = positiveInt(req.params.id, "Review");
    const [[r]] = await pool.query("SELECT id, user_id, sku, product_name, reply FROM product_reviews WHERE id = ?", [id]);
    if (!r) throw new HttpError(404, "Review not found.");
    await pool.query("UPDATE product_reviews SET reply = ?, reply_by = ?, replied_at = ? WHERE id = ?", [reply, reply ? req.user.id : null, reply ? new Date() : null, id]);
    if (reply && !r.reply) {
      await pool.query("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)", [
        r.user_id,
        "The shop replied to your review",
        `VSE Sport Centre answered your review of ${r.product_name}.`.slice(0, 255),
        `/products/${encodeURIComponent(r.sku)}?review=${r.id}#reviews`,
      ]);
    }
    await logActivity(pool, req.user.id, "Review", `${reply ? (r.reply ? "Edited the reply to" : "Replied to") : "Removed the reply to"} a review of ${r.product_name}`.slice(0, 255));
    res.json({ reply, repliedAt: reply ? new Date() : null });
  })
);

// ---------------------------------------------------------------------------
// Complaints. The boss sees everything; staff only complaints the boss shared, without who sent them.
// ---------------------------------------------------------------------------

function adminComplaint(c, boss) {
  return {
    code: c.complaint_code,
    topic: c.topic,
    staffName: c.staff_name,
    ref: c.ref,
    happenedOn: c.happened_on,
    subject: c.subject,
    message: c.message,
    status: c.status,
    shared: Boolean(c.shared),
    sharedAt: c.shared_at,
    bossNote: c.boss_note,
    staffResponse: c.staff_response,
    staffResponseAt: c.staff_response_at,
    reply: boss ? c.reply : null,
    resolvedAt: c.resolved_at,
    createdAt: c.created_at,
    // Who sent it: the boss only
    customer: boss ? { name: c.name, email: c.email, phone: c.phone } : null,
  };
}

async function complaintByCode(code) {
  const [[c]] = await pool.query("SELECT c.*, u.name, u.email, u.phone FROM complaints c JOIN users u ON u.id = c.user_id WHERE c.complaint_code = ?", [code]);
  if (!c) throw new HttpError(404, "Complaint not found.");
  return c;
}

router.get(
  "/complaints",
  route(async (req, res) => {
    const boss = req.user.role === "boss";
    const [rows] = await pool.query(
      `SELECT c.*, u.name, u.email, u.phone FROM complaints c JOIN users u ON u.id = c.user_id
        ${boss ? "" : "WHERE c.shared = 1"} ORDER BY c.created_at DESC, c.id DESC LIMIT 1000`
    );
    res.json({ complaints: rows.map((c) => adminComplaint(c, boss)) });
  })
);

// Boss: { shared: true, note? } puts it in the staff section, { shared: false } takes it back
router.post(
  "/complaints/:code/share",
  requireRole("boss"),
  route(async (req, res) => {
    const c = await complaintByCode(req.params.code);
    const shared = req.body.shared === true;
    const note = text(req.body.note, "Note for staff", { max: 1000, optional: true });
    await pool.query("UPDATE complaints SET shared = ?, shared_at = ?, boss_note = ? WHERE id = ?", [shared ? 1 : 0, shared ? c.shared_at || new Date() : null, shared ? note : c.boss_note, c.id]);
    await logActivity(pool, req.user.id, "Complaint", `${shared ? "Shared" : "Took back"} complaint ${c.complaint_code} ${shared ? "with" : "from"} the staff section`);
    res.json({ complaint: adminComplaint(await complaintByCode(c.complaint_code), true) });
  })
);

// Boss: { reply } answers the customer and closes it (notification + email)
router.post(
  "/complaints/:code/reply",
  requireRole("boss"),
  route(async (req, res) => {
    const c = await complaintByCode(req.params.code);
    const reply = text(req.body.reply, "Reply", { max: 1000 });
    await pool.query("UPDATE complaints SET reply = ?, status = 'Resolved', resolved_at = NOW() WHERE id = ?", [reply, c.id]);
    await pool.query("INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)", [
      c.user_id,
      "We answered your complaint",
      `${c.subject}: ${reply}`.slice(0, 255),
      `/profile?tab=complaints&complaint=${c.complaint_code}`,
    ]);
    await logActivity(pool, req.user.id, "Complaint", `Answered and closed complaint ${c.complaint_code}`);
    sendMail({
      to: c.email,
      subject: `Your complaint · ${c.complaint_code}`,
      heading: `Hi ${c.name?.split(" ")[0] || "there"}, we've answered your complaint`,
      lines: [`About: ${c.subject}`, "", reply, "", "You can read it again under My Profile → Complaints on our website."],
    });
    res.json({ complaint: adminComplaint(await complaintByCode(c.complaint_code), true) });
  })
);

// Staff (or the boss): { response } — their side of a shared complaint, for the boss
router.post(
  "/complaints/:code/response",
  route(async (req, res) => {
    const c = await complaintByCode(req.params.code);
    if (!c.shared && req.user.role !== "boss") throw new HttpError(404, "Complaint not found.");
    const response = text(req.body.response, "Response", { max: 1000 });
    await pool.query("UPDATE complaints SET staff_response = ?, staff_response_at = NOW() WHERE id = ?", [response, c.id]);
    await logActivity(pool, req.user.id, "Complaint", `Staff answered complaint ${c.complaint_code}`);
    res.json({ complaint: adminComplaint(await complaintByCode(c.complaint_code), req.user.role === "boss") });
  })
);

// ---------------------------------------------------------------------------
// Activity log (boss)
// ---------------------------------------------------------------------------

router.get(
  "/activity",
  requireRole("boss"),
  route(async (req, res) => {
    const [activity] = await pool.query(
      `SELECT a.id, a.type, a.message AS text, a.created_at AS at, u.id AS userId, u.name, u.role
         FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT 300`
    );
    res.json({ activity });
  })
);

export default router;
