// Orders: checking and pricing a cart, writing a paid order, and loading orders in the shape the website uses.
// A shop order is paid with Stripe first (routes/payments.js): priceOrder() fixes the lines and total the
// customer pays, and createOrder() writes the order once the payment has gone through.
import { randomBytes } from "node:crypto";
import { HttpError, positiveInt, text } from "./http.js";

export const SST_RATE = 0.06;
const round2 = (n) => Math.round(n * 100) / 100;

export function code(prefix) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return prefix + Array.from(randomBytes(6), (b) => chars[b % chars.length]).join("");
}

// body: { items: [{ sku, variant, qty }], delivery: "Delivery" | "Pickup", address }
export function parseOrderRequest(body) {
  const delivery = body.delivery === "Pickup" ? "Pickup" : "Delivery";
  const address = delivery === "Delivery" ? text(body.address, "Delivery address", { max: 500 }) : null;
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, "Your cart is empty.");
  if (body.items.length > 50) throw new HttpError(400, "Too many different items in one order.");

  // Merge duplicate lines (same product + option)
  const wanted = new Map();
  for (const item of body.items) {
    const sku = text(item.sku, "Product", { max: 40 });
    const variant = text(item.variant || "Standard", "Option", { max: 60 });
    const key = `${sku}|${variant}`;
    wanted.set(key, { sku, variant, qty: (wanted.get(key)?.qty || 0) + positiveInt(item.qty, "Quantity") });
  }
  return { delivery, address, wanted: [...wanted.values()] };
}

// Each wanted line with its product row; refuses hidden products and too little stock.
// lock: lock the option rows so two customers can't buy the last unit at the same time.
async function readLines(db, wanted, { lock }) {
  const lines = [];
  for (const w of wanted) {
    const [[row]] = await db.query(
      `SELECT v.id AS variant_id, v.label, v.stock, p.id AS product_id, p.sku, p.name, p.price, p.sale_price, p.cost_price, p.is_active
         FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE p.sku = ? AND v.label = ?${lock ? " FOR UPDATE" : ""}`,
      [w.sku, w.variant]
    );
    if (!row || !row.is_active) throw new HttpError(409, `${w.sku} is no longer available. Please remove it from your cart.`);
    if (row.stock < w.qty) {
      const option = row.label === "Standard" ? "" : ` (${row.label})`;
      throw new HttpError(409, row.stock === 0 ? `${row.name}${option} has just sold out.` : `Only ${row.stock} of ${row.name}${option} left — please lower the quantity.`);
    }
    lines.push({ ...row, qty: w.qty, unitPrice: row.sale_price ?? row.price });
  }
  return lines;
}

// The order as it will be paid: today's prices from MySQL, with SST. Kept with the payment, so the
// customer gets exactly the prices they paid even if staff change one meanwhile.
export async function priceOrder(db, { delivery, address, wanted }) {
  const lines = await readLines(db, wanted, { lock: false });
  const subtotal = round2(lines.reduce((s, l) => s + l.unitPrice * l.qty, 0));
  const sst = round2(subtotal * SST_RATE);
  return {
    delivery,
    address,
    lines: lines.map((l) => ({ sku: l.sku, variant: l.label, qty: l.qty, unitPrice: l.unitPrice, name: l.name })),
    subtotal,
    sst,
    total: round2(subtotal + sst),
  };
}

// Writes a paid order in the caller's transaction: re-checks stock under lock, copies names, the paid prices
// and today's cost into order_items, takes the stock off and records the sale. Returns the order number.
// payment: { ref (pi_…), method, last4 }
export async function createOrder(db, userId, priced, payment) {
  const rows = await readLines(db, priced.lines, { lock: true });

  let orderId;
  let orderNo;
  for (let attempt = 0; !orderId; attempt++) {
    orderNo = code("ORD-");
    try {
      const [r] = await db.query(
        `INSERT INTO orders (order_no, user_id, delivery_method, delivery_address, subtotal, sst, total, payment_ref, card_last4, payment_method)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderNo, userId, priced.delivery, priced.address, priced.subtotal, priced.sst, priced.total, payment.ref, payment.last4, payment.method]
      );
      orderId = r.insertId;
    } catch (err) {
      if (err.code !== "ER_DUP_ENTRY" || attempt >= 4) throw err;
    }
  }

  for (const [i, l] of rows.entries()) {
    const unitPrice = priced.lines[i].unitPrice;
    await db.query(
      `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, variant_label, unit_price, unit_cost, qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [orderId, l.product_id, l.variant_id, l.sku, l.name, l.label, unitPrice, l.cost_price, l.qty]
    );
    await db.query("UPDATE product_variants SET stock = stock - ? WHERE id = ?", [l.qty, l.variant_id]);
    await db.query(
      `INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, order_id, created_by)
       VALUES (?, ?, 'sale', ?, CURDATE(), ?, ?, ?)`,
      [l.variant_id, -l.qty, l.cost_price, `Sold — ${orderNo}`, orderId, userId]
    );
  }
  return orderNo;
}

// Loads orders with their items in the shape the website uses.
export async function loadOrders(db, { userId = null } = {}) {
  const [orders] = await db.query(
    `SELECT o.id, o.order_no, o.status, o.delivery_method, o.delivery_address, o.subtotal, o.sst, o.total,
            o.payment_status, o.payment_ref, o.card_last4, o.payment_method, o.refunded_at, o.created_at, o.updated_at,
            u.id AS user_id, u.name AS customer, u.email, u.phone
       FROM orders o JOIN users u ON u.id = o.user_id
      ${userId ? "WHERE o.user_id = ?" : ""}
      ORDER BY o.created_at DESC, o.id DESC`,
    userId ? [userId] : []
  );
  if (orders.length === 0) return [];

  const [items] = await db.query(
    "SELECT order_id, sku, product_name, variant_label, unit_price, unit_cost, qty FROM order_items WHERE order_id IN (?) ORDER BY id",
    [orders.map((o) => o.id)]
  );
  const byOrder = {};
  for (const i of items) {
    (byOrder[i.order_id] ||= []).push({
      sku: i.sku,
      name: i.product_name,
      variant: i.variant_label === "Standard" ? null : i.variant_label,
      qty: i.qty,
      price: i.unit_price,
      cost: i.unit_cost,
    });
  }

  return orders.map((o) => ({
    id: o.order_no,
    customerId: o.user_id,
    customer: o.customer,
    email: o.email,
    phone: o.phone,
    delivery: o.delivery_method,
    address: o.delivery_method === "Pickup" ? "Collect in store (Parit Raja)" : o.delivery_address,
    items: byOrder[o.id] || [],
    subtotal: o.subtotal,
    sst: o.sst,
    total: o.total,
    payment: o.payment_status,
    paymentRef: o.payment_ref,
    cardLast4: o.card_last4,
    paymentMethod: o.payment_method ?? (o.payment_ref?.startsWith("pi_") ? null : "test"), // "card", "fpx", … ; "test" = before Stripe
    refundedAt: o.refunded_at,
    status: o.status,
    date: o.created_at,
    updatedAt: o.updated_at,
  }));
}
