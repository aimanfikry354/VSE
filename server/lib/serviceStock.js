// Strings and grips for the workshop come from the shop's own inventory (Products & stock): products in the
// "string" and "grip" categories, one option (variant) per colour. Staff add products, colours and stock there, and
// the same stock shows on the product pages, the stringing form and the racket-repair extras.
// A booking takes its string(s) / grip out of stock when it is paid (stringing booked, repair price accepted) and
// puts them back when it is cancelled. Both write stock_movements rows ("sale" / "return") like shop orders do.
import { HttpError, positiveInt } from "./http.js";

const price = (r) => Number(r.sale_price ?? r.price);

// { strings: [...], grips: [...] }: every active product of those categories with its colours and stock.
// A product is `available` when at least one colour is in stock.
export async function loadServiceStock(db) {
  const [rows] = await db.query(
    `SELECT p.id, p.sku, p.name, p.sport, p.price, p.sale_price, p.image_url, b.name AS brand, c.slug AS category,
            v.id AS variant_id, v.label, v.stock
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       JOIN product_variants v ON v.product_id = p.id
      WHERE p.is_active = 1 AND c.slug IN ('string', 'grip')
      ORDER BY b.name, p.name, v.sort_order, v.id`
  );
  const bySku = new Map();
  for (const r of rows) {
    if (!bySku.has(r.sku)) {
      bySku.set(r.sku, { id: r.sku, sku: r.sku, category: r.category, sport: r.sport, brand: r.brand, name: r.name, price: price(r), image: r.image_url, colours: [] });
    }
    bySku.get(r.sku).colours.push({ id: r.variant_id, label: r.label, stock: Math.max(0, r.stock) });
  }
  const list = [...bySku.values()].map((p) => ({ ...p, available: p.colours.some((c) => c.stock > 0) }));
  return { strings: list.filter((p) => p.category === "string"), grips: list.filter((p) => p.category === "grip") };
}

// One colour of a string / grip product the customer picked, checked: active, right category (and sport), in
// stock. Returns { variantId, text: "Yonex BG80 (White)", price }.
export async function pickVariant(db, id, { category, sport = null, label }) {
  const variantId = positiveInt(id, label);
  const [[r]] = await db.query(
    `SELECT v.id, v.label, v.stock, p.name, p.sport, p.price, p.sale_price, p.is_active, c.slug AS category
       FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id
      WHERE v.id = ?`,
    [variantId]
  );
  if (!r || !r.is_active || r.category !== category || (sport && r.sport !== sport)) throw new HttpError(400, `Choose one of the listed ${category === "grip" ? "grips" : "strings"}.`);
  const text = `${r.name} (${r.label})`;
  if (r.stock < 1) throw new HttpError(409, `${text} is out of stock right now. Please choose another colour or brand.`);
  return { variantId: r.id, text, price: price(r) };
}

// What a booking uses from stock: { variantId: qty } (racket 1's string, racket 2's, the grip)
function usedBy(b) {
  const used = {};
  const add = (id, n = 1) => id && (used[id] = (used[id] || 0) + n);
  if (b.service === "stringing") {
    const rackets = Number(b.rackets) || 1;
    if (rackets === 2 && b.string_variant_id_2) {
      add(b.string_variant_id);
      add(b.string_variant_id_2);
    } else add(b.string_variant_id, rackets);
    add(b.grip_variant_id); // an optional new grip per racket
    add(b.grip_variant_id_2);
  } else {
    add(b.string_variant_id);
    add(b.grip_variant_id);
  }
  return used;
}

// Takes the booking's strings / grip out of stock, in the caller's transaction (locks the rows). Throws 409 when
// one ran out meanwhile, so a payment being completed is refunded instead.
export async function takeBookingStock(db, b, userId) {
  if (b.stock_taken) return;
  for (const [variantId, qty] of Object.entries(usedBy(b))) {
    const [[v]] = await db.query(
      "SELECT v.stock, p.name, v.label, p.cost_price FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? FOR UPDATE",
      [variantId]
    );
    if (!v) throw new HttpError(409, "A string or grip you chose is no longer sold. Please book again.");
    if (v.stock < qty) throw new HttpError(409, `${v.name} (${v.label}) has just run out. Please choose another colour or brand.`);
    await db.query("UPDATE product_variants SET stock = stock - ? WHERE id = ?", [qty, variantId]);
    await db.query(
      "INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, created_by) VALUES (?, ?, 'sale', ?, CURDATE(), ?, ?)",
      [variantId, -qty, v.cost_price, `Booking ${b.booking_code}`, userId]
    );
  }
  await db.query("UPDATE bookings SET stock_taken = 1 WHERE id = ?", [b.id]);
  b.stock_taken = 1;
}

// Puts them back when the booking is cancelled (only if they were taken; removed products are skipped)
export async function returnBookingStock(db, b, userId) {
  if (!b.stock_taken) return;
  for (const [variantId, qty] of Object.entries(usedBy(b))) {
    const [r] = await db.query("UPDATE product_variants SET stock = stock + ? WHERE id = ?", [qty, variantId]);
    if (!r.affectedRows) continue;
    await db.query(
      "INSERT INTO stock_movements (variant_id, qty, type, unit_cost, movement_date, note, created_by) SELECT ?, ?, 'return', cost_price, CURDATE(), ?, ? FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.id = ?",
      [variantId, qty, `Cancelled — booking ${b.booking_code}`, userId, variantId]
    );
  }
  await db.query("UPDATE bookings SET stock_taken = 0 WHERE id = ?", [b.id]);
  b.stock_taken = 0;
}

// Checks (without locking) that a repair's extras are still in stock before the customer pays
export async function checkBookingStock(db, b) {
  for (const [variantId, qty] of Object.entries(usedBy(b))) {
    const [[v]] = await db.query("SELECT v.stock, p.name, v.label FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?", [variantId]);
    if (!v || v.stock < qty) throw new HttpError(409, `${v ? `${v.name} (${v.label})` : "A string or grip you asked for"} is out of stock now. Please ask the shop to send a new price.`);
  }
}
