// VSE Sport Centre API — sits between the React website and MySQL.
// Start with `npm run server` (API only) or `npm run dev:all` (website + API).
import "./env.js";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { pool } from "./db.js";
import { MAX_PRODUCT_PHOTOS, MAX_REPAIR_PHOTOS, MAX_REVIEW_PHOTOS } from "../src/constants.js";
import { HttpError } from "./lib/http.js";
import addressRoutes from "./routes/addresses.js";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import bookingRoutes from "./routes/bookings.js";
import catalogRoutes from "./routes/catalog.js";
import complaintRoutes from "./routes/complaints.js";
import notificationRoutes from "./routes/notifications.js";
import orderRoutes from "./routes/orders.js";
import paymentRoutes, { stripeWebhook } from "./routes/payments.js";
import pointRoutes from "./routes/points.js";
import walletRoutes from "./routes/wallet.js";
import reviewRoutes from "./routes/reviews.js";

const PORT = Number(process.env.PORT || 4000);
const app = express();

// Stripe signs the raw body, so its webhook is read before the JSON parser
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), (req, res, next) => stripeWebhook(req, res).catch(next));
app.use(express.json({ limit: "200kb" }));
app.use("/uploads", express.static(fileURLToPath(new URL("./uploads/", import.meta.url)), { maxAge: "1h" }));

// GET /api/health → is the API up, and can it reach MySQL?
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, database: true });
  } catch (err) {
    res.status(503).json({ ok: false, database: false, error: err.code || err.message });
  }
});

app.use("/api", catalogRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/points", pointRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// Production (Docker): the built website (dist/) is served from the same port as the API.
// In development Vite serves it, and dist/ doesn't exist, so this is skipped.
const distDir = fileURLToPath(new URL("../dist/", import.meta.url));
if (existsSync(`${distDir}index.html`)) {
  app.use(express.static(distDir, {
    index: false,
    redirect: false, // dist/products/ (the shop photos) must not turn the page /products into a redirect to /products/
    setHeaders: (res, file) => res.setHeader("Cache-Control", file.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache"),
  }));
  // Any other page address belongs to the React router; missing /uploads files stay 404
  app.use((req, res, next) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || req.path.startsWith("/uploads/")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(`${distDir}index.html`);
  });
}

// Errors → JSON. Database problems get a friendly message instead of leaking SQL details.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  const review = req.path.startsWith("/api/reviews");
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: review ? "That file is too large (review photos up to 5 MB, a video up to 30 MB)." : "That photo is too large (product and profile photos up to 2 MB, booking photos up to 5 MB)." });
  }
  if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
    const product = req.path.startsWith("/api/admin/products/");
    if (review) return res.status(400).json({ error: `Too many files — up to ${MAX_REVIEW_PHOTOS} photos and 1 video per review.` });
    return res.status(400).json({ error: product ? `Too many photos — a product can have up to ${MAX_PRODUCT_PHOTOS}.` : `Too many photos — up to ${MAX_REPAIR_PHOTOS} per repair request.` });
  }
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON in request." });
  const hint = databaseHint(err);
  if (hint) console.warn(`⚠  ${hint}`);
  else console.error(err);
  res.status(500).json({ error: hint || "Something went wrong on the server." });
});

// Plain-English hints for the most common setup problems
function databaseHint(err) {
  return {
    ECONNREFUSED: "Can't reach MySQL — is the database running? (npm run db:up)",
    ER_ACCESS_DENIED_ERROR: "MySQL rejected the login — check DB_USER and DB_PASSWORD in server/.env.",
    ER_BAD_DB_ERROR: "Database vse_sport_centre doesn't exist — run database/schema.sql and seed.sql in MySQL Workbench.",
    ER_NO_SUCH_TABLE: "A table is missing — re-run database/schema.sql and seed.sql in MySQL Workbench.",
  }[err.code];
}

app.listen(PORT, async () => {
  console.log(`VSE API listening on http://localhost:${PORT}`);
  if (!process.env.DB_USER || !process.env.TOKEN_SECRET) {
    console.warn("⚠  server/.env is missing or incomplete — copy server/.env.example to server/.env and fill it in.");
    return;
  }
  try {
    const [[{ products }]] = await pool.query("SELECT COUNT(*) AS products FROM products");
    console.log(`✓ Connected to MySQL (${process.env.DB_NAME || "vse_sport_centre"}) — ${products} products`);
  } catch (err) {
    console.warn(`⚠  ${databaseHint(err) || err.message}`);
  }
});
