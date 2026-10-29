// Customer orders.
//   POST /api/orders        place an order (customers only) — simulated card payment
//   GET  /api/orders/mine   the signed-in customer's orders
// Prices and stock are always taken from the database, never from the browser.
import { randomBytes } from "node:crypto";
import { Router } from "express";
import { pool, withTransaction } from "../db.js";
import { HttpError, positiveInt, requireAuth, requireRole, route, text } from "../lib/http.js";
import { loadOrders } from "../lib/orders.js";

const router = Router();
const SST_RATE = 0.06;
const round2 = (n) => Math.round(n * 100) / 100;

function code(prefix) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  return prefix + Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

// Luhn checksum — the same check real card forms use to catch typos
function luhnValid(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

// Simulated payment: validates the card details' format only. Nothing is charged or stored
// except the last 4 digits.
function checkCard(payment = {}) {
  text(payment.cardName, "Card holder name", { max: 100 });
  const number = String(payment.cardNumber || "").replace(/\s/g, "");
  if (!/^\d{16}$/.test(number) || !luhnValid(number)) throw new HttpError(400, "Please enter a valid 16-digit card number.");
  const m = /^(\d{2})\/(\d{2})$/.exec(String(payment.expiry || ""));
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) throw new HttpError(400, "Please enter a valid expiry date (MM/YY).");
  const now = new Date();
  const expiryEnd = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day after the expiry month
  if (expiryEnd <= now) throw new HttpError(400, "This card has expired.");
  if (!/^\d{3}$/.test(String(payment.cvv || ""))) throw new HttpError(400, "Please enter a valid CVV.");
  return number.slice(-4);
}

router.use(requireAuth);

router.get(
  "/mine",
  route(async (req, res) => {
    res.json({ orders: await loadOrders(pool, { userId: req.user.id }) });
  })
);

// body: { items: [{ sku, variant, qty }], delivery: "Delivery" | "Pickup", address, payment: { cardName, cardNumber, expiry, cvv } }
router.post(
  "/",
  requireRole("customer"),
  route(async (req, res) => {
    const delivery = req.body.delivery === "Pickup" ? "Pickup" : "Delivery";
    const address = delivery === "Delivery" ? text(req.body.address, "Delivery address", { max: 500 }) : null;
    if (!Array.isArray(req.body.items) || req.body.items.length === 0) throw new HttpError(400, "Your cart is empty.");
    if (req.body.items.length > 50) throw new HttpError(400, "Too many different items in one order.");

    // Merge duplicate lines (same product + option)
    const wanted = new Map();
    for (const item of req.body.items) {
      const sku = text(item.sku, "Product", { max: 40 });
      const variant = text(item.variant || "Standard", "Option", { max: 60 });
      const key = `${sku}|${variant}`;
      wanted.set(key, { sku, variant, qty: (wanted.get(key)?.qty || 0) + positiveInt(item.qty, "Quantity") });
    }

    const cardLast4 = checkCard(req.body.payment);

    const order = await withTransaction(async (db) => {
      const lines = [];
      for (const w of wanted.values()) {
        // Lock the option's row so two customers can't buy the last unit at the same time
        const [[row]] = await db.query(
          `SELECT v.id AS variant_id, v.label, v.stock, p.id AS product_id, p.sku, p.name, p.price, p.sale_price, p.cost_price, p.is_active
             FROM product_variants v JOIN products p ON p.id = v.product_id
            WHERE p.sku = ? AND v.label = ? FOR UPDATE`,
          [w.sku, w.variant]
        );
        if (!row || !row.is_active) throw new HttpError(409, `${w.sku} is no longer available. Please remove it from your cart.`);
        if (row.stock < w.qty) {
          const option = row.label === "Standard" ? "" : ` (${row.label})`;
          throw new HttpError(409, row.stock === 0 ? `${row.name}${option} has just sold out.` : `Only ${row.stock} of ${row.name}${option} left — please lower the quantity.`);
        }
        lines.push({ ...row, qty: w.qty, unitPrice: row.sale_price ?? row.price });
      }

      const subtotal = round2(lines.reduce((s, l) => s + l.unitPrice * l.qty, 0));
      const sst = round2(subtotal * SST_RATE);
      const total = round2(subtotal + sst);

      // Order number: retry on the (very unlikely) chance of a duplicate
      let orderId;
      let orderNo;
      for (let attempt = 0; !orderId; attempt++) {
        orderNo = code("ORD-");
        try {
          const [r] = await db.query(
            `INSERT INTO orders (order_no, user_id, delivery_method, delivery_address, subtotal, sst, total, payment_ref, card_last4)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [orderNo, req.user.id, delivery, address, subtotal, sst, total, code("PAY-"), cardLast4]
          );
          orderId = r.insertId;
        } catch (err) {
          if (err.code !== "ER_DUP_ENTRY" || attempt >= 4) throw err;
        }
      }

      for (const l of lines) {
        await db.query(
          `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, variant_label, unit_price, unit_cost, qty)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [orderId, l.product_id, l.variant_id, l.sku, l.name, l.label, l.unitPrice, l.cost_price, l.qty]
        );
        await db.query("UPDATE product_variants SET stock = stock - ? WHERE id = ?", [l.qty, l.variant_id]);
        await db.query(
          `INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, order_id, created_by)
           VALUES (?, ?, 'sale', ?, CURDATE(), ?, ?, ?)`,
          [l.variant_id, -l.qty, l.cost_price, `Sold — ${orderNo}`, orderId, req.user.id]
        );
      }
      return { orderNo, subtotal, sst, total };
    });

    const [placed] = (await loadOrders(pool, { userId: req.user.id })).filter((o) => o.id === order.orderNo);
    res.status(201).json({ order: placed });
  })
);

export default router;
