// The signed-in user's notifications (the bell in the top bar).
//   GET  /api/notifications        latest 30 + unread count
//   POST /api/notifications/read   body { ids: [1, 2] } or { all: true }
import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth, route } from "../lib/http.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  route(async (req, res) => {
    const [rows] = await pool.query(
      "SELECT id, title, message, link, is_read AS isRead, created_at AS at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30",
      [req.user.id]
    );
    const [[{ unread }]] = await pool.query("SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0", [req.user.id]);
    res.json({ notifications: rows.map((n) => ({ ...n, isRead: Boolean(n.isRead) })), unread });
  })
);

router.post(
  "/read",
  route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100) : [];
    if (req.body.all === true) await pool.query("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", [req.user.id]);
    else if (ids.length) await pool.query("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (?)", [req.user.id, ids]);
    res.json({ ok: true });
  })
);

export default router;
