// Customer orders.
//   GET  /api/orders/mine                the signed-in customer's orders (with tracking and their reviews)
//   POST /api/orders/:orderNo/received   "Order received": a Shipped / Ready for pickup order becomes Completed,
//                                        and its products can then be reviewed (routes/reviews.js)
// Orders are placed by paying for them with Stripe: POST /api/payments/intent (purpose "order"), then
// POST /api/payments/complete writes the order (routes/payments.js, lib/orders.js).
import { Router } from "express";
import { logActivity, pool, withTransaction } from "../db.js";
import { HttpError, requireAuth, requireRole, route } from "../lib/http.js";
import { loadOrders } from "../lib/orders.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/mine",
  route(async (req, res) => {
    res.json({ orders: await loadOrders(pool, { userId: req.user.id }) });
  })
);

router.post(
  "/:orderNo/received",
  requireRole("customer"),
  route(async (req, res) => {
    await withTransaction(async (db) => {
      const [[o]] = await db.query("SELECT id, order_no, status FROM orders WHERE order_no = ? AND user_id = ? FOR UPDATE", [req.params.orderNo, req.user.id]);
      if (!o) throw new HttpError(404, "Order not found.");
      if (!["Shipped", "Ready for pickup"].includes(o.status)) {
        throw new HttpError(409, o.status === "Completed" ? "This order is already marked as received." : "You can confirm this once it has shipped or is ready for pickup.");
      }
      await db.query("UPDATE orders SET status = 'Completed', received_at = NOW() WHERE id = ?", [o.id]);
      await logActivity(db, req.user.id, "Order", `${o.order_no} received by the customer (${o.status} → Completed)`);
    });
    const order = (await loadOrders(pool, { userId: req.user.id })).find((x) => x.id === req.params.orderNo);
    res.json({ order });
  })
);

export default router;
