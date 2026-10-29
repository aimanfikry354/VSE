// Admin endpoints. Staff sign in through /api/auth/login like everyone else; every route here
// needs a token whose account role is worker or boss (customers get 403). Some routes are narrower:
//   both roles  — inventory, restock, product add/edit, image upload, suppliers, history, staff list, orders list
//   worker      — create price change requests, move orders along / cancel them
//   boss        — review price change requests, change prices directly, manage staff, read the activity log
import { mkdirSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import multer from "multer";
import { logActivity, pool, withTransaction } from "../db.js";
import { HttpError, email, isoDate, money, newPassword, positiveInt, requireAuth, requireRole, route, text } from "../lib/http.js";
import { loadOrders } from "../lib/orders.js";
import { hashPassword } from "../lib/password.js";
import { loadProducts } from "../lib/products.js";

const router = Router();

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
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
    await pool.query("INSERT INTO users (name, email, password_hash, role, title) VALUES (?, ?, ?, ?, ?)", [name, mail, hashPassword(password), role, title]);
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
    const [[u]] = await pool.query("SELECT id, name, role, title, is_active FROM users WHERE id = ? AND role IN ('worker', 'boss')", [id]);
    if (!u) throw new HttpError(404, "Staff member not found.");
    const role = req.body.role === undefined ? u.role : req.body.role === "boss" ? "boss" : "worker";
    const isActive = req.body.isActive === undefined ? Boolean(u.is_active) : req.body.isActive === true;
    const title = req.body.title === undefined ? u.title : text(req.body.title, "Job title", { max: 60, optional: true });
    if (id === req.user.id && (role !== "boss" || !isActive)) throw new HttpError(400, "You can't remove your own boss access.");
    if (req.body.password !== undefined) {
      if (u.role !== "worker") throw new HttpError(400, "Only staff passwords can be set here. Change your own under My account.");
      await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(newPassword(req.body.password, "New password")), id]);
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
// Cancelling refunds the (simulated) payment and puts the items back into stock.
router.post(
  "/orders/:orderNo/status",
  route(async (req, res) => {
    const target = text(req.body.status, "Status", { max: 30 });
    await withTransaction(async (db) => {
      const [[o]] = await db.query("SELECT id, order_no, status, delivery_method FROM orders WHERE order_no = ? FOR UPDATE", [req.params.orderNo]);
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
        await db.query("UPDATE orders SET status = 'Cancelled', payment_status = 'Refunded' WHERE id = ?", [o.id]);
        await logActivity(db, req.user.id, "Order", `Cancelled ${o.order_no} — payment refunded, stock returned`);
        return;
      }

      const next = flow[flow.indexOf(o.status) + 1];
      if (!next || target !== next) throw new HttpError(409, `${o.order_no} is ${o.status}; the next step is ${next || "none"}.`);
      await db.query("UPDATE orders SET status = ? WHERE id = ?", [next, o.id]);
      await logActivity(db, req.user.id, "Order", `Moved ${o.order_no} from ${o.status} to ${next}`);
    });
    res.json({ ok: true });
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
              a.name AS byName, b.name AS approvedByName
         FROM price_history h
         LEFT JOIN users a ON a.id = h.changed_by
         LEFT JOIN users b ON b.id = h.approved_by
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
// Prices: workers request, the boss reviews
// ---------------------------------------------------------------------------

router.get(
  "/price-requests",
  route(async (req, res) => {
    const [requests] = await pool.query(
      `SELECT r.id, p.sku, p.name AS productName, r.current_price AS currentPrice, r.current_sale AS currentSale,
              r.new_price AS newPrice, r.new_sale AS newSale, r.reason, r.status,
              r.requested_by AS requestedBy, a.name AS requestedByName, r.requested_at AS requestedAt,
              r.reviewed_by AS reviewedBy, b.name AS reviewedByName, r.reviewed_at AS reviewedAt, r.review_note AS reviewNote
         FROM price_change_requests r
         JOIN products p ON p.id = r.product_id
         JOIN users a ON a.id = r.requested_by
         LEFT JOIN users b ON b.id = r.reviewed_by
        ORDER BY r.requested_at DESC, r.id DESC`
    );
    res.json({ requests });
  })
);

router.post(
  "/price-requests",
  requireRole("worker"),
  route(async (req, res) => {
    const sku = text(req.body.sku, "Product");
    const newPrice = money(req.body.newPrice, "Selling price");
    const newSale = money(req.body.newSale, "Sale price", { optional: true });
    const reason = text(req.body.reason, "Reason");
    if (newPrice <= 0) throw new HttpError(400, "Selling price must be above RM 0.");
    if (newSale !== null && newSale >= newPrice) throw new HttpError(400, "The sale price must be lower than the selling price.");

    await withTransaction(async (db) => {
      const product = await productIdBySku(db, sku);
      const [[open]] = await db.query("SELECT id FROM price_change_requests WHERE product_id = ? AND status = 'Pending'", [product.id]);
      if (open) throw new HttpError(409, "This product already has a price change waiting for approval.");
      await db.query(
        `INSERT INTO price_change_requests (product_id, current_price, current_sale, new_price, new_sale, reason, requested_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [product.id, product.price, product.sale_price, newPrice, newSale, reason, req.user.id]
      );
      await logActivity(db, req.user.id, "Price", `Requested price change for ${product.name} (${rm(product.sale_price ?? product.price)} → ${rm(newSale ?? newPrice)})`);
    });
    res.status(201).json({ ok: true });
  })
);

router.post(
  "/price-requests/:id/review",
  requireRole("boss"),
  route(async (req, res) => {
    const id = positiveInt(req.params.id, "Request");
    const approve = req.body.approve === true;
    const note = text(req.body.note, "Note", { optional: true });

    await withTransaction(async (db) => {
      const [[r]] = await db.query(
        `SELECT r.*, p.name, p.price, p.sale_price FROM price_change_requests r JOIN products p ON p.id = r.product_id
          WHERE r.id = ? FOR UPDATE`,
        [id]
      );
      if (!r) throw new HttpError(404, "Request not found.");
      if (r.status !== "Pending") throw new HttpError(409, "This request has already been reviewed.");

      await db.query("UPDATE price_change_requests SET status = ?, reviewed_by = ?, reviewed_at = NOW(), review_note = ? WHERE id = ?", [
        approve ? "Approved" : "Rejected",
        req.user.id,
        note,
        id,
      ]);
      if (approve) {
        await db.query("UPDATE products SET price = ?, sale_price = ? WHERE id = ?", [r.new_price, r.new_sale, r.product_id]);
        await db.query(
          `INSERT INTO price_history (product_id, old_price, new_price, old_sale, new_sale, changed_by, approved_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [r.product_id, r.price, r.new_price, r.sale_price, r.new_sale, r.requested_by, req.user.id]
        );
      }
      await logActivity(db, req.user.id, "Price", `${approve ? "Approved" : "Rejected"} price change #${id} for ${r.name}`);
    });
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------------------
// Products: add & edit (both roles; only the boss may change prices directly)
// ---------------------------------------------------------------------------

async function lookupIds(db, brand, category) {
  const [[b]] = await db.query("SELECT id FROM brands WHERE slug = ?", [brand]);
  const [[c]] = await db.query("SELECT id FROM categories WHERE slug = ?", [category]);
  if (!b) throw new HttpError(400, "Unknown brand.");
  if (!c) throw new HttpError(400, "Unknown category.");
  return { brandId: b.id, categoryId: c.id };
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
    // A duplicated product may reuse the original's photo; only a plain file in our own image folders is accepted
    const image =
      typeof req.body.image === "string" && /^\/(uploads\/products|products)\/[A-Za-z0-9._-]+$/.test(req.body.image) && !req.body.image.includes("..")
        ? req.body.image
        : `/products/${sku}.webp`;

    await withTransaction(async (db) => {
      const [[exists]] = await db.query("SELECT id FROM products WHERE sku = ?", [sku]);
      if (exists) throw new HttpError(409, `SKU ${sku} is already used.`);
      const { brandId, categoryId } = await lookupIds(db, f.brand, f.category);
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
      await logActivity(db, req.user.id, "Product", `Added new product ${f.name} (${sku})`);
    });
    res.status(201).json({ ok: true, sku });
  })
);

// body: same fields as create (except sku), plus isActive, newVariants: ["UK 11"], and price/salePrice (boss only)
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
      // Only the boss may change a price directly — workers send a price change request instead
      if (changesPrice && req.user.role !== "boss") throw new HttpError(403, "Workers change prices through a price change request.");

      const { brandId, categoryId } = await lookupIds(db, f.brand, f.category);
      await db.query(
        `UPDATE products SET name = ?, brand_id = ?, category_id = ?, sport = ?, badge = ?, description = ?, cost_price = ?, is_active = ?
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
          `INSERT INTO price_history (product_id, old_price, new_price, old_sale, new_sale, changed_by, approved_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [product.id, product.price, price, product.sale_price, salePrice, req.user.id, req.user.id]
        );
        await logActivity(db, req.user.id, "Price", `Changed price of ${f.name} to ${rm(salePrice ?? price)}`);
      }
      await logActivity(db, req.user.id, "Product", `Updated product details for ${f.name}${isActive ? "" : " (hidden from shop)"}`);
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
    filename: (req, file, cb) => cb(null, `${req.params.sku.replace(/[^A-Z0-9-]/gi, "")}-${Date.now()}${ALLOWED_IMAGES[file.mimetype] || extname(file.originalname)}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (ALLOWED_IMAGES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, "Upload a JPG, PNG or WebP image."))),
});

router.post(
  "/products/:sku/image",
  upload.single("image"),
  route(async (req, res) => {
    if (!req.file) throw new HttpError(400, "Choose an image to upload.");
    const product = await productIdBySku(pool, req.params.sku);
    const url = `/uploads/products/${req.file.filename}`;
    await pool.query("UPDATE products SET image_url = ? WHERE id = ?", [url, product.id]);
    await logActivity(pool, req.user.id, "Product", `Uploaded a new image for ${product.name}`);
    res.json({ ok: true, image: url, file: join("uploads", "products", req.file.filename) });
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
