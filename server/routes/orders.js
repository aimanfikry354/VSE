// Customer orders.
//   GET  /api/orders/mine   the signed-in customer's orders
// Orders are placed by paying for them with Stripe: POST /api/payments/intent (purpose "order"), then
// POST /api/payments/complete writes the order (routes/payments.js, lib/orders.js).
import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth, route } from "../lib/http.js";
import { loadOrders } from "../lib/orders.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/mine",
  route(async (req, res) => {
    res.json({ orders: await loadOrders(pool, { userId: req.user.id }) });
  })
);

export default router;
