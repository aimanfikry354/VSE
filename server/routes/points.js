// Customer points (1 point = RM 0.10 off a shop order; rules in src/constants.js, bookkeeping in lib/points.js).
//   GET  /api/points         { points, value, history: latest 20 changes }
//   POST /api/points/daily   +1 the first time today (the homepage calls it) → { awarded, earned, points }
import { Router } from "express";
import { DAILY_LOGIN_POINTS, POINT_VALUE_RM } from "../../src/constants.js";
import { pool, withTransaction } from "../db.js";
import { requireAuth, requireRole, route } from "../lib/http.js";
import { awardPoints, pointsBalance, today } from "../lib/points.js";

const router = Router();
router.use(requireAuth, requireRole("customer"));

const summary = (points) => ({ points, value: Math.round(points * POINT_VALUE_RM * 100) / 100 });

router.get(
  "/",
  route(async (req, res) => {
    const [history] = await pool.query(
      "SELECT points, reason, note, created_at AS at FROM point_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 20",
      [req.user.id]
    );
    res.json({ ...summary(await pointsBalance(pool, req.user.id)), history });
  })
);

router.post(
  "/daily",
  route(async (req, res) => {
    let awarded = false;
    await withTransaction(async (db) => {
      awarded = await awardPoints(db, req.user.id, DAILY_LOGIN_POINTS, "daily", `daily:${today()}`, "Daily sign-in");
    });
    res.json({ awarded, earned: awarded ? DAILY_LOGIN_POINTS : 0, ...summary(await pointsBalance(pool, req.user.id)) });
  })
);

export default router;
